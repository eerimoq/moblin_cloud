use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use anyhow::{Context, Result};
use axum::extract::ws::{Message, WebSocket};
use base64::Engine;
use base64::prelude::{BASE64_STANDARD, BASE64_URL_SAFE_NO_PAD};
use futures_util::{Sink, SinkExt, StreamExt};
use log::info;
use ring::rand::{SecureRandom, SystemRandom};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value};
use tokio::sync::{Notify, broadcast, mpsc, oneshot};
use tokio::task::AbortHandle;
use tokio::time::{Instant, sleep, timeout, timeout_at};
use uuid::Uuid;

use crate::changes::{Change, Changes};
use crate::icons::{self, Icon};
use crate::places::Feed;
use crate::traffic::{self, SocketTraffic, Totals, Traffic};

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
enum Outcome {
    Ok {},
    WrongPassword {},
    UnknownRequest {},
    NotIdentified {},
    AlreadyIdentified {},
    Error {
        #[serde(skip_serializing_if = "Option::is_none")]
        message: Option<String>,
    },
}

#[derive(Debug, PartialEq, Serialize)]
struct Authentication {
    challenge: String,
    salt: String,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
enum MessageToStreamer {
    #[serde(rename_all = "camelCase")]
    Hello {
        api_version: String,
        authentication: Authentication,
    },
    Identified {
        result: Outcome,
    },
    Request {
        id: u64,
        data: Request,
    },
    Response {
        id: u64,
        result: Outcome,
        #[serde(skip_serializing_if = "Option::is_none")]
        data: Option<StreamerResponse>,
    },
    Pong {},
}

#[derive(Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
enum MessageToAssistant {
    #[serde(rename_all = "camelCase")]
    Identify {
        streamer_id: Option<String>,
    },
    Response {
        id: u64,
        result: Outcome,
        data: Option<Value>,
    },
    Event {
        data: Event,
    },
    Request {
        id: u64,
        data: Value,
    },
    Preview {
        preview: String,
    },
    Ping {},
}

#[derive(Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
enum Event {
    WheelOfLuck {
        wheel: Option<Wheel>,
    },
    Icon {
        id: String,
    },
    MediaShare {
        state: MediaShareState,
    },
    Live {
        on: bool,
    },
    #[serde(rename_all = "camelCase")]
    Status {
        general: Option<Value>,
        top_left: Option<Value>,
        top_right: Option<Value>,
    },
    State {
        data: Value,
    },
}

#[derive(Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum StreamerRequest {
    GetPlaces {
        offset: usize,
    },
    #[serde(rename_all = "camelCase")]
    CreatePlace {
        name: String,
        latitude: f64,
        longitude: f64,
        date: Option<String>,
        end_date: Option<String>,
        public: bool,
        country_code: Option<String>,
    },
    #[serde(rename_all = "camelCase")]
    UpdatePlace {
        id: String,
        name: String,
        latitude: f64,
        longitude: f64,
        date: Option<String>,
        end_date: Option<String>,
        public: bool,
    },
    DeletePlace {
        id: String,
    },
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum StreamerResponse {
    GetPlaces(Feed),
    Error { message: String },
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MediaShareState {
    Unavailable {},
    #[serde(rename_all = "camelCase")]
    Idle {
        #[serde(default, deserialize_with = "lenient_last_ended")]
        last_ended: Option<MediaShareEnded>,
    },
    #[serde(rename_all = "camelCase")]
    Playing {
        request_id: String,
    },
}

impl MediaShareState {
    fn last_ended(&self) -> Option<&MediaShareEnded> {
        match self {
            Self::Idle { last_ended } => last_ended.as_ref(),
            _ => None,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaShareEnded {
    pub request_id: String,
    pub reason: MediaShareEndedReason,
}

#[derive(Clone, Copy, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MediaShareEndedReason {
    Finished {},
    Skipped {},
    FailedToStart {},
    TimedOut {},
}

impl MediaShareEndedReason {
    pub fn name(self) -> &'static str {
        match self {
            Self::Finished {} => "finished",
            Self::Skipped {} => "skipped",
            Self::FailedToStart {} => "failedToStart",
            Self::TimedOut {} => "timedOut",
        }
    }
}

fn lenient_last_ended<'de, D: Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<MediaShareEnded>, D::Error> {
    let value = Option::<Value>::deserialize(deserializer)?;
    Ok(value.and_then(|value| serde_json::from_value(value).ok()))
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Wheel {
    pub options: Vec<WheelOption>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct WheelOption {
    pub text: String,
    pub weight: u32,
}

impl Wheel {
    fn normalize(self) -> Option<Self> {
        let options: Vec<WheelOption> = self
            .options
            .into_iter()
            .filter(|option| option.weight > 0)
            .take(100)
            .map(|option| WheelOption {
                text: option.text.trim().chars().take(100).collect(),
                weight: option.weight.min(1000),
            })
            .collect();
        (!options.is_empty()).then_some(Self { options })
    }
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
enum Request {
    #[serde(rename_all = "camelCase")]
    Tip {
        name: String,
        message: String,
        kind: TipKind,
        request_id: String,
    },
    GetSettings {},
    GetStatus {},
    StartStatus {
        interval: u32,
        filter: StatusFilter,
    },
    StopStatus {},
    StartPreview {},
    StopPreview {},
    #[serde(untagged)]
    Control(Control),
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct StatusFilter {
    top_right: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Control {
    SetRecord {
        on: bool,
    },
    SetLive {
        on: bool,
    },
    SetMute {
        on: bool,
    },
    SetStealthMode {
        on: bool,
    },
    SetTorch {
        on: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        level: Option<f32>,
    },
    SetZoom {
        x: f32,
    },
    SetZoomPreset {
        id: Uuid,
    },
    SetStream {
        id: Uuid,
    },
    SetScene {
        id: Uuid,
    },
    SetBitratePreset {
        id: Uuid,
    },
    SetMic {
        id: String,
    },
    SetSrtConnectionPriority {
        id: Uuid,
        priority: i32,
        enabled: bool,
    },
    SetSrtConnectionPrioritiesEnabled {
        enabled: bool,
    },
    ReloadBrowserWidgets {},
    InstantReplay {},
    SetAutoSceneSwitcher {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        id: Option<Uuid>,
    },
    SetPreviewStream {
        on: bool,
    },
    SetFilter {
        filter: Value,
        on: bool,
    },
    TriggerReaction {
        reaction: Value,
    },
    StartMacro {
        id: Uuid,
    },
    StopMacro {
        id: Uuid,
    },
    SetGimbalTracking {
        on: bool,
    },
    SendMessage {
        text: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        name: Option<String>,
    },
    GetScenes {},
    GetWidgets {
        #[serde(default)]
        secrets: bool,
    },
    GetStream {
        id: Uuid,
        #[serde(default)]
        secrets: bool,
    },
    GetVideoSources {},
    GetAlertsMediaGallery {},
    GetEditorOptions {},
    CreateScene {
        scene: Value,
    },
    UpdateScene {
        scene: Value,
    },
    PatchScene {
        id: Uuid,
        patch: Map<String, Value>,
    },
    DeleteScene {
        id: Uuid,
    },
    CreateStream {
        stream: Value,
        #[serde(default)]
        secrets: bool,
    },
    UpdateStream {
        stream: Value,
        #[serde(default)]
        secrets: bool,
    },
    PatchStream {
        id: Uuid,
        patch: Map<String, Value>,
        #[serde(default)]
        secrets: bool,
    },
    DeleteStream {
        id: Uuid,
    },
    GetChat {
        #[serde(default)]
        secrets: bool,
    },
    UpdateChat {
        chat: Value,
        #[serde(default)]
        secrets: bool,
    },
    PatchChat {
        patch: Map<String, Value>,
        #[serde(default)]
        secrets: bool,
    },
    GetAudio {},
    UpdateAudio {
        audio: Value,
    },
    PatchAudio {
        patch: Map<String, Value>,
    },
    GetDisplay {},
    UpdateDisplay {
        display: Value,
    },
    PatchDisplay {
        patch: Map<String, Value>,
    },
    GetCamera {},
    UpdateCamera {
        camera: Value,
    },
    PatchCamera {
        patch: Map<String, Value>,
    },
    GetLocation {
        #[serde(default)]
        secrets: bool,
    },
    UpdateLocation {
        location: Value,
        #[serde(default)]
        secrets: bool,
    },
    PatchLocation {
        patch: Map<String, Value>,
        #[serde(default)]
        secrets: bool,
    },
    ResetLocationData {
        split: bool,
    },
    GetIngests {
        #[serde(default)]
        secrets: bool,
    },
    UpdateIngests {
        ingests: Value,
        #[serde(default)]
        secrets: bool,
    },
    PatchIngests {
        patch: Map<String, Value>,
        #[serde(default)]
        secrets: bool,
    },
    GetMacros {},
    CreateMacro {
        #[serde(rename = "macro")]
        item: Value,
    },
    UpdateMacro {
        #[serde(rename = "macro")]
        item: Value,
    },
    PatchMacro {
        id: Uuid,
        patch: Map<String, Value>,
    },
    DeleteMacro {
        id: Uuid,
    },
    SetMacrosOrder {
        ids: Vec<Uuid>,
    },
    CreateWidget {
        widget: Value,
        #[serde(rename = "sceneIds")]
        scene_ids: Vec<Uuid>,
        #[serde(default)]
        secrets: bool,
    },
    UpdateWidget {
        widget: Value,
        #[serde(default)]
        secrets: bool,
    },
    PatchWidget {
        id: Uuid,
        patch: Map<String, Value>,
        #[serde(default)]
        secrets: bool,
    },
    DeleteWidget {
        id: Uuid,
    },
    SetScoreboardPlayers {
        players: Value,
    },
    GetVideoSourceSnapshot {
        id: Uuid,
    },
    SetMoblinCloudAlertsWidget {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        id: Option<Uuid>,
    },
    SetMoblinCloudWheelOfLuckWidget {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        id: Option<Uuid>,
    },
    SetTipsAlertsWidget {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        id: Option<Uuid>,
    },
    SetTipsWheelOfLuckWidget {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        id: Option<Uuid>,
    },
    SetTipsMediaShareWidget {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        id: Option<Uuid>,
    },
    SkipMediaShare {},
    ShowTally(Tally),
    HideTally {},
    PlatformAction {
        platform: StreamPlatform,
        action: PlatformAction,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum StreamPlatform {
    Twitch,
    Kick,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PlatformAction {
    CreatePoll {
        title: String,
        options: Vec<String>,
        duration: u32,
    },
    CreatePrediction {
        title: String,
        options: Vec<String>,
        duration: u32,
    },
    Raid {
        channel: String,
    },
    RunCommercial {
        duration: u32,
    },
    SendAnnouncement {
        message: String,
        color: String,
    },
    SetSlowMode {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        duration: Option<u32>,
    },
    SetFollowersOnly {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        duration: Option<u32>,
    },
    SetSubscribersOnly {
        on: bool,
    },
    SetEmotesOnly {
        on: bool,
    },
    SetShowViewCount {
        on: bool,
    },
    Ban {
        user: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        reason: Option<String>,
    },
    Timeout {
        user: String,
        duration: u32,
    },
    Unban {
        user: String,
    },
    Mod {
        user: String,
    },
    Unmod {
        user: String,
    },
    Vip {
        user: String,
    },
    Unvip {
        user: String,
    },
}

impl PlatformAction {
    pub fn moderates(&self) -> bool {
        matches!(
            self,
            Self::Ban { .. }
                | Self::Timeout { .. }
                | Self::Unban { .. }
                | Self::Mod { .. }
                | Self::Unmod { .. }
                | Self::Vip { .. }
                | Self::Unvip { .. }
        )
    }

    fn valid(&self, platform: StreamPlatform) -> bool {
        let twitch = platform == StreamPlatform::Twitch;
        let fits = |text: &str, longest: usize| {
            !text.trim().is_empty() && (!twitch || text.chars().count() <= longest)
        };
        let all_fit = |options: &[String]| options.iter().all(|option| fits(option, 25));
        let named = |name: &str| {
            (1..=25).contains(&name.len())
                && name
                    .bytes()
                    .all(|letter| letter.is_ascii_alphanumeric() || b"_-".contains(&letter))
        };
        match self {
            Self::CreatePoll {
                title,
                options,
                duration,
            } => {
                fits(title, 60)
                    && all_fit(options)
                    && if twitch {
                        (2..=5).contains(&options.len()) && (15..=1800).contains(duration)
                    } else {
                        (2..=6).contains(&options.len())
                            && [30, 120, 180, 240, 300].contains(duration)
                    }
            }
            Self::CreatePrediction {
                title,
                options,
                duration,
            } => {
                fits(title, 45)
                    && all_fit(options)
                    && if twitch {
                        (2..=10).contains(&options.len()) && (1..=1800).contains(duration)
                    } else {
                        options.len() == 2 && [60, 300, 600, 1800].contains(duration)
                    }
            }
            Self::Raid { channel } => named(channel),
            Self::RunCommercial { duration } => twitch && [30, 60, 90, 120, 180].contains(duration),
            Self::SendAnnouncement { message, color } => {
                twitch
                    && fits(message, 500)
                    && ["primary", "blue", "green", "orange", "purple"].contains(&color.as_str())
            }
            Self::SetSlowMode { duration } => duration
                .is_none_or(|duration| (3..=if twitch { 120 } else { 300 }).contains(&duration)),
            Self::SetFollowersOnly { duration } => duration.is_none_or(|duration| {
                duration.is_multiple_of(60) && (60..=7_776_000).contains(&duration)
            }),
            Self::SetSubscribersOnly { .. } | Self::SetEmotesOnly { .. } => true,
            Self::SetShowViewCount { .. } => !twitch,
            Self::Ban { user, reason } => {
                named(user)
                    && reason
                        .as_ref()
                        .is_none_or(|reason| reason.chars().count() <= 500)
            }
            Self::Timeout { user, duration } => {
                named(user)
                    && if twitch {
                        (1..=1_209_600).contains(duration)
                    } else {
                        duration.is_multiple_of(60) && (60..=604_800).contains(duration)
                    }
            }
            Self::Unban { user }
            | Self::Mod { user }
            | Self::Unmod { user }
            | Self::Vip { user }
            | Self::Unvip { user } => named(user),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RgbColor {
    pub red: u8,
    pub green: u8,
    pub blue: u8,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Tally {
    pub message: String,
    pub background: RgbColor,
    pub foreground: RgbColor,
}

fn has_uuid_id(object: &Value) -> bool {
    object
        .get("id")
        .and_then(Value::as_str)
        .is_some_and(|id| Uuid::parse_str(id).is_ok())
}

impl Control {
    pub(crate) fn name(&self) -> &'static str {
        match self {
            Self::SetRecord { .. } => "setRecord",
            Self::SetLive { .. } => "setLive",
            Self::SetMute { .. } => "setMute",
            Self::SetStealthMode { .. } => "setStealthMode",
            Self::SetTorch { .. } => "setTorch",
            Self::SetZoom { .. } => "setZoom",
            Self::SetZoomPreset { .. } => "setZoomPreset",
            Self::SetStream { .. } => "setStream",
            Self::SetScene { .. } => "setScene",
            Self::SetBitratePreset { .. } => "setBitratePreset",
            Self::SetMic { .. } => "setMic",
            Self::SetSrtConnectionPriority { .. } => "setSrtConnectionPriority",
            Self::SetSrtConnectionPrioritiesEnabled { .. } => "setSrtConnectionPrioritiesEnabled",
            Self::ReloadBrowserWidgets {} => "reloadBrowserWidgets",
            Self::InstantReplay {} => "instantReplay",
            Self::SetAutoSceneSwitcher { .. } => "setAutoSceneSwitcher",
            Self::SetPreviewStream { .. } => "setPreviewStream",
            Self::SetFilter { .. } => "setFilter",
            Self::TriggerReaction { .. } => "triggerReaction",
            Self::StartMacro { .. } => "startMacro",
            Self::StopMacro { .. } => "stopMacro",
            Self::SetGimbalTracking { .. } => "setGimbalTracking",
            Self::SendMessage { .. } => "sendMessage",
            Self::GetScenes {} => "getScenes",
            Self::GetWidgets { .. } => "getWidgets",
            Self::GetStream { .. } => "getStream",
            Self::GetVideoSources {} => "getVideoSources",
            Self::GetAlertsMediaGallery {} => "getAlertsMediaGallery",
            Self::GetEditorOptions {} => "getEditorOptions",
            Self::CreateScene { .. } => "createScene",
            Self::UpdateScene { .. } => "updateScene",
            Self::PatchScene { .. } => "patchScene",
            Self::DeleteScene { .. } => "deleteScene",
            Self::CreateStream { .. } => "createStream",
            Self::UpdateStream { .. } => "updateStream",
            Self::PatchStream { .. } => "patchStream",
            Self::DeleteStream { .. } => "deleteStream",
            Self::GetChat { .. } => "getChat",
            Self::UpdateChat { .. } => "updateChat",
            Self::PatchChat { .. } => "patchChat",
            Self::GetAudio {} => "getAudio",
            Self::UpdateAudio { .. } => "updateAudio",
            Self::PatchAudio { .. } => "patchAudio",
            Self::GetDisplay {} => "getDisplay",
            Self::UpdateDisplay { .. } => "updateDisplay",
            Self::PatchDisplay { .. } => "patchDisplay",
            Self::GetCamera {} => "getCamera",
            Self::UpdateCamera { .. } => "updateCamera",
            Self::PatchCamera { .. } => "patchCamera",
            Self::GetLocation { .. } => "getLocation",
            Self::UpdateLocation { .. } => "updateLocation",
            Self::PatchLocation { .. } => "patchLocation",
            Self::ResetLocationData { .. } => "resetLocationData",
            Self::GetIngests { .. } => "getIngests",
            Self::UpdateIngests { .. } => "updateIngests",
            Self::PatchIngests { .. } => "patchIngests",
            Self::GetMacros {} => "getMacros",
            Self::CreateMacro { .. } => "createMacro",
            Self::UpdateMacro { .. } => "updateMacro",
            Self::PatchMacro { .. } => "patchMacro",
            Self::DeleteMacro { .. } => "deleteMacro",
            Self::SetMacrosOrder { .. } => "setMacrosOrder",
            Self::CreateWidget { .. } => "createWidget",
            Self::UpdateWidget { .. } => "updateWidget",
            Self::PatchWidget { .. } => "patchWidget",
            Self::DeleteWidget { .. } => "deleteWidget",
            Self::SetScoreboardPlayers { .. } => "setScoreboardPlayers",
            Self::GetVideoSourceSnapshot { .. } => "getVideoSourceSnapshot",
            Self::SetMoblinCloudAlertsWidget { .. } => "setMoblinCloudAlertsWidget",
            Self::SetMoblinCloudWheelOfLuckWidget { .. } => "setMoblinCloudWheelOfLuckWidget",
            Self::SetTipsAlertsWidget { .. } => "setTipsAlertsWidget",
            Self::SetTipsWheelOfLuckWidget { .. } => "setTipsWheelOfLuckWidget",
            Self::SetTipsMediaShareWidget { .. } => "setTipsMediaShareWidget",
            Self::SkipMediaShare {} => "skipMediaShare",
            Self::ShowTally(_) => "showTally",
            Self::HideTally {} => "hideTally",
            Self::PlatformAction { .. } => "platformAction",
        }
    }

    pub fn valid(&self) -> bool {
        match self {
            Self::SendMessage { text, .. } => {
                !text.trim().is_empty() && text.chars().count() <= 300
            }
            Self::ShowTally(tally) => tally.message.chars().count() <= 30,
            Self::SetTorch {
                level: Some(level), ..
            } => (0.01..=1.0).contains(level),
            Self::CreateScene { scene: object }
            | Self::UpdateScene { scene: object }
            | Self::CreateStream { stream: object, .. }
            | Self::UpdateStream { stream: object, .. }
            | Self::CreateWidget { widget: object, .. }
            | Self::UpdateWidget { widget: object, .. }
            | Self::CreateMacro { item: object }
            | Self::UpdateMacro { item: object } => has_uuid_id(object),
            Self::SetScoreboardPlayers { players: items } => items
                .as_array()
                .is_some_and(|items| items.iter().all(has_uuid_id)),
            Self::PlatformAction { platform, action } => action.valid(*platform),
            _ => true,
        }
    }

    pub(crate) fn answers(&self) -> Option<&'static str> {
        match self {
            Self::GetScenes {} => Some("scenes"),
            Self::GetWidgets { .. } => Some("widgets"),
            Self::GetStream { .. } => Some("stream"),
            Self::GetChat { .. } => Some("chat"),
            Self::GetAudio {} => Some("audio"),
            Self::GetDisplay {} => Some("display"),
            Self::GetCamera {} => Some("camera"),
            Self::GetLocation { .. } => Some("location"),
            Self::GetIngests { .. } => Some("ingests"),
            Self::GetMacros {} => Some("macros"),
            Self::GetVideoSources {} => Some("videoSources"),
            Self::GetAlertsMediaGallery {} => Some("gallery"),
            Self::GetEditorOptions {} => Some("options"),
            Self::GetVideoSourceSnapshot { .. } => Some("image"),
            Self::PlatformAction { .. } => Some("result"),
            _ => None,
        }
    }

    pub(crate) fn secrets_mut(&mut self) -> Option<&mut bool> {
        match self {
            Self::GetStream { secrets, .. }
            | Self::CreateStream { secrets, .. }
            | Self::UpdateStream { secrets, .. }
            | Self::PatchStream { secrets, .. }
            | Self::GetChat { secrets }
            | Self::UpdateChat { secrets, .. }
            | Self::PatchChat { secrets, .. }
            | Self::GetLocation { secrets }
            | Self::UpdateLocation { secrets, .. }
            | Self::PatchLocation { secrets, .. }
            | Self::GetIngests { secrets }
            | Self::UpdateIngests { secrets, .. }
            | Self::PatchIngests { secrets, .. }
            | Self::GetWidgets { secrets }
            | Self::CreateWidget { secrets, .. }
            | Self::UpdateWidget { secrets, .. }
            | Self::PatchWidget { secrets, .. } => Some(secrets),
            _ => None,
        }
    }

    pub(crate) fn reads_only(&self) -> bool {
        matches!(
            self,
            Self::GetScenes {}
                | Self::GetWidgets { .. }
                | Self::GetStream { .. }
                | Self::GetChat { .. }
                | Self::GetAudio {}
                | Self::GetDisplay {}
                | Self::GetCamera {}
                | Self::GetLocation { .. }
                | Self::GetIngests { .. }
                | Self::GetMacros {}
                | Self::GetVideoSources {}
                | Self::GetAlertsMediaGallery {}
                | Self::GetEditorOptions {}
        )
    }

    pub(crate) fn edits(&self) -> Option<&'static str> {
        Some(match self {
            Self::GetStream { .. }
            | Self::CreateStream { .. }
            | Self::UpdateStream { .. }
            | Self::PatchStream { .. }
            | Self::DeleteStream { .. } => "streams",
            Self::GetChat { .. } | Self::UpdateChat { .. } | Self::PatchChat { .. } => {
                "chat settings"
            }
            Self::GetAudio {} | Self::UpdateAudio { .. } | Self::PatchAudio { .. } => {
                "audio settings"
            }
            Self::GetDisplay {} | Self::UpdateDisplay { .. } | Self::PatchDisplay { .. } => {
                "display settings"
            }
            Self::GetCamera {} | Self::UpdateCamera { .. } | Self::PatchCamera { .. } => {
                "camera settings"
            }
            Self::GetLocation { .. }
            | Self::UpdateLocation { .. }
            | Self::PatchLocation { .. }
            | Self::ResetLocationData { .. } => "location settings",
            Self::GetIngests { .. } | Self::UpdateIngests { .. } | Self::PatchIngests { .. } => {
                "ingests"
            }
            Self::GetMacros {}
            | Self::CreateMacro { .. }
            | Self::UpdateMacro { .. }
            | Self::PatchMacro { .. }
            | Self::DeleteMacro { .. }
            | Self::SetMacrosOrder { .. } => "macros",
            Self::GetScenes {}
            | Self::GetWidgets { .. }
            | Self::GetVideoSources {}
            | Self::GetAlertsMediaGallery {}
            | Self::GetEditorOptions {}
            | Self::CreateScene { .. }
            | Self::UpdateScene { .. }
            | Self::PatchScene { .. }
            | Self::DeleteScene { .. }
            | Self::CreateWidget { .. }
            | Self::UpdateWidget { .. }
            | Self::PatchWidget { .. }
            | Self::DeleteWidget { .. }
            | Self::SetScoreboardPlayers { .. }
            | Self::GetVideoSourceSnapshot { .. } => "scenes",
            _ => return None,
        })
    }

    fn wait(&self, answer: Duration) -> Duration {
        match self {
            Self::GetVideoSourceSnapshot { .. } => Duration::from_secs(60),
            Self::PlatformAction { .. } => Duration::from_secs(15),
            _ => answer,
        }
    }

    fn changes_settings(&self) -> bool {
        matches!(
            self,
            Self::SetStream { .. }
                | Self::SetSrtConnectionPriority { .. }
                | Self::SetSrtConnectionPrioritiesEnabled { .. }
                | Self::CreateScene { .. }
                | Self::UpdateScene { .. }
                | Self::PatchScene { .. }
                | Self::DeleteScene { .. }
                | Self::CreateStream { .. }
                | Self::UpdateStream { .. }
                | Self::PatchStream { .. }
                | Self::DeleteStream { .. }
                | Self::UpdateIngests { .. }
                | Self::PatchIngests { .. }
                | Self::SetMoblinCloudAlertsWidget { .. }
                | Self::SetMoblinCloudWheelOfLuckWidget { .. }
                | Self::SetTipsAlertsWidget { .. }
                | Self::SetTipsWheelOfLuckWidget { .. }
                | Self::SetTipsMediaShareWidget { .. }
        )
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BondingSample {
    name: String,
    bytes_per_second: u64,
    rtt: Option<i64>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sample {
    at: u64,
    bitrate: Option<i64>,
    total_bytes: Option<i64>,
    bonding: Vec<BondingSample>,
}

impl Sample {
    fn of(top_right: &Value) -> Self {
        Self {
            at: SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|since| since.as_millis() as u64)
                .unwrap_or(0),
            bitrate: top_right["bitrateInfo"]["bitsPerSecond"].as_i64(),
            total_bytes: top_right["bitrateInfo"]["totalBytes"].as_i64(),
            bonding: top_right["bondingInfo"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|connection| {
                    Some(BondingSample {
                        name: connection["name"].as_str()?.to_string(),
                        bytes_per_second: connection["bytesPerSecond"].as_u64()?,
                        rtt: connection["rtt"].as_i64(),
                    })
                })
                .collect(),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(untagged)]
pub enum Update {
    #[serde(rename_all = "camelCase")]
    Status {
        general: Option<Value>,
        top_left: Option<Value>,
        top_right: Option<Value>,
        sample: Option<Sample>,
        traffic: Totals,
    },
    State {
        data: Value,
    },
    Settings {
        data: Value,
    },
    Connection {
        connected: bool,
    },
}

impl Update {
    pub fn name(&self) -> &'static str {
        match self {
            Self::Status { .. } => "status",
            Self::State { .. } => "state",
            Self::Settings { .. } => "settings",
            Self::Connection { .. } => "connection",
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub connected: bool,
    pub status: Value,
    pub state: Value,
    pub settings: Option<Value>,
    pub traffic: Option<Totals>,
}

struct Monitor {
    poll: AbortHandle,
    watchers: HashMap<Option<String>, usize>,
    status: Value,
    state: Value,
    settings: Option<Value>,
    events: broadcast::Sender<Arc<Update>>,
}

fn merge_filters(filters: Option<&Value>, changes: &Value) -> Value {
    let mut merged = filters
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    for [filter, on] in changes
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default()
        .as_chunks::<2>()
        .0
    {
        match merged
            .as_chunks_mut::<2>()
            .0
            .iter_mut()
            .find(|[existing, _]| existing == filter)
        {
            Some([_, existing]) => *existing = on.clone(),
            None => merged.extend([filter.clone(), on.clone()]),
        }
    }
    Value::Array(merged)
}

fn empty_status() -> Value {
    serde_json::json!({"general": {}, "topLeft": {}, "topRight": {}})
}

fn empty_state() -> Value {
    Value::Object(Map::new())
}

fn key(page_id: &str, device: &str) -> (String, String) {
    (page_id.to_string(), device.to_string())
}

impl Monitor {
    fn new(poll: AbortHandle) -> Self {
        Self {
            poll,
            watchers: HashMap::new(),
            status: empty_status(),
            state: empty_state(),
            settings: None,
            events: broadcast::channel(256).0,
        }
    }

    fn publish(&self, update: Update) {
        let _ = self.events.send(Arc::new(update));
    }

    fn disconnected(&mut self) {
        self.status = empty_status();
        self.state = empty_state();
        self.publish(Update::Connection { connected: false });
    }

    fn merge_status(
        &mut self,
        general: Option<Value>,
        top_left: Option<Value>,
        top_right: Option<Value>,
        sampled: bool,
        traffic: Totals,
    ) {
        for (name, part) in [
            ("general", &general),
            ("topLeft", &top_left),
            ("topRight", &top_right),
        ] {
            if let Some(part) = part.as_ref().filter(|part| part.is_object()) {
                self.status[name] = part.clone();
            }
        }
        let sample = top_right
            .as_ref()
            .filter(|part| sampled && part.is_object())
            .map(Sample::of);
        self.publish(Update::Status {
            general,
            top_left,
            top_right,
            sample,
            traffic,
        });
    }

    fn snapshot(&self, traffic: Option<Totals>) -> Snapshot {
        Snapshot {
            connected: traffic.is_some(),
            status: self.status.clone(),
            state: self.state.clone(),
            settings: self.settings.clone(),
            traffic,
        }
    }
}

struct PreviewMonitor {
    watchers: usize,
    frame: Option<Arc<String>>,
    frames: broadcast::Sender<Arc<String>>,
}

pub struct PreviewWatch {
    pub frame: Option<Arc<String>>,
    pub frames: broadcast::Receiver<Arc<String>>,
    _guard: PreviewGuard,
}

struct PreviewGuard {
    sessions: Arc<Mutex<Sessions>>,
    page_id: String,
    device: String,
}

impl Drop for PreviewGuard {
    fn drop(&mut self) {
        let mut sessions = self.sessions.lock().unwrap();
        let key = key(&self.page_id, &self.device);
        let Some(preview) = sessions.previews.get_mut(&key) else {
            return;
        };
        preview.watchers = preview.watchers.saturating_sub(1);
        if preview.watchers > 0 {
            return;
        }
        sessions.previews.remove(&key);
        if let Some(session) = sessions.connected_mut(&self.page_id, &self.device)
            && session.preview_requested
        {
            session.preview_requested = false;
            session.send(Request::StopPreview {});
        }
    }
}

pub struct Watch {
    pub snapshot: Snapshot,
    pub events: broadcast::Receiver<Arc<Update>>,
    _guard: WatchGuard,
}

struct WatchGuard {
    sessions: Arc<Mutex<Sessions>>,
    changes: Arc<Changes>,
    page_id: String,
    device: String,
    watcher: Option<String>,
}

impl Drop for WatchGuard {
    fn drop(&mut self) {
        let mut sessions = self.sessions.lock().unwrap();
        let Some(monitor) = sessions.monitor_mut(&self.page_id, &self.device) else {
            return;
        };
        if let Some(count) = monitor.watchers.get_mut(&self.watcher) {
            *count -= 1;
            if *count == 0 {
                monitor.watchers.remove(&self.watcher);
                if self.watcher.is_some() {
                    self.changes.notify(&self.page_id, Change::Account);
                }
            }
        }
        if !monitor.watchers.is_empty() {
            return;
        }
        if let Some(monitor) = sessions.monitors.remove(&key(&self.page_id, &self.device)) {
            monitor.poll.abort();
        }
        if let Some(session) = sessions.connected_mut(&self.page_id, &self.device)
            && session.status_requested
        {
            session.status_requested = false;
            session.send(Request::StopStatus {});
        }
    }
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum TipKind {
    Message {
        amount: String,
        currency: String,
    },
    Effect {
        sound: String,
    },
    WheelOfLuck {
        count: u32,
    },
    MediaShare {
        source: MediaShareSource,
        duration: u32,
    },
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum MediaShareSource {
    #[serde(rename_all = "camelCase")]
    YouTube {
        video_id: String,
        start: u32,
    },
    TwitchClip {
        slug: String,
    },
}

#[derive(Debug, Clone, PartialEq)]
pub enum RequestError {
    Offline,
    Timeout,
    Failed(Option<String>),
}

struct Session {
    device: String,
    number: u64,
    sender: mpsc::UnboundedSender<MessageToStreamer>,
    next_request_id: u64,
    pending: HashMap<u64, oneshot::Sender<(Outcome, Option<Value>)>>,
    wheel: Option<Wheel>,
    media: MediaShareState,
    live: Option<u64>,
    reconnecting: bool,
    status_requested: bool,
    status_pushed: bool,
    preview_requested: bool,
    socket_traffic: Arc<SocketTraffic>,
    tally: Option<Tally>,
}

impl Session {
    fn send(&mut self, data: Request) -> u64 {
        self.next_request_id += 1;
        let request_id = self.next_request_id;
        let _ = self.sender.send(MessageToStreamer::Request {
            id: request_id,
            data,
        });
        request_id
    }

    fn start_status(&mut self) {
        if !self.status_requested {
            self.status_requested = true;
            self.send(Request::StartStatus {
                interval: 1,
                filter: StatusFilter { top_right: true },
            });
            if !self.status_pushed {
                self.send(Request::GetStatus {});
            }
        }
        self.send(Request::GetSettings {});
    }

    fn start_preview(&mut self) {
        if !self.preview_requested {
            self.preview_requested = true;
            self.send(Request::StartPreview {});
        }
    }
}

#[derive(Default)]
struct Sessions {
    next_number: u64,
    by_page: HashMap<String, Vec<Session>>,
    monitors: HashMap<(String, String), Monitor>,
    previews: HashMap<(String, String), PreviewMonitor>,
    media_paused: HashSet<String>,
    media_ended: Vec<(String, MediaShareEnded)>,
}

impl Sessions {
    fn get_mut(
        &mut self,
        page_id: &str,
        device: &str,
        number: Option<u64>,
    ) -> Option<&mut Session> {
        self.by_page.get_mut(page_id)?.iter_mut().find(|session| {
            session.device == device && number.is_none_or(|number| session.number == number)
        })
    }

    fn connected_mut(&mut self, page_id: &str, device: &str) -> Option<&mut Session> {
        self.get_mut(page_id, device, None)
            .filter(|session| !session.reconnecting)
    }

    fn monitor_mut(&mut self, page_id: &str, device: &str) -> Option<&mut Monitor> {
        self.monitors.get_mut(&key(page_id, device))
    }

    fn monitor_of(
        &mut self,
        page_id: &str,
        device: &str,
        number: u64,
    ) -> Option<(Totals, &mut Monitor)> {
        let traffic = self
            .get_mut(page_id, device, Some(number))?
            .socket_traffic
            .totals();
        Some((traffic, self.monitor_mut(page_id, device)?))
    }

    fn ended(&mut self, page_id: &str, session: &Session) {
        if !session.reconnecting
            && let Some(monitor) = self.monitor_mut(page_id, &session.device)
        {
            monitor.disconnected();
        }
    }

    fn wheel(&self, page_id: &str) -> Option<&Session> {
        let sessions = self.by_page.get(page_id)?;
        sessions
            .iter()
            .find(|session| session.wheel.is_some())
            .or(sessions.first())
    }

    fn media(&self, page_id: &str) -> Option<&Session> {
        self.by_page
            .get(page_id)?
            .iter()
            .find(|session| session.media != MediaShareState::Unavailable {})
    }
}

#[derive(Debug, PartialEq)]
pub struct Device {
    pub id: String,
    pub wheel: bool,
    pub media: bool,
    pub reconnecting: bool,
    pub tally: Option<Tally>,
}

pub struct Connection {
    page_id: String,
    device: String,
    number: u64,
    receiver: mpsc::UnboundedReceiver<MessageToStreamer>,
    replies: mpsc::WeakUnboundedSender<MessageToStreamer>,
}

pub struct Streamers {
    random: SystemRandom,
    sessions: Arc<Mutex<Sessions>>,
    linger: Duration,
    pub traffic: Traffic,
    pub changes: Arc<Changes>,
    pub media_changed: Notify,
}

pub struct Socket {
    inner: WebSocket,
    traffic: Arc<SocketTraffic>,
}

impl Socket {
    pub fn new(inner: WebSocket) -> Self {
        Self {
            inner,
            traffic: Arc::default(),
        }
    }

    pub fn traffic(&self) -> Arc<SocketTraffic> {
        self.traffic.clone()
    }
}

async fn send(
    socket: &mut (impl Sink<Message, Error = axum::Error> + Unpin),
    message: &MessageToStreamer,
    traffic: &Traffic,
    socket_traffic: &SocketTraffic,
) -> Result<()> {
    let value = serde_json::to_value(message)?;
    let text = value.to_string();
    traffic.sent(&traffic::kind(&value), text.len());
    socket_traffic.sent(text.len());
    socket.send(Message::Text(text.into())).await?;
    Ok(())
}

async fn poll_status(sessions: Arc<Mutex<Sessions>>, page_id: String, device: String) {
    loop {
        sleep(Duration::from_secs(5)).await;
        let mut sessions = sessions.lock().unwrap();
        if let Some(session) = sessions.connected_mut(&page_id, &device)
            && !session.status_pushed
        {
            session.send(Request::GetStatus {});
        }
    }
}

impl Streamers {
    pub fn new(linger: Duration) -> Self {
        Self {
            random: SystemRandom::new(),
            sessions: Arc::new(Mutex::new(Sessions::default())),
            linger,
            traffic: Traffic::default(),
            changes: Arc::default(),
            media_changed: Notify::new(),
        }
    }

    fn random_bytes<const N: usize>(&self) -> Option<[u8; N]> {
        let mut bytes = [0; N];
        self.random.fill(&mut bytes).ok()?;
        Some(bytes)
    }

    pub fn new_moblin_cloud_key(&self) -> String {
        Uuid::new_v4().to_string()
    }

    pub fn new_page_id(&self) -> Option<String> {
        Some(BASE64_URL_SAFE_NO_PAD.encode(self.random_bytes::<12>()?))
    }

    pub fn new_request_id(&self) -> Option<String> {
        Some(BASE64_URL_SAFE_NO_PAD.encode(self.random_bytes::<16>()?))
    }

    pub fn new_account_id(&self) -> Option<String> {
        Some(
            self.random_bytes::<16>()?
                .iter()
                .map(|byte| format!("{byte:02x}"))
                .collect(),
        )
    }

    pub async fn refuse(&self, mut socket: Socket) {
        let refused = MessageToStreamer::Identified {
            result: Outcome::Error { message: None },
        };
        if send(&mut socket.inner, &refused, &self.traffic, &socket.traffic)
            .await
            .is_ok()
        {
            let _ = socket.inner.send(Message::Close(None)).await;
        }
    }

    pub fn disconnect(&self, page_id: &str) {
        let mut sessions = self.sessions.lock().unwrap();
        for session in sessions.by_page.remove(page_id).into_iter().flatten() {
            sessions.ended(page_id, &session);
        }
    }

    pub fn is_connected(&self, page_id: &str) -> bool {
        self.sessions.lock().unwrap().by_page.contains_key(page_id)
    }

    pub fn connected_count(&self) -> usize {
        self.sessions
            .lock()
            .unwrap()
            .by_page
            .values()
            .flatten()
            .filter(|session| !session.reconnecting)
            .count()
    }

    pub fn newest_connected(&self, limit: usize) -> Vec<(String, String)> {
        let sessions = self.sessions.lock().unwrap();
        let mut connected: Vec<(u64, &String, &String)> = sessions
            .by_page
            .iter()
            .flat_map(|(page_id, sessions)| {
                sessions
                    .iter()
                    .filter(|session| !session.reconnecting)
                    .map(move |session| (session.number, page_id, &session.device))
            })
            .collect();
        connected.sort_by_key(|(number, _, _)| std::cmp::Reverse(*number));
        connected
            .into_iter()
            .take(limit)
            .map(|(_, page_id, device)| (page_id.clone(), device.clone()))
            .collect()
    }

    pub fn devices(&self, page_id: &str) -> Vec<Device> {
        let sessions = self.sessions.lock().unwrap();
        let wheel = sessions
            .wheel(page_id)
            .filter(|session| session.wheel.is_some())
            .map(|session| session.number);
        let media = sessions.media(page_id).map(|session| session.number);
        sessions
            .by_page
            .get(page_id)
            .into_iter()
            .flatten()
            .map(|session| Device {
                id: session.device.clone(),
                wheel: wheel == Some(session.number),
                media: media == Some(session.number),
                reconnecting: session.reconnecting,
                tally: session.tally.clone(),
            })
            .collect()
    }

    pub fn watchers(&self, page_id: &str) -> HashMap<String, Vec<String>> {
        let sessions = self.sessions.lock().unwrap();
        sessions
            .monitors
            .iter()
            .filter(|((monitored, _), _)| monitored == page_id)
            .map(|((_, device), monitor)| {
                (
                    device.clone(),
                    monitor.watchers.keys().flatten().cloned().collect(),
                )
            })
            .collect()
    }

    pub fn media_device(&self, page_id: &str) -> Option<String> {
        self.media(page_id).map(|(device, _)| device)
    }

    pub fn media(&self, page_id: &str) -> Option<(String, MediaShareState)> {
        let sessions = self.sessions.lock().unwrap();
        sessions
            .media(page_id)
            .map(|session| (session.device.clone(), session.media.clone()))
    }

    pub fn live(&self) -> HashMap<String, u64> {
        let sessions = self.sessions.lock().unwrap();
        sessions
            .by_page
            .iter()
            .filter_map(|(page, sessions)| {
                let since = sessions.iter().filter_map(|session| session.live).min()?;
                Some((page.clone(), since))
            })
            .collect()
    }

    pub fn media_ready(&self, page_id: &str) -> Option<String> {
        let sessions = self.sessions.lock().unwrap();
        if sessions.media_paused.contains(page_id) {
            return None;
        }
        sessions
            .media(page_id)
            .filter(|session| {
                !session.reconnecting && matches!(session.media, MediaShareState::Idle { .. })
            })
            .map(|session| session.device.clone())
    }

    pub fn take_media_ended(&self) -> Vec<(String, MediaShareEnded)> {
        std::mem::take(&mut self.sessions.lock().unwrap().media_ended)
    }

    pub fn media_paused(&self, page_id: &str) -> bool {
        self.sessions.lock().unwrap().media_paused.contains(page_id)
    }

    pub fn set_media_paused(&self, page_id: &str, on: bool) {
        let mut sessions = self.sessions.lock().unwrap();
        if on {
            sessions.media_paused.insert(page_id.to_string());
        } else {
            sessions.media_paused.remove(page_id);
        }
        drop(sessions);
        self.changes.notify(page_id, Change::Media);
        self.media_changed.notify_one();
    }

    pub fn wheel_device(&self, page_id: &str) -> Option<String> {
        let sessions = self.sessions.lock().unwrap();
        sessions
            .wheel(page_id)
            .map(|session| session.device.clone())
    }

    pub async fn identify(&self, socket: &mut Socket) -> Result<Option<String>> {
        let challenge = self.random_bytes::<64>().context("no randomness")?;
        let salt = self.random_bytes::<64>().context("no randomness")?;
        let hello = MessageToStreamer::Hello {
            api_version: "0.1".to_string(),
            authentication: Authentication {
                challenge: BASE64_STANDARD.encode(challenge),
                salt: BASE64_STANDARD.encode(salt),
            },
        };
        send(&mut socket.inner, &hello, &self.traffic, &socket.traffic).await?;
        let deadline = Instant::now() + Duration::from_secs(10);
        loop {
            let message = timeout_at(deadline, socket.inner.recv())
                .await
                .context("no identify")?
                .context("closed")??;
            if let Message::Text(text) = message
                && let Some(MessageToAssistant::Identify { streamer_id }) =
                    self.receive(text.as_str(), &socket.traffic)
            {
                return Ok(streamer_id.filter(|id| (1..=100).contains(&id.len())));
            }
        }
    }

    pub fn connect(
        &self,
        page_id: &str,
        device: &str,
        socket_traffic: Arc<SocketTraffic>,
    ) -> Option<Connection> {
        let mut sessions = self.sessions.lock().unwrap();
        let total: usize = sessions.by_page.values().map(Vec::len).sum();
        let others = sessions
            .by_page
            .get(page_id)
            .into_iter()
            .flatten()
            .filter(|session| session.device != device)
            .count();
        if others >= 5 || total >= 5000 {
            return None;
        }
        sessions.next_number += 1;
        let number = sessions.next_number;
        let (sender, receiver) = mpsc::unbounded_channel();
        let replies = sender.downgrade();
        let mut session = Session {
            device: device.to_string(),
            number,
            sender,
            next_request_id: 0,
            pending: HashMap::new(),
            wheel: None,
            media: MediaShareState::Unavailable {},
            live: None,
            reconnecting: false,
            status_requested: false,
            status_pushed: false,
            preview_requested: false,
            socket_traffic,
            tally: None,
        };
        let page_sessions = sessions.by_page.entry(page_id.to_string()).or_default();
        match page_sessions.iter_mut().find(|old| old.device == device) {
            Some(old) => {
                session.wheel = old.wheel.take();
                session.media = old.media.clone();
                session.live = old.live;
                session.tally = old.tally.take();
                if let Some(tally) = &session.tally {
                    session.send(Request::Control(Control::ShowTally(tally.clone())));
                }
                *old = session;
            }
            None => page_sessions.push(session),
        }
        Some(Connection {
            page_id: page_id.to_string(),
            device: device.to_string(),
            number,
            receiver,
            replies,
        })
    }

    pub async fn serve(
        &self,
        connection: Connection,
        socket: Socket,
        on_icon: impl Fn(&'static Icon),
        on_request: impl Fn(StreamerRequest) -> Result<Option<StreamerResponse>, String>,
    ) {
        let Connection {
            page_id,
            device,
            number,
            mut receiver,
            replies,
        } = connection;
        let socket_traffic = &*socket.traffic;
        let (mut sink, mut stream) = socket.inner.split();
        let identified = MessageToStreamer::Identified {
            result: Outcome::Ok {},
        };
        let mut stopped = false;
        if send(&mut sink, &identified, &self.traffic, socket_traffic)
            .await
            .is_ok()
        {
            info!("remote control streamer {page_id} device {device} connected");
            self.changes.notify(&page_id, Change::Page);
            self.resume_watching(&page_id, &device, number);
            let writer = async {
                while let Some(message) = receiver.recv().await {
                    let sent = send(&mut sink, &message, &self.traffic, socket_traffic);
                    if !matches!(timeout(Duration::from_secs(10), sent).await, Ok(Ok(()))) {
                        break;
                    }
                }
            };
            let reader = async {
                while let Ok(Some(Ok(message))) =
                    timeout(Duration::from_secs(60), stream.next()).await
                {
                    match message {
                        Message::Text(text) => {
                            if let Some(message) = self.receive(text.as_str(), socket_traffic)
                                && let Some(reply) = self.handle(
                                    (&page_id, &device, number),
                                    message,
                                    &on_icon,
                                    &on_request,
                                )
                                && let Some(replies) = replies.upgrade()
                            {
                                let _ = replies.send(reply);
                            }
                        }
                        Message::Close(frame) => {
                            return frame.is_some_and(|frame| frame.code == 1000);
                        }
                        _ => {}
                    }
                }
                false
            };
            tokio::select! {
                _ = writer => {}
                closed = reader => stopped = closed,
            }
        }
        drop(receiver);
        let _ = timeout(Duration::from_secs(1), sink.close()).await;
        drop(sink);
        drop(stream);
        if !stopped && self.left(&page_id, &device, number) {
            info!("remote control streamer {page_id} device {device} reconnecting");
            sleep(self.linger).await;
        }
        self.remove(&page_id, &device, number);
        info!("remote control streamer {page_id} device {device} disconnected");
    }

    fn receive(&self, text: &str, socket_traffic: &SocketTraffic) -> Option<MessageToAssistant> {
        socket_traffic.received(text.len());
        let value = serde_json::from_str::<Value>(text).ok();
        let kind = value
            .as_ref()
            .map_or_else(|| "invalid".to_string(), traffic::kind);
        self.traffic.received(&kind, text.len());
        serde_json::from_value(value?).ok()
    }

    fn handle(
        &self,
        (page_id, device, number): (&str, &str, u64),
        message: MessageToAssistant,
        on_icon: &impl Fn(&'static Icon),
        on_request: &impl Fn(StreamerRequest) -> Result<Option<StreamerResponse>, String>,
    ) -> Option<MessageToStreamer> {
        match message {
            MessageToAssistant::Ping {} => return Some(MessageToStreamer::Pong {}),
            MessageToAssistant::Response {
                id: request_id,
                result,
                data,
            } => {
                let mut sessions = self.sessions.lock().unwrap();
                if let Some((traffic, monitor)) = sessions.monitor_of(page_id, device, number) {
                    let answer = data.as_ref().unwrap_or(&Value::Null);
                    if let settings @ Value::Object(_) = &answer["getSettings"]["data"] {
                        monitor.settings = Some(settings.clone());
                        monitor.publish(Update::Settings {
                            data: settings.clone(),
                        });
                    }
                    if let status @ Value::Object(_) = &answer["getStatus"] {
                        monitor.merge_status(
                            status.get("general").cloned(),
                            status.get("topLeft").cloned(),
                            status.get("topRight").cloned(),
                            false,
                            traffic,
                        );
                    }
                }
                if let Some(session) = sessions.get_mut(page_id, device, Some(number))
                    && let Some(pending) = session.pending.remove(&request_id)
                {
                    let _ = pending.send((result, data));
                }
            }
            MessageToAssistant::Event {
                data:
                    Event::Status {
                        general,
                        top_left,
                        top_right,
                    },
            } => {
                let mut sessions = self.sessions.lock().unwrap();
                if (general.is_some() || top_left.is_some())
                    && let Some(session) = sessions.get_mut(page_id, device, Some(number))
                {
                    session.status_pushed = true;
                }
                if let Some((traffic, monitor)) = sessions.monitor_of(page_id, device, number) {
                    monitor.merge_status(general, top_left, top_right, true, traffic);
                }
            }
            MessageToAssistant::Event {
                data: Event::State { mut data },
            } => {
                let mut sessions = self.sessions.lock().unwrap();
                if let Some((_, monitor)) = sessions.monitor_of(page_id, device, number)
                    && let Some(changes) = data.as_object_mut()
                {
                    if let Some(state) = monitor.state.as_object_mut() {
                        if let Some(filters) = changes.get_mut("filters") {
                            *filters = merge_filters(state.get("filters"), filters);
                        }
                        for (key, value) in changes.iter() {
                            state.insert(key.clone(), value.clone());
                        }
                    }
                    monitor.publish(Update::State { data });
                }
            }
            MessageToAssistant::Preview { preview } => {
                let mut sessions = self.sessions.lock().unwrap();
                if preview.len() <= 2_000_000
                    && sessions.get_mut(page_id, device, Some(number)).is_some()
                    && let Some(watched) = sessions.previews.get_mut(&key(page_id, device))
                {
                    let frame = Arc::new(preview);
                    watched.frame = Some(frame.clone());
                    let _ = watched.frames.send(frame);
                }
            }
            MessageToAssistant::Event {
                data: Event::WheelOfLuck { wheel },
            } => {
                let mut sessions = self.sessions.lock().unwrap();
                if let Some(session) = sessions.get_mut(page_id, device, Some(number)) {
                    session.wheel = wheel.and_then(Wheel::normalize);
                    self.changes.notify(page_id, Change::Page);
                }
            }
            MessageToAssistant::Event {
                data: Event::MediaShare { state },
            } => {
                let mut sessions = self.sessions.lock().unwrap();
                let available = sessions.media(page_id).is_some();
                if let Some(session) = sessions.get_mut(page_id, device, Some(number)) {
                    let ended = state
                        .last_ended()
                        .filter(|ended| session.media.last_ended() != Some(ended))
                        .cloned();
                    session.media = state;
                    if let Some(ended) = ended {
                        sessions.media_ended.push((page_id.to_string(), ended));
                    }
                    if sessions.media(page_id).is_some() != available {
                        self.changes.notify(page_id, Change::Page);
                    }
                    self.changes.notify(page_id, Change::Media);
                    self.media_changed.notify_one();
                }
            }
            MessageToAssistant::Event {
                data: Event::Live { on },
            } => {
                let mut sessions = self.sessions.lock().unwrap();
                if let Some(session) = sessions.get_mut(page_id, device, Some(number)) {
                    session.live = if on {
                        session.live.or_else(|| Some(crate::deliveries::now()))
                    } else {
                        None
                    };
                }
            }
            MessageToAssistant::Event {
                data: Event::Icon { id },
            } => {
                if let Some(icon) = icons::of_moblin(&id) {
                    on_icon(icon);
                    self.changes.notify(page_id, Change::Page);
                }
            }
            MessageToAssistant::Request { id, data } => {
                let (result, data) = match serde_json::from_value(data) {
                    Ok(request) => match on_request(request) {
                        Ok(data) => (Outcome::Ok {}, data),
                        Err(message) => (
                            Outcome::Error { message: None },
                            Some(StreamerResponse::Error { message }),
                        ),
                    },
                    Err(_) => (Outcome::UnknownRequest {}, None),
                };
                return Some(MessageToStreamer::Response { id, result, data });
            }
            MessageToAssistant::Identify { .. } => {}
        }
        None
    }

    fn left(&self, page_id: &str, device: &str, number: u64) -> bool {
        let mut sessions = self.sessions.lock().unwrap();
        let Some(session) = sessions.get_mut(page_id, device, Some(number)) else {
            return false;
        };
        session.reconnecting = true;
        session.status_requested = false;
        session.preview_requested = false;
        session.pending.clear();
        if let Some(monitor) = sessions.monitor_mut(page_id, device) {
            monitor.disconnected();
        }
        self.changes.notify(page_id, Change::Page);
        true
    }

    fn resume_watching(&self, page_id: &str, device: &str, number: u64) {
        let mut sessions = self.sessions.lock().unwrap();
        let key = key(page_id, device);
        let previewed = sessions.previews.contains_key(&key);
        let monitored = sessions.monitors.contains_key(&key);
        if let Some(session) = sessions.get_mut(page_id, device, Some(number)) {
            if previewed {
                session.start_preview();
            }
            if monitored {
                session.start_status();
            }
        }
        if let Some(monitor) = sessions.monitors.get(&key) {
            monitor.publish(Update::Connection { connected: true });
        }
    }

    pub fn snapshot(&self, (page_id, device): (&str, &str)) -> Option<Snapshot> {
        let mut sessions = self.sessions.lock().unwrap();
        let traffic = sessions
            .connected_mut(page_id, device)
            .map(|session| session.socket_traffic.totals());
        Some(sessions.monitor_mut(page_id, device)?.snapshot(traffic))
    }

    pub fn watch(&self, (page_id, device): (&str, &str), watcher: Option<&str>) -> Watch {
        let mut sessions = self.sessions.lock().unwrap();
        let traffic = sessions.connected_mut(page_id, device).map(|session| {
            session.start_status();
            session.socket_traffic.totals()
        });
        let monitor = sessions
            .monitors
            .entry(key(page_id, device))
            .or_insert_with(|| {
                Monitor::new(
                    tokio::spawn(poll_status(
                        self.sessions.clone(),
                        page_id.to_string(),
                        device.to_string(),
                    ))
                    .abort_handle(),
                )
            });
        let watcher = watcher.map(str::to_string);
        let count = monitor.watchers.entry(watcher.clone()).or_default();
        *count += 1;
        if *count == 1 && watcher.is_some() {
            self.changes.notify(page_id, Change::Account);
        }
        Watch {
            snapshot: monitor.snapshot(traffic),
            events: monitor.events.subscribe(),
            _guard: WatchGuard {
                sessions: self.sessions.clone(),
                changes: self.changes.clone(),
                page_id: page_id.to_string(),
                device: device.to_string(),
                watcher,
            },
        }
    }

    pub fn watch_preview(&self, (page_id, device): (&str, &str)) -> PreviewWatch {
        let mut sessions = self.sessions.lock().unwrap();
        if let Some(session) = sessions.connected_mut(page_id, device) {
            session.start_preview();
        }
        let preview = sessions
            .previews
            .entry(key(page_id, device))
            .or_insert_with(|| PreviewMonitor {
                watchers: 0,
                frame: None,
                frames: broadcast::channel(4).0,
            });
        preview.watchers += 1;
        PreviewWatch {
            frame: preview.frame.clone(),
            frames: preview.frames.subscribe(),
            _guard: PreviewGuard {
                sessions: self.sessions.clone(),
                page_id: page_id.to_string(),
                device: device.to_string(),
            },
        }
    }

    pub async fn control(
        &self,
        (page_id, device): (&str, &str),
        control: Control,
        answer: Duration,
    ) -> Result<Option<Value>, RequestError> {
        let changes_settings = control.changes_settings();
        let wait = control.wait(answer);
        let tally = match &control {
            Control::ShowTally(tally) => Some(Some(tally.clone())),
            Control::HideTally {} => Some(None),
            _ => None,
        };
        let data = self
            .request((page_id, device), Request::Control(control), wait)
            .await?;
        let mut sessions = self.sessions.lock().unwrap();
        if let Some(tally) = tally
            && let Some(session) = sessions.get_mut(page_id, device, None)
        {
            session.tally = tally;
            self.changes.notify(page_id, Change::Account);
        }
        if changes_settings
            && sessions.monitor_mut(page_id, device).is_some()
            && let Some(session) = sessions.connected_mut(page_id, device)
        {
            session.send(Request::GetSettings {});
        }
        Ok(data)
    }

    fn remove(&self, page_id: &str, device: &str, number: u64) {
        let mut sessions = self.sessions.lock().unwrap();
        let Some(page_sessions) = sessions.by_page.get_mut(page_id) else {
            return;
        };
        let Some(index) = page_sessions
            .iter()
            .position(|session| session.device == device && session.number == number)
        else {
            return;
        };
        let session = page_sessions.remove(index);
        if page_sessions.is_empty() {
            sessions.by_page.remove(page_id);
        }
        sessions.ended(page_id, &session);
    }

    pub fn wheel(&self, page_id: &str) -> Option<Wheel> {
        self.sessions
            .lock()
            .unwrap()
            .wheel(page_id)
            .and_then(|session| session.wheel.clone())
    }

    pub async fn tip(
        &self,
        (page_id, device): (&str, &str),
        name: String,
        message: String,
        kind: TipKind,
        request_id: String,
    ) -> Result<(), RequestError> {
        self.request(
            (page_id, device),
            Request::Tip {
                name,
                message,
                kind,
                request_id,
            },
            Duration::from_secs(10),
        )
        .await?;
        Ok(())
    }

    async fn request(
        &self,
        (page_id, device): (&str, &str),
        data: Request,
        wait: Duration,
    ) -> Result<Option<Value>, RequestError> {
        let (number, request_id, receiver) = {
            let mut sessions = self.sessions.lock().unwrap();
            let session = sessions
                .connected_mut(page_id, device)
                .ok_or(RequestError::Offline)?;
            if session.sender.is_closed() {
                return Err(RequestError::Offline);
            }
            let (sender, receiver) = oneshot::channel();
            let request_id = session.send(data);
            session.pending.insert(request_id, sender);
            (session.number, request_id, receiver)
        };
        let (result, data) = match timeout(wait, receiver).await {
            Ok(Ok(response)) => response,
            Ok(Err(_)) => return Err(RequestError::Offline),
            Err(_) => {
                let mut sessions = self.sessions.lock().unwrap();
                if let Some(session) = sessions.get_mut(page_id, device, Some(number)) {
                    session.pending.remove(&request_id);
                }
                return Err(RequestError::Timeout);
            }
        };
        match result {
            Outcome::Ok {} => Ok(data),
            Outcome::Error { message } => Err(RequestError::Failed(message)),
            _ => Err(RequestError::Failed(None)),
        }
    }
}

#[cfg(test)]
#[path = "tests/remote_control.rs"]
mod tests;
