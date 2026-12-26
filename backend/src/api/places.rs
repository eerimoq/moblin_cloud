use std::sync::Arc;

use axum::Json;
use axum::extract::{Path, Query, State};
use axum::http::header::{CACHE_CONTROL, CONTENT_TYPE};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::accounts::{Account, Platform};
use crate::auto_clips::{Target, share};
use crate::clips::{KickClip, kick_clip};
use crate::pages::ACCENTS;
use crate::places::{
    Days, Latest, Link, NewPlace, Place, PlaceError, Tile, TileEntry, View, is_date,
};

use super::*;

const PLACE_RULES: &str = "A place needs a name of at most 100 characters, its links must start with https://, its picture must be a link to an image and it takes at most 10 tags of at most 30 characters.";

fn place_error(error: PlaceError) -> Failure {
    match error {
        PlaceError::Invalid => failure(
            "invalid-place",
            StatusCode::UNPROCESSABLE_ENTITY,
            PLACE_RULES,
        ),
        PlaceError::InvalidAt(index) => failure(
            "invalid-place",
            StatusCode::UNPROCESSABLE_ENTITY,
            &format!("Place {} can't be added. {PLACE_RULES}", index + 1),
        ),
        PlaceError::Full(limit) => failure(
            "too-many-places",
            StatusCode::CONFLICT,
            &format!("At most {limit} places can be added."),
        ),
        PlaceError::Undated => failure(
            "undated-place",
            StatusCode::UNPROCESSABLE_ENTITY,
            "A published place needs a date.",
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

pub(super) fn moblin_place_error(error: PlaceError) -> String {
    match error {
        PlaceError::Invalid | PlaceError::InvalidAt(_) => {
            "A place needs a name of at most 100 characters.".to_string()
        }
        PlaceError::Full(limit) => format!("At most {limit} places can be added."),
        PlaceError::Undated => "A published place needs a date.".to_string(),
        PlaceError::Unknown => "This place is no longer on the map.".to_string(),
        PlaceError::NotSaved => "This is unavailable right now. Try again later.".to_string(),
    }
}

pub(super) async fn handle_places(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
) -> Result<Response, StatusCode> {
    api.accounts
        .of_page(&page_id)
        .ok_or(StatusCode::NOT_FOUND)?;
    Ok((
        [(CONTENT_TYPE, "application/json")],
        api.places.list_json(&page_id, false),
    )
        .into_response())
}

pub(super) async fn handle_own_places(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
    headers: HeaderMap,
) -> Result<Response, Failure> {
    editor(&api, &headers, &page_id)?;
    let mut places = api.places.list_json(&page_id, true);
    if let Some(current) = api.places.current(&page_id, crate::deliveries::now()) {
        places.pop();
        places.push_str(&format!(",\"current\":{}}}", json!(current.id)));
    }
    Ok(([(CONTENT_TYPE, "application/json")], places).into_response())
}

#[derive(Deserialize)]
pub(super) struct Search {
    prefix: Option<String>,
}

pub(super) async fn handle_place_tags(
    State(api): State<Arc<Api>>,
    Query(search): Query<Search>,
) -> Response {
    let tags = api
        .places
        .tags(search.prefix.as_deref().unwrap_or_default());
    (
        [(CACHE_CONTROL, "public, max-age=600")],
        Json(json!({ "tags": tags })),
    )
        .into_response()
}

pub(super) async fn handle_place_streamers(
    State(api): State<Arc<Api>>,
    Query(search): Query<Search>,
) -> Response {
    let streamers: Vec<Value> = api
        .accounts
        .mapped(search.prefix.as_deref().unwrap_or_default())
        .into_iter()
        .map(|(account, accent)| {
            let mut streamer = streamer(&account, accent);
            streamer["page"] = json!(account.page_id);
            streamer
        })
        .collect();
    (
        [(CACHE_CONTROL, "public, max-age=600")],
        Json(json!({ "streamers": streamers })),
    )
        .into_response()
}

#[derive(Serialize)]
struct TileAnswer<'a> {
    #[serde(flatten)]
    tile: &'a Tile,
    streamers: HashMap<String, Value>,
}

struct TileFilters {
    tags: Vec<String>,
    days: Days,
    verified: bool,
    updated: bool,
    view: HashMap<String, f64>,
}

fn tile_filters(filter: Vec<(String, String)>) -> Option<TileFilters> {
    let mut filters = TileFilters {
        tags: Vec::new(),
        days: Days::default(),
        verified: false,
        updated: false,
        view: HashMap::new(),
    };
    for (name, value) in filter {
        match name.as_str() {
            "tag" => filters.tags.push(value),
            "from" | "to" | "after" if !is_date(&value) => return None,
            "from" => filters.days.from = Some(value),
            "to" => filters.days.to = Some(value),
            "after" => filters.days.after = Some(value),
            "verified" => filters.verified = value == "true",
            "sort" => filters.updated = value == "updated",
            "west" | "south" | "east" | "north" => {
                filters.view.insert(name, value.parse().ok()?);
            }
            _ => {}
        }
    }
    Some(filters)
}

pub(super) async fn handle_place_tile(
    State(api): State<Arc<Api>>,
    Path((z, x, y)): Path<(u8, u32, u32)>,
    Query(filter): Query<Vec<(String, String)>>,
) -> Result<Response, StatusCode> {
    let filters = tile_filters(filter).ok_or(StatusCode::NOT_FOUND)?;
    let tile = api
        .places
        .tile((z, x, y), &filters.tags, &filters.days, filters.verified)
        .ok_or(StatusCode::NOT_FOUND)?;
    let pages = tile
        .places
        .iter()
        .flat_map(|entry| match entry {
            TileEntry::Place(pin) => vec![pin.page.as_str()],
            TileEntry::Cluster { pages, .. } => pages.iter().map(String::as_str).collect(),
        })
        .collect();
    let streamers = streamers(&api, pages);
    Ok((
        [(CACHE_CONTROL, "public, max-age=600")],
        Json(TileAnswer {
            tile: &tile,
            streamers,
        }),
    )
        .into_response())
}

#[derive(Serialize)]
struct LatestAnswer<'a> {
    #[serde(flatten)]
    latest: &'a Latest,
    streamers: HashMap<String, Value>,
}

pub(super) async fn handle_place_latest(
    State(api): State<Arc<Api>>,
    Query(filter): Query<Vec<(String, String)>>,
) -> Result<Response, StatusCode> {
    let filters = tile_filters(filter).ok_or(StatusCode::NOT_FOUND)?;
    let side = |name: &str| filters.view.get(name).copied().ok_or(StatusCode::NOT_FOUND);
    let view = View::new(side("west")?, side("south")?, side("east")?, side("north")?)
        .ok_or(StatusCode::NOT_FOUND)?;
    let latest = api.places.latest(
        view,
        &filters.tags,
        &filters.days,
        filters.verified,
        filters.updated,
    );
    let pages = latest
        .latest
        .iter()
        .map(|pin| pin.page.as_str())
        .chain(
            latest
                .travelers
                .iter()
                .map(|traveler| traveler.page.as_str()),
        )
        .collect();
    let streamers = streamers(&api, pages);
    Ok((
        [(CACHE_CONTROL, "public, max-age=600")],
        Json(LatestAnswer {
            latest: &latest,
            streamers,
        }),
    )
        .into_response())
}

pub(super) async fn handle_place_countries(
    State(api): State<Arc<Api>>,
    Query(filter): Query<Vec<(String, String)>>,
) -> Result<Response, StatusCode> {
    let filters = tile_filters(filter).ok_or(StatusCode::NOT_FOUND)?;
    let countries = api
        .places
        .visited(&filters.tags, &filters.days, filters.verified);
    Ok(([(CACHE_CONTROL, "public, max-age=600")], Json(countries)).into_response())
}

pub async fn watch_live(api: Arc<Api>) {
    loop {
        if api.auth.has(Platform::Twitch) {
            api.live.check(&api.auth, crate::deliveries::now()).await;
        }
        tokio::time::sleep(api.timing.live).await;
    }
}

pub async fn watch_clips(api: Arc<Api>) {
    loop {
        let started = tokio::time::Instant::now();
        if api.auth.has(Platform::Twitch) {
            let targets = api.auto_clips.targets(crate::deliveries::now());
            let pause = api.timing.clips / targets.len().max(1) as u32;
            for target in targets {
                add_clips(&api, &target).await;
                tokio::time::sleep(pause).await;
            }
        }
        tokio::time::sleep_until(started + api.timing.clips).await;
    }
}

async fn add_clips(api: &Api, target: &Target) {
    let Some(window) = target.window() else {
        return;
    };
    let clips = match api
        .auth
        .twitch_channel_clips(&target.user_id, &window)
        .await
    {
        Ok(clips) => {
            api.auto_clips.checked(target, crate::deliveries::now());
            clips
        }
        Err(error) => {
            warn!("{error:#}");
            return;
        }
    };
    let mut changed = false;
    for (place, clips) in share(&target.places, clips) {
        match api.auto_clips.add(&target.page, &place, &clips) {
            Ok(added) => changed |= added,
            Err(error) => warn!("failed to add clips to place {place}: {error:#}"),
        }
    }
    if changed {
        api.remote_control
            .changes
            .notify(&target.page, Change::Page);
    }
}

#[derive(Deserialize)]
pub(super) struct AutoClipsRequest {
    enabled: bool,
}

pub(super) async fn handle_place_auto_clips(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
    headers: HeaderMap,
    Json(request): Json<AutoClipsRequest>,
) -> Result<Json<Value>, Failure> {
    let user = editor(&api, &headers, &page_id)?;
    let streamer = &user.streamer;
    if request.enabled && !streamer.auto_clips {
        if !streamer.premium {
            return Err(failure(
                "not-premium",
                StatusCode::FORBIDDEN,
                "Adding clips automatically is only for premium accounts.",
            ));
        }
        if streamer.identity(Platform::Twitch).is_none() {
            return Err(failure(
                "no-twitch",
                StatusCode::UNPROCESSABLE_ENTITY,
                "Clips are only added from a Twitch channel. Link your Twitch account first.",
            ));
        }
    }
    let account = api
        .accounts
        .set_auto_clips(&streamer.id, request.enabled)
        .map_err(|_| {
            failure(
                "not-saved",
                StatusCode::SERVICE_UNAVAILABLE,
                "This is unavailable right now. Try again later.",
            )
        })?;
    api.remote_control.changes.notify(&page_id, Change::Account);
    if account.auto_clips
        && api.auth.has(Platform::Twitch)
        && within_limit(&api.lookups, &page_id, 10)
    {
        let api = api.clone();
        tokio::spawn(async move {
            let targets = api.auto_clips.targets(crate::deliveries::now());
            if let Some(target) = targets.iter().find(|target| target.page == page_id) {
                add_clips(&api, target).await;
            }
        });
    }
    Ok(Json(json!({ "autoClips": account.auto_clips })))
}

pub(super) async fn handle_live_places(State(api): State<Arc<Api>>) -> Response {
    let streams = api.live.streams();
    let streamers = streamers(
        &api,
        streams.iter().map(|stream| stream.page.as_str()).collect(),
    );
    (
        [(CACHE_CONTROL, "public, max-age=60")],
        Json(json!({ "streams": *streams, "streamers": streamers })),
    )
        .into_response()
}

fn streamers(api: &Api, mut pages: Vec<&str>) -> HashMap<String, Value> {
    pages.sort_unstable();
    pages.dedup();
    api.accounts
        .of_pages(&pages)
        .into_iter()
        .map(|(page, (account, accent))| (page, streamer(&account, accent)))
        .collect()
}

fn streamer(account: &Account, accent: Option<String>) -> Value {
    json!({
        "twitch": public_identity(account, Platform::Twitch),
        "kick": public_identity(account, Platform::Kick),
        "name": account.shown_name(),
        "handle": account.handle,
        "accent": accent.as_deref().unwrap_or(ACCENTS[0]),
        "verified": account.verified,
    })
}

async fn add_thumbnails(api: &Api, page: &str, place: Option<&str>, links: &mut [Link]) {
    let known = place
        .map(|place| api.places.thumbnails(page, place))
        .unwrap_or_default();
    let mut asking = api.auth.has(Platform::Kick);
    for link in links {
        link.thumbnail = None;
        let Some(clip) = kick_clip(&link.url) else {
            continue;
        };
        if let Some(thumbnail) = known
            .get(link.url.trim())
            .cloned()
            .or_else(|| remembered_thumbnail(api, &clip))
        {
            link.thumbnail = Some(thumbnail);
            continue;
        }
        if !asking || !within_limit(&api.lookups, &format!("kick:{page}"), 10) {
            continue;
        }
        match kick_thumbnail(api, &clip).await {
            Some(thumbnail) => link.thumbnail = thumbnail,
            None => asking = false,
        }
    }
}

fn remembered_thumbnail(api: &Api, clip: &KickClip) -> Option<String> {
    api.kick_thumbnails
        .lock()
        .unwrap()
        .get(&format!("{}/{}", clip.channel, clip.id))
        .cloned()
}

#[derive(Deserialize)]
pub(super) struct KickLink {
    link: String,
}

pub(super) async fn handle_place_kick_thumbnail(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
    headers: HeaderMap,
    Query(query): Query<KickLink>,
) -> Result<Json<Value>, Failure> {
    editor(&api, &headers, &page_id)?;
    let Some(clip) = kick_clip(&query.link) else {
        return Ok(Json(json!({ "thumbnail": null })));
    };
    let mut thumbnail = remembered_thumbnail(&api, &clip);
    if thumbnail.is_none()
        && api.auth.has(Platform::Kick)
        && within_limit(&api.lookups, &format!("kick:{page_id}"), 10)
    {
        thumbnail = kick_thumbnail(&api, &clip).await.flatten();
        if let Some(thumbnail) = &thumbnail {
            let mut remembered = api.kick_thumbnails.lock().unwrap();
            if remembered.len() >= 1000 {
                remembered.clear();
            }
            remembered.insert(format!("{}/{}", clip.channel, clip.id), thumbnail.clone());
        }
    }
    Ok(Json(json!({ "thumbnail": thumbnail })))
}

async fn kick_thumbnail(api: &Api, clip: &KickClip) -> Option<Option<String>> {
    let lookup = api.auth.kick_clip_thumbnail(clip);
    match tokio::time::timeout(Duration::from_secs(5), lookup).await {
        Ok(Ok(thumbnail)) => Some(thumbnail),
        Ok(Err(error)) => {
            warn!("failed to look up Kick clip {}: {error:#}", clip.id);
            None
        }
        Err(_) => {
            warn!("Kick did not answer for clip {}", clip.id);
            None
        }
    }
}

pub async fn add_kick_thumbnails(api: Arc<Api>, pause: Duration) {
    if !api.auth.has(Platform::Kick) {
        return;
    }
    for (place, url) in api.places.without_thumbnail() {
        let Some(clip) = kick_clip(&url) else {
            continue;
        };
        match kick_thumbnail(&api, &clip).await {
            Some(Some(thumbnail)) => {
                if let Err(error) = api.places.set_thumbnail(&place, &url, &thumbnail) {
                    warn!(
                        "failed to save the thumbnail of Kick clip {}: {error:#}",
                        clip.id
                    );
                }
            }
            Some(None) => {}
            None => return,
        }
        tokio::time::sleep(pause).await;
    }
}

pub async fn add_pictures(api: Arc<Api>, pause: Duration) {
    if !api.auth.has(Platform::Twitch) {
        return;
    }
    for (place, slugs) in api.places.unpictured() {
        let (clips, _, failed) = api.auth.twitch_place_clips(None, &slugs).await;
        if failed {
            return;
        }
        let clips = clips
            .into_iter()
            .filter_map(|clip| Some((clip.slug, clip.thumbnail?)))
            .collect();
        if let Err(error) = api.places.add_pictures(&place, &clips) {
            warn!("failed to add pictures to place {place}: {error:#}");
        }
        if !slugs.is_empty() {
            tokio::time::sleep(pause).await;
        }
    }
}

pub(super) async fn handle_place_add(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
    headers: HeaderMap,
    Json(request): Json<NewPlace>,
) -> Result<Json<Place>, Failure> {
    backup_before(&api, &editor(&api, &headers, &page_id)?);
    add_place(&api, &page_id, request).await.map(Json)
}

pub(super) async fn add_place(
    api: &Api,
    page_id: &str,
    mut request: NewPlace,
) -> Result<Place, Failure> {
    add_thumbnails(api, page_id, None, &mut request.links).await;
    let place = api.places.add(page_id, request).map_err(place_error)?;
    api.remote_control.changes.notify(page_id, Change::Page);
    Ok(place)
}

#[derive(Deserialize)]
pub(super) struct NewPlaces {
    places: Vec<NewPlace>,
    #[serde(default)]
    public: bool,
}

pub(super) async fn handle_place_import(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
    headers: HeaderMap,
    Json(request): Json<NewPlaces>,
) -> Result<Json<Value>, Failure> {
    backup_before(&api, &editor(&api, &headers, &page_id)?);
    let places = api
        .places
        .add_all(&page_id, request.places, request.public)
        .map_err(place_error)?;
    if !places.is_empty() {
        api.remote_control.changes.notify(&page_id, Change::Page);
    }
    Ok(Json(json!({ "places": places })))
}

pub(super) async fn handle_place_update(
    State(api): State<Arc<Api>>,
    Path((page_id, place_id)): Path<(String, String)>,
    headers: HeaderMap,
    Json(request): Json<NewPlace>,
) -> Result<Json<Place>, Failure> {
    backup_before(&api, &editor(&api, &headers, &page_id)?);
    update_place(&api, &page_id, &place_id, request)
        .await
        .map(Json)
}

pub(super) async fn update_place(
    api: &Api,
    page_id: &str,
    place_id: &str,
    mut request: NewPlace,
) -> Result<Place, Failure> {
    add_thumbnails(api, page_id, Some(place_id), &mut request.links).await;
    let place = api
        .places
        .update(page_id, place_id, request)
        .map_err(place_error)?;
    api.remote_control.changes.notify(page_id, Change::Page);
    Ok(place)
}

pub(super) async fn handle_place_remove(
    State(api): State<Arc<Api>>,
    Path((page_id, place_id)): Path<(String, String)>,
    headers: HeaderMap,
) -> Result<StatusCode, Failure> {
    backup_before(&api, &editor(&api, &headers, &page_id)?);
    remove_place(&api, &page_id, &place_id)?;
    Ok(StatusCode::NO_CONTENT)
}

pub(super) fn remove_place(api: &Api, page_id: &str, place_id: &str) -> Result<(), Failure> {
    api.places.remove(page_id, place_id).map_err(place_error)?;
    api.remote_control.changes.notify(page_id, Change::Page);
    Ok(())
}

#[derive(Deserialize)]
pub(super) struct RemovedPlaces {
    places: Vec<String>,
}

pub(super) async fn handle_places_remove(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
    headers: HeaderMap,
    Json(request): Json<RemovedPlaces>,
) -> Result<StatusCode, Failure> {
    let user = editor(&api, &headers, &page_id)?;
    if request.places.len() > 2000 {
        return Err(failure(
            "too-many-places",
            StatusCode::UNPROCESSABLE_ENTITY,
            "At most 2000 places can be removed at once.",
        ));
    }
    backup_before(&api, &user);
    let removed = api
        .places
        .remove_all(&page_id, &request.places)
        .map_err(place_error)?;
    if removed > 0 {
        api.remote_control.changes.notify(&page_id, Change::Page);
    }
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
pub(super) struct PublishedPlaces {
    places: Vec<String>,
    public: bool,
}

pub(super) async fn handle_places_publish(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
    headers: HeaderMap,
    Json(request): Json<PublishedPlaces>,
) -> Result<Json<Value>, Failure> {
    let user = editor(&api, &headers, &page_id)?;
    if request.places.len() > 2000 {
        return Err(failure(
            "too-many-places",
            StatusCode::UNPROCESSABLE_ENTITY,
            "At most 2000 places can be published at once.",
        ));
    }
    backup_before(&api, &user);
    let undated = publish_places(&api, &page_id, &request.places, request.public)?;
    Ok(Json(json!({ "undated": undated })))
}

pub(super) fn publish_places(
    api: &Api,
    page_id: &str,
    places: &[String],
    public: bool,
) -> Result<usize, Failure> {
    let published = api
        .places
        .publish(page_id, places, public)
        .map_err(place_error)?;
    if published.changed == 0 && published.undated > 0 {
        return Err(if published.undated == 1 {
            failure(
                "undated-place",
                StatusCode::UNPROCESSABLE_ENTITY,
                "Add a date to publish this place.",
            )
        } else {
            failure(
                "undated-place",
                StatusCode::UNPROCESSABLE_ENTITY,
                "Add a date to these places to publish them.",
            )
        });
    }
    if published.changed > 0 {
        api.remote_control.changes.notify(page_id, Change::Page);
    }
    Ok(published.undated)
}

#[cfg(test)]
#[path = "tests/places.rs"]
mod tests;
