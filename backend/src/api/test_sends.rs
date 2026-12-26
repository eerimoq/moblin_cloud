use std::sync::Arc;

use anyhow::Result;
use axum::Json;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use log::info;
use serde::Deserialize;
use serde_json::Value;

use crate::accounts::Account;
use crate::deliveries;
use crate::effects::EFFECTS;
use crate::payments::MediaPlatform;
use crate::youtube;

use super::*;

#[derive(Deserialize)]
pub(super) struct TestRequest {
    #[serde(default)]
    message: Option<String>,
    #[serde(default)]
    effect: Option<String>,
    #[serde(default)]
    url: Option<String>,
    #[serde(default)]
    start: Option<u32>,
    #[serde(default)]
    seconds: Option<u32>,
}

fn test_page(
    api: &Api,
    headers: &HeaderMap,
    page_id: &str,
) -> Result<(String, Account, String), Failure> {
    let account = assistant(api, headers, page_id)?.signed_in.account;
    let request_id = test_request(api, page_id)?;
    Ok((page_id.to_string(), account, request_id))
}

fn test_request(api: &Api, page_id: &str) -> Result<String, Failure> {
    if !within_limit(&api.tests, page_id, 10) {
        return Err(failure(
            "too-many-tests",
            StatusCode::TOO_MANY_REQUESTS,
            "Too many tests. Try again in a minute.",
        ));
    }
    api.remote_control.new_request_id().ok_or(failure(
        "crashed",
        StatusCode::SERVICE_UNAVAILABLE,
        "The test could not be sent. Try again.",
    ))
}

fn moblin_not_connected() -> Failure {
    failure("offline", StatusCode::CONFLICT, "Connect Moblin first.")
}

pub(super) async fn handle_test_tip(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
    headers: HeaderMap,
    Json(request): Json<TestRequest>,
) -> Result<(StatusCode, Json<Value>), Failure> {
    let result = test_tip(&api, &headers, &page_id, request).await;
    counted(&api, "tipTests", result)
}

async fn test_tip(
    api: &Api,
    headers: &HeaderMap,
    page_id: &str,
    request: TestRequest,
) -> Result<(StatusCode, Json<Value>), Failure> {
    let (page_id, account, request_id) = test_page(api, headers, page_id)?;
    let settings = api.pages.get(&page_id);
    let amount = settings
        .tips()
        .and_then(|tips| tips.amounts.first().copied())
        .unwrap_or(500);
    info!("queued a test tip in request {request_id} for remote control streamer {page_id}");
    api.deliveries.add_test(
        page_id,
        request_id,
        deliveries::Item::Tip {
            user: account.name().to_string(),
            message: viewer_message(request.message)?.unwrap_or_default(),
            amount,
            currency: settings.currency().to_string(),
        },
    );
    Ok(accepted())
}

pub(super) async fn handle_test_spin(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
    headers: HeaderMap,
    Json(request): Json<TestRequest>,
) -> Result<(StatusCode, Json<Value>), Failure> {
    let result = test_spin(&api, &headers, &page_id, request).await;
    counted(&api, "spinTests", result)
}

async fn test_spin(
    api: &Api,
    headers: &HeaderMap,
    page_id: &str,
    request: TestRequest,
) -> Result<(StatusCode, Json<Value>), Failure> {
    let user = assistant(api, headers, page_id)?;
    send_test_spin(api, &user, request.message)?;
    Ok(accepted())
}

pub(super) fn send_test_spin(
    api: &Api,
    user: &PageUser,
    message: Option<String>,
) -> Result<(), Failure> {
    let page_id = &user.streamer.page_id;
    let request_id = test_request(api, page_id)?;
    if api.remote_control.wheel(page_id).is_none() {
        return Err(if api.remote_control.is_connected(page_id) {
            failure(
                "no-wheel",
                StatusCode::CONFLICT,
                "Pick a wheel of luck in Moblin's Moblin Cloud settings first.",
            )
        } else {
            moblin_not_connected()
        });
    }
    let spins = api
        .pages
        .get(page_id)
        .spin()
        .and_then(|spin| spin.options.first().map(|option| option.spins))
        .unwrap_or(1);
    info!("queued a test spin in request {request_id} for remote control streamer {page_id}");
    api.deliveries.add_test(
        page_id.clone(),
        request_id,
        deliveries::Item::Spin {
            user: user.signed_in.account.name().to_string(),
            message: viewer_message(message)?.unwrap_or_default(),
            spins,
        },
    );
    Ok(())
}

pub(super) async fn handle_test_effect(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
    headers: HeaderMap,
    Json(request): Json<TestRequest>,
) -> Result<(StatusCode, Json<Value>), Failure> {
    let result = test_effect(&api, &headers, &page_id, request).await;
    counted(&api, "effectTests", result)
}

async fn test_effect(
    api: &Api,
    headers: &HeaderMap,
    page_id: &str,
    request: TestRequest,
) -> Result<(StatusCode, Json<Value>), Failure> {
    let user = assistant(api, headers, page_id)?;
    let effect = request.effect.as_deref().unwrap_or(EFFECTS[0].id);
    send_test_effect(api, &user, effect, request.message)?;
    Ok(accepted())
}

pub(super) fn send_test_effect(
    api: &Api,
    user: &PageUser,
    effect: &str,
    message: Option<String>,
) -> Result<(), Failure> {
    let page_id = &user.streamer.page_id;
    let request_id = test_request(api, page_id)?;
    let effect = viewer_effect(effect)?;
    let message = viewer_message(message)?.unwrap_or_default();
    info!("queued a test effect in request {request_id} for remote control streamer {page_id}");
    api.deliveries.add_test(
        page_id.clone(),
        request_id,
        deliveries::Item::Effect {
            user: user.signed_in.account.name().to_string(),
            message,
            effect,
        },
    );
    Ok(())
}

pub(super) async fn handle_test_media(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
    headers: HeaderMap,
    Json(request): Json<TestRequest>,
) -> Result<(StatusCode, Json<Value>), Failure> {
    let result = test_media(&api, &headers, &page_id, request).await;
    counted(&api, "mediaTests", result)
}

async fn test_media(
    api: &Api,
    headers: &HeaderMap,
    page_id: &str,
    request: TestRequest,
) -> Result<(StatusCode, Json<Value>), Failure> {
    let user = assistant(api, headers, page_id)?;
    send_test_media(api, &user, request).await?;
    Ok(accepted())
}

impl TestRequest {
    pub(super) fn video(url: String, start: Option<u32>, seconds: Option<u32>) -> Self {
        Self {
            message: None,
            effect: None,
            url: Some(url),
            start,
            seconds,
        }
    }
}

pub(super) async fn send_test_media(
    api: &Api,
    user: &PageUser,
    request: TestRequest,
) -> Result<(), Failure> {
    let page_id = &user.streamer.page_id;
    let request_id = test_request(api, page_id)?;
    if api.remote_control.media_device(page_id).is_none() {
        return Err(if api.remote_control.is_connected(page_id) {
            failure(
                "no-media",
                StatusCode::CONFLICT,
                "Pick a browser widget for media share in Moblin's Moblin Cloud settings first.",
            )
        } else {
            moblin_not_connected()
        });
    }
    let message = viewer_message(request.message)?.unwrap_or_default();
    let link = request.url.as_deref().unwrap_or("dQw4w9WgXcQ");
    let user = user.signed_in.account.name().to_string();
    let item = match youtube::video_id(link) {
        Some(video) => {
            let start = request.start.or_else(|| youtube::start(link)).unwrap_or(0);
            let seconds = request.seconds.unwrap_or(600);
            if start > 24 * 60 * 60 || !(1..=600).contains(&seconds) {
                return Err(failure(
                    "invalid-video",
                    StatusCode::BAD_REQUEST,
                    "Enter a start time in the first 24 hours and a length from 1 to 600 seconds.",
                ));
            }
            deliveries::Item::Media {
                user,
                message,
                video,
                start,
                seconds,
                title: "Test".to_string(),
                platform: MediaPlatform::YouTube,
                link: None,
                thumbnail: None,
            }
        }
        None => video(api, 600, &VideoRequest::of(link.to_string()))
            .await?
            .delivery(user, message),
    };
    info!("queued a test video in request {request_id} for remote control streamer {page_id}");
    api.deliveries.add_test(page_id.clone(), request_id, item);
    api.remote_control.changes.notify(page_id, Change::Media);
    Ok(())
}

#[cfg(test)]
#[path = "tests/test_sends.rs"]
mod tests;
