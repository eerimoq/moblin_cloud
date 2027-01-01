use std::time::Duration;

use axum::http::StatusCode;
use futures_util::SinkExt;
use serde_json::{Value, json};
use tokio::time::timeout;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::tungstenite::protocol::CloseFrame;
use tokio_tungstenite::tungstenite::protocol::frame::coding::CloseCode;

use crate::accounts::{Access, Platform};
use crate::api::test_utils::*;

fn settings() -> Value {
    json!({
        "streams": [{"id": "S1", "name": "Twitch"}],
        "scenes": [{"id": "C1", "name": "Main"}, {"id": "C2", "name": "BRB"}],
        "bitratePresets": [{"id": "B1", "bitrate": 5000000}],
        "mics": [{"id": "built-in", "name": "Built-in"}],
        "srt": {"connectionPrioritiesEnabled": false, "connectionPriorities": []},
    })
}

async fn answer_monitoring(socket: &mut Socket, started: bool) {
    if started {
        let request = receive(socket).await;
        assert_eq!(
            request["request"]["data"],
            json!({"startStatus": {"interval": 1, "filter": {"topRight": true}}})
        );
        answer(socket, &request, Value::Null).await;
        let request = receive(socket).await;
        assert_eq!(request["request"]["data"], json!({"getStatus": {}}));
        answer(socket, &request, Value::Null).await;
    }
    let request = receive(socket).await;
    assert_eq!(request["request"]["data"], json!({"getSettings": {}}));
    answer(
        socket,
        &request,
        json!({"getSettings": {"data": settings()}}),
    )
    .await;
}

#[tokio::test]
async fn watchers_get_the_status_moblin_pushes() {
    let (address, api) = start_api(None).await;
    let client = reqwest::Client::new();
    let (session, moblin_cloud_key, page_id) = streamer(&api);
    let url = format!("http://{address}/account/pages/{page_id}/devices/A/events");
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let mut events = Events::open(&client, &url, &session).await;
    answer_monitoring(&mut socket, true).await;
    let (name, snapshot) = events.next().await;
    assert_eq!(name, "snapshot");
    assert_eq!(
        snapshot,
        json!({
            "name": "Moblin 1",
            "connected": true,
            "status": {"general": {}, "topLeft": {}, "topRight": {}},
            "state": {},
            "settings": null,
            "traffic": {
                "sent": {"messages": 2, "bytes": 285},
                "received": {"messages": 1, "bytes": 52},
            },
        })
    );
    assert_eq!(
        events.next().await,
        ("settings".to_string(), json!({"data": settings()}))
    );
    send_event(
        &mut socket,
        json!({"status": {
            "general": {"isLive": true, "isMuted": false},
            "topRight": {
                "bitrate": {"message": "5.2 Mbps (1.2 GB)", "ok": true},
                "bitrateInfo": {"bitsPerSecond": 5200000, "totalBytes": 1200000000u64},
                "bondingInfo": [{"name": "Cellular", "bytesPerSecond": 400000, "rtt": 45}],
            },
        }}),
    )
    .await;
    let (name, status) = events.next().await;
    assert_eq!(name, "status");
    assert_eq!(status["general"], json!({"isLive": true, "isMuted": false}));
    assert_eq!(status["topLeft"], Value::Null);
    assert_eq!(
        status["topRight"]["bitrate"]["message"],
        "5.2 Mbps (1.2 GB)"
    );
    assert_eq!(status["sample"]["bitrate"], 5200000);
    assert_eq!(status["sample"]["totalBytes"], 1200000000u64);
    assert_eq!(
        status["sample"]["bonding"],
        json!([{"name": "Cellular", "bytesPerSecond": 400000, "rtt": 45}])
    );
    assert!(status["sample"]["at"].as_u64().unwrap() > 1_700_000_000_000);
    assert!(status["traffic"]["sent"]["messages"].as_u64().unwrap() >= 5);
    assert!(status["traffic"]["received"]["messages"].as_u64().unwrap() >= 2);
    assert!(status["traffic"]["received"]["bytes"].as_u64().unwrap() > 200);
    send_event(
        &mut socket,
        json!({"state": {"data": {"muted": true, "scene": "C2"}}}),
    )
    .await;
    assert_eq!(
        events.next().await,
        (
            "state".to_string(),
            json!({"data": {"muted": true, "scene": "C2"}})
        )
    );
    send_event(&mut socket, json!({"state": {"data": {"muted": false}}})).await;
    assert_eq!(
        events.next().await,
        ("state".to_string(), json!({"data": {"muted": false}}))
    );
    socket
        .send(Message::text(
            json!({"response": {"id": 999, "result": {"ok": {}}, "data": {"getStatus": {
                "general": {"batteryLevel": 50},
                "topLeft": {"camera": {"message": "Front", "ok": true}},
                "topRight": {"bitrateInfo": {"bitsPerSecond": 1}},
            }}}})
            .to_string(),
        ))
        .await
        .unwrap();
    let (name, polled) = events.next().await;
    assert_eq!(name, "status");
    assert_eq!(polled["general"], json!({"batteryLevel": 50}));
    assert_eq!(polled["topLeft"]["camera"]["message"], "Front");
    assert_eq!(polled["sample"], Value::Null);
    create_account(&api, "21", "Mod 21", "mod21");
    add_assistant(&api, "21", "mod21", "Mod 21");
    api.accounts
        .set_assistant_access(Platform::Twitch, "1", "21", Access::View)
        .unwrap();
    let mut second = Events::open(&client, &url, &api.auth.session("21", 0)).await;
    answer_monitoring(&mut socket, false).await;
    let (name, snapshot) = events.next().await;
    assert_eq!(name, "settings");
    let (name, snapshot2) = second.next().await;
    assert_eq!(name, "snapshot");
    assert_eq!(snapshot2["connected"], true);
    assert_eq!(snapshot2["status"]["general"], json!({"batteryLevel": 50}));
    assert_eq!(snapshot2["status"]["topLeft"]["camera"]["message"], "Front");
    assert_eq!(snapshot2["state"], json!({"muted": false, "scene": "C2"}));
    assert_eq!(snapshot2["settings"], settings());
    assert!(
        snapshot2["traffic"]["received"]["messages"]
            .as_u64()
            .unwrap()
            >= 2
    );
    let _ = snapshot;
    assert_eq!(second.next().await.0, "settings");
    drop(events);
    drop(second);
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], json!({"stopStatus": {}}));
    answer(&mut socket, &request, Value::Null).await;
    let response = client.get(&url).send().await.unwrap();
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    create_account(&api, "22", "Viewer", "viewer");
    let response = client
        .get(&url)
        .bearer_auth(api.auth.session("22", 0))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    let response = get_as(
        &address,
        &session,
        &format!("/account/pages/{page_id}/devices/B/events"),
    )
    .await;
    assert_answer(
        response,
        StatusCode::NOT_FOUND,
        "This Moblin is not in the list.",
    )
    .await;
}

#[tokio::test]
async fn watchers_of_an_offline_device_wait_for_it() {
    let (address, api) = start_api(None).await;
    let client = reqwest::Client::new();
    let (session, moblin_cloud_key, page_id) = streamer(&api);
    api.accounts.seen_device(&page_id, "B");
    let url = format!("http://{address}/account/pages/{page_id}/devices/B/events");
    let mut events = Events::open(&client, &url, &session).await;
    let (name, snapshot) = events.next().await;
    assert_eq!(name, "snapshot");
    assert_eq!(snapshot["connected"], false);
    assert_eq!(snapshot["settings"], Value::Null);
    assert_eq!(snapshot["traffic"], Value::Null);
    let mut socket = connect_as(&address, &moblin_cloud_key, "B").await;
    answer_monitoring(&mut socket, true).await;
    assert_eq!(
        events.next().await,
        ("connection".to_string(), json!({"connected": true}))
    );
    assert_eq!(
        events.next().await,
        ("settings".to_string(), json!({"data": settings()}))
    );
    socket
        .send(Message::Close(Some(CloseFrame {
            code: CloseCode::Normal,
            reason: "".into(),
        })))
        .await
        .unwrap();
    assert_eq!(
        events.next().await,
        ("connection".to_string(), json!({"connected": false}))
    );
    let mut second = Events::open(&client, &url, &session).await;
    let (name, snapshot) = second.next().await;
    assert_eq!(name, "snapshot");
    assert_eq!(snapshot["connected"], false);
    assert_eq!(snapshot["settings"], settings());
    let mut socket = connect_as(&address, &moblin_cloud_key, "B").await;
    answer_monitoring(&mut socket, true).await;
    assert_eq!(events.next().await.0, "connection");
    assert_eq!(second.next().await.0, "connection");
}

#[tokio::test]
async fn controls_are_sent_to_moblin() {
    let (address, api) = start_api(None).await;
    let client = reqwest::Client::new();
    let (session, moblin_cloud_key, page_id) = streamer(&api);
    let url = format!("http://{address}/account/pages/{page_id}/devices/A/control");
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let control = |body: Value| client.post(&url).bearer_auth(&session).json(&body).send();
    let call = tokio::spawn(control(
        json!({"setScene": {"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B"}}),
    ));
    let request = receive(&mut socket).await;
    assert_eq!(
        request["request"]["data"],
        json!({"setScene": {"id": "3f2b8c1e-5a4d-4e7f-9b6a-1c2d3e4f5a6b"}})
    );
    answer(&mut socket, &request, Value::Null).await;
    let response = call.await.unwrap().unwrap();
    assert_eq!(response.status(), StatusCode::ACCEPTED);
    let call = tokio::spawn(control(json!({"setMic": {"id": "bt"}})));
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], json!({"setMic": {"id": "bt"}}));
    refuse(&mut socket, &request).await;
    let response = call.await.unwrap().unwrap();
    assert_answer(
        response,
        StatusCode::BAD_GATEWAY,
        "Moblin could not answer. Try again.",
    )
    .await;
    for (body, text) in [
        (
            json!({"instantReplay": {}}),
            "Moblin is already saving an instant replay.",
        ),
        (
            json!({"skipMediaShare": {}}),
            "Moblin is not playing a video.",
        ),
    ] {
        let call = tokio::spawn(control(body.clone()));
        let request = receive(&mut socket).await;
        assert_eq!(request["request"]["data"], body);
        refuse(&mut socket, &request).await;
        let response = call.await.unwrap().unwrap();
        assert_answer(response, StatusCode::CONFLICT, text).await;
    }
    let call = tokio::spawn(control(
        json!({"sendMessage": {"text": "Hi!", "name": "Someone else"}}),
    ));
    let request = receive(&mut socket).await;
    assert_eq!(
        request["request"]["data"],
        json!({"sendMessage": {"text": "Hi!", "name": "Erik"}})
    );
    answer(&mut socket, &request, Value::Null).await;
    let response = call.await.unwrap().unwrap();
    assert_eq!(response.status(), StatusCode::ACCEPTED);
    let response = control(json!({"tip": {"name": "x"}})).await.unwrap();
    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let response = control(json!({"setScene": {"id": "C2"}})).await.unwrap();
    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let response = client
        .post(&url)
        .json(&json!({"tip": {"name": "x"}}))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    let response = control(json!({"startStatus": {"interval": 1, "filter": {"topRight": true}}}))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let response = control(json!({"sendMessage": {"text": " "}}))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    create_account(&api, "22", "Viewer", "viewer");
    let response = client
        .post(&url)
        .bearer_auth(api.auth.session("22", 0))
        .json(&json!({"setMute": {"on": true}}))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    let mut events = Events::open(
        &client,
        &format!("http://{address}/account/pages/{page_id}/devices/A/events"),
        &session,
    )
    .await;
    answer_monitoring(&mut socket, true).await;
    assert_eq!(events.next().await.0, "snapshot");
    assert_eq!(events.next().await.0, "settings");
    let call = tokio::spawn(control(
        json!({"setSrtConnectionPrioritiesEnabled": {"enabled": true}}),
    ));
    let request = receive(&mut socket).await;
    assert_eq!(
        request["request"]["data"],
        json!({"setSrtConnectionPrioritiesEnabled": {"enabled": true}})
    );
    answer(&mut socket, &request, Value::Null).await;
    assert_eq!(call.await.unwrap().unwrap().status(), StatusCode::ACCEPTED);
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], json!({"getSettings": {}}));
    let mut changed = settings();
    changed["srt"]["connectionPrioritiesEnabled"] = json!(true);
    answer(
        &mut socket,
        &request,
        json!({"getSettings": {"data": changed}}),
    )
    .await;
    let (name, event) = events.next().await;
    assert_eq!(name, "settings");
    assert_eq!(event["data"]["srt"]["connectionPrioritiesEnabled"], true);
}

#[tokio::test]
async fn scene_editor_requests_answer_moblins_data() {
    let (address, api) = start_api(None).await;
    let client = reqwest::Client::new();
    let (session, moblin_cloud_key, page_id) = streamer(&api);
    let url = format!("http://{address}/account/pages/{page_id}/devices/A/control");
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let control = |body: Value| client.post(&url).bearer_auth(&session).json(&body).send();
    let call = tokio::spawn(control(json!({"getScenes": {}})));
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], json!({"getScenes": {}}));
    let scenes =
        json!([{"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B", "name": "Main", "widgets": []}]);
    answer(
        &mut socket,
        &request,
        json!({"getScenes": {"scenes": scenes}}),
    )
    .await;
    let response = call.await.unwrap().unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.json::<Value>().await.unwrap(),
        json!({"scenes": scenes})
    );
    let call = tokio::spawn(control(
        json!({"getVideoSourceSnapshot": {"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B"}}),
    ));
    let request = receive(&mut socket).await;
    answer(&mut socket, &request, json!({"getVideoSourceSnapshot": {}})).await;
    let response = call.await.unwrap().unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.json::<Value>().await.unwrap(),
        json!({"image": null})
    );
    let call = tokio::spawn(control(
        json!({"deleteWidget": {"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B"}}),
    ));
    let request = receive(&mut socket).await;
    assert_eq!(
        request["request"]["data"],
        json!({"deleteWidget": {"id": "3f2b8c1e-5a4d-4e7f-9b6a-1c2d3e4f5a6b"}})
    );
    answer(&mut socket, &request, Value::Null).await;
    let response = call.await.unwrap().unwrap();
    assert_eq!(response.status(), StatusCode::ACCEPTED);
    let call = tokio::spawn(control(json!({"getWidgets": {}})));
    let request = receive(&mut socket).await;
    answer(&mut socket, &request, Value::Null).await;
    let response = call.await.unwrap().unwrap();
    assert_eq!(response.status(), StatusCode::BAD_GATEWAY);
    let scene = json!({"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B", "name": "Remote"});
    let call = tokio::spawn(control(json!({"createScene": {"scene": scene}})));
    let request = receive(&mut socket).await;
    assert_eq!(
        request["request"]["data"],
        json!({"createScene": {"scene": scene}})
    );
    refuse(&mut socket, &request).await;
    let response = call.await.unwrap().unwrap();
    assert_answer(
        response,
        StatusCode::CONFLICT,
        "Moblin refused the change. Reload the scenes and try again.",
    )
    .await;
    let stream = json!({"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B", "name": "Kick"});
    let call = tokio::spawn(control(
        json!({"updateStream": {"stream": stream, "secrets": false}}),
    ));
    let request = receive(&mut socket).await;
    assert_eq!(
        request["request"]["data"],
        json!({"updateStream": {"stream": stream, "secrets": true}})
    );
    refuse(&mut socket, &request).await;
    let response = call.await.unwrap().unwrap();
    assert_answer(
        response,
        StatusCode::CONFLICT,
        "Moblin refused the change. Reload the streams and try again.",
    )
    .await;
    let chat = json!({"enabled": false});
    let call = tokio::spawn(control(json!({"updateChat": {"chat": chat}})));
    let request = receive(&mut socket).await;
    assert_eq!(
        request["request"]["data"],
        json!({"updateChat": {"chat": chat, "secrets": true}})
    );
    refuse(&mut socket, &request).await;
    let response = call.await.unwrap().unwrap();
    assert_answer(
        response,
        StatusCode::CONFLICT,
        "Moblin refused the change. Reload the chat settings and try again.",
    )
    .await;
    let audio = json!({"gainDb": 3});
    let call = tokio::spawn(control(json!({"updateAudio": {"audio": audio}})));
    let request = receive(&mut socket).await;
    assert_eq!(
        request["request"]["data"],
        json!({"updateAudio": {"audio": audio}})
    );
    refuse(&mut socket, &request).await;
    let response = call.await.unwrap().unwrap();
    assert_answer(
        response,
        StatusCode::CONFLICT,
        "Moblin refused the change. Reload the audio settings and try again.",
    )
    .await;
    let call = tokio::spawn(control(json!({"getAudio": {}})));
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], json!({"getAudio": {}}));
    answer(&mut socket, &request, json!({"getAudio": {"audio": audio}})).await;
    let response = call.await.unwrap().unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.json::<Value>().await.unwrap(),
        json!({"audio": audio})
    );
    let display = json!({"vibrate": true});
    let call = tokio::spawn(control(json!({"updateDisplay": {"display": display}})));
    let request = receive(&mut socket).await;
    assert_eq!(
        request["request"]["data"],
        json!({"updateDisplay": {"display": display}})
    );
    refuse(&mut socket, &request).await;
    let response = call.await.unwrap().unwrap();
    assert_answer(
        response,
        StatusCode::CONFLICT,
        "Moblin refused the change. Reload the display settings and try again.",
    )
    .await;
    let call = tokio::spawn(control(json!({"getDisplay": {}})));
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], json!({"getDisplay": {}}));
    answer(
        &mut socket,
        &request,
        json!({"getDisplay": {"display": display}}),
    )
    .await;
    let response = call.await.unwrap().unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.json::<Value>().await.unwrap(),
        json!({"display": display})
    );
    let camera = json!({"tapToFocus": true});
    let call = tokio::spawn(control(json!({"updateCamera": {"camera": camera}})));
    let request = receive(&mut socket).await;
    assert_eq!(
        request["request"]["data"],
        json!({"updateCamera": {"camera": camera}})
    );
    refuse(&mut socket, &request).await;
    let response = call.await.unwrap().unwrap();
    assert_answer(
        response,
        StatusCode::CONFLICT,
        "Moblin refused the change. Reload the camera settings and try again.",
    )
    .await;
    let call = tokio::spawn(control(json!({"getCamera": {}})));
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], json!({"getCamera": {}}));
    answer(
        &mut socket,
        &request,
        json!({"getCamera": {"camera": camera}}),
    )
    .await;
    let response = call.await.unwrap().unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.json::<Value>().await.unwrap(),
        json!({"camera": camera})
    );
    let location = json!({"enabled": true});
    let call = tokio::spawn(control(json!({"updateLocation": {"location": location}})));
    let request = receive(&mut socket).await;
    assert_eq!(
        request["request"]["data"],
        json!({"updateLocation": {"location": location, "secrets": true}})
    );
    refuse(&mut socket, &request).await;
    let response = call.await.unwrap().unwrap();
    assert_answer(
        response,
        StatusCode::CONFLICT,
        "Moblin refused the change. Reload the location settings and try again.",
    )
    .await;
    let call = tokio::spawn(control(json!({"getLocation": {}})));
    let request = receive(&mut socket).await;
    assert_eq!(
        request["request"]["data"],
        json!({"getLocation": {"secrets": true}})
    );
    answer(
        &mut socket,
        &request,
        json!({"getLocation": {"location": location}}),
    )
    .await;
    let response = call.await.unwrap().unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.json::<Value>().await.unwrap(),
        json!({"location": location})
    );
    let ingests = json!({"rtmpServer": {"enabled": true}});
    let call = tokio::spawn(control(json!({"updateIngests": {"ingests": ingests}})));
    let request = receive(&mut socket).await;
    assert_eq!(
        request["request"]["data"],
        json!({"updateIngests": {"ingests": ingests, "secrets": true}})
    );
    refuse(&mut socket, &request).await;
    let response = call.await.unwrap().unwrap();
    assert_answer(
        response,
        StatusCode::CONFLICT,
        "Moblin refused the change. Reload the ingests and try again.",
    )
    .await;
    let call = tokio::spawn(control(json!({"getIngests": {}})));
    let request = receive(&mut socket).await;
    assert_eq!(
        request["request"]["data"],
        json!({"getIngests": {"secrets": true}})
    );
    answer(
        &mut socket,
        &request,
        json!({"getIngests": {"ingests": ingests}}),
    )
    .await;
    let response = call.await.unwrap().unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.json::<Value>().await.unwrap(),
        json!({"ingests": ingests})
    );
    let call = tokio::spawn(control(json!({"getChat": {}})));
    let request = receive(&mut socket).await;
    assert_eq!(
        request["request"]["data"],
        json!({"getChat": {"secrets": true}})
    );
    answer(&mut socket, &request, json!({"getChat": {"chat": chat}})).await;
    let response = call.await.unwrap().unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.json::<Value>().await.unwrap(),
        json!({"chat": chat})
    );
    let macros = json!([{"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B", "name": "Intro"}]);
    let call = tokio::spawn(control(json!({"updateMacro": {"macro": macros[0]}})));
    let request = receive(&mut socket).await;
    assert_eq!(
        request["request"]["data"],
        json!({"updateMacro": {"macro": macros[0]}})
    );
    refuse(&mut socket, &request).await;
    let response = call.await.unwrap().unwrap();
    assert_answer(
        response,
        StatusCode::CONFLICT,
        "Moblin refused the change. Reload the macros and try again.",
    )
    .await;
    let call = tokio::spawn(control(json!({"getMacros": {}})));
    let request = receive(&mut socket).await;
    answer(
        &mut socket,
        &request,
        json!({"getMacros": {"macros": macros}}),
    )
    .await;
    let response = call.await.unwrap().unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.json::<Value>().await.unwrap(),
        json!({"macros": macros})
    );
    let call = tokio::spawn(control(
        json!({"getStream": {"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B"}}),
    ));
    let request = receive(&mut socket).await;
    answer(
        &mut socket,
        &request,
        json!({"getStream": {"stream": stream}}),
    )
    .await;
    let response = call.await.unwrap().unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.json::<Value>().await.unwrap(),
        json!({"stream": stream})
    );
    let response = control(json!({"createScene": {"scene": {"name": "No id"}}}))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let response = control(json!({"setWidgetImage": {"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B", "image": "iVBORw0KGgo="}}))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let response = control(json!({"updateWidget": {"widget": {"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B", "text": "a".repeat(3_000_000)}}}))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let mut events = Events::open(
        &client,
        &format!("http://{address}/account/pages/{page_id}/devices/A/events"),
        &session,
    )
    .await;
    answer_monitoring(&mut socket, true).await;
    assert_eq!(events.next().await.0, "snapshot");
    assert_eq!(events.next().await.0, "settings");
    let call = tokio::spawn(control(
        json!({"deleteScene": {"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B"}}),
    ));
    let request = receive(&mut socket).await;
    answer(&mut socket, &request, Value::Null).await;
    assert_eq!(call.await.unwrap().unwrap().status(), StatusCode::ACCEPTED);
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], json!({"getSettings": {}}));
    create_account(&api, "22", "Viewer", "viewer");
    add_assistant(&api, "22", "viewer", "Viewer");
    api.accounts
        .set_assistant_access(Platform::Twitch, "1", "22", Access::View)
        .unwrap();
    let viewer = api.auth.session("22", 0);
    let as_viewer = |body: Value| client.post(&url).bearer_auth(&viewer).json(&body).send();
    let response =
        as_viewer(json!({"deleteScene": {"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B"}}))
            .await
            .unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    let call = tokio::spawn(as_viewer(json!({"getScenes": {}})));
    let mut request = receive(&mut socket).await;
    while request["request"]["data"] != json!({"getScenes": {}}) {
        answer(&mut socket, &request, Value::Null).await;
        request = receive(&mut socket).await;
    }
    answer(&mut socket, &request, json!({"getScenes": {"scenes": []}})).await;
    assert_eq!(call.await.unwrap().unwrap().status(), StatusCode::OK);
    let response = as_viewer(json!({"updateChat": {"chat": {}}}))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    let call = tokio::spawn(as_viewer(json!({"getChat": {}})));
    let request = receive(&mut socket).await;
    answer(&mut socket, &request, json!({"getChat": {"chat": {}}})).await;
    assert_eq!(call.await.unwrap().unwrap().status(), StatusCode::OK);
    let response = as_viewer(json!({"updateAudio": {"audio": {}}}))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    let call = tokio::spawn(as_viewer(json!({"getAudio": {}})));
    let request = receive(&mut socket).await;
    answer(&mut socket, &request, json!({"getAudio": {"audio": {}}})).await;
    assert_eq!(call.await.unwrap().unwrap().status(), StatusCode::OK);
    let response = as_viewer(json!({"updateDisplay": {"display": {}}}))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    let call = tokio::spawn(as_viewer(json!({"getDisplay": {}})));
    let request = receive(&mut socket).await;
    answer(
        &mut socket,
        &request,
        json!({"getDisplay": {"display": {}}}),
    )
    .await;
    assert_eq!(call.await.unwrap().unwrap().status(), StatusCode::OK);
    let response = as_viewer(json!({"updateCamera": {"camera": {}}}))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    let call = tokio::spawn(as_viewer(json!({"getCamera": {}})));
    let request = receive(&mut socket).await;
    answer(&mut socket, &request, json!({"getCamera": {"camera": {}}})).await;
    assert_eq!(call.await.unwrap().unwrap().status(), StatusCode::OK);
    let response = as_viewer(json!({"updateLocation": {"location": {}}}))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    let call = tokio::spawn(as_viewer(json!({"getLocation": {}})));
    let request = receive(&mut socket).await;
    answer(
        &mut socket,
        &request,
        json!({"getLocation": {"location": {}}}),
    )
    .await;
    assert_eq!(call.await.unwrap().unwrap().status(), StatusCode::OK);
    let call = tokio::spawn(as_viewer(json!({"getIngests": {}})));
    let request = receive(&mut socket).await;
    answer(
        &mut socket,
        &request,
        json!({"getIngests": {"ingests": {}}}),
    )
    .await;
    assert_eq!(call.await.unwrap().unwrap().status(), StatusCode::OK);
    for change in [
        json!({"createMacro": {"macro": {"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B"}}}),
        json!({"updateMacro": {"macro": {"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B"}}}),
        json!({"deleteMacro": {"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B"}}),
        json!({"patchMacro": {"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B", "patch": {}}}),
        json!({"patchScene": {"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B", "patch": {}}}),
        json!({"patchWidget": {"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B", "patch": {}}}),
        json!({"patchStream": {"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B", "patch": {}}}),
        json!({"patchChat": {"patch": {}}}),
        json!({"patchAudio": {"patch": {}}}),
        json!({"patchDisplay": {"patch": {}}}),
        json!({"patchCamera": {"patch": {}}}),
        json!({"patchLocation": {"patch": {}}}),
        json!({"resetLocationData": {"split": false}}),
        json!({"updateIngests": {"ingests": {}}}),
        json!({"patchIngests": {"patch": {}}}),
        json!({"setMacrosOrder": {"ids": []}}),
    ] {
        let response = as_viewer(change).await.unwrap();
        assert_eq!(response.status(), StatusCode::FORBIDDEN);
    }
    let call = tokio::spawn(as_viewer(json!({"getMacros": {}})));
    let request = receive(&mut socket).await;
    answer(&mut socket, &request, json!({"getMacros": {"macros": []}})).await;
    assert_eq!(call.await.unwrap().unwrap().status(), StatusCode::OK);
}

#[tokio::test]
async fn watchers_get_the_preview() {
    let (address, api) = start_api(None).await;
    let client = reqwest::Client::new();
    let (session, moblin_cloud_key, page_id) = streamer(&api);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let url = format!("http://{address}/account/pages/{page_id}/devices/A/preview");
    let mut preview = Events::open(&client, &url, &session).await;
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], json!({"startPreview": {}}));
    answer(&mut socket, &request, Value::Null).await;
    socket
        .send(Message::text(
            json!({"preview": {"preview": "/9j/1"}}).to_string(),
        ))
        .await
        .unwrap();
    assert_eq!(
        preview.next().await,
        ("frame".to_string(), json!({"image": "/9j/1"}))
    );
    let mut second = Events::open(&client, &url, &session).await;
    assert_eq!(
        second.next().await,
        ("frame".to_string(), json!({"image": "/9j/1"}))
    );
    drop(preview);
    drop(second);
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], json!({"stopPreview": {}}));
}

#[tokio::test]
async fn assistants_view_and_send_messages_but_control_the_device_only_when_allowed() {
    let (address, api) = start_api(None).await;
    let client = reqwest::Client::new();
    let (session, moblin_cloud_key, page_id) = streamer(&api);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    create_account(&api, "21", "Mod 21", "mod21");
    add_assistant(&api, "21", "mod21", "Mod 21");
    let assistant = api.auth.session("21", 0);
    let events = format!("http://{address}/account/pages/{page_id}/devices/A/events");
    let url = format!("http://{address}/account/pages/{page_id}/devices/A/control");
    let granted = async |session: &str| {
        json_as(&address, session, &format!("/account/pages/{page_id}")).await["remoteControl"]
            .clone()
    };
    let grant = async |access: &str| {
        post_as(
            &address,
            &session,
            "/account/assistants/twitch/21/remote-control",
            &json!({"access": access}),
        )
        .await
    };
    let watch = async || {
        client
            .get(&events)
            .bearer_auth(&assistant)
            .send()
            .await
            .unwrap()
    };
    let control =
        |session: &str, body: Value| client.post(&url).bearer_auth(session).json(&body).send();
    let refused = async |response: reqwest::Response, text: &str| {
        assert_eq!(response.status(), StatusCode::FORBIDDEN);
        assert_eq!(response.text().await.unwrap(), text);
    };
    assert_eq!(granted(&session).await, "control");
    assert_eq!(granted(&assistant).await, "none");
    refused(
        watch().await,
        "The streamer has not let you use the remote control.",
    )
    .await;
    refused(
        control(&assistant, json!({"setTorch": {"on": true}}))
            .await
            .unwrap(),
        "The streamer has not let you use the remote control.",
    )
    .await;
    assert_eq!(
        grant("everything").await.status(),
        StatusCode::UNPROCESSABLE_ENTITY
    );
    let response = grant("view").await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.json::<Value>().await.unwrap()["twitchAssistants"][0]["remoteControl"],
        "view"
    );
    assert_eq!(granted(&assistant).await, "view");
    let mut watching = Events::open(&client, &events, &assistant).await;
    answer_monitoring(&mut socket, true).await;
    assert_eq!(watching.next().await.0, "snapshot");
    for body in [
        json!({"setTorch": {"on": true}}),
        json!({"setLive": {"on": false}}),
        json!({"hideTally": {}}),
    ] {
        refused(
            control(&assistant, body).await.unwrap(),
            "The streamer has not let you control Moblin.",
        )
        .await;
    }
    let call = tokio::spawn(control(&assistant, json!({"sendMessage": {"text": "Hi!"}})));
    let request = loop {
        let request = receive(&mut socket).await;
        if request["request"]["data"].get("sendMessage").is_some() {
            break request;
        }
        answer(&mut socket, &request, Value::Null).await;
    };
    assert_eq!(
        request["request"]["data"],
        json!({"sendMessage": {"text": "Hi!", "name": "Mod 21"}})
    );
    answer(&mut socket, &request, Value::Null).await;
    assert_eq!(call.await.unwrap().unwrap().status(), StatusCode::ACCEPTED);
    assert_eq!(grant("control").await.status(), StatusCode::OK);
    assert_eq!(granted(&assistant).await, "control");
    let call = tokio::spawn(control(&assistant, json!({"setTorch": {"on": true}})));
    let request = loop {
        let request = receive(&mut socket).await;
        if request["request"]["data"].get("setTorch").is_some() {
            break request;
        }
        answer(&mut socket, &request, Value::Null).await;
    };
    answer(&mut socket, &request, Value::Null).await;
    assert_eq!(call.await.unwrap().unwrap().status(), StatusCode::ACCEPTED);
    drop(watching);
    assert_eq!(grant("none").await.status(), StatusCode::OK);
    assert_eq!(granted(&assistant).await, "none");
    refused(
        watch().await,
        "The streamer has not let you use the remote control.",
    )
    .await;
}

#[tokio::test]
async fn assistants_turn_on_auto_go_live_only_when_they_may_go_live() {
    let (address, api) = start_api(None).await;
    let client = reqwest::Client::new();
    let (_, moblin_cloud_key, page_id) = streamer(&api);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    create_account(&api, "21", "Mod 21", "mod21");
    add_assistant(&api, "21", "mod21", "Mod 21");
    api.accounts
        .set_assistant_access(Platform::Twitch, "1", "21", Access::Control)
        .unwrap();
    let assistant = api.auth.session("21", 0);
    let url = format!("http://{address}/account/pages/{page_id}/devices/A/control");
    let control = |body: Value| client.post(&url).bearer_auth(&assistant).json(&body).send();
    let id = "7f5e2b0a-0000-4000-8000-000000000001";
    let stream = |on: bool| json!({"id": id, "name": "Mobcam", "autoGoLive": on});
    let get = json!({"getStream": {"id": id, "secrets": false}});
    let saved = |on: bool| json!({"getStream": {"stream": stream(on)}});
    let refused = "The streamer has not let you go live, so you can't turn on auto go live.";
    for body in [
        json!({"createStream": {"stream": stream(true)}}),
        json!({"patchStream": {"id": id, "patch": {"autoGoLive": true}}}),
    ] {
        let response = control(body).await.unwrap();
        assert_answer(response, StatusCode::FORBIDDEN, refused).await;
    }
    let update = json!({"updateStream": {"stream": stream(true), "secrets": false}});
    let call = tokio::spawn(control(update.clone()));
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], get);
    answer(&mut socket, &request, saved(false)).await;
    assert_answer(call.await.unwrap().unwrap(), StatusCode::FORBIDDEN, refused).await;
    let call = tokio::spawn(control(update.clone()));
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], get);
    answer(&mut socket, &request, saved(true)).await;
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], update);
    answer(&mut socket, &request, Value::Null).await;
    assert_eq!(call.await.unwrap().unwrap().status(), StatusCode::ACCEPTED);
    let off = json!({"updateStream": {"stream": stream(false), "secrets": false}});
    let call = tokio::spawn(control(off.clone()));
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], off);
    answer(&mut socket, &request, Value::Null).await;
    assert_eq!(call.await.unwrap().unwrap().status(), StatusCode::ACCEPTED);
}

#[tokio::test]
async fn assistants_go_live_only_when_allowed_but_always_end_the_stream() {
    let (address, api) = start_api(None).await;
    let client = reqwest::Client::new();
    let (session, moblin_cloud_key, page_id) = streamer(&api);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    create_account(&api, "21", "Mod 21", "mod21");
    add_assistant(&api, "21", "mod21", "Mod 21");
    api.accounts
        .set_assistant_access(Platform::Twitch, "1", "21", Access::Control)
        .unwrap();
    let assistant = api.auth.session("21", 0);
    let url = format!("http://{address}/account/pages/{page_id}/devices/A/control");
    let allowed = async |session: &str| {
        json_as(&address, session, &format!("/account/pages/{page_id}")).await["goLive"].clone()
    };
    let allow = async |on: bool| {
        post_as(
            &address,
            &session,
            "/account/assistants/twitch/21/go-live",
            &json!({"on": on}),
        )
        .await
    };
    let control =
        |session: &str, body: Value| client.post(&url).bearer_auth(session).json(&body).send();
    assert_eq!(allowed(&session).await, true);
    assert_eq!(allowed(&assistant).await, false);
    let response = control(&assistant, json!({"setLive": {"on": true}}))
        .await
        .unwrap();
    assert_answer(
        response,
        StatusCode::FORBIDDEN,
        "The streamer has not let you go live.",
    )
    .await;
    let stream = json!({"setStream": {"id": "7f5e2b0a-0000-4000-8000-000000000001"}});
    let response = control(&assistant, stream.clone()).await.unwrap();
    assert_answer(
        response,
        StatusCode::FORBIDDEN,
        "The streamer has not let you go live, so you can't use another stream.",
    )
    .await;
    let call = tokio::spawn(control(&session, stream.clone()));
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], stream);
    answer(&mut socket, &request, Value::Null).await;
    assert_eq!(call.await.unwrap().unwrap().status(), StatusCode::ACCEPTED);
    let call = tokio::spawn(control(&assistant, json!({"setLive": {"on": false}})));
    let request = receive(&mut socket).await;
    assert_eq!(
        request["request"]["data"],
        json!({"setLive": {"on": false}})
    );
    answer(&mut socket, &request, Value::Null).await;
    assert_eq!(call.await.unwrap().unwrap().status(), StatusCode::ACCEPTED);
    let call = tokio::spawn(control(&session, json!({"setLive": {"on": true}})));
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], json!({"setLive": {"on": true}}));
    answer(&mut socket, &request, Value::Null).await;
    assert_eq!(call.await.unwrap().unwrap().status(), StatusCode::ACCEPTED);
    let response = allow(true).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.json::<Value>().await.unwrap()["twitchAssistants"][0]["goLive"],
        true
    );
    assert_eq!(allowed(&assistant).await, true);
    let call = tokio::spawn(control(&assistant, json!({"setLive": {"on": true}})));
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], json!({"setLive": {"on": true}}));
    answer(&mut socket, &request, Value::Null).await;
    assert_eq!(call.await.unwrap().unwrap().status(), StatusCode::ACCEPTED);
    assert_eq!(allow(false).await.status(), StatusCode::OK);
    assert_eq!(allowed(&assistant).await, false);
    let response = control(&assistant, json!({"setLive": {"on": true}}))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn assistants_get_snapshots_only_when_allowed_the_preview() {
    let (address, api) = start_api(None).await;
    let client = reqwest::Client::new();
    let (session, moblin_cloud_key, page_id) = streamer(&api);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    create_account(&api, "21", "Mod 21", "mod21");
    add_assistant(&api, "21", "mod21", "Mod 21");
    api.accounts
        .set_assistant_access(Platform::Twitch, "1", "21", Access::Control)
        .unwrap();
    let assistant = api.auth.session("21", 0);
    let url = format!("http://{address}/account/pages/{page_id}/devices/A/control");
    let snapshot =
        json!({"getVideoSourceSnapshot": {"id": "3f2b8c1e-5a4d-4e7f-9b6a-1c2d3e4f5a6b"}});
    let control = |session: &str| {
        client
            .post(&url)
            .bearer_auth(session)
            .json(&snapshot)
            .send()
    };
    let response = control(&assistant).await.unwrap();
    assert_answer(
        response,
        StatusCode::FORBIDDEN,
        "The streamer has not let you see the stream preview.",
    )
    .await;
    let response = post_as(
        &address,
        &session,
        "/account/assistants/twitch/21/preview",
        &json!({"on": true}),
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    for session in [&assistant, &session] {
        let call = tokio::spawn(control(session));
        let request = receive(&mut socket).await;
        assert_eq!(request["request"]["data"], snapshot);
        answer(
            &mut socket,
            &request,
            json!({"getVideoSourceSnapshot": {"image": "/9j/1"}}),
        )
        .await;
        let response = call.await.unwrap().unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(
            response.json::<Value>().await.unwrap(),
            json!({"image": "/9j/1"})
        );
    }
}

#[tokio::test]
async fn assistants_get_the_preview_only_when_allowed() {
    let (address, api) = start_api(None).await;
    let client = reqwest::Client::new();
    let (session, moblin_cloud_key, page_id) = streamer(&api);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    create_account(&api, "21", "Mod 21", "mod21");
    add_assistant(&api, "21", "mod21", "Mod 21");
    api.accounts
        .set_assistant_access(Platform::Twitch, "1", "21", Access::View)
        .unwrap();
    let assistant = api.auth.session("21", 0);
    let url = format!("http://{address}/account/pages/{page_id}/devices/A/preview");
    let allowed = async |session: &str| {
        json_as(&address, session, &format!("/account/pages/{page_id}")).await["preview"].clone()
    };
    let allow = async |assistant: &str, on: bool| {
        post_as(
            &address,
            &session,
            &format!("/account/assistants/twitch/{assistant}/preview"),
            &json!({"on": on}),
        )
        .await
    };
    assert_eq!(allowed(&session).await, true);
    assert_eq!(allowed(&assistant).await, false);
    let response = client
        .get(&url)
        .bearer_auth(&assistant)
        .send()
        .await
        .unwrap();
    assert_answer(
        response,
        StatusCode::FORBIDDEN,
        "The streamer has not let you see the stream preview.",
    )
    .await;
    let response = post_as(
        &address,
        &assistant,
        "/account/assistants/twitch/21/preview",
        &json!({"on": true}),
    )
    .await;
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    assert_eq!(allow("22", true).await.status(), StatusCode::NOT_FOUND);
    let response = allow("21", true).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.json::<Value>().await.unwrap()["twitchAssistants"][0]["preview"],
        true
    );
    assert_eq!(allowed(&assistant).await, true);
    let mut preview = Events::open(&client, &url, &assistant).await;
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], json!({"startPreview": {}}));
    answer(&mut socket, &request, Value::Null).await;
    socket
        .send(Message::text(
            json!({"preview": {"preview": "/9j/1"}}).to_string(),
        ))
        .await
        .unwrap();
    assert_eq!(
        preview.next().await,
        ("frame".to_string(), json!({"image": "/9j/1"}))
    );
    drop(preview);
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], json!({"stopPreview": {}}));
    assert_eq!(allow("21", false).await.status(), StatusCode::OK);
    assert_eq!(allowed(&assistant).await, false);
    let response = client
        .get(&url)
        .bearer_auth(&assistant)
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn streams_end_when_the_backend_stops() {
    let (address, api) = start_api(None).await;
    let client = reqwest::Client::new();
    let (session, moblin_cloud_key, page_id) = streamer(&api);
    let url = format!("http://{address}/account/pages/{page_id}/devices/A/events");
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let mut events = Events::open(&client, &url, &session).await;
    answer_monitoring(&mut socket, true).await;
    assert_eq!(events.next().await.0, "snapshot");
    assert_eq!(events.next().await.0, "settings");
    api.stopping.send_replace(true);
    loop {
        let chunk = timeout(Duration::from_secs(5), events.response.chunk())
            .await
            .expect("the stream to end")
            .unwrap();
        if chunk.is_none() {
            break;
        }
    }
}

#[tokio::test]
async fn the_tally_is_shown_again_when_moblin_reconnects() {
    let (address, api) = start_api_lingering(Duration::from_secs(5)).await;
    let client = reqwest::Client::new();
    let (session, moblin_cloud_key, page_id) = streamer(&api);
    let control_url = format!("http://{address}/account/pages/{page_id}/devices/A/control");
    let control = |body: Value| {
        client
            .post(&control_url)
            .bearer_auth(&session)
            .json(&body)
            .send()
    };
    let tally = async || {
        json_as(&address, &session, &format!("/account/pages/{page_id}")).await["devices"][0]["tally"]
            .clone()
    };
    let live = json!({
        "message": "LIVE",
        "background": {"red": 255, "green": 0, "blue": 0},
        "foreground": {"red": 255, "green": 255, "blue": 255},
    });
    let mut changes = Events::open(
        &client,
        &format!("http://{address}/account/pages/{page_id}/events"),
        &session,
    )
    .await;
    let mut socket = connect(&address, &moblin_cloud_key).await;
    assert_eq!(changes.next().await.0, "account");
    assert_eq!(tally().await, Value::Null);
    let call = tokio::spawn(control(json!({"showTally": live})));
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], json!({"showTally": live}));
    answer(&mut socket, &request, Value::Null).await;
    assert_eq!(call.await.unwrap().unwrap().status(), StatusCode::ACCEPTED);
    assert_eq!(changes.next().await.0, "account");
    assert_eq!(tally().await, live);
    let call = tokio::spawn(control(json!({"hideTally": {}})));
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], json!({"hideTally": {}}));
    answer(&mut socket, &request, Value::Null).await;
    assert_eq!(call.await.unwrap().unwrap().status(), StatusCode::ACCEPTED);
    assert_eq!(changes.next().await.0, "account");
    assert_eq!(tally().await, Value::Null);
    let call = tokio::spawn(control(json!({"showTally": live})));
    let request = receive(&mut socket).await;
    answer(&mut socket, &request, Value::Null).await;
    assert_eq!(call.await.unwrap().unwrap().status(), StatusCode::ACCEPTED);
    assert_eq!(changes.next().await.0, "account");
    drop(socket);
    assert_eq!(changes.next().await.0, "account");
    assert_eq!(tally().await, live);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    assert_eq!(changes.next().await.0, "account");
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], json!({"showTally": live}));
    answer(&mut socket, &request, Value::Null).await;
    assert_eq!(tally().await, live);
    let mut replacement = connect(&address, &moblin_cloud_key).await;
    assert_eq!(changes.next().await.0, "account");
    let request = receive(&mut replacement).await;
    assert_eq!(request["request"]["data"], json!({"showTally": live}));
    drop(socket);
    replacement
        .close(Some(CloseFrame {
            code: CloseCode::Normal,
            reason: "".into(),
        }))
        .await
        .unwrap();
    assert_eq!(changes.next().await.0, "account");
    assert_eq!(tally().await, Value::Null);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    assert_eq!(changes.next().await.0, "account");
    assert!(
        timeout(Duration::from_millis(200), receive(&mut socket))
            .await
            .is_err()
    );
    let long = "å".repeat(31);
    let response = control(json!({"showTally": {
        "message": long,
        "background": {"red": 0, "green": 0, "blue": 0},
        "foreground": {"red": 0, "green": 0, "blue": 0},
    }}))
    .await
    .unwrap();
    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
}

#[tokio::test]
async fn watching_follows_a_reconnecting_device() {
    let (address, api) = start_api_lingering(Duration::from_secs(5)).await;
    let client = reqwest::Client::new();
    let (session, moblin_cloud_key, page_id) = streamer(&api);
    let url = format!("http://{address}/account/pages/{page_id}/devices/A/events");
    let socket = connect(&address, &moblin_cloud_key).await;
    let mut events = Events::open(&client, &url, &session).await;
    let mut socket = socket;
    answer_monitoring(&mut socket, true).await;
    assert_eq!(events.next().await.0, "snapshot");
    assert_eq!(events.next().await.0, "settings");
    drop(socket);
    assert_eq!(
        events.next().await,
        ("connection".to_string(), json!({"connected": false}))
    );
    let mut socket = connect(&address, &moblin_cloud_key).await;
    answer_monitoring(&mut socket, true).await;
    assert_eq!(
        events.next().await,
        ("connection".to_string(), json!({"connected": true}))
    );
    assert_eq!(events.next().await.0, "settings");
    let mut late = Events::open(&client, &url, &session).await;
    answer_monitoring(&mut socket, false).await;
    let (name, snapshot) = late.next().await;
    assert_eq!(name, "snapshot");
    assert_eq!(snapshot["connected"], true);
    assert_eq!(snapshot["settings"], settings());
}

#[tokio::test]
async fn the_streamer_sees_which_assistants_watch_their_devices() {
    let (address, api) = start_api(None).await;
    let client = reqwest::Client::new();
    let (session, moblin_cloud_key, page_id) = streamer(&api);
    create_account(&api, "21", "Mod 21", "mod21");
    add_assistant(&api, "21", "mod21", "Mod 21");
    api.accounts
        .set_assistant_access(Platform::Twitch, "1", "21", Access::View)
        .unwrap();
    let assistant = api.auth.session("21", 0);
    let mut changes = Events::open(
        &client,
        &format!("http://{address}/account/pages/{page_id}/events"),
        &session,
    )
    .await;
    let _socket = connect(&address, &moblin_cloud_key).await;
    assert_eq!(changes.next().await.0, "account");
    let watchers = async |path: &str, session: &str| {
        json_as(&address, session, path).await["devices"][0]["watchers"].clone()
    };
    let url = format!("http://{address}/account/pages/{page_id}/devices/A/events");
    let mut own = Events::open(&client, &url, &session).await;
    assert_eq!(own.next().await.0, "snapshot");
    assert_eq!(changes.next().await.0, "account");
    assert_eq!(watchers("/account", &session).await, json!([]));
    let mut assisting = Events::open(&client, &url, &assistant).await;
    assert_eq!(assisting.next().await.0, "snapshot");
    assert_eq!(changes.next().await.0, "account");
    assert_eq!(
        watchers("/account", &session).await,
        json!([{"name": "Mod 21", "avatar": null}])
    );
    let mut again = Events::open(&client, &url, &assistant).await;
    assert_eq!(again.next().await.0, "snapshot");
    assert_eq!(
        watchers("/account", &session).await,
        json!([{"name": "Mod 21", "avatar": null}])
    );
    assert_eq!(
        watchers(&format!("/account/pages/{page_id}"), &assistant).await,
        json!([])
    );
    drop(again);
    drop(assisting);
    while watchers("/account", &session).await != json!([]) {
        assert_eq!(changes.next().await.0, "account");
    }
}

#[tokio::test]
async fn the_streamer_sees_when_assistants_were_last_active() {
    let (address, api) = start_api(None).await;
    let client = reqwest::Client::new();
    let (session, moblin_cloud_key, page_id) = streamer(&api);
    create_account(&api, "21", "Mod 21", "mod21");
    add_assistant(&api, "21", "mod21", "Mod 21");
    let assistant = api.auth.session("21", 0);
    let mut changes = Events::open(
        &client,
        &format!("http://{address}/account/pages/{page_id}/events"),
        &session,
    )
    .await;
    let last_active =
        async || account_of(&address, &session).await["twitchAssistants"][0]["lastActive"].clone();
    assert_eq!(last_active().await, Value::Null);
    let page_of = async |session: &str| {
        get_as(&address, session, &format!("/account/pages/{page_id}"))
            .await
            .status()
    };
    assert_eq!(page_of(&assistant).await, StatusCode::OK);
    assert_eq!(changes.next().await.0, "account");
    let at = last_active().await.as_u64().unwrap();
    assert!(at > 1_700_000_000);
    assert_eq!(page_of(&assistant).await, StatusCode::OK);
    assert_eq!(page_of(&session).await, StatusCode::OK);
    assert!(
        timeout(Duration::from_millis(300), changes.next())
            .await
            .is_err()
    );
    assert_eq!(last_active().await, at);
    let remote_control = async || {
        account_of(&address, &session).await["twitchAssistants"][0]["lastRemoteControl"].clone()
    };
    assert_eq!(remote_control().await, Value::Null);
    api.accounts
        .set_assistant_access(Platform::Twitch, "1", "21", Access::View)
        .unwrap();
    let _socket = connect(&address, &moblin_cloud_key).await;
    assert_eq!(changes.next().await.0, "account");
    let mut events = Events::open(
        &client,
        &format!("http://{address}/account/pages/{page_id}/devices/A/events"),
        &assistant,
    )
    .await;
    assert_eq!(events.next().await.0, "snapshot");
    while remote_control().await == Value::Null {
        assert_eq!(changes.next().await.0, "account");
    }
    assert!(remote_control().await.as_u64().unwrap() >= at);
}

#[tokio::test]
async fn rick_rolls_are_counted_for_the_streamer_and_assistants() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    let client = reqwest::Client::new();
    let url = format!("http://{address}/account/pages/{page_id}/rick-rolls");
    let response = client.post(&url).send().await.unwrap();
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    create_account(&api, "21", "Mod 21", "mod21");
    let assistant = api.auth.session("21", 0);
    let response = client
        .post(&url)
        .bearer_auth(&assistant)
        .send()
        .await
        .unwrap();
    assert_answer(
        response,
        StatusCode::FORBIDDEN,
        "Only the streamer and the assistants they turned on can do this.",
    )
    .await;
    assert_eq!(counter(&api, "rickRolls"), 0);
    add_assistant(&api, "21", "mod21", "Mod 21");
    for session in [&session, &assistant] {
        let response = client.post(&url).bearer_auth(session).send().await.unwrap();
        assert_eq!(response.status(), StatusCode::NO_CONTENT);
    }
    assert_eq!(counter(&api, "rickRolls"), 2);
    let response = client
        .post(format!("http://{address}/account/pages/unknown/rick-rolls"))
        .bearer_auth(&session)
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    assert_eq!(counter(&api, "rickRolls"), 2);
}

#[tokio::test]
async fn assistants_get_secrets_only_when_allowed() {
    let (address, api) = start_api(None).await;
    let client = reqwest::Client::new();
    let (owner, moblin_cloud_key, page_id) = streamer(&api);
    let url = format!("http://{address}/account/pages/{page_id}/devices/A/control");
    create_account(&api, "22", "Mod", "mod");
    add_assistant(&api, "22", "mod", "Mod");
    api.accounts
        .set_assistant_access(Platform::Twitch, "1", "22", Access::Control)
        .unwrap();
    let session = api.auth.session("22", 0);
    let control = |body: Value| client.post(&url).bearer_auth(&session).json(&body).send();
    let id = "3f2b8c1e-5a4d-4e7f-9b6a-1c2d3e4f5a6b";
    let stream = json!({"id": id, "name": "Kick"});
    let mut socket = connect(&address, &moblin_cloud_key).await;
    for (sent, forwarded) in [
        (
            json!({"getStream": {"id": id, "secrets": true}}),
            json!({"getStream": {"id": id, "secrets": false}}),
        ),
        (
            json!({"updateStream": {"stream": stream}}),
            json!({"updateStream": {"stream": stream, "secrets": false}}),
        ),
        (
            json!({"createStream": {"stream": stream, "secrets": true}}),
            json!({"createStream": {"stream": stream, "secrets": false}}),
        ),
        (
            json!({"getChat": {"secrets": true}}),
            json!({"getChat": {"secrets": false}}),
        ),
        (
            json!({"updateChat": {"chat": stream, "secrets": true}}),
            json!({"updateChat": {"chat": stream, "secrets": false}}),
        ),
        (
            json!({"getWidgets": {}}),
            json!({"getWidgets": {"secrets": false}}),
        ),
        (
            json!({"patchStream": {"id": id, "patch": stream, "secrets": true}}),
            json!({"patchStream": {"id": id, "patch": stream, "secrets": false}}),
        ),
        (
            json!({"patchChat": {"patch": stream, "secrets": true}}),
            json!({"patchChat": {"patch": stream, "secrets": false}}),
        ),
        (
            json!({"getLocation": {"secrets": true}}),
            json!({"getLocation": {"secrets": false}}),
        ),
        (
            json!({"updateLocation": {"location": stream, "secrets": true}}),
            json!({"updateLocation": {"location": stream, "secrets": false}}),
        ),
        (
            json!({"patchLocation": {"patch": stream, "secrets": true}}),
            json!({"patchLocation": {"patch": stream, "secrets": false}}),
        ),
        (
            json!({"getIngests": {"secrets": true}}),
            json!({"getIngests": {"secrets": false}}),
        ),
        (
            json!({"updateIngests": {"ingests": stream, "secrets": true}}),
            json!({"updateIngests": {"ingests": stream, "secrets": false}}),
        ),
        (
            json!({"patchIngests": {"patch": stream, "secrets": true}}),
            json!({"patchIngests": {"patch": stream, "secrets": false}}),
        ),
        (
            json!({"patchWidget": {"id": id, "patch": stream}}),
            json!({"patchWidget": {"id": id, "patch": stream, "secrets": false}}),
        ),
        (
            json!({"createWidget": {"widget": stream, "sceneIds": [], "secrets": true}}),
            json!({"createWidget": {"widget": stream, "sceneIds": [], "secrets": false}}),
        ),
        (
            json!({"updateWidget": {"widget": stream}}),
            json!({"updateWidget": {"widget": stream, "secrets": false}}),
        ),
    ] {
        let call = tokio::spawn(control(sent));
        let request = receive(&mut socket).await;
        assert_eq!(request["request"]["data"], forwarded);
        answer(&mut socket, &request, Value::Null).await;
        call.await.unwrap().unwrap();
    }
    let response = post_as(
        &address,
        &owner,
        "/account/assistants/twitch/22/secrets",
        &json!({"on": true}),
    )
    .await;
    assert_eq!(
        response.json::<Value>().await.unwrap()["twitchAssistants"][0]["secrets"],
        true
    );
    let call = tokio::spawn(control(json!({"getStream": {"id": id}})));
    let request = receive(&mut socket).await;
    assert_eq!(
        request["request"]["data"],
        json!({"getStream": {"id": id, "secrets": true}})
    );
    answer(&mut socket, &request, Value::Null).await;
    call.await.unwrap().unwrap();
    let call = tokio::spawn(control(json!({"getScenes": {}})));
    let request = receive(&mut socket).await;
    assert_eq!(request["request"]["data"], json!({"getScenes": {}}));
    answer(&mut socket, &request, json!({"getScenes": {"scenes": []}})).await;
    assert_eq!(call.await.unwrap().unwrap().status(), StatusCode::OK);
}
