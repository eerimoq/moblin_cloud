use std::sync::Arc;

use axum::extract::{Path, State};
use log::info;
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::apps::{App, AppError, NewApp};

use super::*;

const TOKEN_PREFIX: &str = "moblin_";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppResponse {
    id: String,
    name: String,
    address: Option<String>,
    permissions: Permissions,
    created_at: u64,
    last_used: Option<u64>,
}

fn apps_response(api: &Api, account: &Account) -> Value {
    let apps: Vec<AppResponse> = api
        .apps
        .list(account)
        .into_iter()
        .map(|app: App| AppResponse {
            id: app.id,
            name: app.name,
            address: app.address,
            permissions: app.permissions,
            created_at: app.created_at,
            last_used: app.last_used,
        })
        .collect();
    json!({ "url": format!("{}/mcp", api.auth.backend_url), "apps": apps })
}

fn app_error(error: AppError) -> Failure {
    match error {
        AppError::TooMany => failure(
            "too-many-apps",
            StatusCode::CONFLICT,
            "You have too many apps. Disconnect one first.",
        ),
        AppError::NotSaved => failure(
            "not-saved",
            StatusCode::SERVICE_UNAVAILABLE,
            "This is unavailable right now. Try again later.",
        ),
    }
}

pub(super) async fn handle_apps(
    State(api): State<Arc<Api>>,
    headers: HeaderMap,
) -> Result<Json<Value>, Failure> {
    let account = signed_in(&api, &headers)?.account;
    Ok(Json(apps_response(&api, &account)))
}

#[derive(Deserialize)]
pub(super) struct AppTokenRequest {
    name: String,
    permissions: Permissions,
}

pub(super) async fn handle_app_token(
    State(api): State<Arc<Api>>,
    headers: HeaderMap,
    Json(request): Json<AppTokenRequest>,
) -> Result<Json<Value>, Failure> {
    let account = signed_in(&api, &headers)?.account;
    let name = request.name.trim();
    if name.is_empty() || name.chars().count() > 50 || name.chars().any(char::is_control) {
        return Err(failure(
            "invalid-name",
            StatusCode::BAD_REQUEST,
            "The name must be 1 to 50 characters.",
        ));
    }
    let token = api
        .auth
        .random_token()
        .map(|token| format!("{TOKEN_PREFIX}{token}"))
        .ok_or(failure(
            "crashed",
            StatusCode::SERVICE_UNAVAILABLE,
            "Something went wrong. Try again.",
        ))?;
    api.apps
        .add(
            &account.id,
            account.sessions,
            NewApp {
                name,
                client: None,
                permissions: request.permissions,
                secret: &token,
            },
        )
        .map_err(app_error)?;
    info!("{} created an app token", account.id);
    let mut response = apps_response(&api, &account);
    response["token"] = json!(token);
    Ok(Json(response))
}

pub(super) async fn handle_app_permissions(
    State(api): State<Arc<Api>>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(permissions): Json<Permissions>,
) -> Result<Json<Value>, Failure> {
    let account = signed_in(&api, &headers)?.account;
    if !api
        .apps
        .permit(&account.id, &id, permissions)
        .map_err(app_error)?
    {
        return Err(failure(
            "not-found",
            StatusCode::NOT_FOUND,
            "This app is not connected any more.",
        ));
    }
    info!("{} changed what app {id} may do", account.id);
    Ok(Json(apps_response(&api, &account)))
}

pub(super) async fn handle_app_remove(
    State(api): State<Arc<Api>>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>, Failure> {
    let account = signed_in(&api, &headers)?.account;
    if api.apps.remove(&account.id, &id).map_err(app_error)? {
        info!("{} disconnected app {id}", account.id);
    }
    Ok(Json(apps_response(&api, &account)))
}

#[cfg(test)]
#[path = "tests/apps.rs"]
mod tests;
