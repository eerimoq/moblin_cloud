use std::sync::Arc;

use axum::extract::{Path, State, WebSocketUpgrade};
use axum::http::StatusCode;
use axum::response::Response;
use log::info;

use super::*;
use crate::icons::Icon;
use crate::places::{NewPlace, country_tag};
use crate::remote_control::{Socket, StreamerRequest, StreamerResponse};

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
        api.remote_control.changes.notify(&page_id, Change::Page);
    }))
}

fn handle_icon(api: &Api, page_id: &str, icon: &Icon) {
    api.pages.set_icon(page_id, icon.id);
}

fn handle_request(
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
    };
    changed.map_err(places::moblin_place_error)?;
    api.remote_control.changes.notify(page_id, Change::Page);
    Ok(None)
}

#[cfg(test)]
#[path = "tests/moblin.rs"]
mod tests;
