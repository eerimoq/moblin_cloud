use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use axum::http::header::AUTHORIZATION;
use axum::http::{HeaderMap, StatusCode};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde_json::{Value, json};

use super::serve_local;
use crate::auth::GoogleApp;

pub(crate) type GoogleTokens = Arc<Mutex<Vec<HashMap<String, String>>>>;

pub(crate) async fn start_google() -> (GoogleApp, GoogleTokens) {
    let tokens = GoogleTokens::default();
    let router = Router::new()
        .route(
            "/token",
            post({
                let tokens = tokens.clone();
                move |axum::Form(form): axum::Form<HashMap<String, String>>| async move {
                    let code = form["code"].clone();
                    tokens.lock().unwrap().push(form);
                    Json(json!({"access_token": code, "token_type": "Bearer", "expires_in": 3599}))
                }
            }),
        )
        .route(
            "/v1/userinfo",
            get(|headers: HeaderMap| async move {
                match headers[AUTHORIZATION].to_str().unwrap() {
                    "Bearer google-a" => (
                        StatusCode::OK,
                        Json(json!({
                            "sub": "100000000000000000001",
                            "name": "Erik Lastname",
                            "email": "erik@example.com",
                            "picture": "https://lh3.googleusercontent.com/a/erik",
                        })),
                    ),
                    "Bearer google-b" => (
                        StatusCode::OK,
                        Json(json!({
                            "sub": "100000000000000000002",
                            "picture": "http://lh3.googleusercontent.com/a/other",
                        })),
                    ),
                    "Bearer google-empty" => (StatusCode::OK, Json(json!({"sub": ""}))),
                    _ => (StatusCode::UNAUTHORIZED, Json(Value::Null)),
                }
            }),
        );
    let address = serve_local(router).await;
    (
        GoogleApp::at(
            &format!("http://{address}"),
            "gid".to_string(),
            "gsecret".to_string(),
        ),
        tokens,
    )
}
