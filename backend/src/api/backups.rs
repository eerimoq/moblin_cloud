use std::sync::Arc;

use axum::Json;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use log::info;
use serde_json::{Value, json};

use crate::accounts::Account;
use crate::backups::{Allowed, BackupError, Cause, Changes};

use super::*;

fn backup_error(error: BackupError) -> Failure {
    match error {
        BackupError::Unknown => failure(
            "no-backup",
            StatusCode::NOT_FOUND,
            "This backup no longer exists.",
        ),
        BackupError::Newer => failure(
            "newer-backup",
            StatusCode::UNPROCESSABLE_ENTITY,
            "This backup is from a newer Moblin Cloud.",
        ),
        BackupError::Currency => failure(
            "backup-currency",
            StatusCode::CONFLICT,
            "This backup has another currency. Turn off tips, the wheel, effects and videos before restoring it.",
        ),
        BackupError::NotSaved => failure(
            "not-saved",
            StatusCode::SERVICE_UNAVAILABLE,
            "This is unavailable right now. Try again later.",
        ),
    }
}

pub(super) fn backup_before(api: &Api, user: &PageUser) {
    let cause = if user.owner() {
        Cause::Streamer
    } else {
        Cause::Assistant
    };
    api.backups.before(&user.streamer.page_id, cause);
}

fn allowed(api: &Api, account: &Account) -> Allowed {
    Allowed {
        premium: account.premium,
        payable: payment_targets(api, account) != (None, None),
    }
}

pub(super) async fn handle_backups(
    State(api): State<Arc<Api>>,
    headers: HeaderMap,
) -> Result<Json<Value>, Failure> {
    let account = signed_in(&api, &headers)?.account;
    Ok(Json(json!({
        "backups": api.backups.list(&account.page_id),
        "kept": crate::backups::kept(account.premium),
    })))
}

pub(super) async fn handle_backup_changes(
    State(api): State<Arc<Api>>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Changes>, Failure> {
    let account = signed_in(&api, &headers)?.account;
    api.backups
        .changes(&account.page_id, &id, allowed(&api, &account))
        .map(Json)
        .map_err(backup_error)
}

pub(super) async fn handle_backup_restore(
    State(api): State<Arc<Api>>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<StatusCode, Failure> {
    let account = signed_in(&api, &headers)?.account;
    if !within_limit(&api.restores, &account.id, 10) {
        return Err(failure(
            "too-many-restores",
            StatusCode::TOO_MANY_REQUESTS,
            "Too many restores. Wait a minute and try again.",
        ));
    }
    let page_id = &account.page_id;
    api.backups
        .restore(page_id, &id, allowed(&api, &account))
        .map_err(backup_error)?;
    info!("{} restored a backup of page {page_id}", account.id);
    api.remote_control.changes.notify(page_id, Change::Page);
    api.remote_control.changes.notify(page_id, Change::Account);
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
#[path = "tests/backups.rs"]
mod tests;
