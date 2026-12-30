"""The settings the fake Moblin keeps, shaped like the parts of Moblin's Database it uses."""

SCREEN_CAPTURE_ID = "00000000-CAFE-BABE-BEEF-000000000000"
NO_VIDEO_SOURCE_ID = "00000000-FEED-B1AC-CAFE-000000000000"


def scene_widget(scene_widget_id: str, widget_id: str, **layout) -> dict:
    return {
        "id": scene_widget_id,
        "widgetId": widget_id,
        "x": 0.0,
        "y": 0.0,
        "size": 100.0,
        "width": 100.0,
        "height": 100.0,
        "alignment": "TopLeft",
        "cropX": 0.0,
        "cropY": 0.0,
        "cropWidth": 1.0,
        "cropHeight": 1.0,
        "centerOffsetMigrated": True,
        "widthAndHeightMigrated": True,
        **layout,
    }


def widget(widget_id: str, name: str, kind: str, **settings) -> dict:
    return {"id": widget_id, "name": name, "type": kind, "enabled": True, "effects": [], **settings}


def quick_button(button_type: str, page: int = 1, enabled: bool = True) -> dict:
    return {
        "type": button_type,
        "enabled": enabled,
        "backgroundColor": {"red": 63, "green": 63, "blue": 63},
        "page": page,
    }


def database(ids: dict[str, str], icon: str) -> dict:
    return {
        "streams": [
            {"id": ids["S1"], "name": "Twitch", "enabled": True, "url": "srtla://belabox.example:5000"},
            {"id": ids["S2"], "name": "Kick", "enabled": False, "url": "rtmps://kick.example/app/key"},
        ],
        "scenes": [
            {
                "id": ids["C1"],
                "name": "Main",
                "enabled": True,
                "cameraPosition": "Back",
                "backCameraId": "back",
                "widgets": [
                    scene_widget(ids["SW1"], ids["W1"], x=2.0, y=2.0),
                    scene_widget(ids["SW2"], ids["W2"], x=2.0, y=2.0, size=30.0, alignment="TopRight"),
                    scene_widget(ids["SW3"], ids["W4"], size=28.0, alignment="BottomRight"),
                    scene_widget(ids["SW4"], ids["W5"], x=20.0, y=5.0),
                ],
            },
            {
                "id": ids["C2"],
                "name": "BRB",
                "enabled": True,
                "cameraPosition": "None",
                "widgets": [scene_widget(ids["SW5"], ids["W3"], x=10.0, y=10.0, size=50.0)],
            },
            {
                "id": ids["C3"],
                "name": "Night",
                "enabled": False,
                "cameraPosition": "Front",
                "frontCameraId": "front",
                "widgets": [
                    scene_widget(ids["SW6"], ids["W6"]),
                    scene_widget(ids["SW7"], ids["W1"], x=5.0, y=5.0, alignment="BottomLeft"),
                ],
            },
        ],
        "widgets": [
            widget(
                ids["W1"],
                "Clock",
                "Text",
                text={"formatString": "{shortTime}", "fontSize": 30, "horizontalAlignment": "Leading"},
            ),
            widget(ids["W2"], "Logo", "Image"),
            widget(
                ids["W3"],
                "Overlay",
                "Browser",
                browser={"url": "https://example.com", "width": 500, "height": 500, "matchSceneSize": False},
            ),
            widget(
                ids["W4"],
                "Front camera",
                "Video source",
                videoSource={"cameraPosition": "Front", "frontCameraId": "front"},
            ),
            widget(
                ids["W5"],
                "Alerts",
                "Alerts",
                alerts={
                    "twitch": {},
                    "kick": {},
                    "ai": {"baseUrl": "https://ai.example/v1", "apiKey": "fake-ai-key"},
                },
            ),
            widget(ids["W6"], "BRB inside", "Scene", scene={"sceneId": ids["C2"]}),
        ],
        "alertsMediaGallery": {
            "bundledImages": [
                {"id": ids["G1"], "name": "Moblin pixels"},
                {"id": ids["G2"], "name": "White star"},
            ],
            "customImages": [{"id": ids["G5"], "name": "My GIF"}],
            "bundledSounds": [{"id": ids["G3"], "name": "Notification"}, {"id": ids["G4"], "name": "Fart"}],
            "customSounds": [{"id": ids["G6"], "name": "My sound"}],
        },
        "scoreboardPlayers": [],
        "chat": {
            "enabled": True,
            "fontSize": 19.0,
            "height": 0.7,
            "maximumAge": 30,
            "botEnabled": True,
            "usernamesToIgnore": [
                {
                    "id": ids["CF1"],
                    "enabled": True,
                    "value": "nightbot",
                    "messageWords": [],
                    "showOnScreen": False,
                }
            ],
            "nicknames": {"nicknames": [{"id": ids["CN1"], "user": "erik", "nickname": "The boss"}]},
            "aliases": [{"id": ids["CA1"], "alias": "!brb", "replacement": "!moblin scene BRB"}],
            "customCommands": [{"id": ids["CC1"], "name": "socials", "formatString": "Follow me!"}],
            "ttsMonster": {"apiToken": "fake-tts-monster-token"},
            "elevenLabs": {"apiKey": "fake-eleven-labs-key"},
            "botCommandAi": {
                "baseUrl": "https://ai.example/v1",
                "apiKey": "fake-ai-key",
                "model": "fake-model",
                "role": "You give fast and short answers.",
            },
            "predefinedMessages": [{"id": ids["CP1"], "text": "Hello chat!"}],
        },
        "audio": {
            "audioOutputToInputChannelsMap": {"channel1": 0, "channel2": 1},
            "gainDb": 0.0,
            "preferStereoMic": False,
            "bluetoothOutputOnly": True,
            "mixerSampleRate": 48000,
            "mixerChannels": "Mono",
        },
        "display": {
            "quickButtons": {
                "twoColumns": True,
                "bigButtons": False,
                "showName": True,
                "enableScroll": True,
                "blackScreenShowChat": False,
                "blackScreenShowStatus": False,
                "backgroundImageCropX": 0.0,
                "backgroundImageCropY": 0.0,
                "backgroundImageCropWidth": 1.0,
                "backgroundImageCropHeight": 1.0,
                "backgroundImageOpacity": 1.0,
            },
            "buttons": [
                quick_button("Torch"),
                quick_button("Mute"),
                quick_button("Record"),
                quick_button("Black screen"),
                quick_button("Widgets", page=2),
                quick_button("Grid", page=2, enabled=False),
            ],
            "streamButtonColor": {"red": 255, "green": 59, "blue": 48},
            "show": {
                "chat": True,
                "viewers": True,
                "uptime": True,
                "stream": False,
                "speed": True,
                "audioLevel": True,
                "zoom": False,
                "zoomPresets": True,
                "zoomSlider": False,
                "microphone": False,
                "audioBar": True,
                "cameras": False,
                "obsStatus": True,
                "rtmpSpeed": True,
                "gameController": True,
                "location": False,
                "remoteControl": True,
                "moblinCloud": True,
                "bonding": True,
                "events": True,
                "djiDevices": True,
                "bondingRtts": False,
                "moblink": True,
                "catPrinter": True,
                "heartRateDevice": True,
                "cpu": False,
            },
            "bigAudioLevelMeter": False,
            "zoomAndSceneButtonsLayout": "Stacked",
            "zoomAndSceneBigButtons": False,
            "externalDisplayContent": "Stream",
            "networkInterfaceNames": [
                {"id": ids["N1"], "interfaceName": "en5", "name": "Modem"},
                {"id": ids["N2"], "interfaceName": "en6", "name": ""},
            ],
            "lowBitrateWarning": True,
            "startStopRecordingConfirmations": True,
            "vibrate": False,
            "autoRotateToPortrait": False,
            "portrait": False,
            "portraitVideoOffsetFromTop": 0.0,
        },
        "moblinCloud": {"alertsWidgetId": None, "wheelOfLuckWidgetId": None, "mediaShareWidgetId": None},
        "location": {
            "enabled": True,
            "privacyRegions": [
                {
                    "id": ids["R1"],
                    "latitude": 57.7,
                    "longitude": 11.9,
                    "latitudeDelta": 0.02,
                    "longitudeDelta": 0.02,
                }
            ],
            "distance": 1200.0,
            "splitDistance": 300.0,
            "altitudeAscent": 40.0,
            "altitudeDescent": 25.0,
            "splitAltitudeAscent": 10.0,
            "splitAltitudeDescent": 5.0,
            "resetWhenGoingLive": False,
            "desiredAccuracy": {"best": {}},
            "distanceFilter": {"none": {}},
        },
        "ingests": {
            "rtmpServer": {
                "enabled": True,
                "port": 1935,
                "streams": [{"id": ids["I1"], "name": "Drone", "streamKey": "dronekey", "latency": 2000}],
            },
            "srtlaServer": {
                "enabled": False,
                "srtPort": 4000,
                "srtlaPort": 5000,
                "streams": [{"id": ids["I2"], "name": "Backpack", "streamId": "backpackid", "srtPort": None}],
            },
            "srtClient": {"streams": []},
            "ristServer": {"enabled": False, "port": 6500, "streams": []},
            "rtspClient": {
                "streams": [
                    {
                        "id": ids["I3"],
                        "name": "Doorbell",
                        "url": "rtsp://user:password@192.168.1.83/stream1",
                        "enabled": False,
                        "latency": 2000,
                        "transport": "rtpRtspTcp",
                    }
                ]
            },
            "whipServer": {"enabled": False, "port": 8310, "streams": []},
            "whepClient": {"streams": []},
            "mobcamClient": None,
            "softwareVideoDecoding": False,
        },
        "camera": {
            "zoom": {
                "back": [{"id": ids["Z1"], "name": "1x", "x": 1}, {"id": ids["Z2"], "name": "2x", "x": 2}],
                "front": [{"id": ids["Z3"], "name": "1x", "x": 1}],
                "switchToBack": {"level": 1.0, "x": 1.0, "enabled": False},
                "switchToFront": {"level": 1.0, "x": 1.0, "enabled": False},
                "speed": 5.0,
                "backgroundColor": {"red": 142, "green": 142, "blue": 147, "opacity": 0.6},
            },
            "tapToFocus": False,
            "videoStabilizationMode": "Off",
            "color": {
                "space": "Standard RGB",
                "lutEnabled": True,
                "lut": ids["L1"],
                "bundledLuts": [
                    {"id": ids["L1"], "type": "bundled", "name": "Apple Log To Rec 709", "enabled": False},
                    {"id": ids["L2"], "type": "bundled", "name": "Moblin Meme", "enabled": False},
                ],
                "diskLuts": [],
                "diskLutsPng": [{"id": ids["L3"], "type": "disk", "name": "Warm", "enabled": False}],
                "diskLutsCube": [{"id": ids["L4"], "type": "diskCube", "name": "Film", "enabled": False}],
            },
            "mirrorFrontCamera": "Stream and screen",
            "alwaysAttachCameraPreview": False,
            "alwaysAttachPhotoShoot": False,
            "controlsEnabled": False,
            "fixedHorizon": False,
        },
        "iconImage": icon,
        "macros": {
            "macros": [
                {
                    "id": ids["M1"],
                    "name": "Intro",
                    "actions": [{"id": ids["MA1"], "function": "Scene", "sceneId": ids["C1"]}],
                    "repeatMode": "off",
                    "repeatCount": 5,
                },
                {"id": ids["M2"], "name": "Scene loop", "actions": [], "repeatMode": "forever"},
            ]
        },
        "gimbal": {"presets": [{"id": ids["GP1"], "name": "Wide"}]},
        "djiDevices": {"devices": [{"id": ids["D1"], "name": "Osmo Action"}]},
        "autoSceneSwitchers": {"switcherId": None, "switchers": [{"id": ids["A1"], "name": "Evening"}]},
    }


def video_sources() -> list[dict]:
    return [
        {"id": "back", "name": "Back", "position": "Back"},
        {"id": "front", "name": "Front", "position": "Front"},
        {"id": SCREEN_CAPTURE_ID, "name": "Screen capture", "position": "Screen capture"},
        {"id": NO_VIDEO_SOURCE_ID, "name": "None", "position": "None"},
    ]


def editor_options(ids: dict[str, str], settings: dict) -> dict:
    return {
        "fonts": [
            {"family": "Helvetica", "styles": ["Helvetica", "Helvetica-Bold"]},
            {"family": "Courier", "styles": ["Courier", "Courier-Bold"]},
        ],
        "luts": [{"id": ids["L1"], "name": "Apple Log To Rec 709"}],
        "scoreboardPlayers": settings["scoreboardPlayers"],
        "webRemote": {
            "enabled": True,
            "port": 8080,
            "deviceName": "Fake Moblin",
            "addresses": ["fake-moblin.local"],
        },
        "workoutDevices": [{"id": ids["H1"], "name": "Heart rate strap"}],
        "streamDeckLayouts": [],
        "djiDevices": [
            {"id": device["id"], "name": device["name"]} for device in settings["djiDevices"]["devices"]
        ],
        "appleVoices": [
            {
                "language": "en",
                "voices": [
                    {
                        "name": "Samantha",
                        "identifier": "com.apple.voice.compact.en-US.Samantha",
                        "language": "en-US",
                    }
                ],
            }
        ],
        "showAllSettings": True,
        "isPhone": True,
        "forceSceneSwitchTransition": False,
        "workoutActive": False,
        "inactiveVideoSourceSceneIds": [],
        "canvasSize": {"width": 1920, "height": 1080},
    }
