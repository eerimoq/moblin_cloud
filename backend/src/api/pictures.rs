use std::sync::Arc;

use axum::Json;
use axum::extract::{Path, RawQuery, State};
use axum::http::{HeaderMap, StatusCode};
use reqwest::Url;
use serde_json::{Value, json};

use crate::accounts::Platform;
use crate::clips::is_slug;
use crate::pictures::Window;

use super::*;

pub(super) async fn handle_place_clips(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
    headers: HeaderMap,
    RawQuery(query): RawQuery,
) -> Result<Json<Value>, Failure> {
    let user = editor(&api, &headers, &page_id)?;
    let invalid = || {
        failure(
            "invalid-clips",
            StatusCode::UNPROCESSABLE_ENTITY,
            "Twitch clips are looked up for a date and at most 10 links.",
        )
    };
    let mut date = None;
    let mut end = None;
    let mut clips = Vec::new();
    let query = Url::parse(&format!("http://localhost/?{}", query.unwrap_or_default()))
        .map_err(|_| invalid())?;
    for (name, value) in query.query_pairs() {
        match name.as_ref() {
            "date" => date = Some(value.into_owned()),
            "endDate" => end = Some(value.into_owned()),
            "clip" if is_slug(&value) => clips.push(value.into_owned()),
            _ => return Err(invalid()),
        }
    }
    if clips.len() > 10 || (date.is_none() && end.is_some()) {
        return Err(invalid());
    }
    let window = date
        .map(|date| Window::of(&date, end.as_deref()).ok_or_else(invalid))
        .transpose()?;
    let channel = user
        .streamer
        .identity(Platform::Twitch)
        .map(|identity| identity.user_id.as_str())
        .zip(window.as_ref());
    if !api.auth.has(Platform::Twitch) || (channel.is_none() && clips.is_empty()) {
        return Ok(Json(json!({ "linked": [], "dated": [], "failed": false })));
    }
    if !within_limit(&api.lookups, &page_id, 10) {
        return Err(failure(
            "too-many-lookups",
            StatusCode::TOO_MANY_REQUESTS,
            "Too many lookups. Try again in a minute.",
        ));
    }
    let (linked, dated, failed) = api.auth.twitch_place_clips(channel, &clips).await;
    Ok(Json(
        json!({ "linked": linked, "dated": dated, "failed": failed }),
    ))
}

#[cfg(test)]
#[path = "tests/pictures.rs"]
mod tests;
