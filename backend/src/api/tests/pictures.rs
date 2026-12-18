use axum::http::StatusCode;
use serde_json::{Value, json};

use crate::accounts::{Identity, Permission, Platform};
use crate::api::test_utils::*;
use crate::auth::OAuthApp;

async fn clips(
    address: &str,
    session: Option<&str>,
    page_id: &str,
    query: &str,
) -> (StatusCode, Value) {
    let mut request = reqwest::Client::new().get(format!(
        "http://{address}/account/pages/{page_id}/places/clips?{query}"
    ));
    if let Some(session) = session {
        request = request.bearer_auth(session);
    }
    let response = request.send().await.unwrap();
    let status = response.status();
    let text = response.text().await.unwrap();
    (
        status,
        serde_json::from_str(&text).unwrap_or(Value::String(text)),
    )
}

fn linked() -> Value {
    json!({
        "slug": "Abc",
        "title": "Clip Abc",
        "thumbnail": "https://static-cdn.jtvnw.net/clip.jpg"
    })
}

fn dated() -> Value {
    json!([
        {
            "slug": "Starred-5",
            "title": "Starred",
            "thumbnail": "https://static-cdn.jtvnw.net/starred.jpg"
        },
        {
            "slug": "Sunset-1",
            "title": "Sunset",
            "thumbnail": "https://static-cdn.jtvnw.net/sunset.jpg"
        },
        {"slug": "Harbour_2", "title": "Clip", "thumbnail": null}
    ])
}

fn none() -> Value {
    json!({"linked": [], "dated": [], "failed": false})
}

#[tokio::test]
async fn the_linked_clips_and_the_dates_clips_featured_and_most_viewed_first_are_found() {
    let (address, api) = start_clips().await;
    let (session, _, page_id) = streamer(&api);
    assert_eq!(
        clips(
            &address,
            Some(&session),
            &page_id,
            "date=2025-06-01&clip=Abc"
        )
        .await,
        (
            StatusCode::OK,
            json!({"linked": [linked()], "dated": dated(), "failed": false})
        )
    );
    assert_eq!(
        clips(&address, Some(&session), &page_id, "clip=Missing").await,
        (StatusCode::OK, none())
    );
    assert_eq!(
        clips(&address, Some(&session), &page_id, "").await,
        (StatusCode::OK, none())
    );
}

#[tokio::test]
async fn the_clips_of_every_day_of_a_range_are_found() {
    let (address, api) = start_clips().await;
    let (session, _, page_id) = streamer(&api);
    let later = json!({
        "linked": [],
        "dated": [{
            "slug": "Later-3",
            "title": "Later",
            "thumbnail": "https://static-cdn.jtvnw.net/later.jpg"
        }],
        "failed": false
    });
    for query in [
        "date=2025-06-01&endDate=2025-06-03",
        "endDate=2025-06-03&date=2025-06-01",
    ] {
        assert_eq!(
            clips(&address, Some(&session), &page_id, query).await,
            (StatusCode::OK, later.clone()),
            "{query}"
        );
    }
    assert_eq!(
        clips(
            &address,
            Some(&session),
            &page_id,
            "date=2025-06-01&endDate=2025-06-01"
        )
        .await,
        (
            StatusCode::OK,
            json!({"linked": [], "dated": dated(), "failed": false})
        )
    );
}

#[tokio::test]
async fn a_failing_lookup_keeps_the_other_clips() {
    let (address, api) = start_clips().await;
    create_account(&api, "3", "Broken", "broken");
    let session = api.auth.session("3", 0);
    let page_id = api.accounts.get("3").unwrap().page_id;
    assert_eq!(
        clips(
            &address,
            Some(&session),
            &page_id,
            "date=2025-06-01&clip=Abc"
        )
        .await,
        (
            StatusCode::OK,
            json!({"linked": [linked()], "dated": [], "failed": true})
        )
    );
}

#[tokio::test]
async fn clips_are_of_the_streamers_channel_for_an_editing_assistant() {
    let (address, api) = start_clips().await;
    let (_, _, page_id) = streamer(&api);
    create_account(&api, "2", "Other", "other");
    let other = api.auth.session("2", 0);
    let query = "date=2025-06-01";
    assert_eq!(
        clips(&address, None, &page_id, query).await.0,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        clips(&address, Some(&other), &page_id, query).await.0,
        StatusCode::FORBIDDEN
    );
    api.accounts
        .add_assistant(
            Platform::Twitch,
            "1",
            &twitch_assistant("2", "other", "Other"),
        )
        .unwrap();
    assert_eq!(
        clips(&address, Some(&other), &page_id, query).await,
        (
            StatusCode::FORBIDDEN,
            json!("The streamer has not let you edit the settings.")
        )
    );
    api.accounts
        .set_assistant_permission(Platform::Twitch, "1", "2", Permission::EditSettings, true)
        .unwrap();
    let (status, found) = clips(&address, Some(&other), &page_id, query).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(found["dated"], dated());
}

#[tokio::test]
async fn a_date_has_no_clips_without_a_twitch_identity_or_twitch() {
    let (address, api) = start_clips().await;
    api.accounts
        .signed_in(
            &Identity::kick("5", "Kicker", "kicker"),
            "kick5".to_string(),
            api.remote_control.new_page_id().unwrap(),
            api.remote_control.new_moblin_cloud_key(),
        )
        .unwrap();
    let session = api.auth.session("kick5", 0);
    let page_id = api.accounts.get("kick5").unwrap().page_id;
    assert_eq!(
        clips(&address, Some(&session), &page_id, "date=2025-06-01").await,
        (StatusCode::OK, none())
    );
    assert_eq!(
        clips(
            &address,
            Some(&session),
            &page_id,
            "date=2025-06-01&clip=Abc"
        )
        .await,
        (
            StatusCode::OK,
            json!({"linked": [linked()], "dated": [], "failed": false})
        )
    );
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    assert_eq!(
        clips(
            &address,
            Some(&session),
            &page_id,
            "date=2025-06-01&clip=Abc"
        )
        .await,
        (StatusCode::OK, none())
    );
}

#[tokio::test]
async fn invalid_lookups_are_refused() {
    let (address, api) = start_clips().await;
    let (session, _, page_id) = streamer(&api);
    let eleven = "clip=a&".repeat(11);
    for query in [
        "date=2025-02-30",
        "date=today",
        "date=2025-06-01&endDate=2025-05-31",
        "date=2025-06-01&endDate=2025-06-31",
        "date=2025-06-01&endDate=later",
        "endDate=2025-06-03",
        "endDate=2025-06-03&clip=Abc",
        "clip=a/b",
        "clip=",
        "video=1",
        "other=1",
        eleven.as_str(),
    ] {
        assert_eq!(
            clips(&address, Some(&session), &page_id, query).await,
            (
                StatusCode::UNPROCESSABLE_ENTITY,
                json!("Twitch clips are looked up for a date and at most 10 links.")
            ),
            "{query}"
        );
    }
}

#[tokio::test]
async fn at_most_10_lookups_a_minute_are_made_for_a_page() {
    let (address, api) = start_clips().await;
    let (session, _, page_id) = streamer(&api);
    for _ in 0..10 {
        assert_eq!(
            clips(&address, Some(&session), &page_id, "clip=Abc")
                .await
                .0,
            StatusCode::OK
        );
    }
    assert_eq!(
        clips(&address, Some(&session), &page_id, "clip=Abc").await,
        (
            StatusCode::TOO_MANY_REQUESTS,
            json!("Too many lookups. Try again in a minute.")
        )
    );
}

#[tokio::test]
async fn the_app_token_is_kept_until_twitch_refuses_it() {
    use std::sync::Arc;
    use std::sync::atomic::{AtomicUsize, Ordering};

    use axum::http::HeaderMap;
    use axum::http::header::AUTHORIZATION;
    use axum::response::IntoResponse;
    use axum::routing::{get, post};
    use axum::{Json, Router};

    let tokens = Arc::new(AtomicUsize::new(0));
    let router = Router::new()
        .route(
            "/token",
            post({
                let tokens = tokens.clone();
                move || async move {
                    let number = tokens.fetch_add(1, Ordering::SeqCst) + 1;
                    Json(json!({"access_token": format!("app{number}"), "expires_in": 3600}))
                }
            }),
        )
        .route(
            "/clips",
            get({
                let tokens = tokens.clone();
                move |headers: HeaderMap| async move {
                    match headers[AUTHORIZATION] == "Bearer app1"
                        && tokens.load(Ordering::SeqCst) == 1
                        || headers[AUTHORIZATION] == "Bearer app6"
                    {
                        true => Json(json!({"data": []})).into_response(),
                        false => StatusCode::UNAUTHORIZED.into_response(),
                    }
                }
            }),
        );
    let twitch = format!("http://{}", serve_local(router).await);
    let app = OAuthApp {
        token_url: format!("{twitch}/token"),
        clips_url: format!("{twitch}/clips"),
        ..OAuthApp::twitch("id".to_string(), "secret".to_string())
    };
    let (address, api) = start_api_with(None, None, Some(app), None, None).await;
    let (session, _, page_id) = streamer(&api);
    for _ in 0..2 {
        assert_eq!(
            clips(&address, Some(&session), &page_id, "clip=Abc").await,
            (StatusCode::OK, none())
        );
    }
    assert_eq!(tokens.load(Ordering::SeqCst), 1);
    tokens.store(5, Ordering::SeqCst);
    assert_eq!(
        clips(&address, Some(&session), &page_id, "clip=Abc").await,
        (
            StatusCode::OK,
            json!({"linked": [], "dated": [], "failed": true})
        )
    );
    assert_eq!(tokens.load(Ordering::SeqCst), 5);
    assert_eq!(
        clips(&address, Some(&session), &page_id, "clip=Abc").await,
        (StatusCode::OK, none())
    );
    assert_eq!(tokens.load(Ordering::SeqCst), 6);
}
