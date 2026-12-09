use axum::http::StatusCode;
use serde_json::{Value, json};

use crate::accounts::{Identity, Permission, Platform};
use crate::api::test_utils::*;

async fn pictures(
    address: &str,
    session: Option<&str>,
    page_id: &str,
    query: &str,
) -> (StatusCode, Value) {
    let mut request = reqwest::Client::new().get(format!(
        "http://{address}/account/pages/{page_id}/places/pictures?{query}"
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

fn picture(name: &str, title: &str) -> Value {
    json!({"url": format!("https://static-cdn.jtvnw.net/{name}.jpg"), "title": title})
}

#[tokio::test]
async fn pictures_are_the_thumbnails_of_the_linked_clips_and_the_dates() {
    let (address, api) = start_clips().await;
    let (session, _, page_id) = streamer(&api);
    assert_eq!(
        pictures(
            &address,
            Some(&session),
            &page_id,
            "date=2025-06-01&clip=Abc"
        )
        .await,
        (
            StatusCode::OK,
            json!({
                "pictures": [
                    picture("clip", "Clip Abc"),
                    picture("sunset", "Sunset"),
                    picture("harbour", "Clip"),
                ],
                "failed": false
            })
        )
    );
    assert_eq!(
        pictures(&address, Some(&session), &page_id, "clip=Missing").await,
        (StatusCode::OK, json!({"pictures": [], "failed": false}))
    );
    assert_eq!(
        pictures(&address, Some(&session), &page_id, "").await,
        (StatusCode::OK, json!({"pictures": [], "failed": false}))
    );
}

#[tokio::test]
async fn a_failing_lookup_keeps_the_other_pictures() {
    let (address, api) = start_clips().await;
    create_account(&api, "3", "Broken", "broken");
    let session = api.auth.session("3", 0);
    let page_id = api.accounts.get("3").unwrap().page_id;
    assert_eq!(
        pictures(
            &address,
            Some(&session),
            &page_id,
            "date=2025-06-01&clip=Abc"
        )
        .await,
        (
            StatusCode::OK,
            json!({"pictures": [picture("clip", "Clip Abc")], "failed": true})
        )
    );
}

#[tokio::test]
async fn pictures_are_of_the_streamers_channel_for_an_editing_assistant() {
    let (address, api) = start_clips().await;
    let (_, _, page_id) = streamer(&api);
    create_account(&api, "2", "Other", "other");
    let other = api.auth.session("2", 0);
    let query = "date=2025-06-01";
    assert_eq!(
        pictures(&address, None, &page_id, query).await.0,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        pictures(&address, Some(&other), &page_id, query).await.0,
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
        pictures(&address, Some(&other), &page_id, query).await,
        (
            StatusCode::FORBIDDEN,
            json!("The streamer has not let you edit the settings.")
        )
    );
    api.accounts
        .set_assistant_permission(Platform::Twitch, "1", "2", Permission::EditSettings, true)
        .unwrap();
    let (status, found) = pictures(&address, Some(&other), &page_id, query).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(found["pictures"][0], picture("sunset", "Sunset"));
}

#[tokio::test]
async fn a_date_has_no_pictures_without_a_twitch_identity_or_twitch() {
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
        pictures(&address, Some(&session), &page_id, "date=2025-06-01").await,
        (StatusCode::OK, json!({"pictures": [], "failed": false}))
    );
    assert_eq!(
        pictures(
            &address,
            Some(&session),
            &page_id,
            "date=2025-06-01&clip=Abc"
        )
        .await,
        (
            StatusCode::OK,
            json!({"pictures": [picture("clip", "Clip Abc")], "failed": false})
        )
    );
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    assert_eq!(
        pictures(
            &address,
            Some(&session),
            &page_id,
            "date=2025-06-01&clip=Abc"
        )
        .await,
        (StatusCode::OK, json!({"pictures": [], "failed": false}))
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
        "clip=a/b",
        "clip=",
        "video=1",
        "other=1",
        eleven.as_str(),
    ] {
        assert_eq!(
            pictures(&address, Some(&session), &page_id, query).await,
            (
                StatusCode::UNPROCESSABLE_ENTITY,
                json!("Pictures are looked up for a date and at most 10 Twitch clips.")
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
            pictures(&address, Some(&session), &page_id, "clip=Abc")
                .await
                .0,
            StatusCode::OK
        );
    }
    assert_eq!(
        pictures(&address, Some(&session), &page_id, "clip=Abc").await,
        (
            StatusCode::TOO_MANY_REQUESTS,
            json!("Too many lookups. Try again in a minute.")
        )
    );
}
