use futures_util::SinkExt;
use reqwest::Client;
use tokio_tungstenite::tungstenite::Message;

use super::super::test_utils::*;
use super::*;
use crate::accounts::{Access, Permission};
use crate::apps::NewApp;
use crate::payments::{Item, Order, Payee};

const SCENE: &str = "7F5E2B0A-0000-4000-8000-000000000001";
const MACRO: &str = "7F5E2B0A-0000-4000-8000-000000000002";

fn app_token(api: &Api, account: &str, permissions: Value) -> String {
    let token = format!("moblin_{account}_{permissions}");
    api.apps
        .add(
            account,
            0,
            NewApp {
                name: "Test",
                client: None,
                permissions: serde_json::from_value(permissions).unwrap(),
                secret: &token,
            },
        )
        .unwrap();
    token
}

async fn rpc(address: &str, token: &str, method: &str, params: Value) -> Value {
    let response = Client::new()
        .post(format!("http://{address}/mcp"))
        .bearer_auth(token)
        .header("accept", "application/json, text/event-stream")
        .json(&json!({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    response.json().await.unwrap()
}

async fn call(address: &str, token: &str, name: &str, arguments: Value) -> Result<Value, String> {
    let answer = rpc(
        address,
        token,
        "tools/call",
        json!({"name": name, "arguments": arguments}),
    )
    .await;
    let result = &answer["result"];
    let text = result["content"][0]["text"]
        .as_str()
        .unwrap_or_else(|| panic!("{answer}"));
    if result["isError"] == true {
        Err(text.to_string())
    } else if text == "Succeeded." {
        Ok(Value::Null)
    } else {
        Ok(serde_json::from_str(text).unwrap())
    }
}

async fn tool_names(address: &str, token: &str) -> Vec<String> {
    rpc(address, token, "tools/list", json!({})).await["result"]["tools"]
        .as_array()
        .unwrap()
        .iter()
        .map(|tool| tool["name"].as_str().unwrap().to_string())
        .collect()
}

fn all() -> Value {
    json!({"remoteControl": "control", "editSettings": true, "goLive": true, "preview": true, "moderate": true})
}

async fn expect(socket: &mut Socket, data: Value, answered: Value) {
    let request = receive(socket).await;
    assert_eq!(request["request"]["data"], data);
    answer(socket, &request, answered).await;
}

#[tokio::test]
async fn an_app_is_told_what_the_server_is() {
    let (address, api) = start_api(None).await;
    streamer(&api);
    let token = app_token(&api, "1", json!({}));
    let answer = rpc(
        &address,
        &token,
        "initialize",
        json!({"protocolVersion": "2025-11-25", "capabilities": {}, "clientInfo": {"name": "test", "version": "1"}}),
    )
    .await;
    assert_eq!(answer["result"]["serverInfo"]["name"], "moblin-cloud");
    assert_eq!(answer["result"]["protocolVersion"], "2025-11-25");
}

#[tokio::test]
async fn only_permitted_tools_are_listed_and_called() {
    let (address, api) = start_api(None).await;
    streamer(&api);
    let read = app_token(&api, "1", json!({}));
    let view = app_token(&api, "1", json!({"remoteControl": "view"}));
    let control = app_token(&api, "1", json!({"remoteControl": "control"}));
    let edit = app_token(&api, "1", json!({"editSettings": true}));
    for (token, may_view, may_control, may_edit) in [
        (&read, false, false, false),
        (&view, true, false, false),
        (&control, true, true, false),
        (&edit, false, false, true),
    ] {
        let names = tool_names(&address, token).await;
        for (tools, listed) in [
            (["list_pages", "get_recent_activity", "list_places"], true),
            (["get_status", "get_item", "send_chat_message"], may_view),
            (
                ["start_channel_event", "set_chat_mode", "create_item"],
                may_control,
            ),
            (["select", "update_item", "play_effect"], may_control),
            (["spin_wheel", "play_video", "run_macro"], may_control),
            (
                ["update_page_settings", "add_place", "publish_place"],
                may_edit,
            ),
        ] {
            for tool in tools {
                assert_eq!(names.contains(&tool.to_string()), listed, "{tool}");
            }
        }
    }
    for (token, name, needs) in [
        (&read, "get_status", "Remote control: View only"),
        (&view, "set_switch", "Remote control: View and control"),
        (&view, "delete_item", "Remote control: View and control"),
        (&control, "add_place", "Edit settings"),
        (&edit, "send_chat_message", "Remote control: View only"),
        (&control, "get_frame", "Preview"),
    ] {
        assert_eq!(
            call(&address, token, name, json!({"on": false})).await,
            Err(format!(
                "This app may not do this. It needs {needs}, which the streamer can allow under AI apps in Moblin Cloud's dashboard."
            ))
        );
    }
    assert_eq!(
        call(&address, &control, "no_such_tool", json!({})).await,
        Err("There is no such tool.".to_string())
    );
}

#[tokio::test]
async fn tools_that_can_lose_something_are_marked_destructive() {
    let (address, api) = start_api(None).await;
    streamer(&api);
    let token = app_token(&api, "1", all());
    let answer = rpc(&address, &token, "tools/list", json!({})).await;
    let destructive: Vec<&str> = answer["result"]["tools"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|tool| tool["annotations"]["destructiveHint"] == true)
        .map(|tool| {
            assert_eq!(tool["annotations"]["readOnlyHint"], false);
            tool["name"].as_str().unwrap()
        })
        .collect();
    assert_eq!(
        destructive,
        [
            "set_live",
            "set_recording",
            "run_macro",
            "start_channel_event",
            "moderate_user",
            "play_video",
            "update_item",
            "delete_item",
            "update_settings",
            "reset_location_data",
            "set_moblin_cloud_widget",
            "update_page_settings",
            "update_place",
            "publish_place",
            "delete_place",
        ]
    );
}

#[tokio::test]
async fn viewing_is_enough_to_send_chat_messages() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let token = app_token(&api, "1", json!({"remoteControl": "view"}));
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let (result, request) = tokio::join!(
        call(&address, &token, "send_chat_message", json!({"text": "Hi"})),
        async {
            let request = receive(&mut socket).await;
            answer(&mut socket, &request, Value::Null).await;
            request
        }
    );
    assert_eq!(result, Ok(Value::Null));
    assert_eq!(request["request"]["data"]["sendMessage"]["text"], "Hi");
}

#[tokio::test]
async fn the_editor_options_have_no_addresses() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let token = app_token(&api, "1", json!({"remoteControl": "view"}));
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let (result, ()) = tokio::join!(
        call(
            &address,
            &token,
            "get_editor_options",
            json!({"kind": "options"})
        ),
        async {
            let request = receive(&mut socket).await;
            let data = json!({"getEditorOptions": {"options": {
                "isPhone": true, "webRemote": {"addresses": ["192.168.1.2"]},
                "fonts": [{"family": "Arial"}], "appleVoices": [],
            }}});
            answer(&mut socket, &request, data).await;
        }
    );
    assert_eq!(result, Ok(json!({"isPhone": true})));
}

#[tokio::test]
async fn an_app_that_may_control_plays_the_toybox_sounds() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let token = app_token(&api, "1", json!({"remoteControl": "control"}));
    assert_eq!(
        call(&address, &token, "play_effect", json!({"effect": "nope"})).await,
        Err("There is no such effect.".to_string())
    );
    assert_eq!(
        call(&address, &token, "play_effect", json!({"effect": "fart-2"})).await,
        Ok(Value::Null)
    );
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let request = receive(&mut socket).await;
    let tip = &request["request"]["data"]["tip"];
    assert_eq!(tip["name"], "Erik");
    assert_eq!(tip["kind"]["effect"]["sound"], "Fart 2");
    answer(&mut socket, &request, Value::Null).await;
    for _ in 0..9 {
        call(&address, &token, "play_effect", json!({"effect": "boing"}))
            .await
            .unwrap();
    }
    assert_eq!(
        call(&address, &token, "play_effect", json!({"effect": "boing"})).await,
        Err("Too many tests. Try again in a minute.".to_string())
    );
}

#[tokio::test]
async fn an_app_that_may_control_spins_the_wheel_and_plays_a_video() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let token = app_token(&api, "1", json!({"remoteControl": "control"}));
    let video = json!({"url": "https://youtu.be/aaaaaaaaaaa?t=9", "seconds": 20});
    for (tool, arguments) in [("spin_wheel", json!({})), ("play_video", video.clone())] {
        assert_eq!(
            call(&address, &token, tool, arguments).await,
            Err("No Moblin is connected.".to_string())
        );
    }
    let mut socket = connect(&address, &moblin_cloud_key).await;
    assert_eq!(
        call(&address, &token, "spin_wheel", json!({})).await,
        Err("Pick a wheel of luck in Moblin's Moblin Cloud settings first.".to_string())
    );
    assert_eq!(
        call(&address, &token, "play_video", video.clone()).await,
        Err(
            "Pick a browser widget for media share in Moblin's Moblin Cloud settings first."
                .to_string()
        )
    );
    send_event(
        &mut socket,
        json!({"wheelOfLuck": {"wheel": {"options": [{"text": "A", "weight": 1}]}}}),
    )
    .await;
    send_event(&mut socket, json!({"mediaShare": {"state": {"idle": {}}}})).await;
    ponged(&mut socket).await;
    assert_eq!(
        call(&address, &token, "spin_wheel", json!({"message": "Hi"})).await,
        Err("There is no argument named message. spin_wheel takes page.".to_string())
    );
    assert_eq!(
        call(&address, &token, "spin_wheel", json!({})).await,
        Ok(Value::Null)
    );
    let request = receive(&mut socket).await;
    let spin = &request["request"]["data"]["tip"];
    assert_eq!(spin["name"], "Erik");
    assert_eq!(spin["message"], "");
    assert_eq!(spin["kind"]["wheelOfLuck"]["count"], 1);
    answer(&mut socket, &request, Value::Null).await;
    assert!(
        call(&address, &token, "play_video", json!({}))
            .await
            .unwrap_err()
            .starts_with("The arguments are not valid")
    );
    assert_eq!(
        call(
            &address,
            &token,
            "play_video",
            json!({"url": "https://youtu.be/aaaaaaaaaaa", "seconds": 601})
        )
        .await,
        Err(
            "Enter a start time in the first 24 hours and a length from 1 to 600 seconds."
                .to_string()
        )
    );
    assert_eq!(
        call(&address, &token, "play_video", video).await,
        Ok(Value::Null)
    );
    let request = receive(&mut socket).await;
    let tip = &request["request"]["data"]["tip"];
    assert_eq!(tip["message"], "");
    assert_eq!(
        tip["kind"],
        json!({"mediaShare": {"source": {"youTube": {"videoId": "aaaaaaaaaaa", "start": 9}}, "duration": 20}})
    );
    answer(&mut socket, &request, Value::Null).await;
    let view = app_token(&api, "1", json!({"remoteControl": "view"}));
    for tool in ["spin_wheel", "play_video"] {
        assert!(
            call(&address, &view, tool, json!({}))
                .await
                .unwrap_err()
                .starts_with("This app may not do this.")
        );
    }
}

#[tokio::test]
async fn every_tool_is_known_to_the_call() {
    let (address, api) = start_api(None).await;
    let _ = address;
    streamer(&api);
    let caller = Caller {
        app: api
            .apps
            .add(
                "1",
                0,
                NewApp {
                    name: "Test",
                    client: None,
                    permissions: serde_json::from_value(all()).unwrap(),
                    secret: "x",
                },
            )
            .unwrap(),
        account: api.accounts.get("1").unwrap(),
    };
    for (_, tool) in TOOLS.iter() {
        let result = Call {
            api: &api,
            caller: &caller,
            arguments: json!({}),
        }
        .run(&tool.name)
        .await;
        if let Err(failure) = result {
            assert_ne!(failure.text, "There is no such tool.", "{}", tool.name);
        }
    }
}

#[tokio::test]
async fn the_tools_stay_few_and_small() {
    let (address, api) = start_api(None).await;
    streamer(&api);
    let token = app_token(&api, "1", all());
    let answer = rpc(&address, &token, "tools/list", json!({})).await;
    let tools = answer["result"]["tools"].as_array().unwrap();
    assert!(tools.len() <= 42, "{} tools", tools.len());
    let size = json!(tools).to_string().len();
    assert!(size <= 38_000, "{size} bytes");
}

#[tokio::test]
async fn the_old_names_still_work_and_are_not_listed() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let token = app_token(&api, "1", all());
    let names = tool_names(&address, &token).await;
    let id = json!({"id": SCENE.to_lowercase()});
    let secrets = json!({"secrets": false});
    let patch = json!({"patch": {"a": 1}});
    let secret_patch = json!({"patch": {"a": 1}, "secrets": false});
    let sent = [
        ("get_chat_settings", "getChat", &secrets),
        ("get_audio_settings", "getAudio", &json!({})),
        ("get_display_settings", "getDisplay", &json!({})),
        ("get_camera_settings", "getCamera", &json!({})),
        ("get_location_settings", "getLocation", &secrets),
        ("get_ingests", "getIngests", &secrets),
        ("update_chat_settings", "patchChat", &secret_patch),
        ("update_audio_settings", "patchAudio", &patch),
        ("update_display_settings", "patchDisplay", &patch),
        ("update_camera_settings", "patchCamera", &patch),
        ("update_location_settings", "patchLocation", &secret_patch),
        ("update_ingests", "patchIngests", &secret_patch),
        ("switch_scene", "setScene", &id),
        ("set_mic", "setMic", &json!({"id": SCENE})),
        ("set_bitrate", "setBitratePreset", &id),
        ("select_stream", "setStream", &id),
        ("set_zoom_preset", "setZoomPreset", &id),
        ("set_auto_scene_switcher", "setAutoSceneSwitcher", &id),
        ("set_mute", "setMute", &json!({"on": true})),
        ("set_stealth_mode", "setStealthMode", &json!({"on": true})),
        (
            "set_gimbal_tracking",
            "setGimbalTracking",
            &json!({"on": true}),
        ),
    ];
    assert_eq!(
        sent.map(|(old, _, _)| old),
        OLD_NAMES.map(|(old, _, _)| old)
    );
    for ((old, request, body), (_, new, _)) in sent.into_iter().zip(OLD_NAMES) {
        assert!(!names.contains(&old.to_string()), "{old}");
        assert!(names.contains(&new.to_string()), "{new}");
        let (arguments, answered) = match new {
            "get_settings" => {
                let part = request[3..].to_lowercase();
                (json!({}), json!({ request: { part: {"a": 1} } }))
            }
            "update_settings" => (json!({"changes": {"a": 1}}), Value::Null),
            "select" => (json!({"id": SCENE}), Value::Null),
            _ => (json!({"on": true}), Value::Null),
        };
        let expected = if new == "get_settings" {
            json!({"a": 1})
        } else {
            Value::Null
        };
        let (result, ()) = tokio::join!(
            call(&address, &token, old, arguments),
            expect(&mut socket, json!({ request: body }), answered)
        );
        assert_eq!(result, Ok(expected), "{old}");
    }
    let view = app_token(&api, "1", json!({"remoteControl": "view"}));
    assert!(
        call(&address, &view, "set_mute", json!({"on": true}))
            .await
            .unwrap_err()
            .starts_with("This app may not do this.")
    );
}

#[tokio::test]
async fn a_merged_tool_refuses_an_unknown_kind_and_a_missing_id() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let _socket = connect(&address, &moblin_cloud_key).await;
    let token = app_token(&api, "1", all());
    for (tool, arguments, error) in [
        (
            "select",
            json!({"kind": "scene"}),
            "The arguments are not valid: id is missing.",
        ),
        (
            "select",
            json!({"kind": "lens", "id": SCENE}),
            "The kind must be scene, mic,",
        ),
        (
            "set_switch",
            json!({"kind": "torch", "on": true}),
            "The kind must be mute,",
        ),
        (
            "get_settings",
            json!({}),
            "The arguments are not valid: kind is missing.",
        ),
        (
            "update_settings",
            json!({"kind": "sound", "changes": {}}),
            "The arguments are not valid: kind: unknown variant `sound`, expected one of `chat`",
        ),
    ] {
        let failed = call(&address, &token, tool, arguments).await.unwrap_err();
        assert!(failed.starts_with(error), "{failed}");
    }
}

#[tokio::test]
async fn controls_reach_the_only_connected_moblin() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let token = app_token(&api, "1", json!({"remoteControl": "control"}));
    assert_eq!(
        call(
            &address,
            &token,
            "select",
            json!({"kind": "scene", "id": SCENE})
        )
        .await,
        Err("No Moblin is connected.".to_string())
    );
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let (result, ()) = tokio::join!(
        call(
            &address,
            &token,
            "select",
            json!({"kind": "scene", "id": SCENE})
        ),
        expect(
            &mut socket,
            json!({"setScene": {"id": SCENE.to_lowercase()}}),
            Value::Null
        )
    );
    assert_eq!(result, Ok(Value::Null));
    let (result, ()) = tokio::join!(
        call(
            &address,
            &token,
            "set_filter",
            json!({"filter": "movie", "on": true})
        ),
        expect(
            &mut socket,
            json!({"setFilter": {"filter": {"movie": {}}, "on": true}}),
            Value::Null
        )
    );
    assert_eq!(result, Ok(Value::Null));
    for (tool, arguments, sent) in [
        (
            "select",
            json!({"kind": "zoomPreset", "id": SCENE}),
            json!({"setZoomPreset": {"id": SCENE.to_lowercase()}}),
        ),
        (
            "set_torch",
            json!({"on": true, "level": 0.5}),
            json!({"setTorch": {"on": true, "level": 0.5}}),
        ),
        (
            "set_torch",
            json!({"on": false}),
            json!({"setTorch": {"on": false}}),
        ),
        (
            "set_switch",
            json!({"kind": "stealthMode", "on": true}),
            json!({"setStealthMode": {"on": true}}),
        ),
        (
            "set_switch",
            json!({"kind": "gimbalTracking", "on": false}),
            json!({"setGimbalTracking": {"on": false}}),
        ),
        (
            "select",
            json!({"kind": "autoSceneSwitcher", "id": SCENE}),
            json!({"setAutoSceneSwitcher": {"id": SCENE.to_lowercase()}}),
        ),
        (
            "select",
            json!({"kind": "autoSceneSwitcher"}),
            json!({"setAutoSceneSwitcher": {}}),
        ),
        ("instant_replay", json!({}), json!({"instantReplay": {}})),
        (
            "reload_browser_widgets",
            json!({}),
            json!({"reloadBrowserWidgets": {}}),
        ),
        (
            "trigger_reaction",
            json!({"reaction": "pizzaChef"}),
            json!({"triggerReaction": {"reaction": {"pizzaChef": {}}}}),
        ),
        (
            "trigger_reaction",
            json!({"reaction": "applause"}),
            json!({"triggerReaction": {"reaction": {"applause": {}}}}),
        ),
        (
            "set_filter",
            json!({"filter": "fishEye", "on": false}),
            json!({"setFilter": {"filter": {"fishEye": {}}, "on": false}}),
        ),
        (
            "set_tally",
            json!({"tally": "standby"}),
            json!({"showTally": {
                "message": "STANDBY",
                "background": {"red": 255, "green": 200, "blue": 0},
                "foreground": {"red": 0, "green": 0, "blue": 0},
            }}),
        ),
        (
            "set_tally",
            json!({"tally": "off"}),
            json!({"hideTally": {}}),
        ),
    ] {
        let (result, ()) = tokio::join!(
            call(&address, &token, tool, arguments),
            expect(&mut socket, sent, Value::Null)
        );
        assert_eq!(result, Ok(Value::Null), "{tool}");
    }
    for (tool, arguments, error) in [(
        "set_tally",
        json!({"tally": "ON AIR"}),
        "The tally must be live, preview, standby or off.",
    )] {
        let failed = call(&address, &token, tool, arguments).await.unwrap_err();
        assert!(failed.starts_with(error), "{failed}");
    }
    assert!(
        call(
            &address,
            &token,
            "select",
            json!({"kind": "scene", "id": "Main"})
        )
        .await
        .unwrap_err()
        .starts_with("The arguments are not valid")
    );
    let _second = connect_as(&address, &moblin_cloud_key, "B").await;
    assert_eq!(
        call(
            &address,
            &token,
            "select",
            json!({"kind": "scene", "id": SCENE})
        )
        .await,
        Err("Several Moblins are connected. Give the device id of the one you mean: Moblin 1 (A), Moblin 2 (B).".to_string())
    );
    assert_eq!(
        call(
            &address,
            &token,
            "select",
            json!({"kind": "scene", "id": SCENE, "device": "Moblin 1"})
        )
        .await,
        Err("There is no Moblin with this device id. The page has these Moblins, with their device ids: Moblin 1 (A, connected), Moblin 2 (B, connected).".to_string())
    );
}

#[tokio::test]
async fn an_unknown_argument_is_refused_instead_of_ignored() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, page_id) = streamer(&api);
    let token = app_token(&api, "1", all());
    let mut socket = connect(&address, &moblin_cloud_key).await;
    assert_eq!(
        call(
            &address,
            &token,
            "set_switch",
            json!({"kind": "mute", "pageId": page_id, "on": true})
        )
        .await,
        Err(
            "There is no argument named pageId. set_switch takes device, kind, on, page."
                .to_string()
        )
    );
    assert_eq!(
        call(
            &address,
            &token,
            "get_page_settings",
            json!({"device": "A"})
        )
        .await,
        Err("There is no argument named device. get_page_settings takes page.".to_string())
    );
    assert_eq!(
        call(
            &address,
            &token,
            "create_item",
            json!({"kind": "widget", "item": {"name": "Text", "type": "Text"}, "sceneIds": [SCENE]})
        )
        .await,
        Err(
            "There is no argument named sceneIds. create_item takes device, item, kind, page."
                .to_string()
        )
    );
    let (result, ()) = tokio::join!(
        call(
            &address,
            &token,
            "set_switch",
            json!({"kind": "mute", "page": page_id, "device": "A", "on": true})
        ),
        expect(&mut socket, json!({"setMute": {"on": true}}), Value::Null)
    );
    assert_eq!(result, Ok(Value::Null));
    call(&address, &token, "list_pages", json!({"any": "thing"}))
        .await
        .unwrap();
}

#[tokio::test]
async fn going_live_is_its_own_permission_but_ending_is_not() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let control = app_token(&api, "1", json!({"remoteControl": "control"}));
    let live = app_token(
        &api,
        "1",
        json!({"remoteControl": "control", "goLive": true}),
    );
    let mut socket = connect(&address, &moblin_cloud_key).await;
    assert!(
        call(&address, &control, "set_live", json!({"on": true}))
            .await
            .unwrap_err()
            .starts_with("This app may not go live.")
    );
    assert_eq!(
        call(
            &address,
            &control,
            "select",
            json!({"kind": "stream", "id": SCENE})
        )
        .await,
        Err("The streamer has not let you go live, so you can't use another stream.".to_string())
    );
    let (result, ()) = tokio::join!(
        call(
            &address,
            &live,
            "select",
            json!({"kind": "stream", "id": SCENE})
        ),
        expect(
            &mut socket,
            json!({"setStream": {"id": SCENE.to_lowercase()}}),
            Value::Null
        )
    );
    assert_eq!(result, Ok(Value::Null));
    for (token, on) in [(&control, false), (&live, true)] {
        let (result, ()) = tokio::join!(
            call(&address, token, "set_live", json!({"on": on})),
            expect(&mut socket, json!({"setLive": {"on": on}}), Value::Null)
        );
        assert_eq!(result, Ok(Value::Null));
    }
}

#[tokio::test]
async fn a_new_widget_needs_its_type() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let token = app_token(&api, "1", json!({"remoteControl": "control"}));
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let create = |item: Value| {
        call(
            &address,
            &token,
            "create_item",
            json!({"kind": "widget", "item": item}),
        )
    };
    let browser = json!({"source": "URL", "url": "https://example.com"});
    let types = WIDGET_SCHEMAS.map(|(name, _)| name).join(", ");
    for item in [
        json!({"name": "Flags", "browser": browser}),
        json!({"name": "Flags", "type": "browser", "browser": browser}),
        json!({"name": "Flags", "browser": {"type": "Browser"}}),
    ] {
        assert_eq!(
            create(item).await,
            Err(format!("Give the widget's type: {types}."))
        );
    }
    let (result, ()) = tokio::join!(
        create(json!({"name": "Flags", "type": "Browser", "browser": browser})),
        async {
            let request = receive(&mut socket).await;
            let widget = &request["request"]["data"]["createWidget"]["widget"];
            assert_eq!(widget["type"], "Browser");
            assert_eq!(widget["browser"], browser);
            answer(&mut socket, &request, Value::Null).await;
        }
    );
    assert!(result.unwrap()["id"].is_string());
}

#[tokio::test]
async fn moblins_error_message_is_passed_on() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let token = app_token(&api, "1", json!({"remoteControl": "control"}));
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let item = json!({"name": "Flags", "type": "Browser", "browser": {"name": "Flags"}});
    for (error, start) in [
        (
            json!({"message": "Unknown field or invalid value: browser.name."}),
            "Moblin refused this. Unknown field or invalid value: browser.name.",
        ),
        (json!({}), "Moblin refused the change."),
    ] {
        let (result, ()) = tokio::join!(
            call(
                &address,
                &token,
                "create_item",
                json!({"kind": "widget", "item": item}),
            ),
            async {
                let request = receive(&mut socket).await;
                let id = &request["request"]["id"];
                let response = json!({"response": {"id": id, "result": {"error": error}}});
                socket
                    .send(Message::text(response.to_string()))
                    .await
                    .unwrap();
            }
        );
        let error = result.unwrap_err();
        assert!(error.starts_with(start), "{error}");
    }
}

#[tokio::test]
async fn a_stream_that_goes_live_by_itself_needs_go_live() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let control = app_token(&api, "1", json!({"remoteControl": "control"}));
    let live = app_token(
        &api,
        "1",
        json!({"remoteControl": "control", "goLive": true}),
    );
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let refused =
        Err("The streamer has not let you go live, so you can't turn on auto go live.".to_string());
    let update = |token, changes: Value| {
        call(
            &address,
            token,
            "update_item",
            json!({"kind": "stream", "id": SCENE, "changes": changes}),
        )
    };
    assert_eq!(
        call(
            &address,
            &control,
            "create_item",
            json!({"kind": "stream", "item": {"name": "Mobcam", "autoGoLive": true}}),
        )
        .await,
        refused
    );
    assert_eq!(update(&control, json!({"autoGoLive": true})).await, refused);
    for (token, changes) in [
        (&control, json!({"name": "New", "autoGoLive": false})),
        (&live, json!({"autoGoLive": true})),
    ] {
        let patch = json!({"patchStream": {
            "id": SCENE.to_lowercase(),
            "patch": changes,
            "secrets": false,
        }});
        let (result, ()) = tokio::join!(
            update(token, changes),
            expect(&mut socket, patch, Value::Null)
        );
        assert_eq!(result, Ok(Value::Null));
    }
}

#[tokio::test]
async fn the_status_has_no_whereabouts() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let token = app_token(&api, "1", json!({"remoteControl": "view"}));
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let moblin = async {
        for _ in 0..3 {
            let request = receive(&mut socket).await;
            let data = if request["request"]["data"]["getSettings"].is_object() {
                json!({"getSettings": {"data": {
                    "streams": [], "scenes": [{"id": SCENE, "name": "Main"}], "bitratePresets": [],
                    "mics": [], "srt": {"connectionPriorities": []},
                    "moblinCloud": {"alertsWidgetId": MACRO, "wheelOfLuckWidgetId": MACRO},
                    "tips": {"wheelOfLuckWidgetId": SCENE, "mediaShareWidgetId": null},
                }}})
            } else {
                Value::Null
            };
            answer(&mut socket, &request, data).await;
        }
        send_event(
            &mut socket,
            json!({"state": {"data": {"muted": false, "scene": SCENE, "filters": [{"sepia": {}}, true, {"crt": {}}, false]}}}),
        )
        .await;
        send_event(
            &mut socket,
            json!({"status": {
                "general": {"isLive": true, "wiFiSsid": "Home"},
                "topRight": {
                    "bitrate": {"message": "5 Mbps", "ok": true},
                    "location": {"message": "59.3, 18.0", "ok": true},
                    "audioInfo": {"audioLevel": {"value": {"_0": -63.5}}, "numberOfAudioChannels": 2},
                },
            }}),
        )
        .await;
    };
    let (status, ()) = tokio::join!(call(&address, &token, "get_status", json!({})), moblin);
    let status = status.unwrap();
    assert_eq!(
        status,
        json!({
            "device": "A",
            "name": "Moblin 1",
            "connected": true,
            "status": {
                "general": {"isLive": true},
                "topLeft": {},
                "topRight": {"bitrate": {"message": "5 Mbps", "ok": true}},
            },
            "state": {
                "muted": false,
                "scene": {"id": SCENE, "name": "Main"},
                "filters": {"sepia": true, "crt": false},
            },
            "moblinCloudWidgets": {"wheelOfLuckWidgetId": SCENE},
        })
    );
}

#[tokio::test]
async fn what_can_be_selected_is_listed_and_the_status_names_what_is() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let token = app_token(&api, "1", json!({"remoteControl": "view"}));
    let mut socket = connect(&address, &moblin_cloud_key).await;
    tokio::spawn(async move {
        loop {
            let request = receive(&mut socket).await;
            if !request["request"]["data"]["getSettings"].is_object() {
                answer(&mut socket, &request, Value::Null).await;
                continue;
            }
            let settings = json!({
                "streams": [{"id": SCENE, "name": "Twitch"}, {"id": MACRO, "name": "Kick"}],
                "currentStreamId": MACRO,
                "scenes": [{"id": SCENE, "name": "Main"}],
                "mics": [{"id": "built-in", "name": "Built-in"}, {"id": "bt", "name": "Headset"}],
                "bitratePresets": [{"id": SCENE, "bitrate": 5000000}, {"id": MACRO, "bitrate": 2500000}],
                "zoomPresets": {
                    "front": [{"id": MACRO, "name": "0.5x", "x": 0.5}],
                    "back": [{"id": SCENE, "name": "2x", "x": 2.0}],
                },
                "autoSceneSwitchers": [{"id": SCENE, "name": "Evening"}],
                "srt": {"connectionPriorities": []},
            });
            answer(
                &mut socket,
                &request,
                json!({"getSettings": {"data": settings}}),
            )
            .await;
            send_event(
                &mut socket,
                json!({"state": {"data": {
                    "scene": MACRO,
                    "mic": "bt",
                    "bitrate": MACRO,
                    "zoom": 2.0,
                    "zoomPreset": SCENE.to_lowercase(),
                    "autoSceneSwitcher": {"id": SCENE},
                    "macros": [{"id": MACRO, "name": "Intro", "running": false}],
                }}}),
            )
            .await;
            send_event(
                &mut socket,
                json!({"status": {"general": {"isLive": false}, "topRight": {"bitrate": {"message": "", "ok": true}}}}),
            )
            .await;
        }
    });
    for (kind, items) in [
        (
            "stream",
            json!([{"id": SCENE, "name": "Twitch"}, {"id": MACRO, "name": "Kick"}]),
        ),
        (
            "mic",
            json!([{"id": "built-in", "name": "Built-in"}, {"id": "bt", "name": "Headset"}]),
        ),
        (
            "bitrate",
            json!([{"id": SCENE, "bitrate": 5000000}, {"id": MACRO, "bitrate": 2500000}]),
        ),
        (
            "zoomPreset",
            json!([
                {"id": SCENE, "name": "2x", "x": 2.0, "camera": "back"},
                {"id": MACRO, "name": "0.5x", "x": 0.5, "camera": "front"},
            ]),
        ),
        (
            "autoSceneSwitcher",
            json!([{"id": SCENE, "name": "Evening"}]),
        ),
    ] {
        assert_eq!(
            call(&address, &token, "list_items", json!({"kind": kind})).await,
            Ok(json!({"items": items})),
            "{kind}"
        );
    }
    let status = call(&address, &token, "get_status", json!({}))
        .await
        .unwrap();
    assert_eq!(
        status["state"],
        json!({
            "scene": {"id": MACRO},
            "mic": {"id": "bt", "name": "Headset"},
            "bitrate": {"id": MACRO, "bitrate": 2500000},
            "stream": {"id": MACRO, "name": "Kick"},
            "zoom": 2.0,
            "zoomPreset": {"id": SCENE, "name": "2x", "x": 2.0, "camera": "back"},
            "autoSceneSwitcher": {"id": SCENE, "name": "Evening"},
            "macros": [{"id": MACRO, "name": "Intro", "running": false}],
        })
    );
    assert_eq!(status["choices"], Value::Null);
    assert_eq!(
        call(&address, &token, "list_items", json!({"kind": "torch"}))
            .await
            .unwrap_err(),
        "The arguments are not valid: kind: unknown variant `torch`, expected one of `scene`, `widget`, `stream`, `macro`, `mic`, `bitrate`, `zoomPreset`, `autoSceneSwitcher`."
    );
}

#[tokio::test]
async fn a_moblin_cloud_widget_is_only_picked_when_it_is_of_the_right_type() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let token = app_token(&api, "1", json!({"remoteControl": "control"}));
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let widgets = json!({"getWidgets": {"widgets": [
        {"id": SCENE, "name": "Wheel", "type": "Wheel of luck"},
        {"id": MACRO, "name": "Videos", "type": "Browser"},
    ]}});
    let listed = json!({"getWidgets": {"secrets": false}});
    for (r#use, id, request) in [
        ("wheelOfLuck", SCENE, "setMoblinCloudWheelOfLuckWidget"),
        ("mediaShare", MACRO, "setTipsMediaShareWidget"),
    ] {
        let moblin = async {
            expect(&mut socket, listed.clone(), widgets.clone()).await;
            expect(
                &mut socket,
                json!({request: {"id": id.to_lowercase()}}),
                Value::Null,
            )
            .await;
        };
        let (result, ()) = tokio::join!(
            call(
                &address,
                &token,
                "set_moblin_cloud_widget",
                json!({"use": r#use, "id": id}),
            ),
            moblin
        );
        assert_eq!(result, Ok(Value::Null));
    }
    let (result, ()) = tokio::join!(
        call(
            &address,
            &token,
            "set_moblin_cloud_widget",
            json!({"use": "alerts"}),
        ),
        expect(
            &mut socket,
            json!({"setMoblinCloudAlertsWidget": {}}),
            Value::Null
        )
    );
    assert_eq!(result, Ok(Value::Null));
    for (id, error) in [
        (
            SCENE,
            "alerts takes a widget of type Alerts, and this one is Wheel of luck. list_items with kind widget has the types.",
        ),
        (
            "7F5E2B0A-0000-4000-8000-000000000003",
            "There is no widget with this id. list_items with kind widget has the ids.",
        ),
    ] {
        let (result, ()) = tokio::join!(
            call(
                &address,
                &token,
                "set_moblin_cloud_widget",
                json!({"use": "alerts", "id": id}),
            ),
            expect(&mut socket, listed.clone(), widgets.clone())
        );
        assert_eq!(result, Err(error.to_string()));
    }
}

#[tokio::test]
async fn only_the_changes_are_sent_and_never_another_id() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let token = app_token(&api, "1", json!({"remoteControl": "control"}));
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let moblin = expect(
        &mut socket,
        json!({"patchMacro": {
            "id": MACRO.to_lowercase(),
            "patch": {
                "name": "Outro",
                "sound": null,
                "repeat": {"count": 3},
                "actions": [{"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B"}],
            },
        }}),
        Value::Null,
    );
    let (result, ()) = tokio::join!(
        call(
            &address,
            &token,
            "update_item",
            json!({"kind": "macro", "id": MACRO, "changes": {
                "id": "changed", "name": "Outro", "sound": null, "repeat": {"count": 3},
                "actions": [{"id": "3f2b8c1e-5a4d-4e7f-9b6a-1c2d3e4f5a6b"}],
            }})
        ),
        moblin
    );
    assert_eq!(result, Ok(Value::Null));
}

#[tokio::test]
async fn only_an_app_with_secrets_sees_and_sets_them() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let without = app_token(&api, "1", all());
    let with = app_token(
        &api,
        "1",
        json!({"remoteControl": "control", "secrets": true}),
    );
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let id = SCENE.to_lowercase();
    for (token, secrets) in [(&without, false), (&with, true)] {
        let pages = call(&address, token, "list_pages", json!({}))
            .await
            .unwrap();
        assert_eq!(pages["pages"][0]["maySeeSecrets"], secrets);
        let (result, ()) = tokio::join!(
            call(
                &address,
                token,
                "get_item",
                json!({"kind": "stream", "id": id})
            ),
            expect(
                &mut socket,
                json!({"getStream": {"id": id, "secrets": secrets}}),
                json!({"getStream": {"stream": {"id": id}}})
            )
        );
        assert_eq!(result, Ok(json!({"id": id})));
        let (result, ()) = tokio::join!(
            call(&address, token, "get_settings", json!({"kind": "chat"})),
            expect(
                &mut socket,
                json!({"getChat": {"secrets": secrets}}),
                json!({"getChat": {"chat": {"enabled": true}}})
            )
        );
        assert_eq!(result, Ok(json!({"enabled": true})));
        let ingests = json!({"rtmpServer": {"enabled": true}});
        let (result, ()) = tokio::join!(
            call(&address, token, "get_settings", json!({"kind": "ingests"})),
            expect(
                &mut socket,
                json!({"getIngests": {"secrets": secrets}}),
                json!({"getIngests": {"ingests": ingests}})
            )
        );
        assert_eq!(result, Ok(ingests));
        for (kind, request, tool, target) in [
            (
                Some("stream"),
                "patchStream",
                "update_item",
                json!({"id": id}),
            ),
            (
                Some("widget"),
                "patchWidget",
                "update_item",
                json!({"id": id}),
            ),
            (
                None,
                "patchChat",
                "update_settings",
                json!({"kind": "chat"}),
            ),
            (
                None,
                "patchIngests",
                "update_settings",
                json!({"kind": "ingests"}),
            ),
        ] {
            let mut forwarded = target.clone();
            forwarded["patch"] = json!({"url": "rtmp://other.example/key"});
            forwarded["secrets"] = json!(secrets);
            forwarded.as_object_mut().unwrap().remove("kind");
            let mut arguments = target;
            if let Some(kind) = kind {
                arguments["kind"] = json!(kind);
            }
            arguments["changes"] = forwarded["patch"].clone();
            let (result, ()) = tokio::join!(
                call(&address, token, tool, arguments),
                expect(&mut socket, json!({ request: forwarded }), Value::Null)
            );
            assert_eq!(result, Ok(Value::Null));
        }
    }
}

#[tokio::test]
async fn the_audio_settings_are_read_and_patched() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let viewer = app_token(&api, "1", json!({"remoteControl": "view"}));
    let audio = json!({"gainDb": 3});
    let (result, ()) = tokio::join!(
        call(&address, &viewer, "get_settings", json!({"kind": "audio"})),
        expect(
            &mut socket,
            json!({"getAudio": {}}),
            json!({"getAudio": {"audio": audio}})
        )
    );
    assert_eq!(result, Ok(audio));
    let names = tool_names(&address, &viewer).await;
    assert!(!names.contains(&"update_settings".to_string()));
    let token = app_token(&api, "1", all());
    let (result, ()) = tokio::join!(
        call(
            &address,
            &token,
            "update_settings",
            json!({"kind": "audio", "changes": {"preferStereoMic": true}})
        ),
        expect(
            &mut socket,
            json!({"patchAudio": {"patch": {"preferStereoMic": true}}}),
            Value::Null
        )
    );
    assert_eq!(result, Ok(Value::Null));
}

#[tokio::test]
async fn platform_actions_are_sent() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let token = app_token(
        &api,
        "1",
        json!({"remoteControl": "control", "moderate": true}),
    );
    let event = "start_channel_event";
    let mode = "set_chat_mode";
    let user = "moderate_user";
    for (tool, platform, arguments, action) in [
        (
            event,
            "twitch",
            json!({"kind": "poll", "title": "Pizza?", "options": ["Yes", "No"], "seconds": 300}),
            json!({"createPoll": {"title": "Pizza?", "options": ["Yes", "No"], "duration": 300}}),
        ),
        (
            event,
            "kick",
            json!({"kind": "prediction", "title": "Win?", "options": ["Yes", "No"], "seconds": 300}),
            json!({"createPrediction": {"title": "Win?", "options": ["Yes", "No"], "duration": 300}}),
        ),
        (
            event,
            "kick",
            json!({"kind": "raid", "channel": " @erik "}),
            json!({"raid": {"channel": "erik"}}),
        ),
        (
            event,
            "twitch",
            json!({"kind": "commercial", "seconds": 30}),
            json!({"runCommercial": {"duration": 30}}),
        ),
        (
            event,
            "twitch",
            json!({"kind": "announcement", "message": "Hi"}),
            json!({"sendAnnouncement": {"message": "Hi", "color": "primary"}}),
        ),
        (
            mode,
            "twitch",
            json!({"kind": "slow", "on": true, "seconds": 30}),
            json!({"setSlowMode": {"duration": 30}}),
        ),
        (
            mode,
            "twitch",
            json!({"kind": "slow", "on": false, "seconds": 30}),
            json!({"setSlowMode": {}}),
        ),
        (
            mode,
            "kick",
            json!({"kind": "followersOnly", "on": true, "seconds": 600}),
            json!({"setFollowersOnly": {"duration": 600}}),
        ),
        (
            mode,
            "kick",
            json!({"kind": "subscribersOnly", "on": true}),
            json!({"setSubscribersOnly": {"on": true}}),
        ),
        (
            mode,
            "twitch",
            json!({"kind": "emotesOnly", "on": false}),
            json!({"setEmotesOnly": {"on": false}}),
        ),
        (
            mode,
            "kick",
            json!({"kind": "viewCount", "on": true}),
            json!({"setShowViewCount": {"on": true}}),
        ),
        (
            user,
            "twitch",
            json!({"kind": "ban", "user": "@troll", "reason": "Spam"}),
            json!({"ban": {"user": "troll", "reason": "Spam"}}),
        ),
        (
            user,
            "kick",
            json!({"kind": "ban", "user": "troll", "reason": " "}),
            json!({"ban": {"user": "troll"}}),
        ),
        (
            user,
            "kick",
            json!({"kind": "timeout", "user": "troll", "seconds": 60}),
            json!({"timeout": {"user": "troll", "duration": 60}}),
        ),
        (
            user,
            "twitch",
            json!({"kind": "unban", "user": "troll"}),
            json!({"unban": {"user": "troll"}}),
        ),
        (
            user,
            "twitch",
            json!({"kind": "mod", "user": "friend"}),
            json!({"mod": {"user": "friend"}}),
        ),
        (
            user,
            "twitch",
            json!({"kind": "unmod", "user": "friend"}),
            json!({"unmod": {"user": "friend"}}),
        ),
        (
            user,
            "twitch",
            json!({"kind": "vip", "user": "friend"}),
            json!({"vip": {"user": "friend"}}),
        ),
        (
            user,
            "twitch",
            json!({"kind": "unvip", "user": "friend"}),
            json!({"unvip": {"user": "friend"}}),
        ),
    ] {
        let mut arguments = arguments;
        arguments["platform"] = json!(platform);
        let (result, ()) = tokio::join!(
            call(&address, &token, tool, arguments),
            expect(
                &mut socket,
                json!({"platformAction": {"platform": platform, "action": action}}),
                json!({"platformAction": {"result": "ok"}})
            )
        );
        assert_eq!(result, Ok(Value::Null), "{action}");
    }
}

#[tokio::test]
async fn a_refused_platform_action_says_why() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let token = app_token(
        &api,
        "1",
        json!({"remoteControl": "control", "moderate": true}),
    );
    let event = "start_channel_event";
    let mode = "set_chat_mode";
    let user = "moderate_user";
    let poll = json!({"kind": "poll", "platform": "twitch", "title": "Pizza?", "options": ["Yes", "No"], "seconds": 300});
    let raid = json!({"kind": "raid", "platform": "kick", "channel": "erik"});
    for (tool, arguments, result, error) in [
        (
            event,
            &raid,
            "notLoggedIn",
            "Moblin's current stream is not logged in to Kick.",
        ),
        (
            event,
            &raid,
            "refused",
            "Kick refused this. There may be no such channel",
        ),
        (
            event,
            &poll,
            "refused",
            "Twitch refused this. One may already be running, or",
        ),
        (
            user,
            &json!({"kind": "ban", "platform": "twitch", "user": "troll"}),
            "refused",
            "Twitch refused this. There may be no such user",
        ),
    ] {
        let (failed, ()) = tokio::join!(call(&address, &token, tool, arguments.clone()), async {
            let request = receive(&mut socket).await;
            let answered = json!({"platformAction": {"result": result}});
            answer(&mut socket, &request, answered).await;
        });
        let failed = failed.unwrap_err();
        assert!(failed.starts_with(error), "{failed}");
    }
    let (result, ()) = tokio::join!(call(&address, &token, event, poll), async {
        let request = receive(&mut socket).await;
        let id = &request["request"]["id"];
        let response = json!({"response": {"id": id, "result": {"unknownRequest": {}}}});
        socket
            .send(Message::text(response.to_string()))
            .await
            .unwrap();
    });
    assert_eq!(
        result,
        Err("This Moblin is too old for this. The streamer has to update it.".to_string())
    );
    for (tool, arguments, error) in [
        (
            event,
            json!({"kind": "poll", "platform": "kick", "title": "A", "options": ["B", "C"], "seconds": 60}),
            "A poll on Kick needs",
        ),
        (
            event,
            json!({"kind": "poll", "platform": "kick"}),
            "The arguments are not valid: title is missing.",
        ),
        (
            event,
            json!({"kind": "commercial", "platform": "kick", "seconds": 30}),
            "A commercial only runs on Twitch",
        ),
        (
            event,
            json!({"kind": "announcement", "platform": "kick", "message": "Hi"}),
            "An announcement is only on Twitch",
        ),
        (
            event,
            json!({"kind": "raid", "platform": "twitch", "channel": "https://twitch.tv/erik"}),
            "The channel must be the exact name",
        ),
        (
            event,
            json!({"kind": "bogus", "platform": "twitch"}),
            "The kind must be poll,",
        ),
        (
            event,
            json!({"kind": "raid", "platform": "youtube", "channel": "erik"}),
            "The arguments are not valid: platform: unknown variant `youtube`",
        ),
        (
            mode,
            json!({"kind": "slow", "platform": "twitch", "on": true}),
            "The arguments are not valid: seconds is missing.",
        ),
        (
            mode,
            json!({"kind": "slow", "platform": "twitch", "on": true, "seconds": 121}),
            "Slow mode takes",
        ),
        (
            mode,
            json!({"kind": "viewCount", "platform": "twitch", "on": true}),
            "The view count can only",
        ),
        (
            user,
            json!({"kind": "timeout", "platform": "kick", "user": "troll", "seconds": 90}),
            "A timeout needs",
        ),
        (
            user,
            json!({"kind": "mod", "platform": "kick", "user": "a/b"}),
            "The user must be",
        ),
    ] {
        let failed = call(&address, &token, tool, arguments).await.unwrap_err();
        assert!(failed.starts_with(error), "{failed}");
    }
}

#[tokio::test]
async fn moderating_is_its_own_permission_and_never_an_assistants() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, page_id) = streamer(&api);
    let _socket = connect(&address, &moblin_cloud_key).await;
    let ban = json!({"kind": "ban", "platform": "twitch", "user": "troll"});
    let control = app_token(&api, "1", json!({"remoteControl": "control"}));
    let view = app_token(
        &api,
        "1",
        json!({"remoteControl": "view", "moderate": true}),
    );
    for token in [&control, &view] {
        let names = tool_names(&address, token).await;
        assert!(!names.contains(&"moderate_user".to_string()));
        assert_eq!(
            call(&address, token, "moderate_user", ban.clone()).await,
            Err("This app may not do this. It needs Moderate viewers, which the streamer can allow under AI apps in Moblin Cloud's dashboard.".to_string())
        );
    }
    create_account(&api, "2", "Mod", "mod");
    add_assistant(&api, "2", "mod", "Mod");
    api.accounts
        .set_assistant_permission(Platform::Twitch, "1", "2", Permission::AiApps, true)
        .unwrap();
    api.accounts
        .set_assistant_access(Platform::Twitch, "1", "2", Access::Control)
        .unwrap();
    let assistant = app_token(&api, "2", all());
    let pages = call(&address, &assistant, "list_pages", json!({}))
        .await
        .unwrap();
    assert_eq!(pages["pages"][0]["mayModerate"], true);
    assert_eq!(pages["pages"][1]["mayModerate"], false);
    let mut arguments = ban;
    arguments["page"] = json!(page_id);
    assert_eq!(
        call(&address, &assistant, "moderate_user", arguments).await,
        Err("Only the streamer can moderate viewers from here.".to_string())
    );
}

#[tokio::test]
async fn the_display_settings_are_read_and_patched() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let viewer = app_token(&api, "1", json!({"remoteControl": "view"}));
    let display = json!({"vibrate": true});
    let (result, ()) = tokio::join!(
        call(
            &address,
            &viewer,
            "get_settings",
            json!({"kind": "display"})
        ),
        expect(
            &mut socket,
            json!({"getDisplay": {}}),
            json!({"getDisplay": {"display": display}})
        )
    );
    assert_eq!(result, Ok(display));
    let names = tool_names(&address, &viewer).await;
    assert!(!names.contains(&"update_settings".to_string()));
    let token = app_token(&api, "1", all());
    let (result, ()) = tokio::join!(
        call(
            &address,
            &token,
            "update_settings",
            json!({"kind": "display", "changes": {"show": {"chat": false}}})
        ),
        expect(
            &mut socket,
            json!({"patchDisplay": {"patch": {"show": {"chat": false}}}}),
            Value::Null
        )
    );
    assert_eq!(result, Ok(Value::Null));
}

#[tokio::test]
async fn the_camera_settings_are_read_and_patched() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let viewer = app_token(&api, "1", json!({"remoteControl": "view"}));
    let camera = json!({"tapToFocus": true});
    let (result, ()) = tokio::join!(
        call(&address, &viewer, "get_settings", json!({"kind": "camera"})),
        expect(
            &mut socket,
            json!({"getCamera": {}}),
            json!({"getCamera": {"camera": camera}})
        )
    );
    assert_eq!(result, Ok(camera));
    let names = tool_names(&address, &viewer).await;
    assert!(!names.contains(&"update_settings".to_string()));
    let token = app_token(&api, "1", all());
    let (result, ()) = tokio::join!(
        call(
            &address,
            &token,
            "update_settings",
            json!({"kind": "camera", "changes": {"zoom": {"speed": 3}}})
        ),
        expect(
            &mut socket,
            json!({"patchCamera": {"patch": {"zoom": {"speed": 3}}}}),
            Value::Null
        )
    );
    assert_eq!(result, Ok(Value::Null));
}

#[tokio::test]
async fn the_location_settings_are_read_and_patched_without_the_privacy_regions() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let viewer = app_token(&api, "1", json!({"remoteControl": "view", "secrets": true}));
    let location = json!({
        "enabled": true,
        "privacyRegions": [{"id": "A", "latitude": 57.7, "longitude": 11.9}]
    });
    let (result, ()) = tokio::join!(
        call(
            &address,
            &viewer,
            "get_settings",
            json!({"kind": "location"})
        ),
        expect(
            &mut socket,
            json!({"getLocation": {"secrets": false}}),
            json!({"getLocation": {"location": location}})
        )
    );
    assert_eq!(result, Ok(json!({"enabled": true})));
    let names = tool_names(&address, &viewer).await;
    assert!(!names.contains(&"update_settings".to_string()));
    assert!(!names.contains(&"reset_location_data".to_string()));
    let token = app_token(
        &api,
        "1",
        json!({"remoteControl": "control", "secrets": true}),
    );
    let (result, ()) = tokio::join!(
        call(
            &address,
            &token,
            "update_settings",
            json!({"kind": "location", "changes": {"enabled": false, "privacyRegions": []}})
        ),
        expect(
            &mut socket,
            json!({"patchLocation": {"patch": {"enabled": false}, "secrets": false}}),
            Value::Null
        )
    );
    assert_eq!(result, Ok(Value::Null));
    let (result, ()) = tokio::join!(
        call(
            &address,
            &token,
            "reset_location_data",
            json!({"split": true})
        ),
        expect(
            &mut socket,
            json!({"resetLocationData": {"split": true}}),
            Value::Null
        )
    );
    assert_eq!(result, Ok(Value::Null));
}

#[tokio::test]
async fn an_old_moblins_widget_keys_are_only_passed_on_to_an_app_with_secrets() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let without = app_token(&api, "1", all());
    let with = app_token(&api, "1", json!({"remoteControl": "view", "secrets": true}));
    let mut socket = connect(&address, &moblin_cloud_key).await;
    for (token, secrets, key, passed_on) in [
        (&without, false, "", true),
        (&without, false, "the-key", false),
        (&with, true, "the-key", true),
    ] {
        let widget = json!({"id": SCENE, "name": "Alerts", "alerts": {"ai": {"apiKey": key}}});
        let (result, ()) = tokio::join!(
            call(
                &address,
                token,
                "get_item",
                json!({"kind": "widget", "id": SCENE})
            ),
            expect(
                &mut socket,
                json!({"getWidgets": {"secrets": secrets}}),
                json!({"getWidgets": {"widgets": [widget]}})
            )
        );
        assert_eq!(result.is_ok(), passed_on);
        assert_eq!(format!("{result:?}").contains("the-key"), secrets);
    }
    assert_eq!(api.tool_call_counts.stats().failed["old-moblin"], 1);
}

#[tokio::test]
async fn a_changed_page_setting_keeps_the_others() {
    let (address, api) = start_api(None).await;
    streamer(&api);
    let token = app_token(&api, "1", json!({"editSettings": true}));
    let set = |changes: Value| {
        call(
            &address,
            &token,
            "update_page_settings",
            json!({ "changes": changes }),
        )
    };
    let tips = json!({"enabled": false, "amounts": [500, 1000]});
    set(json!({"tips": tips, "message": "Hi"})).await.unwrap();
    let settings = set(json!({"message": "Hello"})).await.unwrap();
    assert_eq!(settings["tips"], tips);
    assert_eq!(settings["message"], "Hello");
    assert_eq!(
        set(json!({"merchantId": "X"})).await,
        Err("There is no page setting named merchantId.".to_string())
    );
    let settings = call(&address, &token, "get_page_settings", json!({}))
        .await
        .unwrap();
    assert!(
        settings
            .as_object()
            .unwrap()
            .keys()
            .all(|key| PAGE_SETTINGS.contains(&key.as_str()))
    );
}

#[tokio::test]
async fn unpublished_places_need_edit() {
    let (address, api) = start_api(None).await;
    streamer(&api);
    let read = app_token(&api, "1", json!({}));
    let edit = app_token(&api, "1", json!({"editSettings": true}));
    let place = call(
        &address,
        &edit,
        "add_place",
        json!({"name": "Fika", "latitude": 59.3, "longitude": 18.0, "date": "2026-12-25", "tags": ["cafe"]}),
    )
    .await
    .unwrap();
    assert_eq!(place["public"], false);
    let id = place["id"].as_str().unwrap();
    let total = async |token: &str| {
        call(&address, token, "list_places", json!({"search": "CAFE"}))
            .await
            .unwrap()["total"]
            .clone()
    };
    assert_eq!(total(&read).await, 0);
    assert_eq!(total(&edit).await, 1);
    let get = json!({ "place": id });
    assert_eq!(
        call(&address, &read, "get_place", get.clone()).await,
        Err("There is no place with this id. list_places has the ids.".to_string())
    );
    assert_eq!(place["url"], Value::Null);
    let listed = async |token: &str| {
        call(&address, token, "list_places", json!({}))
            .await
            .unwrap()["places"][0]["url"]
            .clone()
    };
    assert_eq!(listed(&edit).await, Value::Null);
    let url = format!("https://cloud.moblin.app/erik/travels#{id}");
    let publish = async |public: bool| {
        call(
            &address,
            &edit,
            "publish_place",
            json!({"place": id, "public": public}),
        )
        .await
        .unwrap()
    };
    assert_eq!(publish(true).await, json!({"url": url}));
    assert_eq!(publish(false).await, Value::Null);
    assert_eq!(
        call(&address, &edit, "get_place", get.clone())
            .await
            .unwrap()["url"],
        Value::Null
    );
    publish(true).await;
    assert_eq!(listed(&edit).await, url);
    assert_eq!(listed(&read).await, url);
    let updated = call(
        &address,
        &edit,
        "update_place",
        json!({"place": id, "changes": {"text": "Good buns"}}),
    )
    .await
    .unwrap();
    assert_eq!(updated["tags"], json!(["cafe"]));
    assert_eq!(updated["url"], url);
    let seen = call(&address, &read, "get_place", get.clone())
        .await
        .unwrap();
    assert_eq!(seen["text"], "Good buns");
    assert_eq!(seen["url"], url);
    call(&address, &edit, "delete_place", get).await.unwrap();
    assert_eq!(total(&edit).await, 0);
}

#[tokio::test]
async fn the_places_have_the_current_one_whatever_the_search_and_offset() {
    let (address, api) = start_api(None).await;
    streamer(&api);
    let token = app_token(&api, "1", json!({"editSettings": true}));
    let list = async |arguments: Value| {
        call(&address, &token, "list_places", arguments)
            .await
            .unwrap()
    };
    let now = crate::deliveries::now();
    let today = crate::live::day(now);
    let tomorrow = crate::live::day(now + 24 * 60 * 60);
    let place = call(
        &address,
        &token,
        "add_place",
        json!({"name": "Fika", "latitude": 59.3, "longitude": 18.0, "date": today, "endDate": tomorrow, "tags": ["cafe"]}),
    )
    .await
    .unwrap();
    let id = place["id"].as_str().unwrap();
    assert_eq!(list(json!({})).await["current"], Value::Null);
    call(
        &address,
        &token,
        "publish_place",
        json!({"place": id, "public": true}),
    )
    .await
    .unwrap();
    let current = json!({
        "id": id,
        "name": "Fika",
        "date": today,
        "endDate": tomorrow,
        "public": true,
        "tags": ["cafe"],
        "url": format!("https://cloud.moblin.app/erik/travels#{id}"),
    });
    let places = list(json!({})).await;
    assert_eq!(places["current"], current);
    assert_eq!(places["places"], json!([current]));
    let places = list(json!({"search": "museum", "offset": 1})).await;
    assert_eq!(places["current"], current);
    assert_eq!(places["places"], json!([]));
}

#[tokio::test]
async fn changes_to_a_place_at_the_same_time_are_all_kept() {
    let (kick, _fake) = start_kick().await;
    let (address, api) = start_api_with(None, None, None, Some(kick_app(&kick)), None).await;
    streamer(&api);
    let token = app_token(&api, "1", json!({"editSettings": true}));
    let place = call(
        &address,
        &token,
        "add_place",
        json!({"name": "Fika", "latitude": 59.3, "longitude": 18.0, "date": "2026-12-25"}),
    )
    .await
    .unwrap();
    let update = |changes: Value| {
        call(
            &address,
            &token,
            "update_place",
            json!({"place": place["id"], "changes": changes}),
        )
    };
    let links = json!([{"url": "https://kick.com/erik/clips/clip_01A"}]);
    let (linked, described) = tokio::join!(
        update(json!({ "links": links })),
        update(json!({"text": "Good buns"}))
    );
    linked.unwrap();
    described.unwrap();
    let place = call(&address, &token, "get_place", json!({"place": place["id"]}))
        .await
        .unwrap();
    assert_eq!(place["text"], "Good buns");
    assert_eq!(place["links"][0]["url"], links[0]["url"]);
}

#[tokio::test]
async fn a_backup_is_taken_before_an_app_changes_something() {
    let (address, api) = start_api(None).await;
    let (_, _, page_id) = streamer(&api);
    let token = app_token(&api, "1", json!({"editSettings": true}));
    let place = api
        .places
        .add(
            &page_id,
            NewPlace {
                name: "Fika".to_string(),
                ..NewPlace::default()
            },
        )
        .unwrap();
    call(&address, &token, "list_places", json!({}))
        .await
        .unwrap();
    assert_eq!(api.backups.list(&page_id), []);
    call(&address, &token, "delete_place", json!({"place": place.id}))
        .await
        .unwrap();
    let taken = api.backups.list(&page_id);
    assert_eq!(taken.len(), 1);
    assert_eq!(
        (taken[0].cause, taken[0].places),
        (crate::backups::Cause::App, 1)
    );
}

#[tokio::test]
async fn an_assistants_app_has_no_more_than_the_assistant() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, page_id) = streamer(&api);
    create_account(&api, "2", "Mod", "mod");
    let token = app_token(&api, "2", all());
    let settings = json!({"page": page_id, "changes": {"message": "Hi"}});
    let page = json!({"page": page_id});
    let mute = json!({"page": page_id, "kind": "mute", "on": true});
    assert!(
        call(&address, &token, "get_page_settings", page.clone())
            .await
            .is_err()
    );
    add_assistant(&api, "2", "mod", "Mod");
    let refused = "The streamer has not let you use AI apps on their page.";
    for (tool, arguments) in [
        ("get_page_settings", &page),
        ("get_recent_activity", &page),
        ("set_switch", &mute),
    ] {
        assert!(
            call(&address, &token, tool, arguments.clone())
                .await
                .unwrap_err()
                .starts_with(refused)
        );
    }
    let pages = call(&address, &token, "list_pages", json!({}))
        .await
        .unwrap();
    assert_eq!(pages["pages"].as_array().unwrap().len(), 1);
    api.accounts
        .set_assistant_permission(Platform::Twitch, "1", "2", Permission::AiApps, true)
        .unwrap();
    assert_eq!(
        call(&address, &token, "update_page_settings", settings.clone()).await,
        Err("The streamer has not let you edit the settings.".to_string())
    );
    assert_eq!(
        call(&address, &token, "set_switch", mute.clone()).await,
        Err("The streamer has not let you use the remote control.".to_string())
    );
    api.accounts
        .set_assistant_permission(Platform::Twitch, "1", "2", Permission::EditSettings, true)
        .unwrap();
    call(&address, &token, "update_page_settings", settings)
        .await
        .unwrap();
    api.accounts
        .set_assistant_access(Platform::Twitch, "1", "2", Access::View)
        .unwrap();
    let _socket = connect(&address, &moblin_cloud_key).await;
    assert_eq!(
        call(&address, &token, "set_switch", mute).await,
        Err("The streamer has not let you control Moblin.".to_string())
    );
    let pages = call(&address, &token, "list_pages", json!({}))
        .await
        .unwrap();
    assert_eq!(pages["pages"][1]["id"], page_id);
    assert_eq!(pages["pages"][1]["remoteControl"], "view");
    assert_eq!(pages["pages"][1]["mayEditSettings"], true);
    assert_eq!(pages["pages"][1]["maySeeSecrets"], false);
    api.accounts
        .set_assistant_permission(Platform::Twitch, "1", "2", Permission::Secrets, true)
        .unwrap();
    let with = app_token(&api, "2", json!({"remoteControl": "view", "secrets": true}));
    for (token, secrets) in [(&token, false), (&with, true)] {
        let pages = call(&address, token, "list_pages", json!({}))
            .await
            .unwrap();
        assert_eq!(pages["pages"][1]["maySeeSecrets"], secrets);
    }
    let links = |page: &Value| ["url", "travelsUrl", "dashboardUrl"].map(|name| page[name].clone());
    assert_eq!(
        links(&pages["pages"][0]),
        [
            json!("https://cloud.moblin.app/mod2"),
            json!("https://cloud.moblin.app/mod2/travels"),
            json!("https://cloud.moblin.app/dashboard/"),
        ]
    );
    assert_eq!(
        links(&pages["pages"][1]),
        [
            json!("https://cloud.moblin.app/erik"),
            json!("https://cloud.moblin.app/erik/travels"),
            Value::Null,
        ]
    );
}

#[tokio::test]
async fn an_account_has_60_calls_a_minute_over_all_its_apps() {
    let (address, api) = start_api(None).await;
    streamer(&api);
    let first = app_token(&api, "1", json!({}));
    let second = app_token(&api, "1", json!({"editSettings": true}));
    for number in 0..60 {
        let token = if number % 2 == 0 { &first } else { &second };
        call(&address, token, "list_pages", json!({}))
            .await
            .unwrap();
    }
    assert_eq!(
        call(&address, &first, "list_pages", json!({})).await,
        Err("Too many calls. Wait a minute and try again.".to_string())
    );
    assert_eq!(
        serde_json::to_value(api.tool_call_counts.stats()).unwrap(),
        json!({
            "done": 60,
            "failed": {"too-many-calls": 1},
            "tools": [
                {"name": "list_pages", "done": 60, "failed": {"too-many-calls": 1}},
            ],
        })
    );
    assert!(api.counters.all().is_empty());
}

#[tokio::test]
async fn a_frame_is_an_image_for_apps_that_may_see_the_stream() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, page_id) = streamer(&api);
    let blind = app_token(&api, "1", json!({"remoteControl": "control"}));
    let unseeing = app_token(&api, "1", json!({"preview": true}));
    let token = app_token(&api, "1", json!({"remoteControl": "view", "preview": true}));
    for token in [&blind, &unseeing] {
        assert!(
            !tool_names(&address, token)
                .await
                .contains(&"get_frame".to_string())
        );
        assert!(
            call(&address, token, "get_frame", json!({}))
                .await
                .unwrap_err()
                .starts_with("This app may not do this.")
        );
    }
    assert!(
        tool_names(&address, &token)
            .await
            .contains(&"get_frame".to_string())
    );
    assert_eq!(
        call(&address, &token, "get_frame", json!({})).await,
        Err("No Moblin is connected.".to_string())
    );
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let frame = rpc(
        &address,
        &token,
        "tools/call",
        json!({"name": "get_frame", "arguments": {}}),
    );
    let moblin = async {
        let request = receive(&mut socket).await;
        assert_eq!(request["request"]["data"], json!({"startPreview": {}}));
        answer(&mut socket, &request, Value::Null).await;
        socket
            .send(Message::text(
                json!({"preview": {"preview": "/9j/1"}}).to_string(),
            ))
            .await
            .unwrap();
        let request = receive(&mut socket).await;
        assert_eq!(request["request"]["data"], json!({"stopPreview": {}}));
    };
    let (frame, ()) = tokio::join!(frame, moblin);
    assert_eq!(
        frame["result"]["content"],
        json!([{"type": "image", "data": "/9j/1", "mimeType": "image/jpeg"}])
    );
    create_account(&api, "2", "Mod", "mod");
    add_assistant(&api, "2", "mod", "Mod");
    api.accounts
        .set_assistant_permission(Platform::Twitch, "1", "2", Permission::AiApps, true)
        .unwrap();
    api.accounts
        .set_assistant_access(Platform::Twitch, "1", "2", Access::View)
        .unwrap();
    let assistant = app_token(&api, "2", all());
    let seen = async || {
        call(&address, &assistant, "list_pages", json!({}))
            .await
            .unwrap()["pages"][1]["mayPreview"]
            .clone()
    };
    assert_eq!(seen().await, false);
    assert_eq!(
        call(&address, &assistant, "get_frame", json!({"page": page_id})).await,
        Err("The streamer has not let you see the stream preview.".to_string())
    );
    api.accounts
        .set_assistant_permission(Platform::Twitch, "1", "2", Permission::Preview, true)
        .unwrap();
    assert_eq!(seen().await, true);
}

#[tokio::test]
async fn a_refused_call_says_what_is_wrong_with_it() {
    let (address, api) = start_api(None).await;
    streamer(&api);
    let token = app_token(&api, "1", all());
    let place = call(
        &address,
        &token,
        "add_place",
        json!({"name": "Fika", "latitude": 59.3, "longitude": 18.0}),
    )
    .await
    .unwrap();
    let id = place["id"].as_str().unwrap();
    let rules = "A place needs a name of at most 100 characters, its links must start with https://, its picture must be a link to an image and it takes at most 10 tags of at most 30 characters. Its latitude and longitude must be on the map and its dates YYYY-MM-DD, with endDate not before date and never without it. It takes at most 10 links and 10 spots.";
    for (name, arguments, error) in [
        (
            "add_place",
            json!({"name": "Fika", "latitude": 999, "longitude": 18.0}),
            rules,
        ),
        (
            "update_place",
            json!({"place": id, "changes": {"date": "yesterday"}}),
            rules,
        ),
        (
            "update_place",
            json!({"place": id, "changes": {"links": ["https://moblin.app"]}}),
            "The arguments are not valid: links[0]: invalid type: string \"https://moblin.app\", expected struct Link.",
        ),
        (
            "update_place",
            json!({"place": id, "changes": {"spots": [{"latitude": 1}]}}),
            "The arguments are not valid: spots[0]: missing field `longitude`.",
        ),
        (
            "update_place",
            json!({"place": id, "changes": {"public": true}}),
            "A place is published and hidden with publish_place.",
        ),
        (
            "update_place",
            json!({"place": id, "changes": {"bogus": 1}}),
            "A place has no bogus to change. It has name, latitude, longitude, date, endDate, text, picture, links, spots, tags.",
        ),
        (
            "update_page_settings",
            json!({"changes": {"spin": {"options": [{"price": -1, "spins": 1}]}}}),
            "The arguments are not valid: spin: invalid value: integer `-1`, expected a whole number of 0 or more.",
        ),
        (
            "update_place",
            json!({"place": id, "changes": {"name": null}}),
            "A place can't be without its name.",
        ),
        (
            "delete_place",
            json!({"place": "bogus"}),
            "There is no place with this id. list_places has the ids.",
        ),
        (
            "update_page_settings",
            json!({"changes": {"accent": "teal"}}),
            "The settings were not saved: the message can be at most 300 characters and the accent and font among the supported ones.",
        ),
        (
            "update_page_settings",
            json!({"changes": {"tips": {"amounts": [1]}}}),
            "The settings were not saved: tips need one to five amounts of 0.50 to 100000. Its amounts are in the currency, so give 0.50 as 50.",
        ),
        (
            "get_item",
            json!({"kind": "scene", "id": "bogus"}),
            "The arguments are not valid: id: UUID parsing failed: invalid character: found `o` at 1. Ids come from list_items.",
        ),
        (
            "set_zoom",
            json!({"zoom": "2x"}),
            "The arguments are not valid: zoom: invalid type: string \"2x\", expected a number.",
        ),
        (
            "set_torch",
            json!({"on": true, "level": 50}),
            "The level must be from 0.01 to 1.",
        ),
        (
            "update_place",
            json!({"place": id, "changes": []}),
            "The arguments are not valid: changes: invalid type: a list, expected an object.",
        ),
        (
            "trigger_reaction",
            json!({"reaction": 7}),
            "The arguments are not valid: reaction: invalid type: integer `7`, expected a string.",
        ),
        ("spin_wheel", json!({}), "No Moblin is connected."),
        (
            "get_recent_activity",
            json!({"before": "x"}),
            "Give a kind to page through.",
        ),
        (
            "get_recent_activity",
            json!({"kind": "bogus"}),
            "The kind must be tip, spin, effect or media.",
        ),
        (
            "get_status",
            json!({"page": "bogus"}),
            "This is not a page you can use. list_pages has the ids of those you can.",
        ),
        (
            "get_status",
            json!({"device": "bogus"}),
            "There is no Moblin with this device id. The page has no Moblins.",
        ),
        (
            "select",
            json!({"kind": "scene"}),
            "The arguments are not valid: id is missing.",
        ),
        (
            "send_chat_message",
            json!({"text": " "}),
            "The text must be 1 to 300 characters.",
        ),
    ] {
        assert_eq!(
            call(&address, &token, name, arguments).await,
            Err(error.to_string()),
            "{name}"
        );
    }
}

#[tokio::test]
async fn recent_activity_has_readable_times() {
    let (address, api) = start_api(None).await;
    let (_, _, page_id) = streamer(&api);
    let token = app_token(&api, "1", json!({}));
    let order = Order {
        streamer: page_id,
        item: Item::Tip { message: None },
        user: "Viewer".to_string(),
        payee: Payee::PayPal("MERCHANT00001".to_string()),
        price: 500,
        currency: "USD".to_string(),
    };
    let before = crate::deliveries::now();
    api.orders.insert("TIP1", &order).unwrap();
    api.orders.captured("TIP1", |_| Ok(())).unwrap();
    let recent = async |arguments: Value| {
        call(&address, &token, "get_recent_activity", arguments)
            .await
            .unwrap()
    };
    let all = recent(json!({})).await;
    let tips = recent(json!({"kind": "tip"})).await;
    let after = crate::deliveries::now();
    for time in [
        &all["activity"]["tip"]["items"][0]["at"],
        &tips["activity"]["items"][0]["at"],
    ] {
        let time = time.as_str().unwrap();
        assert!(time.ends_with('Z') && time.len() == 20, "{time}");
        let seconds = DateTime::parse_from_rfc3339(time).unwrap().timestamp() as u64;
        assert!((before..=after).contains(&seconds), "{time}");
    }
    assert_eq!(all["activity"]["spin"]["items"], json!([]));
    assert_eq!(utc(1798700000).unwrap(), "2026-12-31T06:53:20Z");
}

#[tokio::test]
async fn the_schemas_have_every_kind_and_widget_type() {
    let (address, api) = start_api(None).await;
    streamer(&api);
    let token = app_token(&api, "1", json!({"remoteControl": "view"}));
    for kind in [
        "scene", "stream", "macro", "chat", "audio", "display", "camera", "location", "ingests",
    ] {
        let schema = call(&address, &token, "get_schema", json!({"kind": kind}))
            .await
            .unwrap();
        assert!(schema["rules"].as_str().unwrap().len() > 50, "{kind}");
        assert!(schema["fields"].as_object().unwrap().len() > 3, "{kind}");
    }
    let types = WIDGET_SCHEMAS.map(|(name, _)| name);
    assert_eq!(
        call(&address, &token, "get_schema", json!({"kind": "widget"})).await,
        Err(format!("Give the widget's type: {}.", types.join(", ")))
    );
    for name in types {
        let arguments = json!({"kind": "widget", "type": name});
        let schema = call(&address, &token, "get_schema", arguments)
            .await
            .unwrap();
        let fields = &schema["fields"];
        assert_eq!(fields["id"], "uuid", "{name}");
        assert!(fields["effects"].is_array(), "{name}");
        assert!(fields["type"].as_str().unwrap().contains(name), "{name}");
        let rules = schema["rules"].as_str().unwrap();
        assert!(rules.starts_with("A new widget is in no scene"), "{name}");
    }
    assert_eq!(
        call(&address, &token, "get_schema", json!({"kind": "bogus"})).await,
        Err(
            "The kind must be one of scene, widget, stream, macro, chat, audio, display, camera, location, ingests, pageSettings, place."
                .to_string()
        )
    );
}

#[tokio::test]
async fn the_page_settings_and_place_schemas_need_no_remote_control() {
    let (address, api) = start_api(None).await;
    streamer(&api);
    let token = app_token(&api, "1", json!({"editSettings": true}));
    let page = call(
        &address,
        &token,
        "get_schema",
        json!({"kind": "pageSettings"}),
    )
    .await
    .unwrap();
    assert!(
        page["rules"]
            .as_str()
            .unwrap()
            .starts_with("Prices and amounts are in hundredths")
    );
    let fields = page["fields"].as_object().unwrap();
    assert_eq!(fields.len(), 11);
    for field in PAGE_SETTINGS {
        assert!(fields.contains_key(field), "{field}");
    }
    assert_eq!(
        fields["currency"],
        "AUD | BRL | CAD | CHF | CZK | DKK | EUR | GBP | HKD | MXN | NOK | NZD | PLN | SEK | SGD | USD, only changed on the streamer's own page, ignored on a page you assist, and refused unless tips, spin, effects and media are all off"
    );
    assert_eq!(
        fields["spin"]["options"][0]["price"],
        "integer, 50 to 10000000, the price of those spins, one to five options"
    );
    assert_eq!(
        fields["subMedia"]["tier3"],
        "integer, 0 to 100, the free videos a month of a tier 3 subscriber of the streamer's channel, and at least one tier is above 0"
    );
    assert_eq!(
        fields["accent"],
        "blue | purple | pink | red | orange | green | #rrggbb, the tip page's color, a #rrggbb one only on a premium account"
    );
    assert_eq!(
        fields["font"],
        "rounded | modern | serif | mono | handwritten | pixel, another than rounded only on a premium account"
    );
    let place = call(&address, &token, "get_schema", json!({"kind": "place"}))
        .await
        .unwrap();
    assert!(
        place["rules"]
            .as_str()
            .unwrap()
            .starts_with("The entries of links, spots and tags have no ids")
    );
    let fields = place["fields"].as_object().unwrap();
    assert_eq!(fields.len(), 10);
    for field in PLACE_FIELDS {
        assert!(fields.contains_key(field), "{field}");
    }
    assert_eq!(
        place["fields"]["links"][0]["spot"],
        "integer, may be left out, the position in spots, counted from 0, of the spot the link is for"
    );
}

#[tokio::test]
async fn the_streamer_and_their_apps_use_the_account_and_viewers_do_not() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    let token = app_token(&api, "1", json!({"remoteControl": "view"}));
    let unused = || {
        api.database
            .lock()
            .execute("UPDATE accounts SET last_used = 0", [])
            .unwrap();
    };
    let last_used = || api.accounts.get("1").unwrap().last_used;
    unused();
    let response = fetch(&address, &format!("/pages/{page_id}/events")).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(last_used(), 0);
    account_of(&address, &session).await;
    assert!(last_used().abs_diff(crate::deliveries::now()) < 60);
    unused();
    tool_names(&address, &token).await;
    assert!(last_used().abs_diff(crate::deliveries::now()) < 60);
}

#[tokio::test]
async fn calls_are_counted_by_tool_and_kind() {
    let (address, api) = start_api(None).await;
    streamer(&api);
    let token = app_token(&api, "1", json!({"remoteControl": "view"}));
    call(&address, &token, "list_pages", json!({}))
        .await
        .unwrap();
    for (name, arguments) in [
        ("get_settings", json!({"kind": "chat"})),
        ("get_chat_settings", json!({})),
        ("get_settings", json!({"kind": "weather"})),
        ("select", json!({"kind": "scene", "id": SCENE})),
        ("make_coffee", json!({"kind": "scene"})),
    ] {
        call(&address, &token, name, arguments).await.unwrap_err();
    }
    assert_eq!(
        serde_json::to_value(api.tool_call_counts.stats()).unwrap(),
        json!({
            "done": 1,
            "failed": {"invalid-arguments": 1, "no-permission": 1, "not-found": 1, "offline": 2},
            "tools": [
                {"name": "get_settings", "kind": "chat", "done": 0, "failed": {"offline": 2}},
                {"name": "get_settings", "done": 0, "failed": {"invalid-arguments": 1}},
                {"name": "list_pages", "done": 1, "failed": {}},
                {"name": "other", "done": 0, "failed": {"not-found": 1}},
                {"name": "select", "kind": "scene", "done": 0, "failed": {"no-permission": 1}},
            ],
        })
    );
}
