use std::collections::HashSet;
use std::sync::Arc;

use anyhow::Result;
use axum::Json;
use axum::extract::{Path, Query, State};
use axum::http::{HeaderMap, StatusCode};
use log::{info, warn};
use serde::{Deserialize, Serialize};

use crate::access::SignInState;
use crate::accounts::{Account, AccountError, AccountOrder, AccountStats, Platform};
use crate::apps::AppStats;
use crate::counters::Counter;
use crate::deliveries;
use crate::limits::Limits;
use crate::rate_limit::RateLimitStats;
use crate::requests::RequestStats;
use crate::tool_calls::ToolCallStats;
use crate::traffic::TrafficStats;

use super::*;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct AdminStatsResponse {
    server: ServerStats,
    accounts: AccountStats,
    places: PlaceStats,
    moblin: MoblinStats,
    pending: PendingStats,
    database: DatabaseStats,
    counters: Vec<Counter>,
    tool_calls: ToolCallStats,
    apps: AppStats,
    sign_in: SignInState,
    banned: Vec<AccountSummary>,
    admins: Vec<AdminSummary>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct IdentitySummary {
    platform: Platform,
    user_id: String,
    login: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct AccountSummary {
    id: String,
    name: String,
    handle: String,
    avatar: Option<String>,
    identities: Vec<IdentitySummary>,
    premium: bool,
    banned: bool,
    verified: bool,
    signed_up: u64,
    last_used: u64,
}

fn account_summary(account: Account) -> AccountSummary {
    AccountSummary {
        premium: account.premium,
        banned: account.banned,
        verified: account.verified,
        signed_up: account.signed_up,
        last_used: account.last_used,
        name: account.shown_name().to_string(),
        avatar: account.avatar().map(str::to_string),
        identities: account
            .identities
            .into_iter()
            .map(|identity| IdentitySummary {
                platform: identity.platform,
                user_id: identity.user_id,
                login: identity.login,
            })
            .collect(),
        id: account.id,
        handle: account.handle,
    }
}

fn summaries(accounts: Vec<Account>) -> Vec<AccountSummary> {
    accounts.into_iter().map(account_summary).collect()
}

fn flag_error(error: AccountError) -> (StatusCode, String) {
    match error {
        AccountError::Unknown => (StatusCode::NOT_FOUND, "No such account.".to_string()),
        error => account_error(error),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct AdminSummary {
    platform: Platform,
    user_id: String,
    account: Option<AccountSummary>,
}

fn admins(api: &Api) -> Vec<AdminSummary> {
    let mut listed = HashSet::new();
    api.admins
        .iter()
        .filter_map(|key| {
            let (platform, user_id) = key.split_once(':')?;
            let platform = Platform::parse(platform)?;
            let account = api
                .accounts
                .account_of_identity(platform, user_id)
                .and_then(|id| api.accounts.get(&id));
            if let Some(account) = &account
                && !listed.insert(account.id.clone())
            {
                return None;
            }
            Some(AdminSummary {
                platform,
                user_id: user_id.to_string(),
                account: account.map(account_summary),
            })
        })
        .collect()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct ServerStats {
    version: &'static str,
    started: u64,
    now: u64,
    memory: Option<u64>,
    cpu: Option<f64>,
    cores: usize,
    limits: Limits,
    integrations: Integrations,
    requests: RequestStats,
    twitch_rate_limit: RateLimitStats,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Integrations {
    twitch: bool,
    kick: bool,
    google: bool,
    paypal: bool,
    stripe: bool,
}

fn resident_memory() -> Option<u64> {
    memory_stats::memory_stats().map(|stats| stats.physical_mem as u64)
}

#[derive(Serialize)]
pub(super) struct DatabaseStats {
    bytes: u64,
    files: Vec<DatabaseFile>,
    tables: Vec<DatabaseTable>,
}

#[derive(Serialize)]
pub(super) struct DatabaseTable {
    name: String,
    rows: u64,
}

#[derive(Serialize)]
pub(super) struct DatabaseFile {
    name: String,
    bytes: u64,
}

fn database_stats(database: &Database) -> DatabaseStats {
    let files: Vec<DatabaseFile> = database
        .files()
        .into_iter()
        .map(|(name, bytes)| DatabaseFile { name, bytes })
        .collect();
    DatabaseStats {
        bytes: files.iter().map(|file| file.bytes).sum(),
        files,
        tables: database
            .tables()
            .into_iter()
            .map(|(name, rows)| DatabaseTable { name, rows })
            .collect(),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct MoblinStats {
    connected_devices: usize,
    messages: TrafficStats,
    connected: Vec<ConnectedMoblin>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct ConnectedMoblin {
    account: AccountSummary,
    device: String,
    since: u64,
}

fn connected_moblins(api: &Api) -> Vec<ConnectedMoblin> {
    api.remote_control
        .newest_connected(10)
        .into_iter()
        .filter_map(|(page_id, device)| {
            let account = api.accounts.of_page(&page_id)?;
            let known = api
                .accounts
                .known_devices(&page_id)
                .into_iter()
                .find(|known| known.id == device)?;
            Some(ConnectedMoblin {
                account: account_summary(account),
                device: known.name,
                since: known.last_seen,
            })
        })
        .collect()
}

#[derive(Serialize)]
pub(super) struct PlaceStats {
    most: u64,
}

#[derive(Serialize)]
pub(super) struct PendingStats {
    orders: usize,
    deliveries: usize,
}

pub(super) async fn handle_admin_overview(
    State(api): State<Arc<Api>>,
    headers: HeaderMap,
) -> Result<Json<AdminStatsResponse>, (StatusCode, String)> {
    admin(&api, &headers)?;
    Ok(Json(admin_stats(&api)))
}

pub(super) fn admin_stats(api: &Api) -> AdminStatsResponse {
    AdminStatsResponse {
        server: ServerStats {
            version: option_env!("MOBLIN_CLOUD_VERSION").unwrap_or("dev"),
            started: api.started,
            now: deliveries::now(),
            memory: resident_memory(),
            cpu: api.cpu.usage(),
            cores: api.cpu.cores(),
            limits: Limits::now(),
            integrations: Integrations {
                twitch: api.auth.has(Platform::Twitch),
                kick: api.auth.has(Platform::Kick),
                google: api.auth.has(Platform::Google),
                paypal: api.paypal.is_some(),
                stripe: api.stripe.is_some(),
            },
            requests: api.requests.stats(),
            twitch_rate_limit: api.auth.twitch_rate_limit.stats(deliveries::now()),
        },
        accounts: api.accounts.stats(),
        places: PlaceStats {
            most: api.places.most(),
        },
        moblin: MoblinStats {
            connected_devices: api.remote_control.connected_count(),
            messages: api.remote_control.traffic.stats(),
            connected: connected_moblins(api),
        },
        pending: PendingStats {
            orders: api.orders.unfinished(),
            deliveries: api.deliveries.count(),
        },
        database: database_stats(&api.database),
        counters: api.counters.all(),
        tool_calls: api.tool_call_counts.stats(),
        apps: api.apps.stats(),
        sign_in: api.access.state(),
        banned: summaries(api.accounts.banned()),
        admins: admins(api),
    }
}

fn changed(
    result: rusqlite::Result<()>,
    api: &Api,
) -> Result<Json<SignInState>, (StatusCode, String)> {
    result.map_err(|error| {
        warn!("changing who may sign in failed: {error:#}");
        (
            StatusCode::SERVICE_UNAVAILABLE,
            "This is unavailable right now. Try again later.".to_string(),
        )
    })?;
    Ok(Json(api.access.state()))
}

#[derive(Deserialize)]
pub(super) struct RestrictRequest {
    restricted: bool,
}

pub(super) async fn handle_admin_sign_in(
    State(api): State<Arc<Api>>,
    headers: HeaderMap,
    Json(request): Json<RestrictRequest>,
) -> Result<Json<SignInState>, (StatusCode, String)> {
    let admin = admin(&api, &headers)?;
    info!(
        "account {} {} sign in to allowed accounts",
        admin.account.id,
        if request.restricted {
            "limited"
        } else {
            "opened"
        }
    );
    changed(api.access.set_restricted(request.restricted), &api)
}

pub(super) async fn handle_admin_sign_in_allow(
    State(api): State<Arc<Api>>,
    Path((platform, user_id)): Path<(String, String)>,
    headers: HeaderMap,
) -> Result<Json<SignInState>, (StatusCode, String)> {
    let admin = admin(&api, &headers)?;
    let platform = platform_of(&platform)?;
    let allowed = api.access.allow(platform, &user_id).map_err(|error| {
        warn!(
            "allowing {} user {user_id} failed: {error:#}",
            platform.title()
        );
        (
            StatusCode::SERVICE_UNAVAILABLE,
            "This is unavailable right now. Try again later.".to_string(),
        )
    })?;
    if !allowed {
        return Err((
            StatusCode::NOT_FOUND,
            "No one with that ID has asked to sign in or has an account.".to_string(),
        ));
    }
    info!(
        "account {} allowed {} user {user_id} to sign in",
        admin.account.id,
        platform.title()
    );
    Ok(Json(api.access.state()))
}

pub(super) async fn handle_admin_sign_in_remove(
    State(api): State<Arc<Api>>,
    Path((platform, user_id)): Path<(String, String)>,
    headers: HeaderMap,
) -> Result<Json<SignInState>, (StatusCode, String)> {
    let admin = admin(&api, &headers)?;
    let platform = platform_of(&platform)?;
    info!(
        "account {} stopped {} user {user_id} from signing in",
        admin.account.id,
        platform.title()
    );
    changed(api.access.remove(platform, &user_id), &api)
}

pub(super) async fn handle_admin_sign_in_dismiss(
    State(api): State<Arc<Api>>,
    Path((platform, user_id)): Path<(String, String)>,
    headers: HeaderMap,
) -> Result<Json<SignInState>, (StatusCode, String)> {
    let admin = admin(&api, &headers)?;
    let platform = platform_of(&platform)?;
    info!(
        "account {} dismissed the sign in request of {} user {user_id}",
        admin.account.id,
        platform.title()
    );
    changed(api.access.dismiss(platform, &user_id), &api)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) enum Only {
    Premium,
    Verified,
}

#[derive(Deserialize)]
pub(super) struct AccountsQuery {
    search: Option<String>,
    only: Option<Only>,
    #[serde(default)]
    order: AccountOrder,
    #[serde(default)]
    offset: u32,
}

pub(super) async fn handle_admin_accounts(
    State(api): State<Arc<Api>>,
    Query(query): Query<AccountsQuery>,
    headers: HeaderMap,
) -> Result<Json<Vec<AccountSummary>>, (StatusCode, String)> {
    admin(&api, &headers)?;
    Ok(Json(summaries(match (&query.search, query.only) {
        (Some(search), _) => api.accounts.search(search),
        (None, Some(Only::Premium)) => api.accounts.premium(query.order, query.offset),
        (None, Some(Only::Verified)) => api.accounts.verified(query.order, query.offset),
        (None, None) => api.accounts.listed(query.order, query.offset),
    })))
}

#[derive(Deserialize)]
pub(super) struct PremiumRequest {
    premium: bool,
}

pub(super) async fn handle_admin_account_premium(
    State(api): State<Arc<Api>>,
    Path(id): Path<String>,
    headers: HeaderMap,
    Json(request): Json<PremiumRequest>,
) -> Result<Json<AccountStats>, (StatusCode, String)> {
    let admin = admin(&api, &headers)?;
    let account = api
        .accounts
        .set_premium(&id, request.premium)
        .map_err(flag_error)?;
    info!(
        "account {} {} account {id} premium",
        admin.account.id,
        if request.premium { "made" } else { "stopped" }
    );
    api.changed(&account.page_id, Change::Account);
    Ok(Json(api.accounts.stats()))
}

#[derive(Deserialize)]
pub(super) struct BannedRequest {
    banned: bool,
}

pub(super) async fn handle_admin_account_banned(
    State(api): State<Arc<Api>>,
    Path(id): Path<String>,
    headers: HeaderMap,
    Json(request): Json<BannedRequest>,
) -> Result<Json<Vec<AccountSummary>>, (StatusCode, String)> {
    let admin = admin(&api, &headers)?;
    let account = api
        .accounts
        .get(&id)
        .ok_or_else(|| flag_error(AccountError::Unknown))?;
    if request.banned && is_admin(&api, &account) {
        return Err((
            StatusCode::CONFLICT,
            "An admin can't be banned.".to_string(),
        ));
    }
    let account = api
        .accounts
        .set_banned(&id, request.banned)
        .map_err(flag_error)?;
    info!(
        "account {} {} account {id}",
        admin.account.id,
        if request.banned {
            "banned"
        } else {
            "lifted the ban of"
        }
    );
    api.remote_control.disconnect(&account.page_id);
    api.places.forget_tiles();
    api.changed(&account.page_id, Change::Page);
    api.changed(&account.page_id, Change::Account);
    Ok(Json(summaries(api.accounts.banned())))
}

#[derive(Deserialize)]
pub(super) struct VerifiedRequest {
    verified: bool,
}

pub(super) async fn handle_admin_account_verified(
    State(api): State<Arc<Api>>,
    Path(id): Path<String>,
    headers: HeaderMap,
    Json(request): Json<VerifiedRequest>,
) -> Result<Json<AccountStats>, (StatusCode, String)> {
    let admin = admin(&api, &headers)?;
    let account = api
        .accounts
        .set_verified(&id, request.verified)
        .map_err(flag_error)?;
    info!(
        "account {} {} account {id}",
        admin.account.id,
        if request.verified {
            "verified"
        } else {
            "stopped verifying"
        }
    );
    api.places.forget_tiles();
    api.changed(&account.page_id, Change::Page);
    Ok(Json(api.accounts.stats()))
}

#[cfg(test)]
#[path = "tests/admin.rs"]
mod tests;
