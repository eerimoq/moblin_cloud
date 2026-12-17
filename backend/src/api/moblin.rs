use std::sync::Arc;

use axum::extract::{Path, State, WebSocketUpgrade};
use axum::http::StatusCode;
use axum::response::Response;
use log::info;

use super::*;
use crate::remote_control::Socket;

pub(super) async fn handle_remote_control_streamer(
    State(api): State<Arc<Api>>,
    Path(moblin_cloud_key): Path<String>,
    upgrade: WebSocketUpgrade,
) -> Result<Response, StatusCode> {
    let Some(page_id) = api.accounts.page_of_moblin_cloud_key(&moblin_cloud_key) else {
        return Err(StatusCode::NOT_FOUND);
    };
    let upgrade = upgrade.max_message_size(16 * 1024 * 1024);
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
        if api
            .accounts
            .page_of_moblin_cloud_key(&moblin_cloud_key)
            .as_ref()
            != Some(&page_id)
        {
            info!("remote control streamer {page_id} device {device} rejected, old key");
            api.remote_control.leave(connection);
            api.remote_control.refuse(socket).await;
            return;
        }
        api.accounts.seen_device(&page_id, &device);
        api.deliveries.notify();
        api.remote_control
            .serve(connection, socket, |icon| {
                api.pages.set_icon(&page_id, icon.id)
            })
            .await;
        api.accounts.left_device(&page_id, &device);
        api.remote_control.changes.notify(&page_id, Change::Page);
    }))
}

#[cfg(test)]
#[path = "tests/moblin.rs"]
mod tests;
