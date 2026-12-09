use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use anyhow::Result;
use axum::Json;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use log::info;
use serde::{Deserialize, Serialize};

use crate::accounts::{Access, Account, AccountError, Assistant, Platform};
use crate::remote_control::Tally;

use super::*;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct AccountResponse {
    pub(super) name: String,
    pub(super) handle: Option<String>,
    pub(super) avatar: Option<String>,
    pub(super) twitch: Option<PublicIdentity>,
    pub(super) kick: Option<PublicIdentity>,
    #[serde(rename = "key")]
    pub(super) moblin_cloud_key: Option<String>,
    pub(super) devices: Vec<DeviceResponse>,
    pub(super) settings: SettingsResponse,
    pub(super) admin: bool,
    pub(super) premium: bool,
    pub(super) preview: bool,
    pub(super) go_live: bool,
    pub(super) edit_settings: bool,
    pub(super) remote_control: Access,
    pub(super) secrets: bool,
    pub(super) assisting: Vec<AssistingResponse>,
    pub(super) twitch_assistants: Vec<Assistant>,
    pub(super) kick_assistants: Vec<Assistant>,
}

#[derive(Serialize)]
pub(super) struct PublicIdentity {
    login: String,
    name: String,
    avatar: Option<String>,
}

pub(super) fn public_identity(account: &Account, platform: Platform) -> Option<PublicIdentity> {
    account.identity(platform).map(|identity| PublicIdentity {
        login: identity.login.clone(),
        name: identity.name.clone(),
        avatar: identity.avatar.clone(),
    })
}

#[derive(Serialize)]
pub(super) struct AssistingResponse {
    id: String,
    platform: Platform,
    name: String,
    login: String,
    avatar: Option<String>,
    twitch: Option<PublicIdentity>,
    kick: Option<PublicIdentity>,
}

pub(super) fn user_ids(account: &Account) -> [Option<&str>; 2] {
    [account.twitch_id(), account.kick_id()]
}

pub(super) fn assisting(api: &Api, account: &Account) -> Vec<AssistingResponse> {
    let mut assisting: Vec<AssistingResponse> = Vec::new();
    for (platform, streamer) in api.accounts.assisted_by(user_ids(account)) {
        if assisting.iter().any(|known| known.id == streamer.page_id) {
            continue;
        }
        let Some(channel) = streamer.identity(platform) else {
            continue;
        };
        assisting.push(AssistingResponse {
            id: streamer.page_id.clone(),
            platform,
            name: channel.name.clone(),
            login: channel.login.clone(),
            avatar: channel.avatar.clone(),
            twitch: public_identity(&streamer, Platform::Twitch),
            kick: public_identity(&streamer, Platform::Kick),
        });
    }
    assisting
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct DeviceResponse {
    pub(super) id: String,
    pub(super) name: String,
    pub(super) connected: bool,
    reconnecting: bool,
    wheel: bool,
    media: bool,
    last_seen: Option<u64>,
    watchers: Vec<WatcherResponse>,
    tally: Option<Tally>,
}

#[derive(Serialize)]
pub(super) struct WatcherResponse {
    name: String,
    avatar: Option<String>,
}

fn watchers(api: &Api, page_id: &str) -> HashMap<String, Vec<WatcherResponse>> {
    let watching = api.remote_control.watchers(page_id);
    let ids: Vec<&str> = watching
        .values()
        .flatten()
        .map(String::as_str)
        .collect::<HashSet<_>>()
        .into_iter()
        .collect();
    let accounts = if ids.is_empty() {
        HashMap::new()
    } else {
        api.accounts.get_many(&ids)
    };
    watching
        .into_iter()
        .map(|(device, ids)| {
            let mut watchers: Vec<WatcherResponse> = ids
                .iter()
                .filter_map(|id| accounts.get(id))
                .filter(|account| account.page_id != page_id)
                .map(|account| WatcherResponse {
                    name: account.name().to_string(),
                    avatar: account.avatar().map(str::to_string),
                })
                .collect();
            watchers.sort_by_key(|watcher| watcher.name.to_lowercase());
            (device, watchers)
        })
        .collect()
}

pub(super) fn devices(api: &Api, page_id: &str, with_watchers: bool) -> Vec<DeviceResponse> {
    let known = api.accounts.known_devices(page_id);
    let connected = api.remote_control.devices(page_id);
    let mut watching = if with_watchers {
        watchers(api, page_id)
    } else {
        HashMap::new()
    };
    let mut devices: Vec<DeviceResponse> = connected
        .iter()
        .map(|device| DeviceResponse {
            id: device.id.clone(),
            name: known
                .iter()
                .find(|known| known.id == device.id)
                .map(|known| known.name.clone())
                .unwrap_or_else(|| "Moblin".to_string()),
            connected: !device.reconnecting,
            reconnecting: device.reconnecting,
            wheel: device.wheel,
            media: device.media,
            last_seen: None,
            watchers: watching.remove(&device.id).unwrap_or_default(),
            tally: device.tally.clone(),
        })
        .collect();
    devices.extend(
        known
            .into_iter()
            .filter(|known| !connected.iter().any(|device| device.id == known.id))
            .map(|known| DeviceResponse {
                watchers: watching.remove(&known.id).unwrap_or_default(),
                id: known.id,
                name: known.name,
                connected: false,
                reconnecting: false,
                wheel: false,
                media: false,
                last_seen: Some(known.last_seen),
                tally: None,
            }),
    );
    devices
}

pub(super) fn account_response(api: &Api, account: Account) -> Json<AccountResponse> {
    let look = api.pages.look(&account.page_id);
    let (twitch_assistants, kick_assistants) = api.accounts.assistants_of(user_ids(&account));
    Json(AccountResponse {
        name: account.name().to_string(),
        handle: account.handle.clone(),
        avatar: account.avatar().map(str::to_string),
        twitch: public_identity(&account, Platform::Twitch),
        kick: public_identity(&account, Platform::Kick),
        moblin_cloud_key: Some(account.moblin_cloud_key.clone()),
        devices: devices(api, &account.page_id, true),
        settings: settings_response(api, &account, look).0,
        admin: is_admin(api, &account),
        premium: account.premium,
        preview: true,
        go_live: true,
        edit_settings: true,
        remote_control: Access::Control,
        secrets: true,
        twitch_assistants,
        kick_assistants,
        assisting: assisting(api, &account),
    })
}

pub(super) fn account_error(error: AccountError) -> (StatusCode, String) {
    match error {
        AccountError::Unknown => not_signed_in(),
        AccountError::Full => (
            StatusCode::SERVICE_UNAVAILABLE,
            "too many accounts".to_string(),
        ),
        AccountError::UnknownAssistant => (StatusCode::NOT_FOUND, "no such assistant".to_string()),
        AccountError::UnknownDevice => (StatusCode::NOT_FOUND, "no such device".to_string()),
        AccountError::TooManyAssistants => {
            (StatusCode::CONFLICT, "at most 50 assistants".to_string())
        }
        AccountError::IdentityTaken(platform) => (
            StatusCode::CONFLICT,
            format!(
                "This {} account already has its own page. Delete it first.",
                platform.title()
            ),
        ),
        AccountError::UnknownIdentity => {
            (StatusCode::NOT_FOUND, "no such linked account".to_string())
        }
        AccountError::LastIdentity => (
            StatusCode::CONFLICT,
            "You can't unlink the only way to sign in. Link another platform first.".to_string(),
        ),
        AccountError::HandleTaken => (
            StatusCode::CONFLICT,
            "This name is taken. Pick another one.".to_string(),
        ),
        AccountError::NotSaved => (
            StatusCode::INTERNAL_SERVER_ERROR,
            "the account could not be saved".to_string(),
        ),
    }
}

pub(super) async fn handle_account(
    State(api): State<Arc<Api>>,
    headers: HeaderMap,
) -> Result<Json<AccountResponse>, (StatusCode, String)> {
    let SignedIn { account, .. } = signed_in(&api, &headers)?;
    Ok(account_response(&api, account))
}

pub(super) async fn handle_account_key(
    State(api): State<Arc<Api>>,
    headers: HeaderMap,
) -> Result<Json<AccountResponse>, (StatusCode, String)> {
    let id = signed_in(&api, &headers)?.account.id;
    let moblin_cloud_key = api.remote_control.new_moblin_cloud_key();
    let account = api
        .accounts
        .replace_moblin_cloud_key(&id, moblin_cloud_key)
        .map_err(account_error)?;
    api.remote_control.disconnect(&account.page_id);
    info!("{id} got a new Moblin Cloud key");
    Ok(account_response(&api, account))
}

#[derive(Deserialize)]
pub(super) struct DeviceNameRequest {
    name: String,
}

pub(super) async fn handle_account_device_name(
    State(api): State<Arc<Api>>,
    headers: HeaderMap,
    Path(device): Path<String>,
    Json(request): Json<DeviceNameRequest>,
) -> Result<Json<AccountResponse>, (StatusCode, String)> {
    let SignedIn { account, .. } = signed_in(&api, &headers)?;
    let name = request.name.trim();
    if name.is_empty() || name.chars().count() > 30 {
        return Err((
            StatusCode::BAD_REQUEST,
            "the name must be 1 to 30 characters".to_string(),
        ));
    }
    api.accounts
        .rename_device(&account.page_id, &device, name)
        .map_err(account_error)?;
    info!("{} renamed Moblin device {device}", account.id);
    api.remote_control
        .changes
        .notify(&account.page_id, Change::Account);
    Ok(account_response(&api, account))
}

pub(super) async fn handle_account_device_remove(
    State(api): State<Arc<Api>>,
    headers: HeaderMap,
    Path(device): Path<String>,
) -> Result<Json<AccountResponse>, (StatusCode, String)> {
    let SignedIn { account, .. } = signed_in(&api, &headers)?;
    if api
        .remote_control
        .devices(&account.page_id)
        .iter()
        .any(|connected| connected.id == device)
    {
        return Err((
            StatusCode::CONFLICT,
            "Turn off Moblin Cloud on the device first.".to_string(),
        ));
    }
    api.accounts
        .remove_device(&account.page_id, &device)
        .map_err(account_error)?;
    api.deliveries.notify();
    info!("{} removed Moblin device {device}", account.id);
    api.remote_control
        .changes
        .notify(&account.page_id, Change::Account);
    Ok(account_response(&api, account))
}

const RESERVED_HANDLES: &[&str] = &[
    "404",
    "about",
    "account",
    "accounts",
    "admin",
    "administrator",
    "afreecatv",
    "amazon",
    "api",
    "app",
    "apple",
    "applepay",
    "assets",
    "assistants",
    "auth",
    "belabox",
    "bilibili",
    "billing",
    "blog",
    "bluesky",
    "cards",
    "cashapp",
    "chat",
    "checkout",
    "chzzk",
    "cloud",
    "config",
    "connect",
    "contact",
    "dashboard",
    "device",
    "devices",
    "discord",
    "discover",
    "dlive",
    "docs",
    "donate",
    "douyin",
    "download",
    "effects",
    "embed",
    "explore",
    "facebook",
    "faq",
    "favicon",
    "feedback",
    "github",
    "google",
    "googlepay",
    "help",
    "home",
    "icons",
    "index",
    "instagram",
    "invite",
    "ios",
    "irlpro",
    "kick",
    "klarna",
    "kofi",
    "larix",
    "legal",
    "link",
    "linkedin",
    "live",
    "login",
    "logos",
    "map",
    "mastercard",
    "mastodon",
    "media",
    "meta",
    "microsoft",
    "moblin",
    "moblin_cloud",
    "moblincloud",
    "mod",
    "moderator",
    "monitor",
    "naver",
    "netflix",
    "new",
    "news",
    "niconico",
    "nintendo",
    "null",
    "obs",
    "obsstudio",
    "official",
    "onlyfans",
    "overlay",
    "overview",
    "page",
    "pages",
    "password",
    "patreon",
    "pay",
    "payment",
    "payments",
    "paypal",
    "pinterest",
    "places",
    "playstation",
    "premium",
    "pricing",
    "privacy",
    "profile",
    "reddit",
    "refund",
    "register",
    "remote",
    "restream",
    "robots",
    "root",
    "rumble",
    "scenes",
    "search",
    "security",
    "settings",
    "shop",
    "signin",
    "signup",
    "sitemap",
    "snapchat",
    "soop",
    "spin",
    "spotify",
    "staff",
    "static",
    "status",
    "steam",
    "store",
    "stream",
    "streamelements",
    "streamer",
    "streamers",
    "streamlabs",
    "streams",
    "stripe",
    "support",
    "swish",
    "system",
    "telegram",
    "terms",
    "threads",
    "tiktok",
    "tip",
    "tips",
    "travels",
    "trovo",
    "twitch",
    "twitter",
    "undefined",
    "user",
    "users",
    "venmo",
    "verify",
    "versions",
    "videos",
    "vimeo",
    "visa",
    "wechat",
    "weibo",
    "whatsapp",
    "wheel",
    "widgets",
    "www",
    "xbox",
    "youtube",
];

#[derive(Deserialize)]
pub(super) struct HandleRequest {
    handle: Option<String>,
}

pub(super) async fn handle_account_handle(
    State(api): State<Arc<Api>>,
    headers: HeaderMap,
    Json(request): Json<HandleRequest>,
) -> Result<Json<AccountResponse>, (StatusCode, String)> {
    let id = signed_in(&api, &headers)?.account.id;
    let handle = request
        .handle
        .map(|handle| handle.trim().to_lowercase())
        .filter(|handle| !handle.is_empty());
    if let Some(handle) = &handle {
        if !(3..=25).contains(&handle.len())
            || !handle
                .bytes()
                .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'_')
        {
            return Err((
                StatusCode::BAD_REQUEST,
                "The name must be 3 to 25 letters, digits and underscores.".to_string(),
            ));
        }
        if RESERVED_HANDLES.contains(&handle.as_str()) {
            return Err(account_error(AccountError::HandleTaken));
        }
    }
    let account = api
        .accounts
        .set_handle(&id, handle.as_deref())
        .map_err(account_error)?;
    match &account.handle {
        Some(handle) => info!("{id} is now named {handle}"),
        None => info!("{id} removed their name"),
    }
    api.remote_control
        .changes
        .notify(&account.page_id, Change::Page);
    Ok(account_response(&api, account))
}

pub(super) async fn handle_account_sign_out(
    State(api): State<Arc<Api>>,
    headers: HeaderMap,
) -> Result<StatusCode, (StatusCode, String)> {
    let id = signed_in(&api, &headers)?.account.id;
    api.accounts.sign_out(&id).map_err(account_error)?;
    info!("{id} signed out everywhere");
    Ok(StatusCode::NO_CONTENT)
}

pub(super) async fn handle_account_delete(
    State(api): State<Arc<Api>>,
    headers: HeaderMap,
) -> Result<StatusCode, (StatusCode, String)> {
    let id = signed_in(&api, &headers)?.account.id;
    let account = api.accounts.delete(&id).map_err(account_error)?;
    api.remote_control.disconnect(&account.page_id);
    info!("{id} deleted their account");
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
#[path = "tests/account.rs"]
mod tests;
