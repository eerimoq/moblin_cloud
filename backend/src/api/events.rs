use std::convert::Infallible;
use std::sync::Arc;

use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::sse::{Event, KeepAlive, Sse};
use futures_util::stream::unfold;
use futures_util::{Stream, StreamExt};
use tokio::sync::broadcast::error::RecvError;
use tokio::time::sleep;

use super::*;

fn signal(name: &str) -> Event {
    Event::default().event(name).data("{}")
}

pub(super) type Check = fn(&Api, &HeaderMap, &str) -> Result<PageUser, Failure>;

pub(super) fn while_permitted<S: Stream<Item = Event> + Send + 'static>(
    api: Arc<Api>,
    headers: HeaderMap,
    page_id: String,
    check: Check,
    stream: S,
) -> Sse<impl Stream<Item = Result<Event, Infallible>> + use<S>> {
    let stopping = api.clone();
    let stream = stream.take_until(async move {
        loop {
            sleep(api.timing.access_recheck).await;
            if check(&api, &headers, &page_id).is_err() {
                return;
            }
        }
    });
    until_stopping(&stopping, stream)
}

fn until_stopping<S: Stream<Item = Event> + Send + 'static>(
    api: &Api,
    stream: S,
) -> Sse<impl Stream<Item = Result<Event, Infallible>> + use<S>> {
    let mut stopping = api.stopping.subscribe();
    let stream = stream.map(Ok).take_until(async move {
        let _ = stopping.wait_for(|stopping| *stopping).await;
    });
    Sse::new(stream).keep_alive(KeepAlive::default())
}

pub(super) async fn handle_page_events(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
    headers: HeaderMap,
) -> Result<Sse<impl Stream<Item = Result<Event, Infallible>>>, Failure> {
    assistant(&api, &headers, &page_id)?;
    let changes = api.remote_control.changes.subscribe(&page_id);
    let stream = unfold((changes, false), |(mut changes, lagged)| async move {
        if lagged {
            return Some((signal("recent"), (changes, false)));
        }
        let (name, lagged) = match changes.recv().await {
            Ok(Change::Page | Change::Account) => ("account", false),
            Ok(Change::Recent) => ("recent", false),
            Ok(Change::Media) => ("media", false),
            Err(RecvError::Lagged(_)) => ("account", true),
            Err(RecvError::Closed) => return None,
        };
        Some((signal(name), (changes, lagged)))
    });
    Ok(while_permitted(api, headers, page_id, assistant, stream))
}

pub(super) async fn handle_public_page_events(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
) -> Result<Sse<impl Stream<Item = Result<Event, Infallible>>>, StatusCode> {
    api.accounts
        .of_page(&page_id)
        .ok_or(StatusCode::NOT_FOUND)?;
    let changes = api.remote_control.changes.subscribe(&page_id);
    let stream = unfold(changes, |mut changes| async move {
        loop {
            match changes.recv().await {
                Ok(Change::Page) | Err(RecvError::Lagged(_)) => {
                    return Some((signal("page"), changes));
                }
                Ok(Change::Account | Change::Recent | Change::Media) => {}
                Err(RecvError::Closed) => return None,
            }
        }
    });
    Ok(until_stopping(&api, stream))
}

#[cfg(test)]
#[path = "tests/events.rs"]
mod tests;
