use axum::http::StatusCode;
use futures_util::SinkExt;
use serde_json::{Value, json};
use tokio_tungstenite::tungstenite::Message;

use crate::api::test_utils::*;

#[tokio::test]
async fn tests_are_rate_limited_per_page() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    for _ in 0..10 {
        let response = post_as(
            &address,
            &session,
            &format!("/account/pages/{page_id}/test/spin"),
            &json!({}),
        )
        .await;
        assert_eq!(response.status(), StatusCode::CONFLICT);
    }
    let response = post_as(
        &address,
        &session,
        &format!("/account/pages/{page_id}/test/spin"),
        &json!({}),
    )
    .await;
    assert_answer(
        response,
        StatusCode::TOO_MANY_REQUESTS,
        "Too many tests. Try again in a minute.",
    )
    .await;
}

#[tokio::test]
async fn streamers_send_themselves_free_tests() {
    let (address, api) = start_api(None).await;
    let client = reqwest::Client::new();
    let (session, moblin_cloud_key, page_id) = streamer(&api);
    let test = |kind: &str, body: Value| {
        client
            .post(format!(
                "http://{address}/account/pages/{page_id}/test/{kind}"
            ))
            .bearer_auth(&session)
            .json(&body)
            .send()
    };
    let response = client
        .post(format!("http://{address}/account/pages/{page_id}/test/tip"))
        .json(&json!({}))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    let response = test("spin", json!({})).await.unwrap();
    assert_answer(response, StatusCode::CONFLICT, "Connect Moblin first.").await;
    let response = test("tip", json!({"message": " Testing "})).await.unwrap();
    assert_eq!(response.status(), StatusCode::ACCEPTED);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let request = receive(&mut socket).await;
    let tip = &request["request"]["data"]["tip"];
    assert_eq!(tip["name"], "Erik");
    assert_eq!(tip["message"], "Testing");
    assert_eq!(tip["kind"]["message"]["amount"], "5.00");
    assert_eq!(tip["kind"]["message"]["currency"], "USD");
    answer(&mut socket, &request, Value::Null).await;
    wait_until_added(&api).await;
    let recent: Value = json_as(
        &address,
        &session,
        &format!("/account/pages/{page_id}/recent?kind=tip"),
    )
    .await;
    assert_eq!(recent, json!({"items": [], "more": false}));
    let response = test("spin", json!({})).await.unwrap();
    assert_eq!(response.status(), StatusCode::CONFLICT);
    socket
        .send(Message::text(
            json!({"event": {"data": {"wheelOfLuck": {"wheel": {"options": [{"text": "A", "weight": 1}]}}}}})
                .to_string(),
        ))
        .await
        .unwrap();
    ponged(&mut socket).await;
    let response = test("spin", json!({})).await.unwrap();
    assert_eq!(response.status(), StatusCode::ACCEPTED);
    let request = receive(&mut socket).await;
    let spin = &request["request"]["data"]["tip"];
    assert_eq!(spin["name"], "Erik");
    assert_eq!(spin["kind"]["wheelOfLuck"]["count"], 1);
    answer(&mut socket, &request, Value::Null).await;
    wait_until_added(&api).await;
}
