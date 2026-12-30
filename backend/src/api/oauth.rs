use std::sync::Arc;

use axum::extract::rejection::{FormRejection, JsonRejection};
use axum::extract::{Form, Query, State};
use axum::http::header::{CACHE_CONTROL, WWW_AUTHENTICATE};
use axum::http::{HeaderName, StatusCode};
use axum::response::Redirect;
use log::info;
use reqwest::Url;
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::apps::{App, AppClient, AppError, Authorization, NewApp};
use crate::auth::{CLIENT_PREFIX, REQUEST_PREFIX, challenge_of, is_challenge};

use super::*;

const REQUEST_LIFETIME: u64 = 600;
const TOKEN_LIFETIME: u64 = 3600;

fn mcp_url(api: &Api) -> String {
    format!("{}/mcp", api.auth.backend_url)
}

pub(super) async fn handle_protected_resource(State(api): State<Arc<Api>>) -> Json<Value> {
    Json(json!({
        "resource": mcp_url(&api),
        "resource_name": "Moblin Cloud",
        "authorization_servers": [api.auth.backend_url],
        "scopes_supported": ["read", "view", "control", "go_live", "preview", "edit_settings", "secrets", "moderate"],
        "bearer_methods_supported": ["header"],
    }))
}

pub(super) async fn handle_authorization_server(State(api): State<Arc<Api>>) -> Json<Value> {
    let url = &api.auth.backend_url;
    Json(json!({
        "issuer": url,
        "authorization_endpoint": format!("{url}/oauth/authorize"),
        "token_endpoint": format!("{url}/oauth/token"),
        "registration_endpoint": format!("{url}/oauth/register"),
        "revocation_endpoint": format!("{url}/oauth/revoke"),
        "scopes_supported": ["read", "view", "control", "go_live", "preview", "edit_settings", "secrets", "moderate"],
        "response_types_supported": ["code"],
        "response_modes_supported": ["query"],
        "grant_types_supported": ["authorization_code", "refresh_token"],
        "token_endpoint_auth_methods_supported": ["none"],
        "revocation_endpoint_auth_methods_supported": ["none"],
        "code_challenge_methods_supported": ["S256"],
        "client_id_metadata_document_supported": true,
        "authorization_response_iss_parameter_supported": true,
    }))
}

type OAuthFailure = (StatusCode, [(HeaderName, &'static str); 1], Json<Value>);

fn oauth_error(status: StatusCode, error: &str, description: &str) -> OAuthFailure {
    (
        status,
        [(CACHE_CONTROL, "no-store")],
        Json(json!({ "error": error, "error_description": description })),
    )
}

fn not_available() -> OAuthFailure {
    oauth_error(
        StatusCode::SERVICE_UNAVAILABLE,
        "temporarily_unavailable",
        "This is unavailable right now. Try again later.",
    )
}

#[derive(Deserialize)]
pub(super) struct Registration {
    client_name: Option<String>,
    #[serde(default)]
    redirect_uris: Vec<String>,
}

pub(super) async fn handle_oauth_register(
    State(api): State<Arc<Api>>,
    request: Result<Json<Registration>, JsonRejection>,
) -> Result<(StatusCode, [(HeaderName, &'static str); 1], Json<Value>), OAuthFailure> {
    let Ok(Json(request)) = request else {
        return Err(oauth_error(
            StatusCode::BAD_REQUEST,
            "invalid_client_metadata",
            "The registration is not valid.",
        ));
    };
    let client = AppClient::new(request.client_name.as_deref(), request.redirect_uris)
        .filter(|client| client.redirect_uris.iter().map(String::len).sum::<usize>() <= 2000)
        .ok_or_else(|| {
            oauth_error(
                StatusCode::BAD_REQUEST,
                "invalid_redirect_uri",
                "The redirect URIs must be https, or http on this computer.",
            )
        })?;
    Ok((
        StatusCode::CREATED,
        [(CACHE_CONTROL, "no-store")],
        Json(json!({
            "client_id": api.auth.signed(CLIENT_PREFIX, &client),
            "client_name": client.name,
            "redirect_uris": client.redirect_uris,
            "token_endpoint_auth_method": "none",
            "grant_types": ["authorization_code", "refresh_token"],
            "response_types": ["code"],
        })),
    ))
}

#[derive(Deserialize)]
pub(super) struct AuthorizeQuery {
    client_id: Option<String>,
    redirect_uri: Option<String>,
    response_type: Option<String>,
    code_challenge: Option<String>,
    code_challenge_method: Option<String>,
    state: Option<String>,
    resource: Option<String>,
}

#[derive(Serialize, Deserialize)]
struct AuthorizeRequest {
    client_id: String,
    name: String,
    redirect_uri: String,
    challenge: String,
    state: Option<String>,
    issued: u64,
}

fn redirect_with(api: &Api, uri: &str, state: Option<&str>, answer: (&str, &str)) -> String {
    let mut url = Url::parse(uri).expect("only valid redirect URIs are accepted");
    {
        let mut query = url.query_pairs_mut();
        query.append_pair(answer.0, answer.1);
        if let Some(state) = state {
            query.append_pair("state", state);
        }
        query.append_pair("iss", &api.auth.backend_url);
    }
    url.into()
}

pub(super) async fn handle_oauth_authorize(
    State(api): State<Arc<Api>>,
    Query(query): Query<AuthorizeQuery>,
) -> Result<Redirect, (StatusCode, &'static str)> {
    let client_id = query.client_id.unwrap_or_default();
    let client = match api.auth.opened(CLIENT_PREFIX, &client_id) {
        Some(client) => Some(client),
        None => api.apps.client(&client_id).await,
    }
    .ok_or((
        StatusCode::BAD_REQUEST,
        "Moblin Cloud does not know this app. Remove it there and add it again.",
    ))?;
    let redirect_uri = match query.redirect_uri {
        Some(uri) => uri,
        None if client.redirect_uris.len() == 1 => client.redirect_uris[0].clone(),
        None => String::new(),
    };
    if !client.redirects_to(&redirect_uri) {
        return Err((
            StatusCode::BAD_REQUEST,
            "This app asked to return to an address it has not registered.",
        ));
    }
    let state = query.state;
    let refused = |error: &str| {
        Ok(Redirect::to(&redirect_with(
            &api,
            &redirect_uri,
            state.as_deref(),
            ("error", error),
        )))
    };
    if query.response_type.as_deref() != Some("code") {
        return refused("unsupported_response_type");
    }
    let challenge = query.code_challenge.unwrap_or_default();
    if query.code_challenge_method.as_deref() != Some("S256")
        || !is_challenge(&challenge)
        || state.as_ref().is_some_and(|state| state.len() > 2000)
    {
        return refused("invalid_request");
    }
    if !is_mcp(&api, query.resource.as_deref()) {
        return refused("invalid_target");
    }
    let request = api.auth.signed(
        REQUEST_PREFIX,
        &AuthorizeRequest {
            client_id,
            name: client.name,
            redirect_uri,
            challenge,
            state,
            issued: crate::deliveries::now(),
        },
    );
    Ok(Redirect::to(&format!(
        "{}/connect/#request={request}",
        api.auth.frontend_url
    )))
}

fn is_mcp(api: &Api, resource: Option<&str>) -> bool {
    resource.is_none_or(|resource| resource.trim_end_matches('/') == mcp_url(api))
}

fn authorize_request(api: &Api, request: &str) -> Result<AuthorizeRequest, Failure> {
    api.auth
        .opened::<AuthorizeRequest>(REQUEST_PREFIX, request)
        .filter(|request| request.issued + REQUEST_LIFETIME > crate::deliveries::now())
        .ok_or(failure(
            "expired",
            StatusCode::GONE,
            "This took too long. Go back to the app and connect it again.",
        ))
}

fn address_of(uri: &str) -> String {
    Url::parse(uri)
        .ok()
        .and_then(|url| {
            let host = url.host_str()?.to_string();
            Some(match url.port() {
                Some(port) if !crate::apps::is_loopback(&url) => format!("{host}:{port}"),
                _ => host,
            })
        })
        .unwrap_or_default()
}

#[derive(Deserialize)]
pub(super) struct ConnectionRequest {
    request: String,
}

pub(super) async fn handle_app_request(
    State(api): State<Arc<Api>>,
    headers: HeaderMap,
    Json(body): Json<ConnectionRequest>,
) -> Result<Json<Value>, Failure> {
    signed_in(&api, &headers)?;
    let request = authorize_request(&api, &body.request)?;
    Ok(Json(json!({
        "name": request.name,
        "address": address_of(&request.redirect_uri),
        "local": Url::parse(&request.redirect_uri).is_ok_and(|url| crate::apps::is_loopback(&url)),
    })))
}

#[derive(Deserialize)]
pub(super) struct ConnectRequest {
    request: String,
    permissions: Option<Permissions>,
}

pub(super) async fn handle_app_connect(
    State(api): State<Arc<Api>>,
    headers: HeaderMap,
    Json(body): Json<ConnectRequest>,
) -> Result<Json<Value>, Failure> {
    let account = signed_in(&api, &headers)?.account;
    let request = authorize_request(&api, &body.request)?;
    let state = request.state.as_deref();
    let Some(permissions) = body.permissions else {
        return Ok(Json(json!({
            "redirect": redirect_with(&api, &request.redirect_uri, state, ("error", "access_denied")),
        })));
    };
    let code = api.auth.random_token().filter(|code| {
        api.apps.add_code(
            code,
            Authorization {
                client_id: request.client_id.clone(),
                redirect_uri: request.redirect_uri.clone(),
                challenge: request.challenge.clone(),
                account: account.id.clone(),
                sessions: account.sessions,
                name: request.name.clone(),
                permissions: permissions.normalize(),
            },
        )
    });
    let Some(code) = code else {
        return Err(failure(
            "crashed",
            StatusCode::SERVICE_UNAVAILABLE,
            "Something went wrong. Try again.",
        ));
    };
    info!("{} let app {:?} connect", account.id, request.name);
    Ok(Json(json!({
        "redirect": redirect_with(&api, &request.redirect_uri, state, ("code", &code)),
    })))
}

#[derive(Deserialize)]
pub(super) struct TokenRequest {
    grant_type: Option<String>,
    code: Option<String>,
    redirect_uri: Option<String>,
    client_id: Option<String>,
    code_verifier: Option<String>,
    refresh_token: Option<String>,
    resource: Option<String>,
}

pub(super) async fn handle_oauth_token(
    State(api): State<Arc<Api>>,
    request: Result<Form<TokenRequest>, FormRejection>,
) -> Result<([(HeaderName, &'static str); 1], Json<Value>), OAuthFailure> {
    let invalid_grant = |text: &str| oauth_error(StatusCode::BAD_REQUEST, "invalid_grant", text);
    let Ok(Form(request)) = request else {
        return Err(oauth_error(
            StatusCode::BAD_REQUEST,
            "invalid_request",
            "The request must be a form.",
        ));
    };
    if !is_mcp(&api, request.resource.as_deref()) {
        return Err(oauth_error(
            StatusCode::BAD_REQUEST,
            "invalid_target",
            "Tokens are only for Moblin Cloud's MCP server.",
        ));
    }
    let client_id = request.client_id.unwrap_or_default();
    let secret = api.auth.random_token().ok_or_else(not_available)?;
    let app = match request.grant_type.as_deref() {
        Some("authorization_code") => {
            let authorization = api
                .apps
                .take_code(&request.code.unwrap_or_default())
                .filter(|authorization| {
                    authorization.client_id == client_id
                        && request
                            .redirect_uri
                            .is_none_or(|uri| uri == authorization.redirect_uri)
                        && challenge_of(&request.code_verifier.unwrap_or_default())
                            == authorization.challenge
                })
                .ok_or_else(|| invalid_grant("The code is not valid any more."))?;
            if !still_signed_in(&api, &authorization.account, authorization.sessions) {
                return Err(invalid_grant("The account is signed out."));
            }
            api.apps
                .add(
                    &authorization.account,
                    authorization.sessions,
                    NewApp {
                        name: &authorization.name,
                        client: Some((&client_id, &address_of(&authorization.redirect_uri))),
                        permissions: authorization.permissions,
                        secret: &secret,
                    },
                )
                .map_err(|error| match error {
                    AppError::TooMany => {
                        invalid_grant("The account has too many apps. Disconnect one first.")
                    }
                    AppError::NotSaved => not_available(),
                })?
        }
        Some("refresh_token") => api
            .apps
            .refresh(
                &request.refresh_token.unwrap_or_default(),
                &client_id,
                &secret,
            )
            .map_err(|_| not_available())?
            .filter(|app| still_signed_in(&api, &app.account, app.sessions))
            .ok_or_else(|| invalid_grant("The app is disconnected."))?,
        _ => {
            return Err(oauth_error(
                StatusCode::BAD_REQUEST,
                "unsupported_grant_type",
                "Only authorization_code and refresh_token are supported.",
            ));
        }
    };
    Ok((
        [(CACHE_CONTROL, "no-store")],
        Json(json!({
            "access_token": api.auth.token_of_app(&app.id),
            "token_type": "Bearer",
            "expires_in": TOKEN_LIFETIME,
            "refresh_token": secret,
            "scope": app.permissions.scope(),
        })),
    ))
}

#[derive(Deserialize)]
pub(super) struct RevokeRequest {
    token: String,
}

pub(super) async fn handle_oauth_revoke(
    State(api): State<Arc<Api>>,
    Form(request): Form<RevokeRequest>,
) -> Result<StatusCode, OAuthFailure> {
    if let Some(app) = api
        .auth
        .app_of(&request.token, TOKEN_LIFETIME)
        .and_then(|id| api.apps.get(&id))
    {
        api.apps
            .remove(&app.account, &app.id)
            .map_err(|_| not_available())?;
    } else {
        api.apps
            .revoke(&request.token)
            .map_err(|_| not_available())?;
    }
    Ok(StatusCode::OK)
}

fn app_account(api: &Api, account: &str, sessions: u64) -> Option<Account> {
    api.accounts.get(account).filter(|account| {
        account.sessions == sessions && !account.banned && may_sign_in(api, account)
    })
}

fn still_signed_in(api: &Api, account: &str, sessions: u64) -> bool {
    app_account(api, account, sessions).is_some()
}

pub(super) fn app_of(api: &Api, headers: &HeaderMap) -> Option<(App, Account)> {
    let token = bearer(headers)?;
    let app = match api.auth.app_of(token, TOKEN_LIFETIME) {
        Some(id) => api.apps.get(&id)?,
        None => api.apps.of_token(token)?,
    };
    let account = app_account(api, &app.account, app.sessions)?;
    Some((app, account))
}

pub(super) fn app_not_signed_in(api: &Api) -> Response {
    (
        StatusCode::UNAUTHORIZED,
        [(
            WWW_AUTHENTICATE,
            format!(
                "Bearer resource_metadata=\"{}/.well-known/oauth-protected-resource/mcp\"",
                api.auth.backend_url
            ),
        )],
        Json(json!({ "error": "invalid_token" })),
    )
        .into_response()
}

#[cfg(test)]
#[path = "tests/oauth.rs"]
mod tests;
