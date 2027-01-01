use axum::http::StatusCode;
use serde_json::{Value, json};

use crate::accounts::Platform;
use crate::api::test_utils::*;

#[tokio::test]
async fn effects_are_played_by_moblin() {
    let (address, api, paypal_order) = start_paid().await;
    let client = reqwest::Client::new();
    let (session, moblin_cloud_key, page_id) = streamer(&api);
    connect_paypal(&api);
    let effects_url = format!("http://{address}/pages/{page_id}/effects");
    let orders_url = format!("{effects_url}/orders");
    let public = || async {
        client
            .get(&effects_url)
            .send()
            .await
            .unwrap()
            .json::<Value>()
            .await
            .unwrap()
    };
    let order = |request: Value| client.post(&orders_url).json(&request).send();
    let options = json!([
        {"id": "fart", "kind": "sound"},
        {"id": "fart-2", "kind": "sound"},
        {"id": "bad-chili-fart", "kind": "sound"},
        {"id": "perfect-fart", "kind": "sound"},
        {"id": "notification-2", "kind": "sound"},
        {"id": "boing", "kind": "sound"},
        {"id": "cash-register", "kind": "sound"},
        {"id": "dingaling", "kind": "sound"},
        {"id": "level-up", "kind": "sound"},
        {"id": "notification", "kind": "sound"},
        {"id": "sfx-magic", "kind": "sound"},
        {"id": "whoosh", "kind": "sound"},
        {"id": "coin-dropping", "kind": "sound"},
        {"id": "applause", "kind": "sound"},
        {"id": "cheering", "kind": "sound"},
        {"id": "crowd-cheer", "kind": "sound"},
        {"id": "crowd-gasp", "kind": "sound"},
        {"id": "aww", "kind": "sound"},
        {"id": "boo", "kind": "sound"},
        {"id": "tada", "kind": "sound"},
        {"id": "fanfare", "kind": "sound"},
        {"id": "sad-trombone", "kind": "sound"},
        {"id": "drum-roll", "kind": "sound"},
        {"id": "rimshot", "kind": "sound"},
        {"id": "airhorn", "kind": "sound"},
        {"id": "referee-whistle", "kind": "sound"},
        {"id": "wolf-whistle", "kind": "sound"},
        {"id": "boxing-bell", "kind": "sound"},
        {"id": "crickets", "kind": "sound"},
        {"id": "heartbeat", "kind": "sound"},
        {"id": "glass-shattering", "kind": "sound"},
        {"id": "splash", "kind": "sound"},
        {"id": "burp", "kind": "sound"},
        {"id": "rooster", "kind": "sound"},
        {"id": "cow-moo", "kind": "sound"},
        {"id": "sheep", "kind": "sound"},
    ]);
    assert_eq!(
        public().await,
        json!({"effects": null, "subEffects": null, "options": options})
    );
    let response = order(json!({"effect": "fart"})).await.unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
    let settings: Value = post_as(
        &address,
        &session,
        &format!("/account/pages/{page_id}/settings"),
        &json!({"effects": {"price": 300}}),
    )
    .await
    .json()
    .await
    .unwrap();
    assert_eq!(settings["effects"], json!({"enabled": true, "price": 300}));
    assert_eq!(
        public().await,
        json!({
            "effects": {
                "price": 300,
                "currency": "USD",
                "clientId": "id",
                "merchantId": "MERCHANT00001",
                "environment": "sandbox",
                "stripe": null,
            },
            "subEffects": null,
            "options": options,
        })
    );
    for request in [
        json!({"effect": "nope"}),
        json!({"effect": "fart", "price": 200}),
        json!({"effect": "fart", "message": "a".repeat(201)}),
    ] {
        let response = order(request).await.unwrap();
        assert_eq!(response.status(), StatusCode::BAD_REQUEST);
    }
    let response = order(json!({"effect": "bad-chili-fart", "price": 300, "user": "Viewer"}))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let sent = paypal_order.lock().unwrap().clone().unwrap();
    assert_eq!(
        sent["purchase_units"][0]["amount"],
        json!({"currency_code": "USD", "value": "3.00"})
    );
    assert_eq!(
        sent["purchase_units"][0]["description"],
        "Bad chili fart by Viewer"
    );
    let response = client
        .post(format!(
            "http://{address}/pages/{page_id}/tips/orders/ORDER1/capture"
        ))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::GONE);
    let response = client
        .post(format!("{orders_url}/ORDER1/capture"))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::ACCEPTED);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let request = receive(&mut socket).await;
    assert_eq!(
        request["request"]["data"],
        json!({"tip": {
            "name": "Viewer",
            "message": "",
            "kind": {"effect": {"sound": "Bad chili fart"}},
            "requestId": "ORDER1",
        }})
    );
    answer(&mut socket, &request, Value::Null).await;
    wait_until_added(&api).await;
    let recent = |kind: &str| {
        client
            .get(format!(
                "http://{address}/account/pages/{page_id}/recent?kind={kind}"
            ))
            .bearer_auth(&session)
            .send()
    };
    let effects: Value = recent("effect").await.unwrap().json().await.unwrap();
    assert_eq!(effects["items"][0]["effect"], "bad-chili-fart");
    assert_eq!(effects["items"][0]["amount"], 300);
    let tips: Value = recent("tip").await.unwrap().json().await.unwrap();
    assert_eq!(tips["items"], json!([]));
}

#[tokio::test]
async fn streamers_test_their_effects() {
    let (address, api) = start_api(None).await;
    let client = reqwest::Client::new();
    let (session, moblin_cloud_key, page_id) = streamer(&api);
    let test = |request: Value| {
        client
            .post(format!(
                "http://{address}/account/pages/{page_id}/test/effect"
            ))
            .bearer_auth(&session)
            .json(&request)
            .send()
    };
    let response = test(json!({"effect": "nope"})).await.unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
    let response = test(json!({"effect": "perfect-fart"})).await.unwrap();
    assert_eq!(response.status(), StatusCode::ACCEPTED);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let request = receive(&mut socket).await;
    assert_eq!(
        request["request"]["data"]["tip"]["kind"]["effect"]["sound"],
        "Perfect fart"
    );
}

#[tokio::test]
async fn subscribers_play_effects_every_month() {
    let twitch = start_twitch().await;
    let (address, api) = start_api_with(None, None, Some(twitch_app(&twitch)), None, None).await;
    let (session, moblin_cloud_key, page_id) = streamer(&api);
    let viewer = |viewer: &str, tier: Option<u8>| {
        api.auth.viewer_session(
            Platform::Twitch,
            viewer.to_string(),
            format!("Viewer {viewer}"),
            page_id.clone(),
            tier,
        )
    };
    let play = async |session: &str, effect: &str| {
        post_as(
            &address,
            session,
            &format!("/pages/{page_id}/effects/subscriber"),
            &json!({"effect": effect, "message": " Pfff "}),
        )
        .await
    };
    let left = async |session: &str| {
        json_as(
            &address,
            session,
            &format!("/pages/{page_id}/effects/subscriber"),
        )
        .await
    };
    let tier1 = viewer("11", Some(1));
    assert_eq!(play(&tier1, "fart").await.status(), StatusCode::BAD_REQUEST);
    let response = post_as(
        &address,
        &session,
        &format!("/account/pages/{page_id}/settings"),
        &json!({
            "subSpins": {"tier1": 5, "tier2": 5, "tier3": 5},
            "subEffects": {"tier1": 1, "tier2": 0, "tier3": 3},
        }),
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.json::<Value>().await.unwrap()["subEffects"],
        json!({"enabled": true, "tier1": 1, "tier2": 0, "tier3": 3})
    );
    let public: Value = get_json(&address, &format!("/pages/{page_id}/effects"))
        .await
        .1;
    assert_eq!(public["effects"], Value::Null);
    assert_eq!(
        public["subEffects"],
        json!({"tier1": 1, "tier2": 0, "tier3": 3})
    );
    assert_eq!(left(&tier1).await["left"], 1);
    assert_eq!(
        play(&viewer("12", None), "fart").await.status(),
        StatusCode::FORBIDDEN
    );
    let response = play(&viewer("21", Some(2)), "fart").await;
    assert_answer(
        response,
        StatusCode::FORBIDDEN,
        "Tier 2 subscribers can't play effects here.",
    )
    .await;
    assert_eq!(play(&tier1, "nope").await.status(), StatusCode::BAD_REQUEST);
    let response = play(&tier1, "fart-2").await;
    assert_eq!(response.status(), StatusCode::ACCEPTED);
    assert_eq!(response.json::<Value>().await.unwrap(), json!({"left": 0}));
    let response = play(&tier1, "fart").await;
    assert_answer(
        response,
        StatusCode::CONFLICT,
        "You have used all your effects this month.",
    )
    .await;
    let spins: Value = json_as(
        &address,
        &tier1,
        &format!("/pages/{page_id}/spin/subscriber"),
    )
    .await;
    assert_eq!(spins["left"], 5);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let request = receive(&mut socket).await;
    assert_eq!(
        request["request"]["data"],
        json!({"tip": {
            "name": "Viewer 11",
            "message": "Pfff",
            "kind": {"effect": {"sound": "Fart 2"}},
            "requestId": request["request"]["data"]["tip"]["requestId"],
        }})
    );
    answer(&mut socket, &request, Value::Null).await;
    let recent: Value = json_as(
        &address,
        &session,
        &format!("/account/pages/{page_id}/recent?kind=effect"),
    )
    .await;
    assert_eq!(recent["items"][0]["effect"], "fart-2");
    assert_eq!(recent["items"][0]["tier"], 1);
}
