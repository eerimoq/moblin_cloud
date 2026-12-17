use std::collections::{HashMap, HashSet};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use anyhow::{Context, Result, anyhow, bail};
use base64::Engine;
use base64::prelude::BASE64_URL_SAFE_NO_PAD;
use log::warn;
use reqwest::{Client, RequestBuilder, Response, StatusCode, Url};
use ring::digest::{SHA256, digest};
use ring::hmac;
use ring::rand::{SecureRandom, SystemRandom};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Deserializer, Serialize};

use crate::accounts::{Assistant, Identity, Platform};
use crate::auto_clips::ChannelClip;
use crate::clips::{self, Clip};
use crate::pictures::{self, PlaceClip, Window};
use crate::rate_limit::RateLimit;

const STATE_LIFETIME: Duration = Duration::from_secs(600);
const CODE_LIFETIME: Duration = Duration::from_secs(60);
const CONNECT_LIFETIME: Duration = Duration::from_secs(600);
const MAX_PENDING: usize = 10_000;
const SESSION_LIFETIME: u64 = 30 * 24 * 60 * 60;
const VIEWER_LIFETIME: u64 = 24 * 60 * 60;
const LINK_LIFETIME: u64 = 600;
const FRESH: u64 = 600;
const VIEWER_PREFIX: &str = "viewer:";
const LINK_PREFIX: &str = "link:";
pub const STATE_COOKIE: &str = "moblin_sign_in_state";

pub struct OAuthApp {
    pub client_id: String,
    pub client_secret: String,
    pub authorize_url: String,
    pub token_url: String,
    pub users_url: String,
    pub subscriptions_url: String,
    pub clips_url: String,
    pub streams_url: String,
}

#[derive(Deserialize)]
struct FoundClip {
    id: String,
    title: Option<String>,
    thumbnail_url: Option<String>,
    created_at: Option<String>,
    view_count: Option<u64>,
    is_featured: Option<bool>,
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
pub struct TwitchStream {
    pub user_id: String,
    #[serde(rename = "user_login")]
    pub login: String,
    #[serde(default)]
    pub title: String,
    #[serde(rename = "viewer_count", default)]
    pub viewers: u64,
    #[serde(default)]
    pub started_at: String,
    #[serde(rename = "thumbnail_url", default)]
    pub thumbnail: String,
}

impl OAuthApp {
    pub fn twitch(client_id: String, client_secret: String) -> Self {
        Self::at(
            "https://id.twitch.tv",
            "https://api.twitch.tv",
            client_id,
            client_secret,
        )
    }

    pub fn at(id_url: &str, api_url: &str, client_id: String, client_secret: String) -> Self {
        let id_url = id_url.trim_end_matches('/');
        let api_url = api_url.trim_end_matches('/');
        Self {
            client_id,
            client_secret,
            authorize_url: format!("{id_url}/oauth2/authorize"),
            token_url: format!("{id_url}/oauth2/token"),
            users_url: format!("{api_url}/helix/users"),
            subscriptions_url: format!("{api_url}/helix/subscriptions/user"),
            clips_url: format!("{api_url}/helix/clips"),
            streams_url: format!("{api_url}/helix/streams"),
        }
    }
}

pub struct KickApp {
    pub client_id: String,
    pub client_secret: String,
    pub authorize_url: String,
    pub token_url: String,
    pub users_url: String,
    pub channels_url: String,
    pub channel_users_url: String,
}

impl KickApp {
    pub fn kick(client_id: String, client_secret: String) -> Self {
        let mut app = Self::at(
            "https://id.kick.com",
            "https://api.kick.com",
            client_id,
            client_secret,
        );
        app.channel_users_url = "https://kick.com/api/v2/channels".to_string();
        app
    }

    pub fn at(id_url: &str, api_url: &str, client_id: String, client_secret: String) -> Self {
        let id_url = id_url.trim_end_matches('/');
        let api_url = api_url.trim_end_matches('/');
        Self {
            client_id,
            client_secret,
            authorize_url: format!("{id_url}/oauth/authorize"),
            token_url: format!("{id_url}/oauth/token"),
            users_url: format!("{api_url}/public/v1/users"),
            channels_url: format!("{api_url}/public/v1/channels"),
            channel_users_url: format!("{api_url}/api/v2/channels"),
        }
    }
}

#[derive(Debug, PartialEq)]
pub struct Session {
    pub account: String,
    pub generation: u64,
    pub issued: u64,
}

impl Session {
    pub fn is_fresh(&self) -> bool {
        now() < self.issued + FRESH
    }
}

pub struct SignIn {
    pub identity: Identity,
    token: Option<String>,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct SignInState {
    pub page_id: Option<String>,
    pub link: Option<String>,
    pub verifier: Option<String>,
    pub terminal: Option<Terminal>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Terminal {
    pub port: u16,
    pub challenge: String,
}

impl Terminal {
    pub fn new(port: u16, challenge: String) -> Option<Self> {
        is_challenge(&challenge).then_some(Self { port, challenge })
    }
}

pub fn is_challenge(text: &str) -> bool {
    text.len() == 43
        && text
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

struct TerminalCode {
    created: Instant,
    challenge: String,
    session: String,
}

enum Decision {
    Pending,
    Approved(String),
    Denied,
}

struct ConnectSignIn {
    created: Instant,
    user_code: String,
    decision: Decision,
}

#[derive(Default)]
struct ConnectSignIns {
    by_device: HashMap<String, ConnectSignIn>,
    by_user: HashMap<String, String>,
}

impl ConnectSignIns {
    fn remove(&mut self, device_code: &str) -> Option<ConnectSignIn> {
        let sign_in = self.by_device.remove(device_code)?;
        self.by_user.remove(&sign_in.user_code);
        Some(sign_in)
    }
}

#[derive(Debug, PartialEq)]
pub enum ConnectPoll {
    Pending,
    Session(String),
    Denied,
    Gone,
}

pub fn user_code_of(code: &str) -> String {
    code.chars()
        .filter(char::is_ascii_alphabetic)
        .map(|letter| letter.to_ascii_uppercase())
        .collect()
}

pub fn challenge_of(verifier: &str) -> String {
    BASE64_URL_SAFE_NO_PAD.encode(digest(&SHA256, verifier.as_bytes()))
}

#[derive(Debug)]
pub struct StateError {
    pub page_id: Option<String>,
    pub error: anyhow::Error,
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
pub struct Viewer {
    pub platform: Platform,
    pub id: String,
    pub name: String,
    #[serde(rename = "page")]
    pub page_id: String,
    pub tier: Option<u8>,
    pub issued: u64,
}

impl Viewer {
    pub fn key(&self) -> String {
        self.platform.user_key(&self.id)
    }
}

#[derive(Serialize, Deserialize)]
struct Link {
    #[serde(flatten)]
    identity: Identity,
    challenge: String,
    issued: u64,
}

pub struct Auth {
    client: Client,
    pub backend_url: String,
    pub frontend_url: String,
    twitch: Option<OAuthApp>,
    kick: Option<KickApp>,
    key: hmac::Key,
    random: SystemRandom,
    pending: Mutex<HashMap<String, (Instant, SignInState)>>,
    codes: Mutex<HashMap<String, TerminalCode>>,
    connects: Mutex<ConnectSignIns>,
    app_tokens: Mutex<HashMap<String, (String, Instant)>>,
    pub twitch_rate_limit: RateLimit,
}

impl Auth {
    pub fn new(
        client: Client,
        backend_url: String,
        frontend_url: String,
        twitch: Option<OAuthApp>,
        kick: Option<KickApp>,
        secret: Option<&str>,
    ) -> Result<Self> {
        let random = SystemRandom::new();
        let key = match secret {
            Some(secret) => hmac::Key::new(hmac::HMAC_SHA256, secret.as_bytes()),
            None => hmac::Key::generate(hmac::HMAC_SHA256, &random)
                .map_err(|_| anyhow!("failed to generate a session secret"))?,
        };
        Ok(Self {
            client,
            backend_url: backend_url.trim_end_matches('/').to_string(),
            frontend_url: frontend_url.trim_end_matches('/').to_string(),
            twitch,
            kick,
            key,
            random,
            pending: Mutex::new(HashMap::new()),
            codes: Mutex::new(HashMap::new()),
            connects: Mutex::default(),
            app_tokens: Mutex::default(),
            twitch_rate_limit: RateLimit::default(),
        })
    }

    pub fn has(&self, platform: Platform) -> bool {
        match platform {
            Platform::Twitch => self.twitch.is_some(),
            Platform::Kick => self.kick.is_some(),
        }
    }

    fn redirect_uri(&self, platform: Platform) -> String {
        format!("{}/auth/{}/callback", self.backend_url, platform.name())
    }

    pub fn login_url(
        &self,
        platform: Platform,
        page_id: Option<&str>,
        link: Option<String>,
        terminal: Option<Terminal>,
    ) -> Option<(String, String)> {
        match platform {
            Platform::Twitch => self.twitch_login_url(page_id, link, terminal),
            Platform::Kick => self.kick_login_url(page_id, link, terminal),
        }
    }

    fn twitch_login_url(
        &self,
        page_id: Option<&str>,
        link: Option<String>,
        terminal: Option<Terminal>,
    ) -> Option<(String, String)> {
        let app = self.twitch.as_ref()?;
        let state = self.new_state(SignInState {
            page_id: page_id.map(str::to_string),
            link,
            verifier: None,
            terminal,
        })?;
        let scope = if page_id.is_some() {
            "user:read:subscriptions"
        } else {
            "openid"
        };
        Url::parse_with_params(
            &app.authorize_url,
            [
                ("client_id", app.client_id.as_str()),
                ("redirect_uri", self.redirect_uri(Platform::Twitch).as_str()),
                ("response_type", "code"),
                ("scope", scope),
                ("state", state.as_str()),
            ],
        )
        .ok()
        .map(|url| (url.into(), state))
    }

    fn kick_login_url(
        &self,
        page_id: Option<&str>,
        link: Option<String>,
        terminal: Option<Terminal>,
    ) -> Option<(String, String)> {
        let app = self.kick.as_ref()?;
        let verifier = self.random_token()?;
        let challenge = challenge_of(&verifier);
        let state = self.new_state(SignInState {
            page_id: page_id.map(str::to_string),
            link,
            verifier: Some(verifier),
            terminal,
        })?;
        Url::parse_with_params(
            &app.authorize_url,
            [
                ("client_id", app.client_id.as_str()),
                ("redirect_uri", self.redirect_uri(Platform::Kick).as_str()),
                ("response_type", "code"),
                ("scope", "user:read channel:read"),
                ("code_challenge", challenge.as_str()),
                ("code_challenge_method", "S256"),
                ("state", state.as_str()),
            ],
        )
        .ok()
        .map(|url| (url.into(), state))
    }

    pub fn state_cookie(&self, state: &str) -> String {
        let secure = if self.backend_url.starts_with("https://") {
            "; Secure"
        } else {
            ""
        };
        format!("{STATE_COOKIE}={state}; Max-Age=600; HttpOnly; SameSite=Lax{secure}")
    }

    pub fn cleared_state_cookie(&self) -> String {
        self.state_cookie("").replace("Max-Age=600", "Max-Age=0")
    }

    fn random_token(&self) -> Option<String> {
        let mut bytes = [0; 32];
        self.random.fill(&mut bytes).ok()?;
        Some(BASE64_URL_SAFE_NO_PAD.encode(bytes))
    }

    fn new_state(&self, state: SignInState) -> Option<String> {
        let token = self.random_token()?;
        {
            let mut pending = self.pending.lock().unwrap();
            if pending.len() >= MAX_PENDING {
                pending.retain(|_, (created, _)| created.elapsed() < STATE_LIFETIME);
                if pending.len() >= MAX_PENDING {
                    return None;
                }
            }
            pending.insert(token.clone(), (Instant::now(), state));
        }
        Some(token)
    }

    pub fn terminal_code(&self, challenge: String, session: String) -> Option<String> {
        let code = self.random_token()?;
        let mut codes = self.codes.lock().unwrap();
        if codes.len() >= MAX_PENDING {
            codes.retain(|_, code| code.created.elapsed() < CODE_LIFETIME);
            if codes.len() >= MAX_PENDING {
                return None;
            }
        }
        codes.insert(
            code.clone(),
            TerminalCode {
                created: Instant::now(),
                challenge,
                session,
            },
        );
        Some(code)
    }

    pub fn session_of_code(&self, code: &str, verifier: &str) -> Option<String> {
        let code = self.codes.lock().unwrap().remove(code)?;
        (code.created.elapsed() < CODE_LIFETIME && challenge_of(verifier) == code.challenge)
            .then_some(code.session)
    }

    fn user_code(&self) -> Option<String> {
        let mut code = String::new();
        while code.len() < 8 {
            let mut bytes = [0; 16];
            self.random.fill(&mut bytes).ok()?;
            for byte in bytes.into_iter().filter(|byte| *byte < 240) {
                if code.len() < 8 {
                    code.push(b"BCDFGHJKLMNPQRSTVWXZ"[usize::from(byte % 20)].into());
                }
            }
        }
        Some(code)
    }

    pub fn start_connect(&self) -> Option<(String, String)> {
        let device_code = self.random_token()?;
        let mut connects = self.connects.lock().unwrap();
        if connects.by_device.len() >= MAX_PENDING {
            let expired: Vec<String> = connects
                .by_device
                .iter()
                .filter(|(_, sign_in)| sign_in.created.elapsed() >= CONNECT_LIFETIME)
                .map(|(device_code, _)| device_code.clone())
                .collect();
            for device_code in expired {
                connects.remove(&device_code);
            }
            if connects.by_device.len() >= MAX_PENDING {
                return None;
            }
        }
        let user_code = loop {
            let code = self.user_code()?;
            if !connects.by_user.contains_key(&code) {
                break code;
            }
        };
        connects
            .by_user
            .insert(user_code.clone(), device_code.clone());
        connects.by_device.insert(
            device_code.clone(),
            ConnectSignIn {
                created: Instant::now(),
                user_code: user_code.clone(),
                decision: Decision::Pending,
            },
        );
        Some((device_code, user_code))
    }

    pub fn decide_connect(&self, user_code: &str, session: Option<String>) -> bool {
        let mut connects = self.connects.lock().unwrap();
        let Some(device_code) = connects.by_user.get(&user_code_of(user_code)).cloned() else {
            return false;
        };
        let Some(sign_in) = connects.by_device.get_mut(&device_code) else {
            return false;
        };
        if sign_in.created.elapsed() >= CONNECT_LIFETIME
            || !matches!(sign_in.decision, Decision::Pending)
        {
            return false;
        }
        sign_in.decision = match session {
            Some(session) => Decision::Approved(session),
            None => Decision::Denied,
        };
        true
    }

    pub fn connect_session(&self, device_code: &str) -> ConnectPoll {
        let mut connects = self.connects.lock().unwrap();
        let Some(sign_in) = connects.by_device.get(device_code) else {
            return ConnectPoll::Gone;
        };
        if sign_in.created.elapsed() < CONNECT_LIFETIME
            && matches!(sign_in.decision, Decision::Pending)
        {
            return ConnectPoll::Pending;
        }
        let sign_in = connects.remove(device_code).unwrap();
        if sign_in.created.elapsed() >= CONNECT_LIFETIME {
            return ConnectPoll::Gone;
        }
        match sign_in.decision {
            Decision::Approved(session) => ConnectPoll::Session(session),
            _ => ConnectPoll::Denied,
        }
    }

    pub fn consume_state(
        &self,
        state: &str,
        browser_state: Option<&str>,
    ) -> Result<SignInState, StateError> {
        let Some((created, pending)) = self.pending.lock().unwrap().remove(state) else {
            return Err(StateError {
                page_id: None,
                error: anyhow!("unknown state"),
            });
        };
        if created.elapsed() >= STATE_LIFETIME {
            return Err(StateError {
                page_id: pending.page_id,
                error: anyhow!("expired state"),
            });
        }
        if browser_state != Some(state) {
            return Err(StateError {
                page_id: pending.page_id,
                error: anyhow!("the state is from another browser"),
            });
        }
        Ok(pending)
    }

    async fn access_token(&self, url: &str, form: &[(&str, &str)]) -> Result<String> {
        #[derive(Deserialize)]
        struct Token {
            access_token: String,
        }
        let token: Token = self
            .client
            .post(url)
            .form(form)
            .fetch("the access token")
            .await?;
        Ok(token.access_token)
    }

    pub async fn twitch_callback(&self, code: &str) -> Result<SignIn> {
        let app = self.twitch.as_ref().context("Twitch not configured")?;
        let token = self
            .access_token(
                &app.token_url,
                &[
                    ("client_id", app.client_id.as_str()),
                    ("client_secret", app.client_secret.as_str()),
                    ("code", code),
                    ("grant_type", "authorization_code"),
                    ("redirect_uri", self.redirect_uri(Platform::Twitch).as_str()),
                ],
            )
            .await?;
        #[derive(Deserialize)]
        struct Users {
            data: Vec<TwitchUser>,
        }
        #[derive(Deserialize)]
        struct TwitchUser {
            id: String,
            login: String,
            display_name: Option<String>,
            profile_image_url: Option<String>,
        }
        let users: Users = self
            .client
            .get(&app.users_url)
            .bearer_auth(&token)
            .header("Client-Id", &app.client_id)
            .fetch("the user")
            .await?;
        let user = users.data.into_iter().next().context("no user")?;
        if user.id.is_empty() || user.login.is_empty() {
            bail!("no user id or login");
        }
        Ok(SignIn {
            identity: Identity {
                platform: Platform::Twitch,
                name: user
                    .display_name
                    .filter(|name| !name.is_empty())
                    .unwrap_or_else(|| user.login.clone()),
                login: user.login.to_lowercase(),
                avatar: user
                    .profile_image_url
                    .filter(|url| url.starts_with("https://")),
                user_id: user.id,
            },
            token: Some(token),
        })
    }

    pub async fn kick_callback(&self, code: &str, verifier: &str) -> Result<SignIn> {
        let app = self.kick.as_ref().context("Kick not configured")?;
        let token = self
            .access_token(
                &app.token_url,
                &[
                    ("client_id", app.client_id.as_str()),
                    ("client_secret", app.client_secret.as_str()),
                    ("code", code),
                    ("code_verifier", verifier),
                    ("grant_type", "authorization_code"),
                    ("redirect_uri", self.redirect_uri(Platform::Kick).as_str()),
                ],
            )
            .await?;
        #[derive(Deserialize)]
        struct Users {
            data: Vec<KickUser>,
        }
        #[derive(Deserialize)]
        struct KickUser {
            #[serde(deserialize_with = "id_text")]
            user_id: String,
            name: Option<String>,
            profile_picture: Option<String>,
        }
        #[derive(Deserialize)]
        struct Channels {
            data: Vec<KickChannel>,
        }
        #[derive(Deserialize)]
        struct KickChannel {
            #[serde(deserialize_with = "id_text")]
            broadcaster_user_id: String,
            slug: String,
        }
        let users: Users = self
            .client
            .get(&app.users_url)
            .bearer_auth(&token)
            .fetch("the user")
            .await?;
        let user = users.data.into_iter().next().context("no user")?;
        if user.user_id.is_empty() {
            bail!("no user id");
        }
        let channels: Channels = self
            .client
            .get(&app.channels_url)
            .bearer_auth(&token)
            .fetch("the channel")
            .await?;
        let channel = channels
            .data
            .into_iter()
            .find(|channel| channel.broadcaster_user_id == user.user_id)
            .context("no channel")?;
        if channel.slug.is_empty() {
            bail!("no channel slug");
        }
        Ok(SignIn {
            identity: Identity {
                platform: Platform::Kick,
                name: user
                    .name
                    .filter(|name| !name.is_empty())
                    .unwrap_or_else(|| channel.slug.clone()),
                login: channel.slug.to_lowercase(),
                avatar: user
                    .profile_picture
                    .filter(|url| url.starts_with("https://")),
                user_id: user.user_id,
            },
            token: None,
        })
    }

    pub async fn twitch_subscription_tier(
        &self,
        sign_in: &SignIn,
        broadcaster: &str,
    ) -> Result<Option<u8>> {
        let app = self.twitch.as_ref().context("Twitch not configured")?;
        let token = sign_in.token.as_deref().context("no access token")?;
        let response = self
            .client
            .get(&app.subscriptions_url)
            .query(&[
                ("broadcaster_id", broadcaster),
                ("user_id", &sign_in.identity.user_id),
            ])
            .bearer_auth(token)
            .header("Client-Id", &app.client_id)
            .send()
            .await
            .context("failed to get the subscription")?;
        if response.status() == reqwest::StatusCode::NOT_FOUND {
            return Ok(None);
        }
        #[derive(Deserialize)]
        struct Subscriptions {
            data: Vec<Subscription>,
        }
        #[derive(Deserialize)]
        struct Subscription {
            tier: String,
        }
        let subscriptions: Subscriptions = response.answer("the subscription").await?;
        Ok(subscriptions
            .data
            .first()
            .and_then(|subscription| match subscription.tier.as_str() {
                "1000" => Some(1),
                "2000" => Some(2),
                "3000" => Some(3),
                _ => None,
            }))
    }

    pub async fn kick_subscriber(&self, streamer: &str, viewer: &str) -> Result<bool> {
        let app = self.kick.as_ref().context("Kick not configured")?;
        #[derive(Deserialize)]
        struct ChannelUser {
            #[serde(default)]
            badges: Vec<Badge>,
        }
        #[derive(Deserialize)]
        struct Badge {
            #[serde(rename = "type")]
            kind: String,
            #[serde(default = "yes")]
            active: bool,
        }
        fn yes() -> bool {
            true
        }
        let user: ChannelUser = self
            .client
            .get(format!(
                "{}/{streamer}/users/{viewer}",
                app.channel_users_url
            ))
            .fetch("the channel user")
            .await?;
        Ok(user
            .badges
            .iter()
            .any(|badge| badge.kind == "subscriber" && badge.active))
    }

    pub async fn twitch_clip(&self, slug: &str) -> Result<Option<Clip>> {
        let app = self.twitch.as_ref().context("Twitch not configured")?;
        #[derive(Deserialize)]
        struct Clips {
            data: Vec<Found>,
        }
        #[derive(Deserialize)]
        struct Found {
            title: Option<String>,
            duration: f64,
            thumbnail_url: Option<String>,
        }
        let clips: Clips = self
            .twitch_get(app, &app.clips_url, &[("id", slug)], "the clip")
            .await?;
        Ok(clips.data.into_iter().next().map(|clip| Clip {
            title: clips::title(clip.title),
            seconds: clip.duration.ceil() as u32,
            link: format!("https://clips.twitch.tv/{slug}"),
            thumbnail: clip.thumbnail_url,
        }))
    }

    pub async fn twitch_place_clips(
        &self,
        channel: Option<(&str, &Window)>,
        linked: &[String],
    ) -> (Vec<PlaceClip>, Vec<PlaceClip>, bool) {
        let linked = async {
            match linked.is_empty() {
                true => Ok(Vec::new()),
                false => {
                    let ids: Vec<(&str, &str)> =
                        linked.iter().map(|slug| ("id", slug.as_str())).collect();
                    self.twitch_clips(&ids).await
                }
            }
        };
        let dated = async {
            match channel {
                Some((broadcaster, window)) => {
                    self.twitch_clips(&[
                        ("broadcaster_id", broadcaster),
                        ("started_at", &window.start),
                        ("ended_at", &window.end),
                        ("first", "20"),
                    ])
                    .await
                }
                None => Ok(Vec::new()),
            }
        };
        let (linked, dated) = tokio::join!(linked, dated);
        let failed = linked.is_err() || dated.is_err();
        let found = |clips: Result<Vec<PlaceClip>>| {
            clips.unwrap_or_else(|error| {
                warn!("{error:#}");
                Vec::new()
            })
        };
        (found(linked), found(dated), failed)
    }

    pub async fn twitch_streams(&self, user_ids: &[&str]) -> Result<Vec<TwitchStream>> {
        let app = self.twitch.as_ref().context("Twitch not configured")?;
        #[derive(Deserialize)]
        struct Streams {
            data: Vec<TwitchStream>,
        }
        let mut query: Vec<(&str, &str)> = user_ids.iter().map(|id| ("user_id", *id)).collect();
        query.push(("type", "live"));
        query.push(("first", "100"));
        let streams: Streams = self
            .twitch_get(app, &app.streams_url, &query, "the live streams")
            .await?;
        Ok(streams.data)
    }

    pub async fn twitch_channel_clips(
        &self,
        broadcaster: &str,
        window: &Window,
    ) -> Result<Vec<ChannelClip>> {
        let query = [
            ("broadcaster_id", broadcaster),
            ("started_at", &window.start),
            ("ended_at", &window.end),
            ("first", "100"),
        ];
        let mut featured_query = query.to_vec();
        featured_query.push(("is_featured", "true"));
        let (featured, all) =
            tokio::join!(self.found_clips(&featured_query), self.found_clips(&query));
        let featured: Vec<FoundClip> = featured?
            .into_iter()
            .map(|clip| FoundClip {
                is_featured: Some(true),
                ..clip
            })
            .collect();
        let mut seen: HashSet<String> = featured.iter().map(|clip| clip.id.clone()).collect();
        let all = all?.into_iter().filter(|clip| seen.insert(clip.id.clone()));
        Ok(featured
            .into_iter()
            .chain(all)
            .filter_map(|clip| {
                Some(ChannelClip {
                    created_at: clip.created_at?,
                    views: clip.view_count.unwrap_or_default(),
                    featured: clip.is_featured.unwrap_or_default(),
                    title: clips::title(clip.title),
                    thumbnail: clip.thumbnail_url.as_deref().and_then(pictures::thumbnail),
                    slug: clip.id,
                })
            })
            .collect())
    }

    async fn twitch_clips(&self, query: &[(&str, &str)]) -> Result<Vec<PlaceClip>> {
        Ok(self
            .found_clips(query)
            .await?
            .into_iter()
            .map(|clip| PlaceClip {
                slug: clip.id,
                title: clips::title(clip.title),
                thumbnail: clip.thumbnail_url.as_deref().and_then(pictures::thumbnail),
            })
            .collect())
    }

    async fn found_clips(&self, query: &[(&str, &str)]) -> Result<Vec<FoundClip>> {
        let app = self.twitch.as_ref().context("Twitch not configured")?;
        #[derive(Deserialize)]
        struct Clips {
            data: Vec<FoundClip>,
        }
        let clips: Clips = self
            .twitch_get(app, &app.clips_url, query, "the clips")
            .await?;
        Ok(clips
            .data
            .into_iter()
            .filter(|clip| clips::is_slug(&clip.id))
            .collect())
    }

    async fn app_token(
        &self,
        token_url: &str,
        client_id: &str,
        client_secret: &str,
    ) -> Result<String> {
        if let Some((token, expires)) = self.app_tokens.lock().unwrap().get(token_url)
            && Instant::now() < *expires
        {
            return Ok(token.clone());
        }
        #[derive(Deserialize)]
        struct Token {
            access_token: String,
            expires_in: Option<u64>,
        }
        let token: Token = self
            .client
            .post(token_url)
            .form(&[
                ("client_id", client_id),
                ("client_secret", client_secret),
                ("grant_type", "client_credentials"),
            ])
            .fetch("the access token")
            .await?;
        if let Some(seconds) = token.expires_in.map(|seconds| seconds / 10 * 9) {
            self.app_tokens.lock().unwrap().insert(
                token_url.to_string(),
                (
                    token.access_token.clone(),
                    Instant::now() + Duration::from_secs(seconds),
                ),
            );
        }
        Ok(token.access_token)
    }

    async fn twitch_get<T: DeserializeOwned>(
        &self,
        app: &OAuthApp,
        url: &str,
        query: &[(&str, &str)],
        what: &str,
    ) -> Result<T> {
        let token = self
            .app_token(&app.token_url, &app.client_id, &app.client_secret)
            .await?;
        let response = self
            .client
            .get(url)
            .query(query)
            .bearer_auth(&token)
            .header("Client-Id", &app.client_id)
            .send()
            .await
            .with_context(|| format!("failed to get {what}"))?;
        self.twitch_rate_limit
            .record(response.headers(), response.status(), now());
        response
            .answer(what)
            .await
            .map_err(|error| self.refused(&app.token_url, error))
    }

    fn refused(&self, token_url: &str, error: anyhow::Error) -> anyhow::Error {
        if error
            .downcast_ref::<reqwest::Error>()
            .is_some_and(|error| error.status() == Some(StatusCode::UNAUTHORIZED))
        {
            self.app_tokens.lock().unwrap().remove(token_url);
        }
        error
    }

    async fn kick_user(&self, username: &str) -> Result<Option<Assistant>> {
        let app = self.kick.as_ref().context("Kick not configured")?;
        let token = self
            .app_token(&app.token_url, &app.client_id, &app.client_secret)
            .await?;
        #[derive(Deserialize)]
        struct Channels {
            data: Vec<Channel>,
        }
        #[derive(Deserialize)]
        struct Channel {
            #[serde(deserialize_with = "id_text")]
            broadcaster_user_id: String,
            slug: String,
        }
        let channels: Channels = self
            .client
            .get(&app.channels_url)
            .query(&[("slug", username)])
            .bearer_auth(&token)
            .fetch("the channel")
            .await
            .map_err(|error| self.refused(&app.token_url, error))?;
        Ok(channels
            .data
            .into_iter()
            .find(|channel| !channel.broadcaster_user_id.is_empty() && !channel.slug.is_empty())
            .map(|channel| {
                Assistant::new(
                    channel.broadcaster_user_id,
                    channel.slug.to_lowercase(),
                    channel.slug,
                )
            }))
    }

    async fn twitch_user(&self, username: &str) -> Result<Option<Assistant>> {
        let app = self.twitch.as_ref().context("Twitch not configured")?;
        #[derive(Deserialize)]
        struct Users {
            data: Vec<User>,
        }
        #[derive(Deserialize)]
        struct User {
            id: String,
            login: String,
            display_name: Option<String>,
        }
        let users: Users = self
            .twitch_get(app, &app.users_url, &[("login", username)], "the user")
            .await?;
        Ok(users
            .data
            .into_iter()
            .find(|user| !user.id.is_empty() && !user.login.is_empty())
            .map(|user| {
                Assistant::new(
                    user.id,
                    user.login.to_lowercase(),
                    user.display_name
                        .filter(|name| !name.is_empty())
                        .unwrap_or(user.login),
                )
            }))
    }

    pub async fn user(&self, platform: Platform, username: &str) -> Result<Option<Assistant>> {
        match platform {
            Platform::Twitch => self.twitch_user(username).await,
            Platform::Kick => self.kick_user(username).await,
        }
    }

    pub fn session(&self, account: &str, generation: u64) -> String {
        self.session_at(account, generation, now())
    }

    pub fn handed_over_session(&self, account: &str, generation: u64) -> String {
        self.session_at(account, generation, now() - FRESH)
    }

    pub fn session_at(&self, account: &str, generation: u64, issued: u64) -> String {
        self.sign(&format!("{account}:{generation}:{issued}"))
    }

    pub fn session_of(&self, session: &str) -> Option<Session> {
        let payload = self.verified(session)?;
        if payload.starts_with(VIEWER_PREFIX) || payload.starts_with(LINK_PREFIX) {
            return None;
        }
        let (rest, issued) = payload.rsplit_once(':')?;
        let (account, generation) = rest.rsplit_once(':')?;
        let issued = issued.parse::<u64>().ok()?;
        let generation = generation.parse().ok()?;
        (issued + SESSION_LIFETIME > now()).then(|| Session {
            account: account.to_string(),
            generation,
            issued,
        })
    }

    pub fn viewer_session(
        &self,
        platform: Platform,
        id: String,
        name: String,
        page_id: String,
        tier: Option<u8>,
    ) -> String {
        let viewer = Viewer {
            platform,
            id,
            name,
            page_id,
            tier,
            issued: now(),
        };
        self.sign(&format!(
            "{VIEWER_PREFIX}{}",
            serde_json::to_string(&viewer).unwrap()
        ))
    }

    pub fn viewer_of(&self, session: &str) -> Option<Viewer> {
        let payload = self.verified(session)?;
        let viewer: Viewer = serde_json::from_str(payload.strip_prefix(VIEWER_PREFIX)?).ok()?;
        (viewer.issued + VIEWER_LIFETIME > now()).then_some(viewer)
    }

    pub fn link_token(&self, identity: Identity, challenge: String) -> String {
        let link = Link {
            identity,
            challenge,
            issued: now(),
        };
        self.sign(&format!(
            "{LINK_PREFIX}{}",
            serde_json::to_string(&link).unwrap()
        ))
    }

    pub fn link_of(&self, token: &str, verifier: &str) -> Option<Identity> {
        let payload = self.verified(token)?;
        let link: Link = serde_json::from_str(payload.strip_prefix(LINK_PREFIX)?).ok()?;
        (link.issued + LINK_LIFETIME > now() && challenge_of(verifier) == link.challenge)
            .then_some(link.identity)
    }

    fn sign(&self, payload: &str) -> String {
        let tag = hmac::sign(&self.key, payload.as_bytes());
        format!(
            "{}.{}",
            BASE64_URL_SAFE_NO_PAD.encode(payload),
            BASE64_URL_SAFE_NO_PAD.encode(tag.as_ref())
        )
    }

    fn verified(&self, token: &str) -> Option<String> {
        let (payload, tag) = token.split_once('.')?;
        let payload = BASE64_URL_SAFE_NO_PAD.decode(payload).ok()?;
        let tag = BASE64_URL_SAFE_NO_PAD.decode(tag).ok()?;
        hmac::verify(&self.key, &payload, &tag).ok()?;
        String::from_utf8(payload).ok()
    }
}

fn id_text<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    Ok(match serde_json::Value::deserialize(deserializer)? {
        serde_json::Value::String(text) => text,
        serde_json::Value::Number(number) => number.to_string(),
        _ => String::new(),
    })
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or_default()
}

trait Fetch {
    async fn fetch<T: DeserializeOwned>(self, what: &str) -> Result<T>;
}

impl Fetch for RequestBuilder {
    async fn fetch<T: DeserializeOwned>(self, what: &str) -> Result<T> {
        self.send()
            .await
            .with_context(|| format!("failed to get {what}"))?
            .answer(what)
            .await
    }
}

trait Answer {
    async fn answer<T: DeserializeOwned>(self, what: &str) -> Result<T>;
}

impl Answer for Response {
    async fn answer<T: DeserializeOwned>(self, what: &str) -> Result<T> {
        self.error_for_status()
            .with_context(|| format!("{what} was refused"))?
            .json()
            .await
            .with_context(|| format!("unexpected answer to the request for {what}"))
    }
}

#[cfg(test)]
#[path = "tests/auth.rs"]
mod tests;
