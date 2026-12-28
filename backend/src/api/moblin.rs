use std::sync::Arc;

use axum::extract::{Path, State, WebSocketUpgrade};
use axum::http::StatusCode;
use axum::response::Response;
use base64::Engine;
use base64::prelude::BASE64_STANDARD;
use log::{info, warn};

use super::*;
use crate::icons::Icon;
use crate::images;
use crate::places::{NewPlace, PlaceError, country_tag};
use crate::remote_control::{Socket, StreamerRequest, StreamerResponse};
use crate::snapshots::Snapshots;

pub(super) async fn handle_remote_control_streamer(
    State(api): State<Arc<Api>>,
    Path(moblin_cloud_key): Path<String>,
    upgrade: WebSocketUpgrade,
) -> Result<Response, StatusCode> {
    let Some(page_id) = api.accounts.page_of_moblin_cloud_key(&moblin_cloud_key) else {
        return Err(StatusCode::NOT_FOUND);
    };
    Ok(upgrade.on_upgrade(move |socket| async move {
        let mut socket = Socket::new(socket);
        let device = match api.remote_control.identify(&mut socket).await {
            Ok(device) => device,
            Err(error) => {
                info!("remote control streamer {page_id} failed to identify: {error:#}");
                return;
            }
        };
        let Some(device) = device else {
            api.remote_control.refuse(socket).await;
            return;
        };
        let Some(connection) = api
            .remote_control
            .connect(&page_id, &device, socket.traffic())
        else {
            info!("remote control streamer {page_id} device {device} rejected, too many devices");
            api.remote_control.refuse(socket).await;
            return;
        };
        api.accounts.seen_device(&page_id, &device);
        api.deliveries.notify();
        api.remote_control
            .serve(
                connection,
                socket,
                |icon| handle_icon(&api, &page_id, icon),
                |request| handle_request(&api, &page_id, request),
            )
            .await;
        api.accounts.left_device(&page_id, &device);
        api.changed(&page_id, Change::Page);
    }))
}

fn handle_icon(api: &Api, page_id: &str, icon: &Icon) {
    api.pages.set_icon(page_id, icon.id);
}

async fn handle_request(
    api: &Api,
    page_id: &str,
    request: StreamerRequest,
) -> Result<Option<StreamerResponse>, String> {
    let image = match request {
        StreamerRequest::SetCurrentPlacePicture { image } => image,
        request => return change_places(api, page_id, request),
    };
    let Some(snapshots) = &api.snapshots else {
        return Err("Place pictures from Moblin are not set up here.".to_string());
    };
    if !api
        .accounts
        .of_page(page_id)
        .is_some_and(|account| account.premium)
    {
        return Err("Place pictures from Moblin are only for premium accounts.".to_string());
    }
    let at = crate::deliveries::now();
    let place = api
        .places
        .unpictured_current(page_id, at)
        .map_err(places::moblin_place_error)?;
    let jpeg = tokio::task::spawn_blocking(move || {
        Some(image)
            .filter(|image| image.len() <= 4_000_000)
            .and_then(|image| BASE64_STANDARD.decode(image).ok())
            .and_then(|image| images::place(&image))
    })
    .await
    .ok()
    .flatten()
    .ok_or("That picture could not be read.")?;
    let key = Snapshots::key(&place, &jpeg);
    let size = jpeg.len();
    if let Err(error) = snapshots.put(&key, jpeg).await {
        warn!("failed to store snapshot {key} of page {page_id}: {error:#}");
        return Err(places::moblin_place_error(PlaceError::NotSaved));
    }
    api.backups.before(page_id, crate::backups::Cause::Moblin);
    if let Err(error) = api
        .places
        .set_snapshot(page_id, &place, &key, &snapshots.url(&key))
    {
        if let Err(error) = snapshots.delete(&key).await {
            warn!("failed to delete snapshot {key}: {error:#}");
        }
        return Err(places::moblin_place_error(error));
    }
    info!("page {page_id} stored snapshot {key} of {size} bytes");
    api.changed(page_id, Change::Page);
    Ok(None)
}

pub async fn watch_snapshots(api: Arc<Api>) {
    let Some(snapshots) = &api.snapshots else {
        return;
    };
    loop {
        delete_unused_snapshots(&api, snapshots).await;
        tokio::time::sleep(api.timing.snapshots).await;
    }
}

async fn delete_unused_snapshots(api: &Api, snapshots: &Snapshots) {
    for key in api.places.unused_snapshots() {
        match snapshots.delete(&key).await {
            Ok(()) => api.places.forget_snapshot(&key),
            Err(error) => warn!("failed to delete snapshot {key}: {error:#}"),
        }
    }
}

fn change_places(
    api: &Api,
    page_id: &str,
    request: StreamerRequest,
) -> Result<Option<StreamerResponse>, String> {
    if !matches!(request, StreamerRequest::GetPlaces { .. }) {
        api.backups.before(page_id, crate::backups::Cause::Moblin);
    }
    let changed = match request {
        StreamerRequest::GetPlaces { offset } => {
            let feed = api.places.feed(page_id, crate::deliveries::now(), offset);
            return Ok(Some(StreamerResponse::GetPlaces(feed)));
        }
        StreamerRequest::CreatePlace {
            name,
            latitude,
            longitude,
            date,
            end_date,
            public,
            country_code,
        } => api
            .places
            .create(
                page_id,
                NewPlace {
                    latitude,
                    longitude,
                    name,
                    date,
                    end_date,
                    tags: country_code
                        .as_deref()
                        .and_then(country_tag)
                        .into_iter()
                        .collect(),
                    ..NewPlace::default()
                },
                public,
            )
            .map(|_| ()),
        StreamerRequest::UpdatePlace {
            id,
            name,
            latitude,
            longitude,
            date,
            end_date,
            public,
        } => api.places.edit(
            page_id,
            &id,
            NewPlace {
                latitude,
                longitude,
                name,
                date,
                end_date,
                ..NewPlace::default()
            },
            public,
        ),
        StreamerRequest::DeletePlace { id } => api.places.remove(page_id, &id),
        StreamerRequest::SetCurrentPlacePicture { .. } => return Ok(None),
    };
    changed.map_err(places::moblin_place_error)?;
    api.changed(page_id, Change::Page);
    Ok(None)
}

#[cfg(test)]
#[path = "tests/moblin.rs"]
mod tests;
