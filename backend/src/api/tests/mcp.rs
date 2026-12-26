use reqwest::Client;

use super::super::test_utils::*;
use super::*;
use crate::accounts::{Access, Permission};
use crate::apps::NewApp;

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
    json!({"remoteControl": "control", "editSettings": true, "goLive": true})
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
                ["switch_scene", "update_item", "update_chat_settings"],
                may_control,
            ),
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
    for (token, name) in [
        (&read, "get_status"),
        (&view, "set_mute"),
        (&view, "delete_item"),
        (&control, "add_place"),
        (&edit, "send_chat_message"),
        (&control, "no_such_tool"),
    ] {
        assert_eq!(
            call(&address, token, name, json!({"on": false})).await,
            Err("This app may not do this. The streamer can allow it on Moblin Cloud's Account page.".to_string())
        );
    }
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
    assert_eq!(result, Ok(json!({"done": true})));
    assert_eq!(request["request"]["data"]["sendMessage"]["text"], "Hi");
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
async fn controls_reach_the_only_connected_moblin() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let token = app_token(&api, "1", json!({"remoteControl": "control"}));
    assert_eq!(
        call(&address, &token, "switch_scene", json!({"id": SCENE})).await,
        Err("No Moblin is connected.".to_string())
    );
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let (result, ()) = tokio::join!(
        call(&address, &token, "switch_scene", json!({"id": SCENE})),
        async {
            let scenes = json!([{"id": SCENE, "name": "Main"}]);
            expect(
                &mut socket,
                json!({"getSettings": {}}),
                json!({"getSettings": {"data": {"scenes": scenes}}}),
            )
            .await;
            expect(
                &mut socket,
                json!({"setScene": {"id": SCENE.to_lowercase()}}),
                Value::Null,
            )
            .await;
        }
    );
    assert_eq!(result, Ok(json!({"done": true})));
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
    assert_eq!(result, Ok(json!({"done": true})));
    assert!(
        call(&address, &token, "switch_scene", json!({"id": "Main"}))
            .await
            .unwrap_err()
            .starts_with("The arguments are not valid")
    );
    let _second = connect_as(&address, &moblin_cloud_key, "B").await;
    assert!(
        call(&address, &token, "switch_scene", json!({"id": SCENE}))
            .await
            .unwrap_err()
            .starts_with("Several Moblins are connected.")
    );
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
    for (token, on) in [(&control, false), (&live, true)] {
        let (result, ()) = tokio::join!(
            call(&address, token, "set_live", json!({"on": on})),
            expect(&mut socket, json!({"setLive": {"on": on}}), Value::Null)
        );
        assert_eq!(result, Ok(json!({"done": true})));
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
                }}})
            } else {
                Value::Null
            };
            answer(&mut socket, &request, data).await;
        }
        send_event(
            &mut socket,
            json!({"state": {"data": {"muted": false, "scene": SCENE}}}),
        )
        .await;
        send_event(
            &mut socket,
            json!({"status": {
                "general": {"isLive": true, "wiFiSsid": "Home"},
                "topRight": {
                    "bitrate": {"message": "5 Mbps", "ok": true},
                    "location": {"message": "59.3, 18.0", "ok": true},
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
            "state": {"muted": false, "scene": SCENE},
            "choices": {"streams": [], "scenes": [{"id": SCENE, "name": "Main"}], "bitratePresets": [], "mics": []},
        })
    );
}

#[tokio::test]
async fn what_moblin_does_not_have_is_not_chosen() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let token = app_token(&api, "1", json!({"remoteControl": "control"}));
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let lists = |list: Value| {
        json!({
            "getSettings": {"data": {
                "scenes": list, "mics": list, "bitratePresets": list, "streams": list,
            }},
            "getMacros": {"macros": list},
        })
    };
    let ok = json!({"ok": {}});
    let known = lists(json!([{"id": SCENE, "name": "Known"}]));
    let answers = [
        (&ok, known.clone()),
        (&ok, lists(json!([{}]))),
        (&ok, lists(json!([{"id": MACRO}, {"name": "Known"}]))),
        (&ok, lists(Value::Null)),
        (&ok, json!({})),
        (&ok, Value::Null),
        (&json!({"unknownRequest": {}}), Value::Null),
    ];
    let other_case = SCENE.to_lowercase();
    for (tool, arguments, unknown, missing, command) in [
        (
            "switch_scene",
            json!({}),
            MACRO,
            "enabled scene",
            "setScene",
        ),
        ("set_mic", json!({}), &other_case, "mic", "setMic"),
        (
            "set_bitrate",
            json!({}),
            MACRO,
            "bitrate preset",
            "setBitratePreset",
        ),
        ("select_stream", json!({}), MACRO, "stream", "setStream"),
        ("run_macro", json!({}), MACRO, "macro", "startMacro"),
        (
            "run_macro",
            json!({"on": false}),
            MACRO,
            "macro",
            "stopMacro",
        ),
    ] {
        let sent = if tool == "set_mic" {
            SCENE
        } else {
            &other_case
        };
        let choose = |id: &str| {
            let mut arguments = arguments.clone();
            arguments["id"] = json!(id);
            call(&address, &token, tool, arguments)
        };
        let (result, ()) = tokio::join!(choose(unknown), async {
            let request = receive(&mut socket).await;
            answer(&mut socket, &request, known.clone()).await;
        });
        assert_eq!(result, Err(format!("There is no such {missing}.")));
        for (outcome, list) in &answers {
            let (result, chosen) = tokio::join!(choose(SCENE), async {
                let request = receive(&mut socket).await;
                answer_with(&mut socket, &request, outcome, list.clone()).await;
                let request = receive(&mut socket).await;
                answer(&mut socket, &request, Value::Null).await;
                request["request"]["data"].clone()
            });
            assert_eq!(result, Ok(json!({"done": true})), "{tool} {outcome} {list}");
            assert_eq!(chosen, json!({command: {"id": sent}}), "{outcome} {list}");
        }
    }
}

#[tokio::test]
async fn an_unknown_setting_is_refused_instead_of_dropped_by_moblin() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let token = app_token(&api, "1", json!({"remoteControl": "control"}));
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let item = json!({"id": SCENE, "name": "Old", "type": "Text", "text": {"fontSize": 20}});
    for (tool, kind, read) in [
        (
            "update_chat_settings",
            "chat",
            json!({"getChat": {"chat": item}}),
        ),
        (
            "update_item",
            "stream",
            json!({"getStream": {"stream": item}}),
        ),
        (
            "update_item",
            "scene",
            json!({"getScenes": {"scenes": [item]}}),
        ),
        (
            "update_item",
            "widget",
            json!({"getWidgets": {"widgets": [item]}}),
        ),
        (
            "update_item",
            "macro",
            json!({"getMacros": {"macros": [item]}}),
        ),
    ] {
        let mut arguments = json!({"changes": {"name": "New", "fontSiz": 30}});
        if tool == "update_item" {
            arguments["kind"] = json!(kind);
            arguments["id"] = json!(SCENE);
        }
        let (result, ()) = tokio::join!(call(&address, &token, tool, arguments), async {
            let request = receive(&mut socket).await;
            answer(&mut socket, &request, read).await;
        });
        assert_eq!(
            result,
            Err(format!("There is no {kind} setting named fontSiz."))
        );
    }
    let scene = json!({"id": SCENE, "cameraPosition": "Back", "backCameraId": "back"});
    let changes = json!({"cameraPosition": "Front", "frontCameraId": "front"});
    let (result, ()) = tokio::join!(
        call(
            &address,
            &token,
            "update_item",
            json!({"kind": "scene", "id": SCENE, "changes": changes})
        ),
        async {
            expect(
                &mut socket,
                json!({"getScenes": {}}),
                json!({"getScenes": {"scenes": [scene]}}),
            )
            .await;
            let changed = json!({
                "id": SCENE,
                "cameraPosition": "Front",
                "backCameraId": "back",
                "frontCameraId": "front",
            });
            expect(
                &mut socket,
                json!({"updateScene": {"scene": changed}}),
                Value::Null,
            )
            .await;
        }
    );
    assert_eq!(result, Ok(json!({"done": true})));
}

#[tokio::test]
async fn a_changed_macro_keeps_the_others_and_its_other_fields() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let token = app_token(&api, "1", json!({"remoteControl": "control"}));
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let macros = json!([
        {"id": MACRO, "name": "Intro", "actions": [{"id": "x"}], "repeat": {"mode": "count", "count": 1}},
        {"id": SCENE, "name": "Other", "actions": []},
    ]);
    let moblin = async {
        expect(
            &mut socket,
            json!({"getMacros": {}}),
            json!({"getMacros": {"macros": macros}}),
        )
        .await;
        expect(
            &mut socket,
            json!({"updateMacros": {"macros": [
                {"id": MACRO, "name": "Outro", "actions": [{"id": "x"}], "repeat": {"mode": "count", "count": 3}},
                {"id": SCENE, "name": "Other", "actions": []},
            ]}}),
            Value::Null,
        )
        .await;
    };
    let (result, ()) = tokio::join!(
        call(
            &address,
            &token,
            "update_item",
            json!({"kind": "macro", "id": MACRO.to_lowercase(), "changes": {
                "id": "changed", "name": "Outro", "repeat": {"count": 3},
            }})
        ),
        moblin
    );
    assert_eq!(result, Ok(json!({"done": true})));
}

#[tokio::test]
async fn secrets_are_never_asked_for_even_for_the_owner() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let token = app_token(&api, "1", all());
    let mut socket = connect(&address, &moblin_cloud_key).await;
    let id = SCENE.to_lowercase();
    let moblin = async {
        expect(
            &mut socket,
            json!({"getStream": {"id": id, "secrets": false}}),
            json!({"getStream": {"stream": {"id": SCENE, "name": "Twitch", "fps": 30}}}),
        )
        .await;
        expect(
            &mut socket,
            json!({"updateStream": {"stream": {"id": SCENE, "name": "Twitch", "fps": 60}, "secrets": false}}),
            Value::Null,
        )
        .await;
    };
    let (result, ()) = tokio::join!(
        call(
            &address,
            &token,
            "update_item",
            json!({"kind": "stream", "id": SCENE, "changes": {"fps": 60}})
        ),
        moblin
    );
    assert_eq!(result, Ok(json!({"done": true})));
}

#[tokio::test]
async fn an_old_moblins_widget_keys_are_not_passed_on() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, _) = streamer(&api);
    let token = app_token(&api, "1", all());
    let mut socket = connect(&address, &moblin_cloud_key).await;
    for (key, passed_on) in [("", true), ("the-key", false)] {
        let widget = json!({"id": SCENE, "name": "Alerts", "alerts": {"ai": {"apiKey": key}}});
        let (result, ()) = tokio::join!(
            call(
                &address,
                &token,
                "get_item",
                json!({"kind": "widget", "id": SCENE})
            ),
            expect(
                &mut socket,
                json!({"getWidgets": {"secrets": false}}),
                json!({"getWidgets": {"widgets": [widget]}})
            )
        );
        assert_eq!(result.is_ok(), passed_on);
        assert!(!format!("{result:?}").contains("the-key"));
    }
    assert_eq!(counter(&api, "toolCallsFailed:old-moblin"), 1);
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
        Err("There is no such place.".to_string())
    );
    call(
        &address,
        &edit,
        "publish_place",
        json!({"place": id, "public": true}),
    )
    .await
    .unwrap();
    let updated = call(
        &address,
        &edit,
        "update_place",
        json!({"place": id, "changes": {"text": "Good buns"}}),
    )
    .await
    .unwrap();
    assert_eq!(updated["tags"], json!(["cafe"]));
    let seen = call(&address, &read, "get_place", get.clone())
        .await
        .unwrap();
    assert_eq!(seen["text"], "Good buns");
    call(&address, &edit, "delete_place", get).await.unwrap();
    assert_eq!(total(&edit).await, 0);
}

#[tokio::test]
async fn an_assistants_app_has_no_more_than_the_assistant() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, page_id) = streamer(&api);
    create_account(&api, "2", "Mod", "mod");
    let token = app_token(&api, "2", all());
    let settings = json!({"page": page_id, "changes": {"message": "Hi"}});
    let mute = json!({"page": page_id, "on": true});
    assert!(
        call(
            &address,
            &token,
            "get_page_settings",
            json!({"page": page_id})
        )
        .await
        .is_err()
    );
    api.accounts
        .add_assistant(Platform::Twitch, "1", &twitch_assistant("2", "mod", "Mod"))
        .unwrap();
    let refused = "The streamer has not let you use AI apps on their page.";
    for tool in ["get_page_settings", "get_recent_activity", "set_mute"] {
        assert!(
            call(&address, &token, tool, mute.clone())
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
        call(&address, &token, "set_mute", mute.clone()).await,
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
        call(&address, &token, "set_mute", mute).await,
        Err("The streamer has not let you control Moblin.".to_string())
    );
    let pages = call(&address, &token, "list_pages", json!({}))
        .await
        .unwrap();
    assert_eq!(pages["pages"][1]["id"], page_id);
    assert_eq!(pages["pages"][1]["remoteControl"], "view");
    assert_eq!(pages["pages"][1]["mayEditSettings"], true);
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
    assert_eq!(counter(&api, "toolCalls"), 60);
    assert_eq!(counter(&api, "toolCallsFailed:too-many-calls"), 1);
}
