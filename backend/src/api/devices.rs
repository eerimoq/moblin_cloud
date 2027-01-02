use std::convert::Infallible;
use std::sync::Arc;

use axum::Json;
use axum::extract::rejection::JsonRejection;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::sse::{Event, Sse};
use futures_util::stream::{iter, unfold};
use futures_util::{Stream, StreamExt};
use log::info;
use serde::Serialize;
use serde_json::{Value, json};
use tokio::sync::broadcast::error::RecvError;

use crate::accounts::{Access, Permission};
use crate::remote_control::{Control, RequestError, Snapshot};

use super::events::while_permitted;
use super::*;

#[derive(Serialize)]
struct SnapshotResponse<'a> {
    name: String,
    #[serde(flatten)]
    snapshot: &'a Snapshot,
}

pub(super) fn known_device(
    api: &Api,
    page_id: &str,
    device: &str,
) -> Result<DeviceResponse, Failure> {
    devices(api, page_id, false)
        .into_iter()
        .find(|known| known.id == device)
        .ok_or(failure(
            "not-found",
            StatusCode::NOT_FOUND,
            "This Moblin is not in the list.",
        ))
}

fn secrets_flag(user: &PageUser, control: &mut Control) {
    if let Some(secrets) = control.secrets_mut() {
        *secrets = user.rights.permits(Permission::Secrets);
    }
}

fn control_failure(control: &Control, error: RequestError) -> Failure {
    if error == RequestError::Failed(None)
        && let Some(edits) = control.edits()
    {
        return failure(
            "refused",
            StatusCode::CONFLICT,
            &format!("Moblin refused the change. Reload the {edits} and try again."),
        );
    }
    if error == RequestError::Failed(None)
        && let Some(text) = match control {
            Control::InstantReplay {} => Some("Moblin is already saving an instant replay."),
            Control::SkipMediaShare {} => Some("Moblin is not playing a video."),
            _ => None,
        }
    {
        return failure("nothing-done", StatusCode::CONFLICT, text);
    }
    request_failure(error)
}

fn request_failure(error: RequestError) -> Failure {
    match error {
        RequestError::Offline => failure(
            "offline",
            StatusCode::CONFLICT,
            "This Moblin is not connected.",
        ),
        RequestError::Timeout => failure(
            "moblin-timeout",
            StatusCode::GATEWAY_TIMEOUT,
            "Moblin did not answer. Try again.",
        ),
        RequestError::Failed(None) => failure(
            "moblin-error",
            StatusCode::BAD_GATEWAY,
            "Moblin could not answer. Try again.",
        ),
        RequestError::Failed(Some(message)) => failure(
            "refused-message",
            StatusCode::CONFLICT,
            &format!("Moblin refused this. {message}"),
        ),
    }
}

pub(super) async fn handle_device_events(
    State(api): State<Arc<Api>>,
    Path((page_id, device)): Path<(String, String)>,
    headers: HeaderMap,
) -> Result<Sse<impl Stream<Item = Result<Event, Infallible>>>, Failure> {
    let user = watcher(&api, &headers, &page_id)?;
    let known = known_device(&api, &page_id, &device)?;
    let watch = api
        .remote_control
        .watch((&page_id, &device), Some(&user.signed_in.account.id));
    let first = Event::default()
        .event("snapshot")
        .json_data(SnapshotResponse {
            name: known.name,
            snapshot: &watch.snapshot,
        })
        .ok();
    let stream = unfold(watch, |mut watch| async move {
        let update = watch.events.recv().await.ok()?;
        let event = Event::default()
            .event(update.name())
            .json_data(&*update)
            .ok()?;
        Some((event, watch))
    });
    Ok(while_permitted(
        api,
        headers,
        page_id,
        watcher,
        iter(first).chain(stream),
    ))
}

#[derive(Serialize)]
struct Frame<'a> {
    image: &'a str,
}

fn frame_event(image: &str) -> Option<Event> {
    Event::default()
        .event("frame")
        .json_data(Frame { image })
        .ok()
}

pub(super) async fn handle_device_preview(
    State(api): State<Arc<Api>>,
    Path((page_id, device)): Path<(String, String)>,
    headers: HeaderMap,
) -> Result<Sse<impl Stream<Item = Result<Event, Infallible>>>, Failure> {
    previewer(&api, &headers, &page_id)?;
    known_device(&api, &page_id, &device)?;
    let watch = api.remote_control.watch_preview((&page_id, &device));
    let first = watch.frame.as_deref().and_then(|frame| frame_event(frame));
    let stream = unfold(watch, |mut watch| async move {
        loop {
            match watch.frames.recv().await {
                Ok(frame) => return Some((frame_event(&frame)?, watch)),
                Err(RecvError::Lagged(_)) => {}
                Err(RecvError::Closed) => return None,
            }
        }
    });
    Ok(while_permitted(
        api,
        headers,
        page_id,
        previewer,
        iter(first).chain(stream),
    ))
}

pub(super) async fn handle_rick_roll(
    State(api): State<Arc<Api>>,
    headers: HeaderMap,
    Path(page_id): Path<String>,
) -> Result<StatusCode, Failure> {
    assistant(&api, &headers, &page_id)?;
    api.counters.bump("rickRolls");
    Ok(StatusCode::NO_CONTENT)
}

pub(super) async fn handle_device_control(
    State(api): State<Arc<Api>>,
    Path((page_id, device)): Path<(String, String)>,
    headers: HeaderMap,
    control: Result<Json<Control>, JsonRejection>,
) -> Result<(StatusCode, Json<Value>), Failure> {
    let user = watcher(&api, &headers, &page_id)?;
    let control = control.ok().map(|Json(control)| control);
    Ok(match send_control(&api, &user, &device, control).await? {
        Some((key, answer)) => (StatusCode::OK, Json(json!({ key: answer }))),
        None => accepted(),
    })
}

async fn turns_on_auto_go_live(
    api: &Api,
    device: (&str, &str),
    control: &Control,
) -> Result<bool, Failure> {
    let on = |stream: &Value| stream["autoGoLive"] == true;
    let stream = match control {
        Control::CreateStream { stream, .. } => return Ok(on(stream)),
        Control::PatchStream { patch, .. } => {
            return Ok(patch.get("autoGoLive") == Some(&json!(true)));
        }
        Control::UpdateStream { stream, .. } if on(stream) => stream,
        _ => return Ok(false),
    };
    let Some(id) = stream["id"].as_str().and_then(|id| id.parse().ok()) else {
        return Ok(true);
    };
    let get = Control::GetStream { id, secrets: false };
    let saved = api
        .remote_control
        .control(device, get.clone(), api.timing.moblin_answer)
        .await
        .map_err(|error| control_failure(&get, error))?;
    Ok(!saved.is_some_and(|saved| on(&saved["getStream"]["stream"])))
}

pub(super) async fn send_control(
    api: &Api,
    user: &PageUser,
    device: &str,
    control: Option<Control>,
) -> Result<Option<(&'static str, Value)>, Failure> {
    let page_id = user.streamer.page_id.as_str();
    let needed = match &control {
        Some(control) if control.reads_only() => Access::View,
        Some(Control::SendMessage { .. }) => Access::View,
        _ => Access::Control,
    };
    if user.rights.remote_control < needed {
        return Err(failure(
            "no-control",
            StatusCode::FORBIDDEN,
            "The streamer has not let you control Moblin.",
        ));
    }
    let Some(mut control) = control.filter(Control::valid) else {
        return Err(failure(
            "invalid-control",
            StatusCode::UNPROCESSABLE_ENTITY,
            "unknown control",
        ));
    };
    if matches!(control, Control::SetLive { on: true }) && !user.rights.permits(Permission::GoLive)
    {
        return Err(failure(
            "no-go-live",
            StatusCode::FORBIDDEN,
            "The streamer has not let you go live.",
        ));
    }
    if matches!(control, Control::SetStream { .. }) && !user.rights.permits(Permission::GoLive) {
        return Err(failure(
            "no-go-live",
            StatusCode::FORBIDDEN,
            "The streamer has not let you go live, so you can't use another stream.",
        ));
    }
    if matches!(control, Control::GetVideoSourceSnapshot { .. })
        && !user.rights.permits(Permission::Preview)
    {
        return Err(no_preview());
    }
    if let Control::PlatformAction { action, .. } = &control
        && action.moderates()
        && !user.rights.moderate
    {
        return Err(failure(
            "no-moderate",
            StatusCode::FORBIDDEN,
            "Only the streamer can moderate viewers from here.",
        ));
    }
    if let Control::SendMessage { name, .. } = &mut control {
        *name = Some(user.signed_in.account.name().to_string()).filter(|name| !name.is_empty());
    }
    known_device(api, page_id, device)?;
    if !user.rights.permits(Permission::GoLive)
        && turns_on_auto_go_live(api, (page_id, device), &control).await?
    {
        return Err(failure(
            "no-go-live",
            StatusCode::FORBIDDEN,
            "The streamer has not let you go live, so you can't turn on auto go live.",
        ));
    }
    secrets_flag(user, &mut control);
    let name = control.name();
    let data = api
        .remote_control
        .control((page_id, device), control.clone(), api.timing.moblin_answer)
        .await
        .map_err(|error| control_failure(&control, error))?;
    info!(
        "{} sent {name} to device {device} of page {page_id}",
        user.signed_in.account.id
    );
    let Some(key) = control.answers() else {
        return Ok(None);
    };
    let Some(answer) = data.as_ref().and_then(|data| data.get(name)) else {
        return Err(request_failure(RequestError::Failed(None)));
    };
    Ok(Some((key, answer.get(key).cloned().unwrap_or(Value::Null))))
}

#[cfg(test)]
#[path = "tests/devices.rs"]
mod tests;
