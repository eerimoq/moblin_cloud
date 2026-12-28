use std::time::Duration;

use axum::http::StatusCode;
use base64::Engine;
use base64::prelude::BASE64_STANDARD;
use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::tungstenite::protocol::CloseFrame;
use tokio_tungstenite::tungstenite::protocol::frame::coding::CloseCode;

use crate::api::test_utils::*;
use crate::changes::Change;
use crate::deliveries;
use crate::places::{Days, NewPlace};
use crate::storage::Storage;

async fn refused(address: &str, moblin_cloud_key: &str, identify: Value) {
    let (mut socket, _) = tokio_tungstenite::connect_async(format!(
        "ws://{address}/remote-control/streamer/{moblin_cloud_key}"
    ))
    .await
    .unwrap();
    assert_eq!(receive(&mut socket).await["hello"]["apiVersion"], "0.1");
    socket
        .send(Message::text(identify.to_string()))
        .await
        .unwrap();
    assert_eq!(
        receive(&mut socket).await,
        json!({"identified": {"result": {"error": {}}}})
    );
    assert!(matches!(
        socket.next().await,
        None | Some(Err(_)) | Some(Ok(Message::Close(_)))
    ));
}

#[tokio::test]
async fn the_pages_of_logins_are_answered_with_their_addresses() {
    let (address, api) = start_api(None).await;
    streamer(&api);
    create_account(&api, "2", "Anna", "anna");
    api.accounts
        .set_names("1", "wanderer", Some("The Wanderer"))
        .unwrap();
    api.accounts.set_verified("1", true).unwrap();
    let (status, body) = get_json(
        &address,
        "/pages/addresses?logins=kick:nobody,twitch:erik,youtube:anna,twitch:anna,twitch,kick:erik",
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        body,
        json!({
            "twitch:erik": {
                "url": "https://cloud.moblin.app/wanderer",
                "name": "The Wanderer",
                "verified": true,
                "icon": null,
            },
            "twitch:anna": {
                "url": "https://cloud.moblin.app/anna",
                "name": "anna",
                "verified": false,
                "icon": null,
            },
        })
    );
}

#[tokio::test]
async fn a_closing_device_is_answered_at_once_while_its_session_lingers() {
    let (address, api) = start_api_lingering(Duration::from_secs(60)).await;
    let (session, moblin_cloud_key, _) = streamer(&api);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    socket
        .close(Some(CloseFrame {
            code: CloseCode::Away,
            reason: "".into(),
        }))
        .await
        .unwrap();
    let answered = tokio::time::timeout(Duration::from_secs(5), async {
        while let Some(Ok(message)) = socket.next().await {
            if matches!(message, Message::Close(_)) {
                break;
            }
        }
    })
    .await;
    assert!(answered.is_ok());
    let account = account_of(&address, &session).await;
    assert_eq!(account["devices"][0]["reconnecting"], true);
}

#[tokio::test]
async fn moblins_icon_is_shown_on_the_page_and_in_its_address() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, page_id) = streamer(&api);
    let icon = async || {
        let (_, profile) = get_json(&address, &format!("/pages/{page_id}")).await;
        let (_, addresses) = get_json(&address, "/pages/addresses?logins=twitch:erik").await;
        assert_eq!(
            addresses["twitch:erik"]["icon"],
            match &profile["icon"] {
                Value::String(icon) => json!(format!("http://localhost/icons/{icon}")),
                _ => Value::Null,
            }
        );
        profile["icon"].clone()
    };
    assert_eq!(icon().await, Value::Null);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    for moblin in ["AppIconKing", "AppIconNope"] {
        socket
            .send(Message::text(
                json!({"event": {"data": {"icon": {"id": moblin}}}}).to_string(),
            ))
            .await
            .unwrap();
    }
    ponged(&mut socket).await;
    assert_eq!(icon().await, json!("king"));
    socket.close(None).await.unwrap();
    assert_eq!(icon().await, json!("king"));
    let response = reqwest::get(format!("http://{address}/icons/king"))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()["content-type"], "image/png");
    assert!(response.bytes().await.unwrap().starts_with(b"\x89PNG"));
    let response = reqwest::get(format!("http://{address}/icons/nope"))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn the_frontends_origin_is_allowed() {
    let mut api = build_api(None, None, None, None, None, Duration::ZERO);
    api.auth.frontend_url = "https://example.com/cloud".to_string();
    let (address, _) = start_api_built(api).await;
    let allowed = async |origin: &str| {
        let response = reqwest::Client::new()
            .get(format!("http://{address}/icons/king"))
            .header("origin", origin)
            .send()
            .await
            .unwrap();
        response
            .headers()
            .get("access-control-allow-origin")
            .map(|value| value.to_str().unwrap().to_string())
    };
    for origin in ["https://example.com", "https://cloud.moblin.app"] {
        assert_eq!(
            allowed(origin).await,
            Some("https://example.com".to_string())
        );
    }
}

#[tokio::test]
async fn the_twitch_extensions_origin_is_allowed_when_configured() {
    let mut api = build_api(None, None, None, None, None, Duration::ZERO);
    api.twitch_extension_client_id = Some("abc123".to_string());
    let (address, api) = start_api_built(api).await;
    let (_, _, page_id) = streamer(&api);
    let allowed = async |origin: &str| {
        let response = reqwest::Client::new()
            .get(format!("http://{address}/pages/twitch-id/1"))
            .header("origin", origin)
            .send()
            .await
            .unwrap();
        let allowed = response
            .headers()
            .get("access-control-allow-origin")
            .map(|value| value.to_str().unwrap().to_string());
        assert_eq!(
            response.json::<Value>().await.unwrap(),
            json!({"id": page_id})
        );
        allowed
    };
    for origin in ["https://abc123.ext-twitch.tv", "https://cloud.moblin.app"] {
        assert_eq!(allowed(origin).await, Some(origin.to_string()));
    }
    for origin in ["https://other.ext-twitch.tv", "https://example.com"] {
        assert_eq!(allowed(origin).await, None);
    }
    let (status, _) = get_json(&address, "/pages/twitch-id/2").await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn preflights_allow_the_session_and_are_cached() {
    let mut api = build_api(None, None, None, None, None, Duration::ZERO);
    api.auth.frontend_url = "https://example.com".to_string();
    let (address, _) = start_api_built(api).await;
    let response = reqwest::Client::new()
        .request(
            reqwest::Method::OPTIONS,
            format!("http://{address}/account"),
        )
        .header("origin", "https://example.com")
        .header("access-control-request-method", "POST")
        .header(
            "access-control-request-headers",
            "authorization,content-type",
        )
        .send()
        .await
        .unwrap();
    let headers = response.headers();
    assert_eq!(
        headers["access-control-allow-headers"],
        "authorization,content-type"
    );
    assert_eq!(headers["access-control-max-age"], "7200");
}

#[tokio::test]
async fn up_to_5_devices_connect_with_one_key() {
    let (address, api) = start_api(None).await;
    let client = reqwest::Client::new();
    let (session, moblin_cloud_key, page_id) = streamer(&api);
    let mut sockets = Vec::new();
    for device in ["a", "b", "c", "d", "e"] {
        sockets.push(connect_as(&address, &moblin_cloud_key, device).await);
    }
    refused(
        &address,
        &moblin_cloud_key,
        json!({"identify": {"streamerId": "f", "authentication": "x"}}),
    )
    .await;
    refused(
        &address,
        &moblin_cloud_key,
        json!({"identify": {"authentication": "x"}}),
    )
    .await;
    sockets.push(connect_as(&address, &moblin_cloud_key, "a").await);
    let account: Value = json_as(&address, &session, "/account").await;
    assert_eq!(account["key"], moblin_cloud_key);
    assert_eq!(
        account["devices"],
        json!([
            {"id": "a", "name": "Moblin 1", "connected": true, "reconnecting": false, "wheel": false, "media": false, "lastSeen": null, "watchers": [], "tally": null},
            {"id": "b", "name": "Moblin 2", "connected": true, "reconnecting": false, "wheel": false, "media": false, "lastSeen": null, "watchers": [], "tally": null},
            {"id": "c", "name": "Moblin 3", "connected": true, "reconnecting": false, "wheel": false, "media": false, "lastSeen": null, "watchers": [], "tally": null},
            {"id": "d", "name": "Moblin 4", "connected": true, "reconnecting": false, "wheel": false, "media": false, "lastSeen": null, "watchers": [], "tally": null},
            {"id": "e", "name": "Moblin 5", "connected": true, "reconnecting": false, "wheel": false, "media": false, "lastSeen": null, "watchers": [], "tally": null},
        ])
    );
    assert_eq!(api.remote_control.connected_count(), 5);
    let rename = |device: &str, name: &str| {
        client
            .post(format!("http://{address}/account/devices/{device}/name"))
            .bearer_auth(&session)
            .json(&json!({"name": name}))
            .send()
    };
    let response = rename("x", "Backup").await.unwrap();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    let response = rename("b", &"x".repeat(31)).await.unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
    let account: Value = rename("b", " Backup ").await.unwrap().json().await.unwrap();
    assert_eq!(account["devices"][1]["name"], "Backup");
    let response = rename("b", " ").await.unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
    let remove = |device: &str| {
        client
            .post(format!("http://{address}/account/devices/{device}/remove"))
            .bearer_auth(&session)
            .send()
    };
    let response = remove("b").await.unwrap();
    assert_eq!(response.status(), StatusCode::CONFLICT);
    let response = client
        .post(format!("http://{address}/account/key"))
        .bearer_auth(&session)
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let account: Value = response.json().await.unwrap();
    assert_ne!(account["key"], moblin_cloud_key);
    assert!(!api.remote_control.is_connected(&page_id));
    let devices = account["devices"].as_array().unwrap();
    assert_eq!(devices.len(), 5);
    assert!(
        devices
            .iter()
            .all(|device| device["connected"] == false && device["lastSeen"].is_u64())
    );
    assert!(
        devices
            .iter()
            .any(|device| device["id"] == "b" && device["name"] == "Backup")
    );
    let response = remove("x").await.unwrap();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    let account: Value = remove("b").await.unwrap().json().await.unwrap();
    let devices = account["devices"].as_array().unwrap();
    assert_eq!(devices.len(), 4);
    assert!(devices.iter().all(|device| device["id"] != "b"));
}

async fn connect_with(address: &str, moblin_cloud_key: &str, identify: Value) -> Socket {
    let (mut socket, _) = tokio_tungstenite::connect_async(format!(
        "ws://{address}/remote-control/streamer/{moblin_cloud_key}"
    ))
    .await
    .unwrap();
    receive(&mut socket).await;
    socket
        .send(Message::text(identify.to_string()))
        .await
        .unwrap();
    assert_eq!(
        receive(&mut socket).await,
        json!({"identified": {"result": {"ok": {}}}})
    );
    socket
}

#[tokio::test]
async fn moblins_sending_app_attest_connect() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, page_id) = streamer(&api);
    let _attesting = connect_with(
        &address,
        &moblin_cloud_key,
        json!({"identify": {"streamerId": "a", "authentication": "x", "appAttest": {
            "keyId": "eA==", "attestation": "eA==", "attestationChallenge": "eA==", "assertion": "eA=="
        }}}),
    )
    .await;
    let _malformed = connect_with(
        &address,
        &moblin_cloud_key,
        json!({"identify": {"streamerId": "b", "authentication": "x", "appAttest": {"keyId": 1}}}),
    )
    .await;
    assert_eq!(api.remote_control.devices(&page_id).len(), 2);
}

async fn send_event(socket: &mut Socket, event: Value) {
    crate::api::test_utils::send_event(socket, event).await;
    socket
        .send(Message::text(json!({"ping": {}}).to_string()))
        .await
        .unwrap();
    assert_eq!(receive(socket).await, json!({"pong": {}}));
}

#[tokio::test]
async fn a_moblin_that_stops_reading_is_disconnected() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, page_id) = streamer(&api);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let api_tips = api.clone();
    let tipped = page_id.clone();
    tokio::spawn(async move {
        for number in 0..50 {
            let api = api_tips.clone();
            let page_id = tipped.clone();
            tokio::spawn(async move {
                let _ = api
                    .remote_control
                    .tip(
                        (&page_id, "A"),
                        "Erik".to_string(),
                        "x".repeat(1_000_000),
                        crate::remote_control::TipKind::WheelOfLuck { count: 1 },
                        number.to_string(),
                    )
                    .await;
            });
        }
    });
    for _ in 0..30 {
        if !api.remote_control.is_connected(&page_id) {
            return;
        }
        let _ = socket
            .send(Message::text(json!({"ping": {}}).to_string()))
            .await;
        tokio::time::sleep(Duration::from_secs(1)).await;
    }
    panic!("still connected");
}

#[tokio::test]
async fn spins_go_to_the_first_device_with_a_wheel_and_tips_to_all() {
    let (address, api) = start_api(None).await;
    let client = reqwest::Client::new();
    let (session, moblin_cloud_key, page_id) = streamer(&api);
    let mut main = connect_as(&address, &moblin_cloud_key, "main").await;
    let mut other = connect_as(&address, &moblin_cloud_key, "other").await;
    send_event(
        &mut other,
        json!({"wheelOfLuck": {"wheel": {"options": [{"text": "A", "weight": 1}]}}}),
    )
    .await;
    let account: Value = json_as(&address, &session, "/account").await;
    assert_eq!(
        account["devices"],
        json!([
            {"id": "main", "name": "Moblin 1", "connected": true, "reconnecting": false, "wheel": false, "media": false, "lastSeen": null, "watchers": [], "tally": null},
            {"id": "other", "name": "Moblin 2", "connected": true, "reconnecting": false, "wheel": true, "media": false, "lastSeen": null, "watchers": [], "tally": null},
        ])
    );
    let spin_url = format!("http://{address}/pages/{page_id}/spin");
    let spin: Value = client
        .get(&spin_url)
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(spin["wheel"]["options"][0]["text"], "A");
    api.deliveries.add_test(
        page_id.clone(),
        "TIP1".to_string(),
        deliveries::Item::Tip {
            user: "Viewer".to_string(),
            message: String::new(),
            amount: 500,
            currency: "USD".to_string(),
        },
    );
    for socket in [&mut main, &mut other] {
        let request = receive(socket).await;
        assert_eq!(request["request"]["data"]["tip"]["requestId"], "TIP1");
        answer(socket, &request, Value::Null).await;
    }
    wait_until_added(&api).await;
    other.close(None).await.unwrap();
    for _ in 0..100 {
        if api.remote_control.devices(&page_id).len() == 1 {
            break;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    let spin: Value = client
        .get(&spin_url)
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(spin["wheel"], Value::Null);
    assert_eq!(spin["connected"], true);
}

async fn ask(socket: &mut Socket, id: u64, request: Value) -> Value {
    socket
        .send(Message::text(
            json!({"request": {"id": id, "data": request}}).to_string(),
        ))
        .await
        .unwrap();
    let mut answer = receive(socket).await;
    assert_eq!(answer["response"]["id"], id);
    answer["response"].take()
}

#[tokio::test]
async fn moblin_lists_creates_updates_and_deletes_places() {
    let now = crate::deliveries::now();
    let today = &crate::live::day(now);
    let later = &crate::live::day(now + 3 * 24 * 60 * 60);
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, page_id) = streamer(&api);
    let someday = api
        .places
        .add(
            &page_id,
            NewPlace {
                name: "Someday".to_string(),
                ..NewPlace::default()
            },
        )
        .unwrap()
        .id;
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let places = json!({"getPlaces": {"offset": 0}});
    assert_eq!(
        ask(&mut socket, 1, places.clone()).await,
        json!({"id": 1, "result": {"ok": {}}, "data": {"getPlaces": {
            "places": [{"id": someday, "name": "Someday", "latitude": 0.0, "longitude": 0.0, "public": false, "hasPicture": false}],
            "more": false,
        }}})
    );
    let mut changes = api.remote_control.changes.subscribe(&page_id);
    assert_eq!(
        ask(
            &mut socket,
            2,
            json!({"createPlace": {
                "name": " Visby ",
                "latitude": 57.64,
                "longitude": 18.29,
                "date": "2025-06-04",
                "public": true,
                "countryCode": "SE",
            }}),
        )
        .await,
        json!({"id": 2, "result": {"ok": {}}})
    );
    assert_eq!(changes.try_recv(), Ok(Change::Page));
    let (_, public) = get_json(&address, &format!("/pages/{page_id}/places")).await;
    assert_eq!(public["places"].as_array().unwrap().len(), 1);
    let visby = public["places"][0]["id"].clone();
    assert_eq!(public["places"][0]["name"], "Visby");
    assert_eq!(public["places"][0]["latitude"], 57.64);
    assert_eq!(public["places"][0]["longitude"], 18.29);
    assert_eq!(public["places"][0]["tags"], json!(["sweden"]));
    assert_eq!(
        ask(
            &mut socket,
            3,
            json!({"updatePlace": {
                "id": someday,
                "name": "Someday",
                "latitude": 1.5,
                "longitude": 2.5,
                "date": today,
                "endDate": later,
                "public": true,
            }}),
        )
        .await,
        json!({"id": 3, "result": {"ok": {}}})
    );
    assert_eq!(changes.try_recv(), Ok(Change::Page));
    let someday_listed = json!({"id": someday, "name": "Someday", "latitude": 1.5, "longitude": 2.5, "date": today, "endDate": later, "public": true, "hasPicture": false});
    assert_eq!(
        ask(&mut socket, 4, places).await,
        json!({"id": 4, "result": {"ok": {}}, "data": {"getPlaces": {
            "places": [
                someday_listed,
                {"id": visby, "name": "Visby", "latitude": 57.64, "longitude": 18.29, "date": "2025-06-04", "public": true, "hasPicture": false},
            ],
            "more": false,
            "current": someday_listed,
        }}})
    );
    assert_eq!(
        ask(
            &mut socket,
            5,
            json!({"createPlace": {
                "name": " ",
                "latitude": 57.64,
                "longitude": 18.29,
                "date": today,
                "public": false,
            }}),
        )
        .await,
        json!({"id": 5, "result": {"error": {}}, "data": {"error": {
            "message": "A place needs a name of at most 100 characters.",
        }}})
    );
    assert_eq!(
        ask(&mut socket, 6, json!({"deletePlace": {"id": "nothing"}}),).await,
        json!({"id": 6, "result": {"error": {}}, "data": {"error": {
            "message": "This place is no longer on the map.",
        }}})
    );
    assert_eq!(
        ask(&mut socket, 7, json!({"getWeather": {}})).await,
        json!({"id": 7, "result": {"unknownRequest": {}}})
    );
    assert_eq!(
        ask(
            &mut socket,
            8,
            json!({"updatePlace": {
                "id": visby,
                "name": "Visby",
                "latitude": 57.64,
                "longitude": 18.29,
                "public": true,
            }}),
        )
        .await,
        json!({"id": 8, "result": {"error": {}}, "data": {"error": {
            "message": "A published place needs a date.",
        }}})
    );
    assert!(changes.try_recv().is_err());
    assert_eq!(
        ask(&mut socket, 9, json!({"deletePlace": {"id": visby}})).await,
        json!({"id": 9, "result": {"ok": {}}})
    );
    assert_eq!(changes.try_recv(), Ok(Change::Page));
    let (_, public) = get_json(&address, &format!("/pages/{page_id}/places")).await;
    assert_eq!(public["places"].as_array().unwrap().len(), 1);
    assert_eq!(public["places"][0]["id"], someday);
}

#[tokio::test]
async fn a_place_created_in_moblin_without_a_known_country_has_no_tag() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, page_id) = streamer(&api);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    for (id, name, code) in [(1, "Sea", Value::Null), (2, "Nowhere", json!("QQ"))] {
        let answer = ask(
            &mut socket,
            id,
            json!({"createPlace": {
                "name": name,
                "latitude": 0,
                "longitude": 0,
                "date": "2025-06-04",
                "public": true,
                "countryCode": code,
            }}),
        )
        .await;
        assert_eq!(answer["result"], json!({"ok": {}}));
    }
    let (_, public) = get_json(&address, &format!("/pages/{page_id}/places")).await;
    assert_eq!(public["places"][0]["tags"], json!([]));
    assert_eq!(public["places"][1]["tags"], json!([]));
}

#[tokio::test]
async fn a_banned_accounts_place_created_in_moblin_is_on_no_map() {
    let (_, api) = start_api(None).await;
    let (_, _, page_id) = streamer(&api);
    api.accounts.set_banned("1", true).unwrap();
    api.places
        .create(
            &page_id,
            NewPlace {
                name: "Visby".to_string(),
                date: Some("2025-06-04".to_string()),
                ..NewPlace::default()
            },
            true,
        )
        .unwrap();
    let tile = api
        .places
        .tile((0, 0, 0), &[], &Days::default(), false)
        .unwrap();
    assert!(tile.places.is_empty());
}

fn refusal(id: u64, message: &str) -> Value {
    json!({"id": id, "result": {"error": {}}, "data": {"error": {"message": message}}})
}

#[tokio::test]
async fn moblin_sends_a_picture_for_the_current_place_without_one() {
    let today = crate::live::day(crate::deliveries::now());
    let (storage, s3) = start_s3().await;
    let mut api = build_api(None, None, None, None, None, Duration::ZERO);
    api.storage = Some(storage);
    let (address, api) = start_api_built(api).await;
    let (_, moblin_cloud_key, page_id) = streamer(&api);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let picture =
        |image: &[u8]| json!({"setCurrentPlacePicture": {"image": BASE64_STANDARD.encode(image)}});
    let snapshot = [&[0xff, 0xd8, 0xff][..], b"a snapshot"].concat();
    assert_eq!(
        ask(&mut socket, 1, picture(&snapshot)).await,
        refusal(
            1,
            "Place pictures from Moblin are only for premium accounts."
        )
    );
    api.accounts.set_premium("1", true).unwrap();
    assert_eq!(
        ask(&mut socket, 2, picture(&snapshot)).await,
        refusal(2, "There is no current place.")
    );
    let visby = NewPlace {
        name: "Visby".to_string(),
        latitude: 57.64,
        longitude: 18.29,
        date: Some(today),
        ..NewPlace::default()
    };
    let place = api.places.create(&page_id, visby.clone(), true).unwrap().id;
    assert_eq!(
        ask(
            &mut socket,
            3,
            picture(&crate::images::tests::png(640, 360))
        )
        .await,
        refusal(3, "A place's picture is a JPEG of at most 3 MB.")
    );
    *s3.down.lock().unwrap() = true;
    assert_eq!(
        ask(&mut socket, 4, picture(&snapshot)).await,
        refusal(4, "This is unavailable right now. Try again later.")
    );
    *s3.down.lock().unwrap() = false;
    assert!(s3.objects.lock().unwrap().is_empty());
    let mut changes = api.remote_control.changes.subscribe(&page_id);
    assert_eq!(
        ask(&mut socket, 5, picture(&snapshot)).await,
        json!({"id": 5, "result": {"ok": {}}})
    );
    assert_eq!(changes.try_recv(), Ok(Change::Page));
    let (_, public) = get_json(&address, &format!("/pages/{page_id}/places")).await;
    let link = public["places"][0]["picture"].as_str().unwrap().to_string();
    let key = s3.objects.lock().unwrap().keys().next().unwrap().clone();
    assert!(key.starts_with(&format!("places/{place}/")) && key.ends_with(".jpg"));
    assert!(link.ends_with(&format!("/files/{key}")));
    let stored = reqwest::get(&link).await.unwrap().bytes().await.unwrap();
    assert_eq!(stored, snapshot);
    let feed = ask(&mut socket, 6, json!({"getPlaces": {"offset": 0}})).await;
    assert_eq!(feed["data"]["getPlaces"]["current"]["hasPicture"], true);
    assert_eq!(
        ask(&mut socket, 7, picture(&snapshot)).await,
        refusal(7, "The current place already has a picture.")
    );
    assert_eq!(s3.objects.lock().unwrap().len(), 1);
    let kept = NewPlace {
        picture: Some(link.clone()),
        ..visby.clone()
    };
    api.places.update(&page_id, &place, kept).unwrap();
    let unused = async || {
        super::delete_unused_snapshots(&api, api.storage.as_ref().unwrap()).await;
        s3.objects.lock().unwrap().is_empty()
    };
    assert!(!unused().await);
    api.places.update(&page_id, &place, visby).unwrap();
    *s3.down.lock().unwrap() = true;
    assert!(!unused().await);
    *s3.down.lock().unwrap() = false;
    assert!(unused().await);
    assert!(api.places.take_unused_snapshots().is_empty());
    assert_eq!(
        ask(&mut socket, 8, picture(&snapshot)).await,
        json!({"id": 8, "result": {"ok": {}}})
    );
    api.places.remove(&page_id, &place).unwrap();
    assert!(unused().await);
}

#[tokio::test]
async fn moblin_sends_no_picture_without_a_storage() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    api.accounts.set_premium("1", true).unwrap();
    let mut socket = connect(&address, &moblin_cloud_key).await;
    assert_eq!(
        ask(
            &mut socket,
            1,
            json!({"setCurrentPlacePicture": {"image": ""}})
        )
        .await,
        refusal(1, "Place pictures from Moblin are not set up here.")
    );
}

#[tokio::test]
async fn a_picture_kept_in_a_directory_is_served_by_the_backend() {
    let directory = std::env::temp_dir().join(format!("moblin-cloud-{}", uuid::Uuid::new_v4()));
    let mut api = build_api(None, None, None, None, None, Duration::ZERO);
    api.storage = Some(Storage::directory(directory.clone(), "http://localhost").unwrap());
    let (address, api) = start_api_built(api).await;
    let (_, moblin_cloud_key, page_id) = streamer(&api);
    api.accounts.set_premium("1", true).unwrap();
    let visby = NewPlace {
        name: "Visby".to_string(),
        date: Some(crate::live::day(crate::deliveries::now())),
        ..NewPlace::default()
    };
    let place = api.places.create(&page_id, visby, true).unwrap().id;
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let snapshot = [0xff, 0xd8, 0xff, 1, 2, 3];
    assert_eq!(
        ask(
            &mut socket,
            1,
            json!({"setCurrentPlacePicture": {"image": BASE64_STANDARD.encode(snapshot)}}),
        )
        .await,
        json!({"id": 1, "result": {"ok": {}}})
    );
    let (_, public) = get_json(&address, &format!("/pages/{page_id}/places")).await;
    let link = public["places"][0]["picture"].as_str().unwrap();
    let path = link.strip_prefix("http://localhost").unwrap();
    assert!(path.starts_with(&format!("/storage/places/{place}/")) && path.ends_with(".jpg"));
    let response = fetch(&address, path).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()["content-type"], "image/jpeg");
    assert_eq!(response.headers()["x-content-type-options"], "nosniff");
    assert_eq!(response.bytes().await.unwrap()[..], snapshot);
    for missing in ["/storage/places/a/b.jpg", "/storage/places/%2e%2e/b.jpg"] {
        assert_eq!(
            fetch(&address, missing).await.status(),
            StatusCode::NOT_FOUND
        );
    }
    api.places.remove(&page_id, &place).unwrap();
    super::delete_unused_snapshots(&api, api.storage.as_ref().unwrap()).await;
    assert_eq!(fetch(&address, path).await.status(), StatusCode::NOT_FOUND);
    std::fs::remove_dir_all(directory).unwrap();
}
