use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use anyhow::Result;
use axum::extract::DefaultBodyLimit;
use axum::http::header::{AUTHORIZATION, CONTENT_TYPE};
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{any, get, post};
use axum::{Json, Router, middleware};
use log::warn;
use serde_json::Value;
use tokio::sync::watch;
use tower_http::cors::{AllowOrigin, CorsLayer};

use crate::access::SignInAccess;
use crate::accounts::{Access, Account, Accounts, Permission, Platform, Rights};
use crate::apps::{Apps, Permissions};
use crate::auth::Auth;
use crate::auto_clips::AutoClips;
use crate::changes::Change;
use crate::counters::Counters;
use crate::cpu::Cpu;
use crate::database::Database;
use crate::deliveries::Deliveries;
use crate::live::Live;
use crate::pages::Pages;
use crate::payments::Orders;
use crate::paypal::PayPal;
use crate::places::Places;
use crate::remote_control::Streamers;
use crate::requests::Requests;
use crate::stripe::Stripe;
use crate::subscribers::Allowances;
use crate::tool_calls::ToolCalls;
use crate::youtube::YouTube;

mod account;
mod admin;
mod apps;
mod assistants;
mod backups;
mod banner;
mod devices;
mod effects;
mod events;
mod mcp;
mod media;
mod moblin;
mod monitor;
mod oauth;
mod orders;
mod pictures;
mod places;
mod providers;
mod public;
mod recent;
mod settings;
mod share;
mod sign_in;
mod spins;
mod subscriber;
mod test_sends;
#[cfg(test)]
#[path = "api/tests/test_utils.rs"]
mod test_utils;
mod tips;

use account::*;
use admin::*;
use apps::*;
use assistants::*;
use backups::*;
use banner::*;
use devices::*;
use effects::*;
use events::*;
use mcp::*;
use media::*;
use moblin::*;
use monitor::*;
use oauth::*;
pub use orders::settle_orders;
use orders::*;
use pictures::*;
use places::*;
pub use places::{add_kick_thumbnails, add_pictures, watch_clips, watch_live};
use providers::*;
use public::*;
use recent::*;
use settings::*;
use share::*;
use sign_in::*;
use spins::*;
use subscriber::*;
use test_sends::*;
use tips::*;

#[derive(Clone, Copy)]
pub struct Timing {
    pub delivery_retry: Duration,
    pub access_recheck: Duration,
    pub settle: Duration,
    pub moblin_answer: Duration,
    pub live: Duration,
    pub clips: Duration,
}

impl Default for Timing {
    fn default() -> Self {
        Self {
            delivery_retry: Duration::from_secs(10),
            access_recheck: Duration::from_secs(60),
            settle: Duration::from_secs(60),
            moblin_answer: Duration::from_secs(5),
            live: Duration::from_secs(60),
            clips: Duration::from_secs(15 * 60),
        }
    }
}

pub struct Api {
    pub remote_control: Streamers,
    pub pages: Pages,
    pub places: Places,
    pub live: Live,
    pub auto_clips: AutoClips,
    pub paypal: Option<PayPal>,
    pub stripe: Option<Stripe>,
    pub youtube: YouTube,
    pub orders: Orders,
    pub allowances: Allowances,
    pub deliveries: Deliveries,
    pub auth: Auth,
    pub accounts: Accounts,
    pub apps: Apps,
    pub backups: crate::backups::Backups,
    pub access: SignInAccess,
    pub counters: Counters,
    pub database: Arc<Database>,
    pub admins: Vec<String>,
    pub twitch_extension_client_id: Option<String>,
    pub started: u64,
    pub tests: Mutex<HashMap<String, Vec<Instant>>>,
    pub lookups: Mutex<HashMap<String, Vec<Instant>>>,
    pub tool_calls: Mutex<HashMap<String, Vec<Instant>>>,
    pub page_turns: Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>,
    pub restores: Mutex<HashMap<String, Vec<Instant>>>,
    pub kick_thumbnails: Mutex<HashMap<String, String>>,
    pub requests: Requests,
    pub tool_call_counts: ToolCalls,
    pub cpu: Cpu,
    pub stopping: watch::Sender<bool>,
    pub timing: Timing,
}

pub fn router(api: Arc<Api>) -> Router {
    let origin = reqwest::Url::parse(&api.auth.frontend_url)
        .expect("the frontend URL is not a URL")
        .origin()
        .ascii_serialization();
    let origin = HeaderValue::from_str(&origin).expect("the frontend URL is not an origin");
    let origins = match &api.twitch_extension_client_id {
        Some(client_id) => AllowOrigin::list([
            origin,
            HeaderValue::from_str(&format!("https://{client_id}.ext-twitch.tv"))
                .expect("the Twitch extension client ID is not part of an origin"),
        ]),
        None => AllowOrigin::exact(origin),
    };
    let cors = CorsLayer::new()
        .allow_origin(origins)
        .allow_methods([Method::GET, Method::POST])
        .allow_headers([AUTHORIZATION, CONTENT_TYPE])
        .max_age(Duration::from_secs(7200));
    Router::new()
        .route(
            "/remote-control/streamer/{key}",
            get(handle_remote_control_streamer),
        )
        .route("/pages/twitch/{login}", get(handle_twitch_page))
        .route("/pages/twitch-id/{user_id}", get(handle_twitch_id_page))
        .route("/pages/kick/{login}", get(handle_kick_page))
        .route("/pages/named/{handle}", get(handle_named_page))
        .route("/pages/addresses", get(handle_page_addresses))
        .route("/config", get(handle_config))
        .route("/auth/twitch/login", get(handle_twitch_login))
        .route("/auth/twitch/callback", get(handle_twitch_callback))
        .route("/auth/kick/login", get(handle_kick_login))
        .route("/auth/kick/callback", get(handle_kick_callback))
        .route("/auth/google/login", get(handle_google_login))
        .route("/auth/google/callback", get(handle_google_callback))
        .route("/auth/session", post(handle_session))
        .route("/auth/moblin", post(handle_moblin))
        .route("/account", get(handle_account))
        .route("/account/link", post(handle_account_link))
        .route("/account/unlink/{platform}", post(handle_account_unlink))
        .route("/account/key", post(handle_account_key))
        .route("/account/names", post(handle_account_names))
        .route(
            "/account/devices/{device}/name",
            post(handle_account_device_name),
        )
        .route(
            "/account/devices/{device}/remove",
            post(handle_account_device_remove),
        )
        .route(
            "/account/paypal/connect",
            post(handle_account_paypal_connect),
        )
        .route("/account/paypal/check", post(handle_account_paypal_check))
        .route(
            "/account/paypal/disconnect",
            post(handle_account_paypal_disconnect),
        )
        .route("/paypal/webhooks", post(handle_paypal_webhook))
        .route(
            "/account/stripe/connect",
            post(handle_account_stripe_connect),
        )
        .route("/account/stripe/check", post(handle_account_stripe_check))
        .route(
            "/account/stripe/disconnect",
            post(handle_account_stripe_disconnect),
        )
        .route("/account/sign-out", post(handle_account_sign_out))
        .route("/account/apps", get(handle_apps))
        .route("/account/apps/request", post(handle_app_request))
        .route("/account/apps/connect", post(handle_app_connect))
        .route("/account/apps/tokens", post(handle_app_token))
        .route(
            "/account/apps/{id}/permissions",
            post(handle_app_permissions),
        )
        .route("/account/apps/{id}/remove", post(handle_app_remove))
        .route("/mcp", any(handle_mcp))
        .route("/oauth/authorize", get(handle_oauth_authorize))
        .route("/oauth/register", post(handle_oauth_register))
        .route("/oauth/token", post(handle_oauth_token))
        .route("/oauth/revoke", post(handle_oauth_revoke))
        .route(
            "/.well-known/oauth-protected-resource",
            get(handle_protected_resource),
        )
        .route(
            "/.well-known/oauth-protected-resource/mcp",
            get(handle_protected_resource),
        )
        .route(
            "/.well-known/oauth-authorization-server",
            get(handle_authorization_server),
        )
        .route("/account/backups", get(handle_backups))
        .route("/account/backups/{id}/changes", get(handle_backup_changes))
        .route("/account/backups/{id}/restore", post(handle_backup_restore))
        .route("/account/delete", post(handle_account_delete))
        .route(
            "/account/assistants/{platform}",
            post(handle_account_assistant_add),
        )
        .route(
            "/account/assistants/{platform}/{assistant}/remove",
            post(handle_account_assistant_remove),
        )
        .route(
            "/account/assistants/{platform}/{assistant}/preview",
            assistant_permission(Permission::Preview),
        )
        .route(
            "/account/assistants/{platform}/{assistant}/go-live",
            assistant_permission(Permission::GoLive),
        )
        .route(
            "/account/assistants/{platform}/{assistant}/edit-settings",
            assistant_permission(Permission::EditSettings),
        )
        .route(
            "/account/assistants/{platform}/{assistant}/secrets",
            assistant_permission(Permission::Secrets),
        )
        .route(
            "/account/assistants/{platform}/{assistant}/ai-apps",
            assistant_permission(Permission::AiApps),
        )
        .route(
            "/account/assistants/{platform}/{assistant}/remote-control",
            post(handle_account_assistant_remote_control),
        )
        .route("/account/pages/{id}/recent", get(handle_recent))
        .route(
            "/account/pages/{id}/recent/{order}/resend",
            post(handle_resend),
        )
        .route("/account/pages/{id}", get(handle_assistant_account))
        .route("/account/pages/{id}/events", get(handle_page_events))
        .route(
            "/account/pages/{id}/monitor",
            get(handle_monitor_layout)
                .post(handle_monitor_layout_save)
                .layer(DefaultBodyLimit::max(16 * 1024)),
        )
        .route(
            "/account/pages/{id}/devices/{device}/events",
            get(handle_device_events),
        )
        .route(
            "/account/pages/{id}/devices/{device}/preview",
            get(handle_device_preview),
        )
        .route(
            "/account/pages/{id}/devices/{device}/control",
            post(handle_device_control),
        )
        .route("/account/pages/{id}/settings", post(handle_settings))
        .route(
            "/account/pages/{id}/places",
            get(handle_own_places)
                .merge(post(handle_place_add).layer(DefaultBodyLimit::max(16 * 1024))),
        )
        .route(
            "/account/pages/{id}/places/publish",
            post(handle_places_publish),
        )
        .route(
            "/account/pages/{id}/places/import",
            post(handle_place_import).layer(DefaultBodyLimit::max(8 * 1024 * 1024)),
        )
        .route(
            "/account/pages/{id}/places/remove",
            post(handle_places_remove),
        )
        .route("/account/pages/{id}/places/clips", get(handle_place_clips))
        .route(
            "/account/pages/{id}/places/kick-thumbnail",
            get(handle_place_kick_thumbnail),
        )
        .route(
            "/account/pages/{id}/places/auto-clips",
            post(handle_place_auto_clips),
        )
        .route(
            "/account/pages/{id}/places/{place}",
            post(handle_place_update).layer(DefaultBodyLimit::max(16 * 1024)),
        )
        .route(
            "/account/pages/{id}/places/{place}/remove",
            post(handle_place_remove),
        )
        .route(
            "/account/pages/{id}/image",
            post(handle_image).layer(DefaultBodyLimit::max(2 * 1024 * 1024)),
        )
        .route(
            "/account/pages/{id}/image/remove",
            post(handle_image_remove),
        )
        .route("/account/pages/{id}/test/tip", post(handle_test_tip))
        .route("/account/pages/{id}/test/spin", post(handle_test_spin))
        .route("/account/pages/{id}/test/effect", post(handle_test_effect))
        .route("/account/pages/{id}/test/media", post(handle_test_media))
        .route("/account/pages/{id}/media", get(handle_media_queue))
        .route("/account/pages/{id}/media/pause", post(handle_media_pause))
        .route(
            "/account/pages/{id}/media/{request}/approve",
            post(handle_media_approve),
        )
        .route(
            "/account/pages/{id}/media/{request}/reject",
            post(handle_media_reject),
        )
        .route("/account/pages/{id}/rick-rolls", post(handle_rick_roll))
        .route("/admin/overview", get(handle_admin_overview))
        .route("/admin/sign-in", post(handle_admin_sign_in))
        .route(
            "/admin/sign-in/allowed/{platform}/{user_id}",
            post(handle_admin_sign_in_allow),
        )
        .route(
            "/admin/sign-in/allowed/{platform}/{user_id}/remove",
            post(handle_admin_sign_in_remove),
        )
        .route(
            "/admin/sign-in/requests/{platform}/{user_id}/remove",
            post(handle_admin_sign_in_dismiss),
        )
        .route("/admin/accounts", get(handle_admin_accounts))
        .route(
            "/admin/accounts/{id}/banned",
            post(handle_admin_account_banned),
        )
        .route(
            "/admin/accounts/{id}/premium",
            post(handle_admin_account_premium),
        )
        .route(
            "/admin/accounts/{id}/verified",
            post(handle_admin_account_verified),
        )
        .route("/pages/{id}", get(handle_page))
        .route("/pages/{id}/image", get(handle_page_image))
        .route("/pages/{id}/events", get(handle_public_page_events))
        .route("/pages/{id}/places", get(handle_places))
        .route("/places/tiles/{z}/{x}/{y}", get(handle_place_tile))
        .route("/places/latest", get(handle_place_latest))
        .route("/places/countries", get(handle_place_countries))
        .route("/places/tags", get(handle_place_tags))
        .route("/places/streamers", get(handle_place_streamers))
        .route("/places/live", get(handle_live_places))
        .route("/share", get(handle_share))
        .route("/share/{*path}", get(handle_share))
        .route(
            "/pages/{id}/spin/subscriber",
            allowance(Perk::Spin).post(handle_subscriber_spin),
        )
        .route("/pages/{id}/tips", get(handle_tips))
        .route("/pages/{id}/tips/orders", post(handle_tip_order))
        .route("/pages/{id}/tips/orders/{order_id}/capture", capture("tip"))
        .route("/pages/{id}/effects", get(handle_effects))
        .route(
            "/pages/{id}/effects/subscriber",
            allowance(Perk::Effect).post(handle_subscriber_effect),
        )
        .route("/pages/{id}/effects/orders", post(handle_effect_order))
        .route(
            "/pages/{id}/effects/orders/{order_id}/capture",
            capture("effect"),
        )
        .route("/pages/{id}/media", get(handle_media))
        .route(
            "/pages/{id}/media/subscriber",
            allowance(Perk::Media).post(handle_subscriber_media),
        )
        .route("/pages/{id}/media/orders", post(handle_media_order))
        .route(
            "/pages/{id}/media/orders/{order_id}/capture",
            capture("media"),
        )
        .route("/icons/{id}", get(handle_icon))
        .route("/pages/{id}/spin", get(handle_spin))
        .route("/pages/{id}/spin/orders", post(handle_spin_order))
        .route(
            "/pages/{id}/spin/orders/{order_id}/capture",
            capture("spin"),
        )
        .layer(cors)
        .layer(middleware::from_fn_with_state(
            api.clone(),
            crate::requests::count,
        ))
        .with_state(api)
}

pub(super) fn not_signed_in() -> (StatusCode, String) {
    (StatusCode::UNAUTHORIZED, "not signed in".to_string())
}

pub(super) struct SignedIn {
    account: Account,
    fresh: bool,
}

pub(super) fn bearer(headers: &HeaderMap) -> Option<&str> {
    headers
        .get(AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "))
}

pub(super) fn signed_in(api: &Api, headers: &HeaderMap) -> Result<SignedIn, (StatusCode, String)> {
    let session = bearer(headers)
        .and_then(|session| api.auth.session_of(session))
        .ok_or_else(not_signed_in)?;
    let fresh = session.is_fresh();
    let account = match api.accounts.get(&session.account) {
        Some(account) => account,
        None => {
            let id = api
                .accounts
                .account_of_identity(Platform::Twitch, &session.account)
                .ok_or_else(not_signed_in)?;
            api.accounts.get(&id).ok_or_else(not_signed_in)?
        }
    };
    if account.sessions != session.generation || account.banned || !may_sign_in(api, &account) {
        return Err(not_signed_in());
    }
    api.accounts.used(&account);
    Ok(SignedIn { fresh, account })
}

impl Api {
    pub(super) fn changed(&self, page_id: &str, change: Change) {
        self.remote_control.changes.notify(page_id, change);
    }
}

pub(super) fn account_changed(api: &Api, id: &str, change: Change) {
    if let Some(account) = api.accounts.get(id) {
        api.changed(&account.page_id, change);
    }
}

pub(super) fn is_admin(api: &Api, account: &Account) -> bool {
    account
        .identities
        .iter()
        .any(|identity| api.admins.contains(&identity.admin_key()))
}

pub(super) fn may_sign_in(api: &Api, account: &Account) -> bool {
    !api.access.restricted() || is_admin(api, account) || api.access.allows(&account.identities)
}

pub(super) fn admin(api: &Api, headers: &HeaderMap) -> Result<SignedIn, (StatusCode, String)> {
    let signed_in = signed_in(api, headers)?;
    if !is_admin(api, &signed_in.account) {
        return Err((StatusCode::FORBIDDEN, "not an admin".to_string()));
    }
    Ok(signed_in)
}

pub(super) fn platform_of(name: &str) -> Result<Platform, (StatusCode, String)> {
    Platform::parse(name).ok_or((StatusCode::NOT_FOUND, "no such platform".to_string()))
}

pub(super) fn channel_of(name: &str) -> Result<Platform, (StatusCode, String)> {
    platform_of(name).and_then(|platform| match platform.is_channel() {
        true => Ok(platform),
        false => Err((StatusCode::NOT_FOUND, "no such platform".to_string())),
    })
}

pub(super) fn platform_needed(platform: Platform) -> (StatusCode, String) {
    (
        StatusCode::CONFLICT,
        format!("Link {} first.", platform.title()),
    )
}

pub(super) struct Failure {
    reason: &'static str,
    status: StatusCode,
    text: String,
}

impl From<(StatusCode, String)> for Failure {
    fn from((status, text): (StatusCode, String)) -> Self {
        Self {
            reason: "account",
            status,
            text,
        }
    }
}

impl IntoResponse for Failure {
    fn into_response(self) -> Response {
        (self.status, self.text).into_response()
    }
}

pub(super) fn failure(reason: &'static str, status: StatusCode, text: &str) -> Failure {
    Failure {
        reason,
        status,
        text: text.to_string(),
    }
}

pub(super) fn user_name(user: Option<String>) -> String {
    user.map(|user| user.trim().chars().take(25).collect::<String>())
        .filter(|user| !user.is_empty())
        .unwrap_or_else(|| "Someone".to_string())
}

pub(super) fn unavailable() -> Failure {
    failure(
        "not-saved",
        StatusCode::SERVICE_UNAVAILABLE,
        "This is unavailable right now. Try again later.",
    )
}

pub(super) fn not_saved(error: anyhow::Error) -> Failure {
    warn!("{error:#}");
    unavailable()
}

pub(super) fn new_request_id(api: &Api) -> Result<String, Failure> {
    api.remote_control.new_request_id().ok_or(failure(
        "crashed",
        StatusCode::SERVICE_UNAVAILABLE,
        "Something went wrong. Try again.",
    ))
}

pub(super) struct PageUser {
    signed_in: SignedIn,
    streamer: Account,
    rights: Rights,
}

impl PageUser {
    pub(super) fn owner(&self) -> bool {
        self.signed_in.account.page_id == self.streamer.page_id
    }
}

fn page_user(api: &Api, headers: &HeaderMap, id: &str) -> Result<PageUser, Failure> {
    page_user_of(api, signed_in(api, headers)?, id)
}

pub(super) fn page_user_of(api: &Api, signed_in: SignedIn, id: &str) -> Result<PageUser, Failure> {
    let not_assistant = || {
        failure(
            "not-assistant",
            StatusCode::FORBIDDEN,
            "Only the streamer and the assistants they turned on can do this.",
        )
    };
    if signed_in.account.page_id == id {
        let streamer = signed_in.account.clone();
        return Ok(PageUser {
            signed_in,
            streamer,
            rights: Rights::all(),
        });
    }
    let streamer = api.accounts.of_page(id).ok_or_else(not_assistant)?;
    let rights = [Platform::Twitch, Platform::Kick]
        .into_iter()
        .filter_map(|platform| {
            let assistant = signed_in.account.identity(platform)?;
            let broadcaster = streamer.identity(platform)?;
            api.accounts
                .rights(platform, &assistant.user_id, &broadcaster.user_id)
        })
        .reduce(Rights::or)
        .ok_or_else(not_assistant)?;
    Ok(PageUser {
        signed_in,
        streamer,
        rights,
    })
}

fn active(api: &Api, user: &PageUser, remote_control: bool) {
    let page_id = &user.streamer.page_id;
    if !user.owner()
        && api
            .accounts
            .active(&user.signed_in.account.id, page_id, remote_control)
    {
        api.changed(page_id, Change::Account);
    }
}

pub(super) fn assistant(api: &Api, headers: &HeaderMap, id: &str) -> Result<PageUser, Failure> {
    let user = page_user(api, headers, id)?;
    active(api, &user, false);
    Ok(user)
}

pub(super) fn watcher(api: &Api, headers: &HeaderMap, id: &str) -> Result<PageUser, Failure> {
    watching(api, page_user(api, headers, id)?)
}

pub(super) fn watching(api: &Api, user: PageUser) -> Result<PageUser, Failure> {
    if user.rights.remote_control < Access::View {
        active(api, &user, false);
        return Err(failure(
            "no-remote-control",
            StatusCode::FORBIDDEN,
            "The streamer has not let you use the remote control.",
        ));
    }
    active(api, &user, true);
    Ok(user)
}

pub(super) fn previewer(api: &Api, headers: &HeaderMap, id: &str) -> Result<PageUser, Failure> {
    let user = watcher(api, headers, id)?;
    if !user.rights.permits(Permission::Preview) {
        return Err(no_preview());
    }
    Ok(user)
}

fn no_preview() -> Failure {
    failure(
        "no-preview",
        StatusCode::FORBIDDEN,
        "The streamer has not let you see the stream preview.",
    )
}

pub(super) fn editor(api: &Api, headers: &HeaderMap, id: &str) -> Result<PageUser, Failure> {
    editing(api, page_user(api, headers, id)?)
}

pub(super) fn editing(api: &Api, user: PageUser) -> Result<PageUser, Failure> {
    active(api, &user, false);
    if !user.rights.permits(Permission::EditSettings) {
        return Err(failure(
            "no-edit-settings",
            StatusCode::FORBIDDEN,
            "The streamer has not let you edit the settings.",
        ));
    }
    Ok(user)
}

pub(super) fn counted<T>(api: &Api, name: &str, result: Result<T, Failure>) -> Result<T, Failure> {
    api.counters.bump(&match &result {
        Ok(_) => name.to_string(),
        Err(failure) => format!("{name}Failed:{}", failure.reason),
    });
    result
}

pub(super) fn viewer_message(message: Option<String>) -> Result<Option<String>, Failure> {
    let message = message
        .map(|message| message.trim().to_string())
        .filter(|message| !message.is_empty());
    if message
        .as_ref()
        .is_some_and(|message| message.chars().count() > 200)
    {
        return Err(failure(
            "invalid-message",
            StatusCode::BAD_REQUEST,
            "The message can be at most 200 characters.",
        ));
    }
    Ok(message)
}

pub(super) fn accepted() -> (StatusCode, Json<Value>) {
    (
        StatusCode::ACCEPTED,
        Json(Value::Object(Default::default())),
    )
}

pub(super) fn within_limit(
    limits: &Mutex<HashMap<String, Vec<Instant>>>,
    id: &str,
    max: usize,
) -> bool {
    let mut limits = limits.lock().unwrap();
    limits.retain(|_, sent| {
        sent.retain(|at| at.elapsed() < Duration::from_secs(60));
        !sent.is_empty()
    });
    let sent = limits.entry(id.to_string()).or_default();
    if sent.len() >= max {
        return false;
    }
    sent.push(Instant::now());
    true
}
