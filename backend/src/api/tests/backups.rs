use axum::http::StatusCode;
use futures_util::SinkExt;
use reqwest::Method;
use serde_json::{Value, json};
use tokio_tungstenite::tungstenite::Message;

use crate::accounts::{Permission, Platform};
use crate::api::test_utils::*;

async fn send(
    address: &str,
    session: Option<&str>,
    method: Method,
    path: &str,
    body: Option<&Value>,
) -> (StatusCode, Value) {
    let mut request =
        reqwest::Client::new().request(method, format!("http://{address}/account/{path}"));
    if let Some(session) = session {
        request = request.bearer_auth(session);
    }
    if let Some(body) = body {
        request = request.json(body);
    }
    let response = request.send().await.unwrap();
    let status = response.status();
    let text = response.text().await.unwrap();
    (
        status,
        serde_json::from_str(&text).unwrap_or(Value::String(text)),
    )
}

async fn get(address: &str, session: &str, path: &str) -> Value {
    let (status, body) = send(address, Some(session), Method::GET, path, None).await;
    assert_eq!(status, StatusCode::OK, "{body}");
    body
}

async fn post(address: &str, session: &str, path: &str, body: &Value) -> (StatusCode, Value) {
    send(address, Some(session), Method::POST, path, Some(body)).await
}

async fn backups(address: &str, session: &str) -> Vec<Value> {
    get(address, session, "backups").await["backups"]
        .as_array()
        .unwrap()
        .clone()
}

fn names(api: &crate::api::Api, page_id: &str) -> Vec<String> {
    api.backups
        .current(page_id)
        .unwrap()
        .places
        .into_iter()
        .map(|place| place.details.name)
        .collect()
}

fn place(name: &str) -> Value {
    json!({"latitude": 59.33, "longitude": 18.07, "name": name, "date": "2024-06-01"})
}

#[tokio::test]
async fn the_streamer_previews_and_restores_backups() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    create_account(&api, "2", "Other", "other");
    let other = api.auth.session("2", 0);
    for (method, path) in [
        (Method::GET, "backups"),
        (Method::GET, "backups/x/changes"),
        (Method::POST, "backups/x/restore"),
    ] {
        let (status, _) = send(&address, None, method, path, Some(&json!({}))).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED, "{path}");
    }
    let places = format!("pages/{page_id}/places");
    let (_, stockholm) = post(&address, &session, &places, &place("Stockholm")).await;
    assert_eq!(
        get(&address, &session, "backups").await,
        json!({"backups": [], "kept": 3})
    );
    post(&address, &session, &places, &place("Oslo")).await;
    post(
        &address,
        &session,
        &format!("{places}/{}/remove", stockholm["id"].as_str().unwrap()),
        &json!({}),
    )
    .await;
    let taken = backups(&address, &session).await;
    assert_eq!(taken.len(), 1);
    assert_eq!(
        (&taken[0]["cause"], &taken[0]["places"]),
        (&json!("streamer"), &json!(1))
    );
    let id = taken[0]["id"].as_str().unwrap();
    assert_eq!(names(&api, &page_id), ["Oslo"]);
    let changes = get(&address, &session, &format!("backups/{id}/changes")).await;
    assert_eq!(
        changes,
        json!({
            "added": {"count": 1, "names": ["Stockholm"]},
            "removed": {"count": 1, "names": ["Oslo"]},
            "changedCount": 0,
            "changed": [],
            "settings": [],
        })
    );
    for (method, path) in [(Method::GET, "changes"), (Method::POST, "restore")] {
        let (status, text) = send(
            &address,
            Some(&other),
            method,
            &format!("backups/{id}/{path}"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        assert_eq!(text, "This backup no longer exists.");
    }
    assert_eq!(backups(&address, &other).await, Vec::<Value>::new());
    for (method, path) in [
        (Method::POST, "backups".to_string()),
        (Method::GET, format!("backups/{id}")),
        (Method::POST, format!("backups/{id}/remove")),
        (Method::POST, "backups/import".to_string()),
    ] {
        let (status, _) = send(&address, Some(&session), method, &path, Some(&json!({}))).await;
        assert!(
            status == StatusCode::NOT_FOUND || status == StatusCode::METHOD_NOT_ALLOWED,
            "{path}"
        );
    }
    assert_eq!(backups(&address, &session).await.len(), 1);
    let mut events = Events::open(
        &reqwest::Client::new(),
        &format!("http://{address}/pages/{page_id}/events"),
        &session,
    )
    .await;
    let restore = format!("backups/{id}/restore");
    assert_eq!(
        post(&address, &session, &restore, &json!({})).await.0,
        StatusCode::NO_CONTENT
    );
    assert_eq!(events.next().await.0, "page");
    assert_eq!(names(&api, &page_id), ["Stockholm"]);
    assert_eq!(
        api.backups.current(&page_id).unwrap().places[0].id,
        stockholm["id"].as_str().unwrap()
    );
    assert_eq!(backups(&address, &session).await, taken);
    let (status, text) = post(&address, &session, "backups/x/restore", &json!({})).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(text, "This backup no longer exists.");
}

#[tokio::test]
async fn a_backup_says_whose_change_it_was_taken_before() {
    let (address, api) = start_api(None).await;
    let (session, moblin_cloud_key, page_id) = streamer(&api);
    create_account(&api, "2", "Other", "other");
    let other = api.auth.session("2", 0);
    api.accounts
        .add_assistant(
            Platform::Twitch,
            "1",
            &twitch_assistant("2", "other", "Other"),
        )
        .unwrap();
    api.accounts
        .set_assistant_permission(Platform::Twitch, "1", "2", Permission::EditSettings, true)
        .unwrap();
    let places = format!("pages/{page_id}/places");
    let causes = async || -> Vec<Value> {
        backups(&address, &session)
            .await
            .iter()
            .map(|backup| backup["cause"].clone())
            .collect()
    };
    post(&address, &session, &places, &place("First")).await;
    post(&address, &session, &places, &place("Second")).await;
    assert_eq!(causes().await, ["streamer"]);
    post(&address, &other, &places, &place("Third")).await;
    assert_eq!(causes().await, ["streamer"]);
    let age = || {
        api.database
            .lock()
            .execute("UPDATE backups SET at = at - 86400", [])
            .unwrap()
    };
    age();
    post(&address, &other, &places, &place("Fourth")).await;
    assert_eq!(causes().await, ["assistant", "streamer"]);
    let (status, _) = post(
        &address,
        &other,
        &format!("pages/{page_id}/settings"),
        &json!({"message": "Hello"}),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(causes().await, ["assistant", "streamer"]);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    socket
        .send(Message::text(
            json!({"request": {"id": 1, "data": {"getPlaces": {"offset": 0}}}}).to_string(),
        ))
        .await
        .unwrap();
    receive(&mut socket).await;
    age();
    socket
        .send(Message::text(
            json!({"request": {"id": 3, "data": {"getPlaces": {"offset": 0}}}}).to_string(),
        ))
        .await
        .unwrap();
    receive(&mut socket).await;
    assert_eq!(causes().await, ["assistant", "streamer"]);
    socket
        .send(Message::text(
            json!({"request": {"id": 2, "data": {"deletePlace": {"id": "nothing"}}}}).to_string(),
        ))
        .await
        .unwrap();
    receive(&mut socket).await;
    assert_eq!(causes().await, ["moblin", "assistant", "streamer"]);
    assert_eq!(backups(&address, &other).await, Vec::<Value>::new());
}

#[tokio::test]
async fn restoring_backups_is_limited() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    let places = format!("pages/{page_id}/places");
    post(&address, &session, &places, &place("Stockholm")).await;
    post(&address, &session, &places, &place("Oslo")).await;
    let taken = backups(&address, &session).await;
    let restore = format!("backups/{}/restore", taken[0]["id"].as_str().unwrap());
    for _ in 0..10 {
        assert_eq!(
            post(&address, &session, &restore, &json!({})).await.0,
            StatusCode::NO_CONTENT
        );
    }
    let (status, text) = post(&address, &session, &restore, &json!({})).await;
    assert_eq!(status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(text, "Too many restores. Wait a minute and try again.");
    assert_eq!(names(&api, &page_id), ["Stockholm"]);
    assert_eq!(backups(&address, &session).await.len(), 1);
}
