use std::sync::Arc;

use axum::Json;
use axum::extract::{Path, State};
use axum::http::header::CACHE_CONTROL;
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use serde_json::{Value, json};

use crate::accounts::Platform;
use crate::places::{NewPlace, Place, PlaceError, TileEntry};

use super::*;

fn place_error(error: PlaceError) -> Failure {
    match error {
        PlaceError::Invalid => failure(
            "invalid-place",
            StatusCode::UNPROCESSABLE_ENTITY,
            "A place needs a name of at most 100 characters, and its links must start with https://.",
        ),
        PlaceError::Full => failure(
            "too-many-places",
            StatusCode::CONFLICT,
            "A map has at most 500 places.",
        ),
        PlaceError::Unknown => failure(
            "no-place",
            StatusCode::NOT_FOUND,
            "This place is no longer on the map.",
        ),
        PlaceError::NotSaved => failure(
            "not-saved",
            StatusCode::SERVICE_UNAVAILABLE,
            "This is unavailable right now. Try again later.",
        ),
    }
}

pub(super) async fn handle_places(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
) -> Result<Json<Value>, StatusCode> {
    api.accounts
        .of_page(&page_id)
        .ok_or(StatusCode::NOT_FOUND)?;
    Ok(Json(json!({ "places": api.places.list(&page_id) })))
}

pub(super) async fn handle_place_tile(
    State(api): State<Arc<Api>>,
    Path((z, x, y)): Path<(u8, u32, u32)>,
) -> Result<Response, StatusCode> {
    let entries = api.places.tile(z, x, y).ok_or(StatusCode::NOT_FOUND)?;
    let pages = entries
        .iter()
        .filter_map(|entry| match entry {
            TileEntry::Place(pin) => Some(pin.page.as_str()),
            TileEntry::Cluster { .. } => None,
        })
        .collect();
    Ok((
        [(CACHE_CONTROL, "public, max-age=600")],
        Json(json!({ "places": *entries, "streamers": streamers(&api, pages) })),
    )
        .into_response())
}

fn streamers(api: &Api, mut pages: Vec<&str>) -> HashMap<String, Value> {
    pages.sort_unstable();
    pages.dedup();
    api.accounts
        .of_pages(&pages)
        .into_iter()
        .map(|(page, account)| {
            let streamer = json!({
                "twitch": public_identity(&account, Platform::Twitch),
                "kick": public_identity(&account, Platform::Kick),
            });
            (page, streamer)
        })
        .collect()
}

pub(super) async fn handle_latest_places(State(api): State<Arc<Api>>) -> Response {
    let places = api.places.latest();
    let streamers = streamers(
        &api,
        places.iter().map(|place| place.page.as_str()).collect(),
    );
    (
        [(CACHE_CONTROL, "public, max-age=600")],
        Json(json!({ "places": *places, "streamers": streamers })),
    )
        .into_response()
}

pub(super) async fn handle_place_add(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
    headers: HeaderMap,
    Json(request): Json<NewPlace>,
) -> Result<Json<Place>, Failure> {
    editor(&api, &headers, &page_id)?;
    let place = api.places.add(&page_id, request).map_err(place_error)?;
    api.remote_control.changes.notify(&page_id, Change::Page);
    Ok(Json(place))
}

pub(super) async fn handle_place_update(
    State(api): State<Arc<Api>>,
    Path((page_id, place_id)): Path<(String, String)>,
    headers: HeaderMap,
    Json(request): Json<NewPlace>,
) -> Result<Json<Place>, Failure> {
    editor(&api, &headers, &page_id)?;
    let place = api
        .places
        .update(&page_id, &place_id, request)
        .map_err(place_error)?;
    api.remote_control.changes.notify(&page_id, Change::Page);
    Ok(Json(place))
}

pub(super) async fn handle_place_remove(
    State(api): State<Arc<Api>>,
    Path((page_id, place_id)): Path<(String, String)>,
    headers: HeaderMap,
) -> Result<StatusCode, Failure> {
    editor(&api, &headers, &page_id)?;
    api.places
        .remove(&page_id, &place_id)
        .map_err(place_error)?;
    api.remote_control.changes.notify(&page_id, Change::Page);
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
#[path = "tests/places.rs"]
mod tests;
