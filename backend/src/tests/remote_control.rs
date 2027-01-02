use super::*;
use crate::places::Summary;

fn encode(message: &MessageToStreamer) -> String {
    serde_json::to_string(message).unwrap()
}

impl Streamers {
    fn receive_event(&self, number: u64, message: &str) -> Option<MessageToStreamer> {
        self.handle(
            ("page", "device", number),
            decode(message),
            &|_| {},
            &|_| Ok(None),
        )
    }
}

fn decode(text: &str) -> MessageToAssistant {
    serde_json::from_str(text).unwrap()
}

#[test]
fn messages_to_streamer_match_moblin() {
    assert_eq!(encode(&MessageToStreamer::Pong {}), r#"{"pong":{}}"#);
    assert_eq!(
        encode(&MessageToStreamer::Identified {
            result: Outcome::Ok {}
        }),
        r#"{"identified":{"result":{"ok":{}}}}"#
    );
    assert_eq!(
        encode(&MessageToStreamer::Hello {
            api_version: "0.1".to_string(),
            authentication: Authentication {
                challenge: "c".to_string(),
                salt: "s".to_string(),
            },
        }),
        r#"{"hello":{"apiVersion":"0.1","authentication":{"challenge":"c","salt":"s"}}}"#
    );
    let tip = |id, kind| {
        encode(&MessageToStreamer::Request {
            id,
            data: Request::Tip {
                name: "Erik".to_string(),
                message: "Hi".to_string(),
                kind,
                request_id: "ORDER1".to_string(),
            },
        })
    };
    assert_eq!(
        tip(
            7,
            TipKind::Message {
                amount: "7.00".to_string(),
                currency: "USD".to_string(),
            }
        ),
        r#"{"request":{"id":7,"data":{"tip":{"name":"Erik","message":"Hi","kind":{"message":{"amount":"7.00","currency":"USD"}},"requestId":"ORDER1"}}}}"#
    );
    assert_eq!(
        tip(
            8,
            TipKind::Effect {
                sound: "Bad chili fart".to_string(),
            }
        ),
        r#"{"request":{"id":8,"data":{"tip":{"name":"Erik","message":"Hi","kind":{"effect":{"sound":"Bad chili fart"}},"requestId":"ORDER1"}}}}"#
    );
    assert_eq!(
        tip(9, TipKind::WheelOfLuck { count: 3 }),
        r#"{"request":{"id":9,"data":{"tip":{"name":"Erik","message":"Hi","kind":{"wheelOfLuck":{"count":3}},"requestId":"ORDER1"}}}}"#
    );
    assert_eq!(
        tip(
            11,
            TipKind::MediaShare {
                source: MediaShareSource::YouTube {
                    video_id: "dQw4w9WgXcQ".to_string(),
                    start: 43
                },
                duration: 30
            }
        ),
        r#"{"request":{"id":11,"data":{"tip":{"name":"Erik","message":"Hi","kind":{"mediaShare":{"source":{"youTube":{"videoId":"dQw4w9WgXcQ","start":43}},"duration":30}},"requestId":"ORDER1"}}}}"#
    );
    assert_eq!(
        tip(
            15,
            TipKind::MediaShare {
                source: MediaShareSource::TwitchClip {
                    slug: "Slug-1".to_string()
                },
                duration: 29
            }
        ),
        r#"{"request":{"id":15,"data":{"tip":{"name":"Erik","message":"Hi","kind":{"mediaShare":{"source":{"twitchClip":{"slug":"Slug-1"}},"duration":29}},"requestId":"ORDER1"}}}}"#
    );
    let request = |id, data| encode(&MessageToStreamer::Request { id, data });
    assert_eq!(
        request(12, Request::Control(Control::SkipMediaShare {})),
        r#"{"request":{"id":12,"data":{"skipMediaShare":{}}}}"#
    );
    assert_eq!(
        request(
            14,
            Request::Control(Control::SetTipsMediaShareWidget { id: None })
        ),
        r#"{"request":{"id":14,"data":{"setTipsMediaShareWidget":{}}}}"#
    );
    assert_eq!(
        request(10, Request::GetSettings {}),
        r#"{"request":{"id":10,"data":{"getSettings":{}}}}"#
    );
    let id = Uuid::parse_str("3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B").unwrap();
    let editor = |control| request(20, Request::Control(control));
    let patch = serde_json::json!({"name": "Remote"})
        .as_object()
        .unwrap()
        .clone();
    assert_eq!(
        editor(Control::GetScenes {}),
        r#"{"request":{"id":20,"data":{"getScenes":{}}}}"#
    );
    assert_eq!(
        editor(Control::GetWidgets { secrets: true }),
        r#"{"request":{"id":20,"data":{"getWidgets":{"secrets":true}}}}"#
    );
    assert_eq!(
        editor(Control::GetVideoSources {}),
        r#"{"request":{"id":20,"data":{"getVideoSources":{}}}}"#
    );
    assert_eq!(
        editor(Control::GetAlertsMediaGallery {}),
        r#"{"request":{"id":20,"data":{"getAlertsMediaGallery":{}}}}"#
    );
    assert_eq!(
        editor(Control::GetEditorOptions {}),
        r#"{"request":{"id":20,"data":{"getEditorOptions":{}}}}"#
    );
    assert_eq!(
        editor(Control::CreateScene {
            scene: serde_json::json!({"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B", "name": "Remote"})
        }),
        r#"{"request":{"id":20,"data":{"createScene":{"scene":{"id":"3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B","name":"Remote"}}}}}"#
    );
    assert_eq!(
        editor(Control::UpdateScene {
            scene: serde_json::json!({"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B"})
        }),
        r#"{"request":{"id":20,"data":{"updateScene":{"scene":{"id":"3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B"}}}}}"#
    );
    for (control, sent) in [
        (
            Control::PatchScene {
                id,
                patch: patch.clone(),
            },
            r#"{"patchScene":{"id":"3f2b8c1e-5a4d-4e7f-9b6a-1c2d3e4f5a6b","patch":{"name":"Remote"}}}"#,
        ),
        (
            Control::PatchWidget {
                id,
                patch: patch.clone(),
                secrets: false,
            },
            r#"{"patchWidget":{"id":"3f2b8c1e-5a4d-4e7f-9b6a-1c2d3e4f5a6b","patch":{"name":"Remote"},"secrets":false}}"#,
        ),
        (
            Control::PatchStream {
                id,
                patch: patch.clone(),
                secrets: true,
            },
            r#"{"patchStream":{"id":"3f2b8c1e-5a4d-4e7f-9b6a-1c2d3e4f5a6b","patch":{"name":"Remote"},"secrets":true}}"#,
        ),
        (
            Control::PatchChat {
                patch: patch.clone(),
                secrets: false,
            },
            r#"{"patchChat":{"patch":{"name":"Remote"},"secrets":false}}"#,
        ),
        (
            Control::PatchAudio {
                patch: patch.clone(),
            },
            r#"{"patchAudio":{"patch":{"name":"Remote"}}}"#,
        ),
        (
            Control::PatchDisplay {
                patch: patch.clone(),
            },
            r#"{"patchDisplay":{"patch":{"name":"Remote"}}}"#,
        ),
        (
            Control::PatchCamera {
                patch: patch.clone(),
            },
            r#"{"patchCamera":{"patch":{"name":"Remote"}}}"#,
        ),
        (
            Control::PatchLocation {
                patch: patch.clone(),
                secrets: false,
            },
            r#"{"patchLocation":{"patch":{"name":"Remote"},"secrets":false}}"#,
        ),
        (
            Control::PatchIngests {
                patch: patch.clone(),
                secrets: false,
            },
            r#"{"patchIngests":{"patch":{"name":"Remote"},"secrets":false}}"#,
        ),
        (
            Control::ResetLocationData { split: true },
            r#"{"resetLocationData":{"split":true}}"#,
        ),
        (
            Control::PatchMacro {
                id,
                patch: patch.clone(),
            },
            r#"{"patchMacro":{"id":"3f2b8c1e-5a4d-4e7f-9b6a-1c2d3e4f5a6b","patch":{"name":"Remote"}}}"#,
        ),
    ] {
        assert_eq!(
            editor(control),
            format!(r#"{{"request":{{"id":20,"data":{sent}}}}}"#)
        );
    }
    assert_eq!(
        editor(Control::DeleteScene { id }),
        r#"{"request":{"id":20,"data":{"deleteScene":{"id":"3f2b8c1e-5a4d-4e7f-9b6a-1c2d3e4f5a6b"}}}}"#
    );
    assert_eq!(
        editor(Control::GetStream { id, secrets: false }),
        r#"{"request":{"id":20,"data":{"getStream":{"id":"3f2b8c1e-5a4d-4e7f-9b6a-1c2d3e4f5a6b","secrets":false}}}}"#
    );
    assert_eq!(
        editor(Control::GetChat { secrets: false }),
        r#"{"request":{"id":20,"data":{"getChat":{"secrets":false}}}}"#
    );
    assert_eq!(
        editor(Control::UpdateChat {
            chat: serde_json::json!({"enabled": false}),
            secrets: true
        }),
        r#"{"request":{"id":20,"data":{"updateChat":{"chat":{"enabled":false},"secrets":true}}}}"#
    );
    assert_eq!(
        editor(Control::GetAudio {}),
        r#"{"request":{"id":20,"data":{"getAudio":{}}}}"#
    );
    assert_eq!(
        editor(Control::UpdateAudio {
            audio: serde_json::json!({"gainDb": 3})
        }),
        r#"{"request":{"id":20,"data":{"updateAudio":{"audio":{"gainDb":3}}}}}"#
    );
    assert_eq!(
        editor(Control::GetDisplay {}),
        r#"{"request":{"id":20,"data":{"getDisplay":{}}}}"#
    );
    assert_eq!(
        editor(Control::UpdateDisplay {
            display: serde_json::json!({"vibrate": true})
        }),
        r#"{"request":{"id":20,"data":{"updateDisplay":{"display":{"vibrate":true}}}}}"#
    );
    assert_eq!(
        editor(Control::GetCamera {}),
        r#"{"request":{"id":20,"data":{"getCamera":{}}}}"#
    );
    assert_eq!(
        editor(Control::UpdateCamera {
            camera: serde_json::json!({"tapToFocus": true})
        }),
        r#"{"request":{"id":20,"data":{"updateCamera":{"camera":{"tapToFocus":true}}}}}"#
    );
    assert_eq!(
        editor(Control::GetLocation { secrets: true }),
        r#"{"request":{"id":20,"data":{"getLocation":{"secrets":true}}}}"#
    );
    assert_eq!(
        editor(Control::UpdateLocation {
            location: serde_json::json!({"enabled": true}),
            secrets: false,
        }),
        r#"{"request":{"id":20,"data":{"updateLocation":{"location":{"enabled":true},"secrets":false}}}}"#
    );
    assert_eq!(
        editor(Control::GetIngests { secrets: true }),
        r#"{"request":{"id":20,"data":{"getIngests":{"secrets":true}}}}"#
    );
    assert_eq!(
        editor(Control::UpdateIngests {
            ingests: serde_json::json!({"softwareVideoDecoding": true}),
            secrets: false,
        }),
        r#"{"request":{"id":20,"data":{"updateIngests":{"ingests":{"softwareVideoDecoding":true},"secrets":false}}}}"#
    );
    assert_eq!(
        editor(Control::GetMacros {}),
        r#"{"request":{"id":20,"data":{"getMacros":{}}}}"#
    );
    assert_eq!(
        editor(Control::CreateMacro {
            item: serde_json::json!({"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B", "name": "Intro"}),
        }),
        r#"{"request":{"id":20,"data":{"createMacro":{"macro":{"id":"3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B","name":"Intro"}}}}}"#
    );
    assert_eq!(
        editor(Control::UpdateMacro {
            item: serde_json::json!({"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B", "name": "Intro"}),
        }),
        r#"{"request":{"id":20,"data":{"updateMacro":{"macro":{"id":"3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B","name":"Intro"}}}}}"#
    );
    assert_eq!(
        editor(Control::DeleteMacro {
            id: "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B".parse().unwrap(),
        }),
        r#"{"request":{"id":20,"data":{"deleteMacro":{"id":"3f2b8c1e-5a4d-4e7f-9b6a-1c2d3e4f5a6b"}}}}"#
    );
    assert_eq!(
        editor(Control::SetMacrosOrder {
            ids: vec!["3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B".parse().unwrap()],
        }),
        r#"{"request":{"id":20,"data":{"setMacrosOrder":{"ids":["3f2b8c1e-5a4d-4e7f-9b6a-1c2d3e4f5a6b"]}}}}"#
    );
    assert_eq!(
        editor(Control::CreateStream {
            stream: serde_json::json!({"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B", "name": "Kick"}),
            secrets: true
        }),
        r#"{"request":{"id":20,"data":{"createStream":{"stream":{"id":"3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B","name":"Kick"},"secrets":true}}}}"#
    );
    assert_eq!(
        editor(Control::UpdateStream {
            stream: serde_json::json!({"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B"}),
            secrets: false
        }),
        r#"{"request":{"id":20,"data":{"updateStream":{"stream":{"id":"3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B"},"secrets":false}}}}"#
    );
    assert_eq!(
        editor(Control::DeleteStream { id }),
        r#"{"request":{"id":20,"data":{"deleteStream":{"id":"3f2b8c1e-5a4d-4e7f-9b6a-1c2d3e4f5a6b"}}}}"#
    );
    assert_eq!(
        editor(Control::CreateWidget {
            widget: serde_json::json!({"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B", "type": "Text"}),
            scene_ids: vec![id],
            secrets: true,
        }),
        r#"{"request":{"id":20,"data":{"createWidget":{"widget":{"id":"3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B","type":"Text"},"sceneIds":["3f2b8c1e-5a4d-4e7f-9b6a-1c2d3e4f5a6b"],"secrets":true}}}}"#
    );
    assert_eq!(
        editor(Control::UpdateWidget {
            widget: serde_json::json!({"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B"}),
            secrets: false
        }),
        r#"{"request":{"id":20,"data":{"updateWidget":{"widget":{"id":"3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B"},"secrets":false}}}}"#
    );
    assert_eq!(
        editor(Control::DeleteWidget { id }),
        r#"{"request":{"id":20,"data":{"deleteWidget":{"id":"3f2b8c1e-5a4d-4e7f-9b6a-1c2d3e4f5a6b"}}}}"#
    );
    assert_eq!(
        editor(Control::SetScoreboardPlayers {
            players: serde_json::json!([{"id": "3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B", "name": "Erik"}])
        }),
        r#"{"request":{"id":20,"data":{"setScoreboardPlayers":{"players":[{"id":"3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B","name":"Erik"}]}}}}"#
    );
    assert_eq!(
        editor(Control::GetVideoSourceSnapshot { id }),
        r#"{"request":{"id":20,"data":{"getVideoSourceSnapshot":{"id":"3f2b8c1e-5a4d-4e7f-9b6a-1c2d3e4f5a6b"}}}}"#
    );
    assert_eq!(
        request(
            11,
            Request::StartStatus {
                interval: 1,
                filter: StatusFilter { top_right: true }
            }
        ),
        r#"{"request":{"id":11,"data":{"startStatus":{"interval":1,"filter":{"topRight":true}}}}}"#
    );
    assert_eq!(
        request(12, Request::StopStatus {}),
        r#"{"request":{"id":12,"data":{"stopStatus":{}}}}"#
    );
    assert_eq!(
        request(19, Request::GetStatus {}),
        r#"{"request":{"id":19,"data":{"getStatus":{}}}}"#
    );
    let control = |id, control| request(id, Request::Control(control));
    assert_eq!(
        control(13, Control::SetMute { on: true }),
        r#"{"request":{"id":13,"data":{"setMute":{"on":true}}}}"#
    );
    assert_eq!(
        control(14, Control::SetZoom { x: 2.5 }),
        r#"{"request":{"id":14,"data":{"setZoom":{"x":2.5}}}}"#
    );
    assert_eq!(
        control(
            15,
            Control::SetScene {
                id: "E621E1F8-C36C-495A-93FC-0C247A3E6E5F".parse().unwrap()
            }
        ),
        r#"{"request":{"id":15,"data":{"setScene":{"id":"e621e1f8-c36c-495a-93fc-0c247a3e6e5f"}}}}"#
    );
    assert_eq!(
        control(
            17,
            Control::SetSrtConnectionPriority {
                id: "0c4a1f9e-6b1d-4d8a-9f3e-2a7c5b8d1e60".parse().unwrap(),
                priority: 3,
                enabled: false
            }
        ),
        r#"{"request":{"id":17,"data":{"setSrtConnectionPriority":{"id":"0c4a1f9e-6b1d-4d8a-9f3e-2a7c5b8d1e60","priority":3,"enabled":false}}}}"#
    );
    assert_eq!(
        control(18, Control::ReloadBrowserWidgets {}),
        r#"{"request":{"id":18,"data":{"reloadBrowserWidgets":{}}}}"#
    );
    assert_eq!(
        control(
            19,
            serde_json::from_str(r#"{"setAutoSceneSwitcher":{}}"#).unwrap()
        ),
        r#"{"request":{"id":19,"data":{"setAutoSceneSwitcher":{}}}}"#
    );
    assert_eq!(
        control(
            20,
            Control::SetFilter {
                filter: serde_json::json!({"grayScale": {}}),
                on: true
            }
        ),
        r#"{"request":{"id":20,"data":{"setFilter":{"filter":{"grayScale":{}},"on":true}}}}"#
    );
    assert_eq!(
        encode(&MessageToStreamer::Request {
            id: 24,
            data: Request::StartPreview {},
        }),
        r#"{"request":{"id":24,"data":{"startPreview":{}}}}"#
    );
    assert_eq!(
        control(
            26,
            Control::TriggerReaction {
                reaction: serde_json::json!({"pizzaChef": {}})
            }
        ),
        r#"{"request":{"id":26,"data":{"triggerReaction":{"reaction":{"pizzaChef":{}}}}}}"#
    );
    assert_eq!(
        control(
            27,
            serde_json::from_str(r#"{"triggerReaction":{"reaction":{"thumbsUp":{}}}}"#).unwrap()
        ),
        r#"{"request":{"id":27,"data":{"triggerReaction":{"reaction":{"thumbsUp":{}}}}}}"#
    );
    assert_eq!(
        control(
            28,
            serde_json::from_str(r#"{"setFilter":{"filter":{"fishEye":{}},"on":false}}"#).unwrap()
        ),
        r#"{"request":{"id":28,"data":{"setFilter":{"filter":{"fishEye":{}},"on":false}}}}"#
    );
    assert!(serde_json::from_str::<Control>(r#"{"setStream":{"id":"A"}}"#).is_err());
    assert!(serde_json::from_str::<Control>(r#"{"setScene":{"id":"C2"}}"#).is_err());
    assert!(serde_json::from_str::<Control>(r#"{"setMic":{"id":"bt"}}"#).is_ok());
    assert!(serde_json::from_str::<Control>(r#"{"getStatus":{}}"#).is_err());
    assert!(serde_json::from_str::<Control>(r#"{"tip":{}}"#).is_err());
    assert_eq!(
        control(
            21,
            Control::SendMessage {
                text: "Hi!".to_string(),
                name: None
            }
        ),
        r#"{"request":{"id":21,"data":{"sendMessage":{"text":"Hi!"}}}}"#
    );
    assert_eq!(
        control(
            22,
            Control::SendMessage {
                text: "Hi!".to_string(),
                name: Some("Erik".to_string())
            }
        ),
        r#"{"request":{"id":22,"data":{"sendMessage":{"text":"Hi!","name":"Erik"}}}}"#
    );
    assert_eq!(
        control(
            23,
            serde_json::from_str(r#"{"setMoblinCloudWheelOfLuckWidget":{}}"#).unwrap()
        ),
        r#"{"request":{"id":23,"data":{"setMoblinCloudWheelOfLuckWidget":{}}}}"#
    );
    assert_eq!(
        control(
            24,
            Control::SetMoblinCloudAlertsWidget {
                id: Some(Uuid::parse_str("0c4a1f9e-6b1d-4d8a-9f3e-2a7c5b8d1e60").unwrap())
            }
        ),
        r#"{"request":{"id":24,"data":{"setMoblinCloudAlertsWidget":{"id":"0c4a1f9e-6b1d-4d8a-9f3e-2a7c5b8d1e60"}}}}"#
    );
    assert_eq!(
        control(
            25,
            serde_json::from_str(r#"{"setTipsWheelOfLuckWidget":{}}"#).unwrap()
        ),
        r#"{"request":{"id":25,"data":{"setTipsWheelOfLuckWidget":{}}}}"#
    );
    assert_eq!(
        control(
            26,
            serde_json::from_str(
                r#"{"setTipsAlertsWidget":{"id":"0c4a1f9e-6b1d-4d8a-9f3e-2a7c5b8d1e60"}}"#
            )
            .unwrap()
        ),
        r#"{"request":{"id":26,"data":{"setTipsAlertsWidget":{"id":"0c4a1f9e-6b1d-4d8a-9f3e-2a7c5b8d1e60"}}}}"#
    );
    assert!(
        serde_json::from_str::<Control>(r#"{"setTipsAlertsWidget":{}}"#)
            .unwrap()
            .changes_settings()
    );
    assert!(
        serde_json::from_str::<Control>(r#"{"setMoblinCloudWheelOfLuckWidget":{"id":"W"}}"#)
            .is_err()
    );
    assert!(
        serde_json::from_str::<Control>(r#"{"setMoblinCloudWheelOfLuckWidget":{}}"#)
            .unwrap()
            .changes_settings()
    );
    assert_eq!(
        control(
            25,
            Control::SetStream {
                id: Uuid::parse_str("0c4a1f9e-6b1d-4d8a-9f3e-2a7c5b8d1e60").unwrap()
            }
        ),
        r#"{"request":{"id":25,"data":{"setStream":{"id":"0c4a1f9e-6b1d-4d8a-9f3e-2a7c5b8d1e60"}}}}"#
    );
    assert!(
        serde_json::from_str::<Control>(
            r#"{"setStream":{"id":"0c4a1f9e-6b1d-4d8a-9f3e-2a7c5b8d1e60"}}"#
        )
        .unwrap()
        .changes_settings()
    );
    let message = |text: &str| Control::SendMessage {
        text: text.to_string(),
        name: None,
    };
    assert_eq!(
        control(
            29,
            Control::SetTorch {
                on: true,
                level: Some(0.4)
            }
        ),
        r#"{"request":{"id":29,"data":{"setTorch":{"on":true,"level":0.4}}}}"#
    );
    assert_eq!(
        control(
            30,
            Control::SetTorch {
                on: false,
                level: None
            }
        ),
        r#"{"request":{"id":30,"data":{"setTorch":{"on":false}}}}"#
    );
    for (level, valid) in [
        (None, true),
        (Some(0.0), false),
        (Some(0.01), true),
        (Some(0.5), true),
        (Some(1.0), true),
        (Some(1.01), false),
    ] {
        assert_eq!(
            Control::SetTorch { on: true, level }.valid(),
            valid,
            "{level:?}"
        );
    }
    assert!(message("Hi!").valid());
    assert!(!message(" ").valid());
    assert!(message(&"å".repeat(300)).valid());
    assert!(!message(&"å".repeat(301)).valid());
    let tally = |message: &str| {
        Control::ShowTally(Tally {
            message: message.to_string(),
            background: RgbColor {
                red: 255,
                green: 0,
                blue: 0,
            },
            foreground: RgbColor {
                red: 255,
                green: 255,
                blue: 255,
            },
        })
    };
    assert_eq!(
        control(27, tally("LIVE")),
        r#"{"request":{"id":27,"data":{"showTally":{"message":"LIVE","background":{"red":255,"green":0,"blue":0},"foreground":{"red":255,"green":255,"blue":255}}}}}"#
    );
    assert_eq!(
        control(28, Control::HideTally {}),
        r#"{"request":{"id":28,"data":{"hideTally":{}}}}"#
    );
    assert!(tally("").valid());
    assert!(tally(&"å".repeat(30)).valid());
    assert!(!tally(&"å".repeat(31)).valid());
    assert!(
        serde_json::from_str::<Control>(
            r#"{"showTally":{"message":"LIVE","background":{"red":256,"green":0,"blue":0},"foreground":{"red":0,"green":0,"blue":0}}}"#
        )
        .is_err()
    );
    assert!(serde_json::from_str::<Control>(r#"{"showTally":{"message":"LIVE"}}"#).is_err());
    assert_eq!(
        encode(&MessageToStreamer::Response {
            id: 3,
            result: Outcome::Ok {},
            data: Some(StreamerResponse::GetPlaces(Feed {
                places: vec![
                    Summary {
                        id: "a".to_string(),
                        name: "Stockholm".to_string(),
                        latitude: 59.33,
                        longitude: 18.07,
                        date: Some("2025-06-01".to_string()),
                        end_date: Some("2025-06-03".to_string()),
                        public: true,
                    },
                    Summary {
                        id: "b".to_string(),
                        name: "Someday".to_string(),
                        latitude: 1.5,
                        longitude: -2.5,
                        date: None,
                        end_date: None,
                        public: false,
                    },
                ],
                more: true,
                current: None,
            })),
        }),
        r#"{"response":{"id":3,"result":{"ok":{}},"data":{"getPlaces":{"places":[{"id":"a","name":"Stockholm","latitude":59.33,"longitude":18.07,"date":"2025-06-01","endDate":"2025-06-03","public":true},{"id":"b","name":"Someday","latitude":1.5,"longitude":-2.5,"public":false}],"more":true}}}}"#
    );
    assert_eq!(
        encode(&MessageToStreamer::Response {
            id: 4,
            result: Outcome::Ok {},
            data: Some(StreamerResponse::GetPlaces(Feed {
                places: Vec::new(),
                more: false,
                current: Some(Summary {
                    id: "a".to_string(),
                    name: "Stockholm".to_string(),
                    latitude: 59.33,
                    longitude: 18.07,
                    date: Some("2025-06-01".to_string()),
                    end_date: None,
                    public: true,
                }),
            })),
        }),
        r#"{"response":{"id":4,"result":{"ok":{}},"data":{"getPlaces":{"places":[],"more":false,"current":{"id":"a","name":"Stockholm","latitude":59.33,"longitude":18.07,"date":"2025-06-01","public":true}}}}}"#
    );
    assert_eq!(
        encode(&MessageToStreamer::Response {
            id: 5,
            result: Outcome::Ok {},
            data: None,
        }),
        r#"{"response":{"id":5,"result":{"ok":{}}}}"#
    );
    assert_eq!(
        encode(&MessageToStreamer::Response {
            id: 6,
            result: Outcome::Error { message: None },
            data: Some(StreamerResponse::Error {
                message: "At most 500 places can be added.".to_string(),
            }),
        }),
        r#"{"response":{"id":6,"result":{"error":{}},"data":{"error":{"message":"At most 500 places can be added."}}}}"#
    );
}

#[test]
fn messages_to_assistant_match_moblin() {
    assert_eq!(decode(r#"{"ping":{}}"#), MessageToAssistant::Ping {});
    assert_eq!(
        decode(r#"{"preview":{"preview":"/9j/"}}"#),
        MessageToAssistant::Preview {
            preview: "/9j/".to_string()
        }
    );
    for identify in [
        r#"{"identify":{"streamerId":"ABC","authentication":"x"}}"#,
        r#"{"identify":{"streamerId":"ABC","authentication":"x","appAttest":{"keyId":"k","attestation":"a","attestationChallenge":"c","assertion":"s"}}}"#,
        r#"{"identify":{"streamerId":"ABC","authentication":"x","appAttest":{"keyId":1}}}"#,
        r#"{"identify":{"streamerId":"ABC","authentication":"x","appAttest":"x"}}"#,
        r#"{"identify":{"streamerId":"ABC","authentication":"x","appAttest":null}}"#,
    ] {
        assert_eq!(
            decode(identify),
            MessageToAssistant::Identify {
                streamer_id: Some("ABC".to_string()),
            }
        );
    }
    assert_eq!(
        decode(r#"{"identify":{"authentication":"x"}}"#),
        MessageToAssistant::Identify { streamer_id: None }
    );
    assert_eq!(
        decode(r#"{"response":{"id":1,"result":{"ok":{}}}}"#),
        MessageToAssistant::Response {
            id: 1,
            result: Outcome::Ok {},
            data: None,
        }
    );
    assert_eq!(
        decode(
            r#"{"response":{"id":2,"result":{"ok":{}},"data":{"getSettings":{"data":{"streams":[{"id":"A","name":"Twitch"}],"scenes":[],"bitratePresets":[],"mics":[],"srt":{"connectionPrioritiesEnabled":false,"connectionPriorities":[]}}}}}}"#
        ),
        MessageToAssistant::Response {
            id: 2,
            result: Outcome::Ok {},
            data: Some(serde_json::json!({
                "getSettings": {
                    "data": {
                        "streams": [{"id": "A", "name": "Twitch"}],
                        "scenes": [],
                        "bitratePresets": [],
                        "mics": [],
                        "srt": {"connectionPrioritiesEnabled": false, "connectionPriorities": []},
                    }
                }
            })),
        }
    );
}

#[test]
fn events_match_moblin() {
    assert_eq!(
        decode(
            r#"{"event":{"data":{"wheelOfLuck":{"wheel":{"options":[{"text":"Yes","weight":1},{"text":" No ","weight":3}]}}}}}"#
        ),
        MessageToAssistant::Event {
            data: Event::WheelOfLuck {
                wheel: Some(Wheel {
                    options: vec![
                        WheelOption {
                            text: "Yes".to_string(),
                            weight: 1,
                        },
                        WheelOption {
                            text: " No ".to_string(),
                            weight: 3,
                        },
                    ],
                }),
            },
        }
    );
    assert_eq!(
        decode(r#"{"event":{"data":{"wheelOfLuck":{}}}}"#),
        MessageToAssistant::Event {
            data: Event::WheelOfLuck { wheel: None },
        }
    );
    assert_eq!(
        decode(r#"{"event":{"data":{"mediaShare":{"state":{"playing":{"requestId":"ORDER1"}}}}}}"#),
        MessageToAssistant::Event {
            data: Event::MediaShare {
                state: MediaShareState::Playing {
                    request_id: "ORDER1".to_string(),
                },
            },
        }
    );
    assert_eq!(
        decode(r#"{"event":{"data":{"mediaShare":{"state":{"idle":{}}}}}}"#),
        MessageToAssistant::Event {
            data: Event::MediaShare {
                state: MediaShareState::Idle { last_ended: None },
            },
        }
    );
    assert_eq!(
        decode(
            r#"{"event":{"data":{"mediaShare":{"state":{"idle":{"lastEnded":{"requestId":"ORDER1","reason":{"failedToStart":{}}}}}}}}}"#
        ),
        MessageToAssistant::Event {
            data: Event::MediaShare {
                state: MediaShareState::Idle {
                    last_ended: Some(MediaShareEnded {
                        request_id: "ORDER1".to_string(),
                        reason: MediaShareEndedReason::FailedToStart {},
                    }),
                },
            },
        }
    );
    assert_eq!(
        decode(
            r#"{"event":{"data":{"mediaShare":{"state":{"idle":{"lastEnded":{"requestId":"ORDER1","reason":{"exploded":{}}}}}}}}}"#
        ),
        MessageToAssistant::Event {
            data: Event::MediaShare {
                state: MediaShareState::Idle { last_ended: None },
            },
        }
    );
    assert_eq!(
        decode(r#"{"event":{"data":{"mediaShare":{"state":{"unavailable":{}}}}}}"#),
        MessageToAssistant::Event {
            data: Event::MediaShare {
                state: MediaShareState::Unavailable {},
            },
        }
    );
    assert_eq!(
        decode(r#"{"event":{"data":{"icon":{"id":"AppIconKing"}}}}"#),
        MessageToAssistant::Event {
            data: Event::Icon {
                id: "AppIconKing".to_string()
            },
        }
    );
    assert_eq!(
        decode(
            r#"{"event":{"data":{"status":{"topRight":{"bitrate":{"message":"5.2 Mbps (1.2 GB)","ok":true},"bitrateInfo":{"bitsPerSecond":5200000,"totalBytes":1200000000},"bondingInfo":[{"name":"Cellular","bytesPerSecond":400000,"rtt":45},{"name":"WiFi","bytesPerSecond":250000}]}}}}}"#
        ),
        MessageToAssistant::Event {
            data: Event::Status {
                general: None,
                top_left: None,
                top_right: Some(serde_json::json!({
                    "bitrate": {"message": "5.2 Mbps (1.2 GB)", "ok": true},
                    "bitrateInfo": {"bitsPerSecond": 5200000, "totalBytes": 1200000000u64},
                    "bondingInfo": [
                        {"name": "Cellular", "bytesPerSecond": 400000, "rtt": 45},
                        {"name": "WiFi", "bytesPerSecond": 250000},
                    ],
                })),
            },
        }
    );
    assert_eq!(
        decode(r#"{"event":{"data":{"state":{"data":{"muted":true,"autoSceneSwitcher":{}}}}}}"#),
        MessageToAssistant::Event {
            data: Event::State {
                data: serde_json::json!({"muted": true, "autoSceneSwitcher": {}}),
            },
        }
    );
    assert!(
        serde_json::from_str::<MessageToAssistant>(r#"{"event":{"data":{"stats":{"data":{}}}}}"#)
            .is_err()
    );
    assert_eq!(
        decode(r#"{"request":{"id":7,"data":{"getPlaces":{"offset":25}}}}"#),
        MessageToAssistant::Request {
            id: 7,
            data: serde_json::json!({"getPlaces": {"offset": 25}}),
        }
    );
}

#[test]
fn editor_controls_are_checked() {
    let valid = |text: &str| serde_json::from_str::<Control>(text).unwrap().valid();
    assert!(valid(
        r#"{"createScene":{"scene":{"id":"3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B"}}}"#
    ));
    assert!(!valid(r#"{"createScene":{"scene":{"name":"No id"}}}"#));
    assert!(!valid(r#"{"updateWidget":{"widget":{"id":"W1"}}}"#));
    assert!(valid(
        r#"{"updateStream":{"stream":{"id":"3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B"}}}"#
    ));
    assert!(!valid(r#"{"createStream":{"stream":{"name":"No id"}}}"#));
    for upload in [
        r#"{"setWidgetImage":{"id":"3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B","image":"iVBORw0KGgo="}}"#,
        r#"{"setVTuberModel":{"id":"3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B","type":"VRM","model":"AAAA"}}"#,
        r#"{"setPngTuberModel":{"id":"3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B","model":"AAAA"}}"#,
        r#"{"setAlertImage":{"media":{"id":"3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B","name":"A"},"image":"AAAA"}}"#,
        r#"{"setAlertSound":{"media":{"id":"3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B","name":"A"},"sound":"AAAA"}}"#,
        r#"{"setAlertVideo":{"alertId":"3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B","videoName":"clip.mp4","video":"AAAA"}}"#,
    ] {
        assert!(serde_json::from_str::<Control>(upload).is_err());
    }
    assert!(valid(
        r#"{"setScoreboardPlayers":{"players":[{"id":"3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B","name":"Erik"}]}}"#
    ));
    assert!(!valid(
        r#"{"setScoreboardPlayers":{"players":{"id":"3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B"}}}"#
    ));
    for kind in ["createMacro", "updateMacro"] {
        assert!(valid(&format!(
            r#"{{"{kind}":{{"macro":{{"id":"3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B","name":"Intro"}}}}}}"#
        )));
        assert!(!valid(&format!(
            r#"{{"{kind}":{{"macro":{{"name":"No id"}}}}}}"#
        )));
        assert!(!valid(&format!(r#"{{"{kind}":{{"macro":[]}}}}"#)));
    }
    for unknown in [
        r#"{"updateMacros":{"macros":[]}}"#,
        r#"{"patchScene":{"id":"3F2B8C1E-5A4D-4E7F-9B6A-1C2D3E4F5A6B","patch":[]}}"#,
        r#"{"patchScene":{"patch":{}}}"#,
        r#"{"patchChat":{"patch":"enabled"}}"#,
        r#"{"patchAudio":{"patch":[]}}"#,
        r#"{"updateAudio":{}}"#,
        r#"{"patchDisplay":{"patch":[]}}"#,
        r#"{"updateDisplay":{}}"#,
        r#"{"patchCamera":{"patch":[]}}"#,
        r#"{"updateCamera":{}}"#,
        r#"{"patchLocation":{"patch":[]}}"#,
        r#"{"updateLocation":{}}"#,
        r#"{"resetLocationData":{}}"#,
        r#"{"patchIngests":{"patch":[]}}"#,
        r#"{"updateIngests":{}}"#,
    ] {
        assert!(serde_json::from_str::<Control>(unknown).is_err());
    }
}

#[test]
fn received_messages_are_counted_by_kind() {
    let streamers = Streamers::new(Duration::ZERO);
    assert_eq!(
        streamers.receive(
            r#"{"event":{"data":{"chat":{}}}}"#,
            &SocketTraffic::default()
        ),
        None
    );
    assert_eq!(
        streamers.receive("not json", &SocketTraffic::default()),
        None
    );
    let received = streamers.traffic.stats().received;
    assert_eq!(received.len(), 2);
    assert_eq!(received[0].kind, "chat");
    assert_eq!(received[1].kind, "invalid");
}

#[test]
fn samples_are_taken_from_the_top_right_status() {
    let sample = Sample::of(&serde_json::json!({
        "bitrateInfo": {"bitsPerSecond": 5200000, "totalBytes": 1200000000u64},
        "bondingInfo": [
            {"name": "Cellular", "bytesPerSecond": 400000, "rtt": 45},
            {"name": "WiFi", "bytesPerSecond": 250000},
            {"bytesPerSecond": 1},
        ],
    }));
    assert_eq!(sample.bitrate, Some(5_200_000));
    assert_eq!(sample.total_bytes, Some(1_200_000_000));
    assert_eq!(
        sample.bonding,
        vec![
            BondingSample {
                name: "Cellular".to_string(),
                bytes_per_second: 400_000,
                rtt: Some(45),
            },
            BondingSample {
                name: "WiFi".to_string(),
                bytes_per_second: 250_000,
                rtt: None,
            },
        ]
    );
    let empty = Sample::of(&serde_json::json!({"uptime": {"message": "1:00:00"}}));
    assert_eq!(empty.bitrate, None);
    assert!(empty.bonding.is_empty());
}

#[test]
fn wheels_are_normalized() {
    let option = |text: &str, weight| WheelOption {
        text: text.to_string(),
        weight,
    };
    assert_eq!(
        Wheel {
            options: vec![
                option(" Yes ", 1),
                option("Never", 0),
                option(&"a".repeat(101), 5000),
            ],
        }
        .normalize(),
        Some(Wheel {
            options: vec![option("Yes", 1), option(&"a".repeat(100), 1000)],
        })
    );
    assert_eq!(
        Wheel {
            options: vec![option("Never", 0)],
        }
        .normalize(),
        None
    );
    assert_eq!(
        Wheel {
            options: (0..150).map(|_| option("Yes", 1)).collect(),
        }
        .normalize()
        .unwrap()
        .options
        .len(),
        100
    );
}

#[tokio::test]
async fn watches_outlive_sessions() {
    let streamers = Streamers::new(Duration::ZERO);
    let offline = streamers.watch(("page", "device"), Some("viewer"));
    assert!(!offline.snapshot.connected);
    let old = streamers.connect("page", "device", Arc::default()).unwrap();
    let mut watch = streamers.watch(("page", "device"), Some("viewer"));
    assert!(watch.snapshot.connected);
    streamers.remove("page", "device", old.number);
    assert_eq!(
        *watch.events.recv().await.unwrap(),
        Update::Connection { connected: false }
    );
    drop(offline);
    let mut new = streamers.connect("page", "device", Arc::default()).unwrap();
    let watchers = |streamers: &Streamers| {
        streamers
            .sessions
            .lock()
            .unwrap()
            .monitor_mut("page", "device")
            .map(|monitor| monitor.watchers.values().sum::<usize>())
    };
    assert_eq!(watchers(&streamers), Some(1));
    assert!(new.receiver.try_recv().is_err());
    drop(watch);
    assert_eq!(watchers(&streamers), None);
    assert!(new.receiver.try_recv().is_err());
}

#[tokio::test]
async fn an_unnamed_watcher_is_neither_listed_nor_announced() {
    let streamers = Streamers::new(Duration::ZERO);
    let _connection = streamers.connect("page", "device", Arc::default()).unwrap();
    let mut changes = streamers.changes.subscribe("page");
    let status_requested = || {
        streamers
            .sessions
            .lock()
            .unwrap()
            .get_mut("page", "device", None)
            .unwrap()
            .status_requested
    };
    let unnamed = streamers.watch(("page", "device"), None);
    assert!(streamers.watchers("page")["device"].is_empty());
    assert!(changes.try_recv().is_err());
    let named = streamers.watch(("page", "device"), Some("viewer"));
    assert_eq!(streamers.watchers("page")["device"], ["viewer"]);
    assert_eq!(changes.try_recv(), Ok(Change::Account));
    drop(named);
    assert_eq!(changes.try_recv(), Ok(Change::Account));
    assert!(streamers.watchers("page")["device"].is_empty());
    assert!(status_requested());
    drop(unnamed);
    assert!(changes.try_recv().is_err());
    assert!(!status_requested());
}

#[tokio::test]
async fn a_disconnect_forgets_the_status_and_state() {
    let streamers = Streamers::new(Duration::ZERO);
    let old = streamers.connect("page", "device", Arc::default()).unwrap();
    let watch = streamers.watch(("page", "device"), Some("viewer"));
    streamers.receive_event(
        old.number,
        r#"{"event":{"data":{"status":{"general":{"batteryLevel":50},"topRight":{}}}}}"#,
    );
    streamers.receive_event(
        old.number,
        r#"{"event":{"data":{"state":{"data":{"streaming":true}}}}}"#,
    );
    let snapshot = streamers.watch(("page", "device"), Some("viewer")).snapshot;
    assert_eq!(snapshot.status["general"]["batteryLevel"], 50);
    assert_eq!(snapshot.state["streaming"], true);
    streamers.remove("page", "device", old.number);
    let snapshot = streamers.watch(("page", "device"), Some("viewer")).snapshot;
    assert_eq!(snapshot.status, empty_status());
    assert_eq!(snapshot.state, serde_json::json!({}));
    drop(watch);
}

#[tokio::test(start_paused = true)]
async fn status_is_only_asked_for_until_moblin_pushes_all_of_it() {
    let streamers = Streamers::new(Duration::ZERO);
    let mut connection = streamers.connect("page", "device", Arc::default()).unwrap();
    let watch = streamers.watch(("page", "device"), None);
    let mut asked = || {
        let mut count = 0;
        while let Ok(message) = connection.receiver.try_recv() {
            if let MessageToStreamer::Request {
                data: Request::GetStatus {},
                ..
            } = message
            {
                count += 1;
            }
        }
        count
    };
    assert_eq!(asked(), 1);
    sleep(Duration::from_secs(6)).await;
    assert_eq!(asked(), 1);
    streamers.receive_event(
        connection.number,
        r#"{"event":{"data":{"status":{"topRight":{}}}}}"#,
    );
    sleep(Duration::from_secs(5)).await;
    assert_eq!(asked(), 1);
    streamers.receive_event(
        connection.number,
        r#"{"event":{"data":{"status":{"general":{"batteryLevel":50},"topRight":{}}}}}"#,
    );
    sleep(Duration::from_secs(11)).await;
    assert_eq!(asked(), 0);
    let snapshot = streamers.watch(("page", "device"), None).snapshot;
    assert_eq!(snapshot.status["general"]["batteryLevel"], 50);
    drop(watch);
    let _watch = streamers.watch(("page", "device"), None);
    assert_eq!(asked(), 0);
}

#[test]
fn keys_and_page_ids_are_random() {
    let streamers = Streamers::new(Duration::ZERO);
    let moblin_cloud_key = streamers.new_moblin_cloud_key();
    assert_eq!(moblin_cloud_key.len(), 36);
    assert_eq!(
        moblin_cloud_key
            .split('-')
            .map(str::len)
            .collect::<Vec<_>>(),
        [8, 4, 4, 4, 12]
    );
    assert_eq!(&moblin_cloud_key[14..15], "4");
    assert!("89ab".contains(&moblin_cloud_key[19..20]));
    assert!(
        moblin_cloud_key
            .chars()
            .all(|c| c == '-' || c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
    );
    assert_ne!(streamers.new_moblin_cloud_key(), moblin_cloud_key);
    let page_id = streamers.new_page_id().unwrap();
    assert_eq!(page_id.len(), 16);
    assert_ne!(streamers.new_page_id().unwrap(), page_id);
}

#[tokio::test]
async fn filter_changes_are_merged_into_the_state() {
    let streamers = Streamers::new(Duration::ZERO);
    let session = streamers.connect("page", "device", Arc::default()).unwrap();
    let mut watch = streamers.watch(("page", "device"), Some("viewer"));
    for filters in [
        r#"[{"movie":{}},true,{"sepia":{}},false]"#,
        r#"[{"sepia":{}},true,{"crt":{}},true]"#,
    ] {
        streamers.receive_event(
            session.number,
            &format!(r#"{{"event":{{"data":{{"state":{{"data":{{"filters":{filters}}}}}}}}}}}"#),
        );
    }
    let merged = serde_json::json!([{"movie": {}}, true, {"sepia": {}}, true, {"crt": {}}, true]);
    watch.events.recv().await.unwrap();
    assert_eq!(
        *watch.events.recv().await.unwrap(),
        Update::State {
            data: serde_json::json!({"filters": merged}),
        }
    );
    let snapshot = streamers.watch(("page", "device"), Some("viewer")).snapshot;
    assert_eq!(snapshot.state["filters"], merged);
}

fn request(data: &str) -> StreamerRequest {
    serde_json::from_str(data).unwrap()
}

#[test]
fn moblins_requests_match_moblin() {
    assert_eq!(
        request(r#"{"getPlaces":{"offset":25}}"#),
        StreamerRequest::GetPlaces { offset: 25 }
    );
    assert_eq!(
        request(
            r#"{"createPlace":{"name":"Visby","latitude":57.64,"longitude":18.29,"date":"2025-06-04","endDate":"2025-06-06","public":true,"countryCode":"SE"}}"#
        ),
        StreamerRequest::CreatePlace {
            name: "Visby".to_string(),
            latitude: 57.64,
            longitude: 18.29,
            date: Some("2025-06-04".to_string()),
            end_date: Some("2025-06-06".to_string()),
            public: true,
            country_code: Some("SE".to_string()),
        }
    );
    assert_eq!(
        request(r#"{"createPlace":{"name":"Sea","latitude":0,"longitude":0,"public":false}}"#),
        StreamerRequest::CreatePlace {
            name: "Sea".to_string(),
            latitude: 0.0,
            longitude: 0.0,
            date: None,
            end_date: None,
            public: false,
            country_code: None,
        }
    );
    assert_eq!(
        request(
            r#"{"updatePlace":{"id":"a","name":"Visby","latitude":57.64,"longitude":18.29,"date":"2025-06-04","endDate":"2025-06-06","public":true}}"#
        ),
        StreamerRequest::UpdatePlace {
            id: "a".to_string(),
            name: "Visby".to_string(),
            latitude: 57.64,
            longitude: 18.29,
            date: Some("2025-06-04".to_string()),
            end_date: Some("2025-06-06".to_string()),
            public: true,
        }
    );
    assert_eq!(
        request(r#"{"deletePlace":{"id":"a"}}"#),
        StreamerRequest::DeletePlace {
            id: "a".to_string(),
        }
    );
}

#[tokio::test]
async fn moblins_requests_are_always_answered() {
    let streamers = Streamers::new(Duration::ZERO);
    let session = streamers.connect("page", "device", Arc::default()).unwrap();
    let on_icon = |_: &'static Icon| {};
    let on_request = |request: StreamerRequest| match request {
        StreamerRequest::DeletePlace { .. } => Ok(None),
        _ => Err("No.".to_string()),
    };
    let answer = |message: &str| {
        streamers.handle(
            ("page", "device", session.number),
            decode(message),
            &on_icon,
            &on_request,
        )
    };
    assert_eq!(
        answer(r#"{"request":{"id":1,"data":{"deletePlace":{"id":"a"}}}}"#),
        Some(MessageToStreamer::Response {
            id: 1,
            result: Outcome::Ok {},
            data: None,
        })
    );
    assert_eq!(
        answer(r#"{"request":{"id":2,"data":{"getPlaces":{"offset":0}}}}"#),
        Some(MessageToStreamer::Response {
            id: 2,
            result: Outcome::Error { message: None },
            data: Some(StreamerResponse::Error {
                message: "No.".to_string(),
            }),
        })
    );
    assert_eq!(
        answer(r#"{"request":{"id":3,"data":{"getWeather":{}}}}"#),
        Some(MessageToStreamer::Response {
            id: 3,
            result: Outcome::UnknownRequest {},
            data: None,
        })
    );
}

#[test]
fn platform_actions_follow_the_platforms_limits() {
    let valid = |platform: &str, action: serde_json::Value| {
        let control =
            serde_json::json!({"platformAction": {"platform": platform, "action": action}});
        let parsed: Control = serde_json::from_value(control.clone()).unwrap();
        assert_eq!(serde_json::to_value(&parsed).unwrap(), control);
        parsed.valid()
    };
    let create = |kind: &str, title: usize, options: &[usize], duration: u32| {
        let options: Vec<String> = options.iter().map(|length| "å".repeat(*length)).collect();
        serde_json::json!({kind: {
            "title": "å".repeat(title),
            "options": options,
            "duration": duration,
        }})
    };
    for (kind, platform, title, options, duration, expected) in [
        ("createPoll", "twitch", 60, vec![25; 5], 15, true),
        ("createPoll", "twitch", 60, vec![25; 2], 1800, true),
        ("createPoll", "twitch", 61, vec![25; 2], 60, false),
        ("createPoll", "twitch", 0, vec![25; 2], 60, false),
        ("createPoll", "twitch", 60, vec![25, 26], 60, false),
        ("createPoll", "twitch", 60, vec![25, 0], 60, false),
        ("createPoll", "twitch", 60, vec![25], 60, false),
        ("createPoll", "twitch", 60, vec![25; 6], 60, false),
        ("createPoll", "twitch", 60, vec![25; 2], 14, false),
        ("createPoll", "twitch", 60, vec![25; 2], 1801, false),
        ("createPoll", "kick", 61, vec![26; 6], 30, true),
        ("createPoll", "kick", 10, vec![10; 7], 30, false),
        ("createPoll", "kick", 10, vec![10, 0], 30, false),
        ("createPoll", "kick", 10, vec![10; 2], 60, false),
        ("createPrediction", "twitch", 45, vec![25; 10], 1, true),
        ("createPrediction", "twitch", 46, vec![25; 2], 60, false),
        ("createPrediction", "twitch", 45, vec![25; 11], 60, false),
        ("createPrediction", "twitch", 45, vec![25; 2], 0, false),
        ("createPrediction", "kick", 46, vec![26; 2], 1800, true),
        ("createPrediction", "kick", 10, vec![10; 3], 60, false),
        ("createPrediction", "kick", 10, vec![10; 2], 30, false),
    ] {
        assert_eq!(
            valid(platform, create(kind, title, &options, duration)),
            expected,
            "{kind} {platform} {title} {options:?} {duration}"
        );
    }
    for (action, twitch, kick) in [
        (
            serde_json::json!({"raid": {"channel": "erik_-1"}}),
            true,
            true,
        ),
        (
            serde_json::json!({"raid": {"channel": "a/../b"}}),
            false,
            false,
        ),
        (serde_json::json!({"raid": {"channel": ""}}), false, false),
        (
            serde_json::json!({"runCommercial": {"duration": 90}}),
            true,
            false,
        ),
        (
            serde_json::json!({"runCommercial": {"duration": 45}}),
            false,
            false,
        ),
        (
            serde_json::json!({"sendAnnouncement": {"message": "Hi", "color": "blue"}}),
            true,
            false,
        ),
        (
            serde_json::json!({"sendAnnouncement": {"message": "Hi", "color": "red"}}),
            false,
            false,
        ),
        (
            serde_json::json!({"sendAnnouncement": {"message": "å".repeat(501), "color": "blue"}}),
            false,
            false,
        ),
        (serde_json::json!({"setSlowMode": {}}), true, true),
        (
            serde_json::json!({"setSlowMode": {"duration": 2}}),
            false,
            false,
        ),
        (
            serde_json::json!({"setSlowMode": {"duration": 300}}),
            false,
            true,
        ),
        (serde_json::json!({"setFollowersOnly": {}}), true, true),
        (
            serde_json::json!({"setFollowersOnly": {"duration": 60}}),
            true,
            true,
        ),
        (
            serde_json::json!({"setFollowersOnly": {"duration": 90}}),
            false,
            false,
        ),
        (
            serde_json::json!({"setFollowersOnly": {"duration": 0}}),
            false,
            false,
        ),
        (
            serde_json::json!({"setSubscribersOnly": {"on": true}}),
            true,
            true,
        ),
        (
            serde_json::json!({"setEmotesOnly": {"on": false}}),
            true,
            true,
        ),
        (
            serde_json::json!({"setShowViewCount": {"on": true}}),
            false,
            true,
        ),
        (serde_json::json!({"ban": {"user": "troll"}}), true, true),
        (
            serde_json::json!({"ban": {"user": "troll", "reason": "å".repeat(501)}}),
            false,
            false,
        ),
        (
            serde_json::json!({"timeout": {"user": "troll", "duration": 1}}),
            true,
            false,
        ),
        (
            serde_json::json!({"timeout": {"user": "troll", "duration": 1_209_600}}),
            true,
            false,
        ),
        (
            serde_json::json!({"timeout": {"user": "troll", "duration": 604_800}}),
            true,
            true,
        ),
        (
            serde_json::json!({"timeout": {"user": "troll", "duration": 0}}),
            false,
            false,
        ),
        (
            serde_json::json!({"mod": {"user": "a friend"}}),
            false,
            false,
        ),
        (serde_json::json!({"unvip": {"user": "friend"}}), true, true),
    ] {
        assert_eq!(valid("twitch", action.clone()), twitch, "twitch {action}");
        assert_eq!(valid("kick", action.clone()), kick, "kick {action}");
    }
}
