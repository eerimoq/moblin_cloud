"""Pretends to be Moblin's remote control streamer and Moblin Cloud, for running the system tests without a device."""

import argparse
import base64
import copy
import io
import itertools
import json
import logging
import random
import struct
import threading
import time
import uuid
import zipfile
import zlib
from typing import Any

from websockets.sync.client import ClientConnection
from websockets.sync.client import connect

from .fake_moblin_database import database
from .fake_moblin_database import editor_options
from .fake_moblin_database import scene_widget as new_scene_widget
from .fake_moblin_database import video_sources
from .fake_moblin_ingests import is_known as is_known_ingests
from .fake_moblin_ingests import shown as shown_ingests
from .fake_moblin_ingests import updated as updated_ingests

LOGGER = logging.getLogger(__name__)


OK: dict = {"ok": {}}
ERROR: dict = {"error": {}}


STREAM_SECRETS = [
    ["url"],
    ["obsWebSocketUrl"],
    ["obsWebSocketPassword"],
    ["realtimeIrlBaseUrl"],
    ["realtimeIrlPushKey"],
    ["discordSnapshotWebhook"],
    ["discordChatBotSnapshotWebhook"],
    ["goLiveNotificationDiscordWebhookUrl"],
    ["whip", "headers"],
    ["previewStream", "url"],
]
CHAT_SECRETS = [
    ["ttsMonster", "apiToken"],
    ["elevenLabs", "apiKey"],
    ["botCommandAi", "baseUrl"],
    ["botCommandAi", "apiKey"],
]
CHAT_RANGES = {
    "fontSize": (10, 50),
    "bigGifScale": (1, 10),
    "height": (0.2, 1),
    "width": (0.2, 1),
    "bottomPoints": (0, 200),
    "maximumAge": (1, float("inf")),
    "textToSpeechSayVolume": (0.3, 1),
    "textToSpeechRate": (0.3, 0.6),
    "textToSpeechPauseBetweenMessages": (0.5, 15),
}
AUDIO_DEFAULTS = {
    "gainDb": 0.0,
    "preferStereoMic": False,
    "bluetoothOutputOnly": True,
    "mixerSampleRate": 48000,
    "mixerChannels": "Mono",
}
AUDIO_MIXER: dict[str, list] = {"mixerSampleRate": [48000, 44100], "mixerChannels": ["Mono", "Stereo"]}
AUDIO_CHANNELS = {"channel1": 0, "channel2": 1}
AUDIO_RANGES: dict[str, tuple[float, float]] = {"gainDb": (0, 24)}
AUDIO_CHANNEL_RANGES: dict[str, tuple[float, float]] = {
    "channel1": (-1, float("inf")),
    "channel2": (-1, float("inf")),
}
DISPLAY_DEFAULTS = {
    "bigAudioLevelMeter": False,
    "zoomAndSceneButtonsLayout": "Stacked",
    "zoomAndSceneBigButtons": False,
    "externalDisplayContent": "Stream",
    "lowBitrateWarning": True,
    "startStopRecordingConfirmations": True,
    "vibrate": False,
    "autoRotateToPortrait": False,
    "portrait": False,
    "portraitVideoOffsetFromTop": 0.0,
    "streamButtonColor": {"red": 255, "green": 59, "blue": 48},
}
DISPLAY_PICKS = {
    "zoomAndSceneButtonsLayout": ["Stacked", "One row", "Vertical zoom", "Vertical scenes", "Vertical"],
    "externalDisplayContent": ["Stream", "Clean stream", "Chat", "Mirror"],
}
DISPLAY_RANGES: dict[str, tuple[float, float]] = {"portraitVideoOffsetFromTop": (0, 1)}
DISPLAY_QUICK_BUTTONS = {"twoColumns": True, "bigButtons": False, "showName": True, "enableScroll": True}
DISPLAY_SHOW_OFF = ["stream", "zoom", "zoomSlider", "microphone", "cameras", "location", "bondingRtts", "cpu"]
DISPLAY_BUTTON_STATES = {"Torch": "torchOn", "Mute": "muted", "Record": "recording"}
DISPLAY_BUTTON_COLOR = {"red": 63, "green": 63, "blue": 63}
CAMERA_DEFAULTS = {
    "tapToFocus": False,
    "videoStabilizationMode": "Off",
    "mirrorFrontCamera": "Stream and screen",
    "alwaysAttachCameraPreview": False,
    "alwaysAttachPhotoShoot": False,
    "controlsEnabled": False,
    "fixedHorizon": False,
}
MACRO_ACTION_FIELDS = {
    "Scene": ["sceneId"],
    "Zoom": ["zoomX"],
    "Filters": ["filters"],
    "Reaction": ["reaction"],
    "Enable/disable scenes": ["sceneIds"],
    "Record": ["record"],
    "Mute": ["mute"],
    "Torch": ["torch"],
    "Auto scene switcher": ["autoSceneSwitcherId"],
    "DJI devices": ["djiDevices"],
    "Move to gimbal preset": ["gimbalPresetId"],
    "Send chat message": ["chatMessage"],
    "Notification": ["notificationMessage"],
    "Play sound": ["soundId"],
    "Delay": ["delay"],
    "Wait for event": ["event", "eventMinimumAmount", "eventText", "eventSceneId"],
    "If": ["ifValue", "ifComparison", "ifOtherValue", "ifRunCount"],
    "Macro": ["macroId"],
}
WIDGET_FIELDS = {
    "Text": ["text"],
    "Browser": ["browser"],
    "Map": ["map"],
    "Scene": ["scene"],
    "QR code": ["qrCode"],
    "Alerts": ["alerts"],
    "Video source": ["videoSource"],
    "Scoreboard": ["scoreboard"],
    "VTuber": ["vTuber"],
    "PNGTuber": ["pngTuber"],
    "Snapshot": ["snapshot"],
    "Chat": ["chat"],
    "Chat emote combo": ["chatEmoteCombo"],
    "Slideshow": ["slideshow"],
    "Wheel of luck": ["wheelOfLuck"],
    "Bingo card": ["bingoCard"],
    "Pomodoro timer": ["pomodoroTimer"],
}
EFFECT_FIELDS = {
    kind: [kind]
    for kind in ["removeBackground", "shape", "dewarp360", "anamorphicLens", "lut", "opacity", "mask"]
}
WHEEL_OPTION_FIELDS = {
    "Scene": ["sceneId"],
    "Widget": ["widgetId"],
    "Gimbal preset": ["gimbalPresetId"],
    "Gimbal animate": ["gimbalMotion"],
    "Macro": ["macroId"],
    "Stream deck layout": ["streamDeckLayoutId"],
    "Play sound": ["soundId"],
}
VIDEO_SOURCE_FIELDS = {
    "cameraPosition",
    "backCameraId",
    "frontCameraId",
    "rtmpCameraId",
    "srtlaCameraId",
    "srtClientCameraId",
    "ristCameraId",
    "rtspCameraId",
    "whipCameraId",
    "whepCameraId",
    "mobcamCameraId",
    "mediaPlayerCameraId",
    "screenCaptureCameraId",
    "externalCameraId",
    "externalCameraName",
    "rotation",
    "trackFaceEnabled",
    "trackFaceZoom",
    "faceEffectsEnabled",
    "mirror",
}
CAMERA_PICKS = {
    "videoStabilizationMode": ["Off", "Standard", "Cinematic", "Cinematic extended enhanced"],
    "mirrorFrontCamera": ["Stream and screen", "Screen only", "Off"],
}
CAMERA_COLOR_SPACES = ["Standard RGB", "P3 D65", "HLG BT2020", "Apple Log", "Apple Log 2"]
CAMERA_SUPPORTED_COLOR_SPACES = ["Standard RGB", "P3 D65", "HLG BT2020"]
CAMERA_ZOOM_X = {"back": (0.5, 15.0), "front": (1.0, 5.0)}
CAMERA_ZOOM_COLOR = {"red": 142, "green": 142, "blue": 147, "opacity": 0.6}
LOCATION_DEFAULTS = {
    "enabled": False,
    "resetWhenGoingLive": False,
    "desiredAccuracy": {"best": {}},
    "distanceFilter": {"none": {}},
}
LOCATION_PICKS = {
    "desiredAccuracy": ["best", "nearestTenMeters", "hundredMeters"],
    "distanceFilter": [
        "none",
        "oneMeter",
        "threeMeters",
        "fiveMeters",
        "tenMeters",
        "twentyMeters",
        "fiftyMeters",
        "hundredMeters",
        "twoHundredMeters",
    ],
}
LOCATION_SPLIT_DATA = ["splitDistance", "splitAltitudeAscent", "splitAltitudeDescent"]
LOCATION_DATA = ["distance", "altitudeAscent", "altitudeDescent", *LOCATION_SPLIT_DATA]
CHAT_PHONE_ONLY = [
    "predefinedMessages",
    "predefinedMessagesFilter",
    "activityFeedHeight",
    "showFirstTimeChatterMessage",
    "showNewFollowerMessage",
]
REACTIONS = {
    "fireworks",
    "balloons",
    "hearts",
    "confetti",
    "lasers",
    "rain",
    "glasses",
    "sparkle",
    "pope",
    "pizzaChef",
    "clown",
    "poop",
    "dragon",
    "megaCook",
    "swarmIt",
}
FILTERS = {
    "pixellate",
    "movie",
    "grayScale",
    "sepia",
    "triple",
    "twin",
    "fourThree",
    "crt",
    "pinch",
    "whirlpool",
    "poll",
    "blurFaces",
    "privacy",
    "beauty",
    "moblinInMouth",
    "cameraMan",
}
MACRO_FILTERS = {
    "Movie",
    "4:3",
    "CRT",
    "Gray scale",
    "Sepia",
    "Triple",
    "Twin",
    "Pixellate",
    "Whirlpool",
    "Pinch",
    "Blur faces",
    "Privacy",
    "Moblin in mouth",
    "Beauty filter",
    "Camera man",
    "Poll",
}
WIDGET_SECRETS = [
    ["alerts", "ai", "baseUrl"],
    ["alerts", "ai", "apiKey"],
    ["alerts", "ttsMonster", "apiToken"],
]


def get_path(item: dict, path: list[str]) -> Any:
    for key in path:
        if not isinstance(item, dict) or key not in item:
            return None
        item = item[key]
    return item


def set_path(item: dict, path: list[str], value: Any):
    for key in path[:-1]:
        if not isinstance(item.get(key), dict):
            if value is None:
                return
            item[key] = {}
        item = item[key]
    if value is None:
        item.pop(path[-1], None)
    else:
        item[path[-1]] = value


def same_id(first: str, second: str) -> bool:
    return first.upper() == second.upper()


def find(items: list[dict], item_id: str) -> dict | None:
    return next((item for item in items if same_id(item["id"], item_id)), None)


REFUSED: Any = object()


def element_id(element: Any, key: str = "id") -> str | None:
    if isinstance(element, dict) and isinstance(element.get(key), str):
        return element[key]
    return None


def is_enum_case(value: Any) -> bool:
    return isinstance(value, dict) and list(value.values()) == [{}]


def unused_fields(all_fields: dict[str, list[str]], used_by: str | None) -> set[str]:
    return {field for name, fields in all_fields.items() if name != used_by for field in fields}


def has_unused_fields(all_fields: dict[str, list[str]], item: dict, used_by: str | None) -> bool:
    return bool(item.keys() & unused_fields(all_fields, used_by))


def used_fields(all_fields: dict[str, list[str]], item: dict, used_by: str | None) -> dict:
    unused = unused_fields(all_fields, used_by)
    return {key: value for key, value in item.items() if key not in unused}


def list_has_unused_fields(
    all_fields: dict[str, list[str]], items: list[dict], sent: list[dict], key: str
) -> bool:
    return any(has_unused_fields(all_fields, item, (find(items, item["id"]) or {}).get(key)) for item in sent)


def has_refused_widget_fields(widget: dict, sent: dict) -> bool:
    return (
        has_unused_fields(WIDGET_FIELDS, sent, widget.get("type", "Text"))
        or not (sent.get("videoSource") or {}).keys() <= VIDEO_SOURCE_FIELDS
        or list_has_unused_fields(
            EFFECT_FIELDS, widget.get("effects") or [], sent.get("effects") or [], "type"
        )
        or list_has_unused_fields(
            WHEEL_OPTION_FIELDS,
            get_path(widget, ["wheelOfLuck", "options"]) or [],
            get_path(sent, ["wheelOfLuck", "options"]) or [],
            "function",
        )
    )


def used_widget_fields(widget: dict) -> dict:
    widget = used_fields(WIDGET_FIELDS, widget, widget.get("type", "Text"))
    if "effects" in widget:
        widget["effects"] = [
            used_fields(EFFECT_FIELDS, effect, effect.get("type")) for effect in widget["effects"]
        ]
    options = get_path(widget, ["wheelOfLuck", "options"])
    if options is not None:
        widget["wheelOfLuck"] = {
            **widget["wheelOfLuck"],
            "options": [
                used_fields(WHEEL_OPTION_FIELDS, option, option.get("function")) for option in options
            ],
        }
    return widget


def merge_patch(value: Any, patch: Any) -> Any:
    replaces = is_enum_case(value) and is_enum_case(patch)
    if isinstance(value, dict) and isinstance(patch, dict) and not replaces:
        merged = dict(value)
        for name, member in patch.items():
            refused = name == "textToSpeechLanguageVoices" and member is None
            member = merge_patch(merged.get(name), member)
            if refused or member is REFUSED:
                return REFUSED
            if member is None:
                merged.pop(name, None)
            else:
                merged[name] = member
        return merged
    if isinstance(value, list) and isinstance(patch, list):
        return merge_patch_list(value, patch)
    if value is None or patch is None or replaces:
        return patch
    kinds: list[type | tuple[type, ...]] = [bool, (int, float), str]
    kind = next((kind for kind in kinds if isinstance(value, kind)), None)
    if kind is not None and isinstance(patch, kind) and isinstance(patch, bool) == isinstance(value, bool):
        return patch
    return REFUSED


def merge_patch_list(elements: list, patch: list) -> Any:
    keys = [key for key in ["id", "type"] if all(element_id(element, key) for element in elements)]
    if not elements or not keys:
        return patch
    ids = [element_id(element, keys[0]) for element in elements]
    patch_ids = [element_id(element, keys[0]) for element in patch]
    if None in patch_ids or len(set(patch_ids)) != len(patch_ids):
        return REFUSED
    merged = []
    for patch_id, element in zip(patch_ids, patch):
        if patch_id in ids:
            element = merge_patch(elements[ids.index(patch_id)], element)
            if element is REFUSED:
                return REFUSED
        merged.append(element)
    return merged


def in_ranges(old: dict, new: dict, ranges: dict[str, tuple[float, float]]) -> bool:
    return all(new[key] == old[key] or low <= new[key] <= high for key, (low, high) in ranges.items())


def changed_to_blank(old: list[dict], new: list[dict], key: str) -> bool:
    return any(
        item.get(key, "").strip() == "" and item.get(key, "") != (find(old, item["id"]) or {}).get(key)
        for item in new
    )


def valid_alerts(old: dict | None, widget: dict) -> bool:
    return not any(
        changed_to_blank(get_path(old or {}, path) or [], get_path(widget, path) or [], key)
        for path, key in [
            (["alerts", "chatBot", "commands"], "name"),
            (["alerts", "speechToText", "strings"], "string"),
        ]
    )


def all_alerts(widget: dict | None) -> list[dict]:
    alerts = (widget or {}).get("alerts", {})
    singles = [
        ("twitch", "follows"),
        ("twitch", "subscriptions"),
        ("twitch", "raids"),
        ("kick", "subscriptions"),
        ("kick", "giftedSubscriptions"),
        ("kick", "hosts"),
        ("kick", "rewards"),
        ("moblinCloud", "tips"),
    ]
    lists = [
        ("twitch", "cheerBits"),
        ("kick", "kickGifts"),
        ("chatBot", "commands"),
        ("speechToText", "strings"),
    ]
    found = [get_path(alerts, list(path)) for path in singles]
    for path in lists:
        found += [item.get("alert") for item in get_path(alerts, list(path)) or []]
    return [alert for alert in found if isinstance(alert, dict)]


def fix_new_alerts(old: dict | None, widget: dict, gallery: dict):
    known = [alert.get("id", "").upper() for alert in all_alerts(old)]
    images = gallery["bundledImages"] + gallery.get("customImages", [])
    sounds = gallery["bundledSounds"] + gallery.get("customSounds", [])
    for alert in all_alerts(widget):
        if alert.get("id", "").upper() in known:
            continue
        if find(images, alert.get("imageId") or "") is None:
            alert["imageId"] = gallery["bundledImages"][0]["id"]
        if alert.get("soundId") is not None and find(sounds, alert["soundId"]) is None:
            alert["soundId"] = gallery["bundledSounds"][0]["id"]


def index_of(items: list[dict], item_id: str) -> int | None:
    return next((index for index, item in enumerate(items) if same_id(item["id"], item_id)), None)


def wheel_of(options: list[dict] | None) -> dict | None:
    if options is None:
        return None
    return {"options": [{"text": option["text"], "weight": option["weight"]} for option in options]}


def wheel_widget(options: list[dict]) -> dict:
    return {
        "id": str(uuid.uuid4()).upper(),
        "name": "Wheel",
        "type": "Wheel of luck",
        "enabled": True,
        "effects": [],
        "wheelOfLuck": {"advanced": False, "options": options},
    }


def png(width: int, height: int, rows: bytes) -> bytes:
    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(rows, 6))
        + chunk(b"IEND", b"")
    )


class FakeMoblin:
    def __init__(
        self,
        url: str | None,
        api_url: str,
        key: str | None = None,
        device_id: str | None = None,
        reconnect_delay: float = 1,
        push_interval: float = 1,
    ):
        self.url = url
        self.api_url = api_url
        self.key = key
        self.device_id = device_id or str(uuid.uuid4()).upper()
        self.reconnect_delay = reconnect_delay
        self.push_interval = push_interval
        self.icon = "AppIcon"
        self.ids = {
            name: str(uuid.uuid4()).upper()
            for name in [
                "C1",
                "C2",
                "C3",
                "B1",
                "B2",
                "Z1",
                "Z2",
                "Z3",
                "L1",
                "L2",
                "L3",
                "L4",
                "R1",
                "P1",
                "P2",
                "S1",
                "S2",
                "A1",
                "CF1",
                "CN1",
                "CC1",
                "CA1",
                "CP1",
                "M1",
                "M2",
                "MA1",
                "GP1",
                "D1",
                "W1",
                "W2",
                "W3",
                "W4",
                "W5",
                "W6",
                "SW1",
                "SW2",
                "SW3",
                "SW4",
                "SW5",
                "SW6",
                "SW7",
                "G1",
                "G2",
                "G3",
                "G4",
                "G5",
                "G6",
                "L1",
                "H1",
                "I1",
                "I2",
                "I3",
                "N1",
                "N2",
            ]
        }
        self.database = database(self.ids, self.icon)
        self.filters: dict[str, bool] = {}
        self.state: dict[str, Any] = {
            "scene": self.ids["C1"],
            "autoSceneSwitcher": {},
            "mic": "built-in",
            "bitrate": self.ids["B1"],
            "zoom": 1.0,
            "zoomPreset": self.ids["Z1"],
            "zoomCamera": {"position": "back", "minX": 0.5, "maxX": 15.0},
            "debugLogging": False,
            "streaming": True,
            "recording": False,
            "previewStream": False,
            "muted": False,
            "stealthMode": False,
            "torchOn": False,
            "torchLevel": 1.0,
            "gimbalTracking": False,
            "filters": [],
            "macros": [
                {"id": macro["id"], "name": macro["name"], "running": False}
                for macro in self.database["macros"]["macros"]
            ],
            "gimbalPresets": [
                {"id": preset["id"], "name": preset["name"]} for preset in self.database["gimbal"]["presets"]
            ],
        }
        self.priorities_enabled = False
        self.priorities = [
            {"id": self.ids["P1"], "name": "Cellular", "priority": 1, "enabled": True},
            {"id": self.ids["P2"], "name": "WiFi", "priority": 1, "enabled": True},
        ]
        self.controls: list[dict] = []
        self.running: set[tuple[str, str]] = set()
        self.platform_actions: list[dict] = []
        self.refuse_tips = False
        self._status_requested = threading.Event()
        self._status_thread: threading.Thread | None = None
        self._status_sent: dict = {}
        self._preview_requested = threading.Event()
        self._preview_thread: threading.Thread | None = None
        self.handled_request_ids: set[str] = set()
        self._own_requests: dict[int, tuple[threading.Event, list[dict]]] = {}
        self._next_own_request_id = 0
        self.media_playing: dict | None = None
        self.media_last_ended: dict | None = None
        self.media_seconds: float | None = None
        self._media_lock = threading.RLock()
        self._stopped = threading.Event()
        self._lock = threading.Lock()
        self._websockets: dict[str, ClientConnection] = {}
        self._threads = [
            threading.Thread(target=self.run, args=("control", self.control_url), daemon=True),
            threading.Thread(target=self.run, args=("cloud", self.cloud_url), daemon=True),
        ]

    def start(self):
        for thread in self._threads:
            thread.start()

    def stop(self):
        self._stopped.set()
        self._status_requested.clear()
        self._preview_requested.clear()
        self.close("control")
        self.close("cloud")
        for thread in self._threads:
            thread.join(timeout=5)

    def close(self, name: str):
        with self._lock:
            websocket = self._websockets.get(name)
        if websocket is not None:
            websocket.close()

    def control_url(self) -> str | None:
        return self.url

    def cloud_url(self) -> str | None:
        if self.key is None:
            return None
        return f"{self.api_url.replace('http', 'ws', 1)}/remote-control/streamer/{self.key}"

    def run(self, name: str, url_of):
        while not self._stopped.is_set():
            url = url_of()
            if url is not None:
                try:
                    with connect(url, max_size=None, open_timeout=10) as websocket:
                        with self._lock:
                            self._websockets[name] = websocket
                        LOGGER.debug("Connected to %s", url)
                        self.serve(name, websocket)
                except Exception as error:
                    LOGGER.debug("Disconnected from %s: %s", url, error)
                finally:
                    with self._lock:
                        self._websockets.pop(name, None)
                    if name == "cloud":
                        self._status_requested.clear()
                        self._preview_requested.clear()
            self._stopped.wait(self.reconnect_delay)

    def serve(self, name: str, websocket: ClientConnection):
        for text in websocket:
            message = json.loads(text)
            if "hello" in message:
                self.send(
                    websocket,
                    {"identify": {"streamerId": self.device_id, "authentication": "fake"}},
                )
            elif "identified" in message:
                if name == "cloud":
                    self.send(websocket, {"event": {"data": {"wheelOfLuck": {"wheel": self.wheel()}}}})
                    self.send(websocket, {"event": {"data": {"icon": {"id": self.icon}}}})
                    self.send(websocket, {"event": {"data": {"mediaShare": {"state": self.media()}}}})
                    self.send(websocket, {"event": {"data": {"live": {"on": self.state["streaming"]}}}})
            elif "response" in message:
                response = message["response"]
                with self._lock:
                    own = self._own_requests.pop(response["id"], None)
                if own is not None:
                    own[1].append(response)
                    own[0].set()
            elif "request" in message:
                request = message["request"]
                result, data = self.handle(request["data"])
                response = {"id": request["id"], "result": result}
                if data is not None:
                    response["data"] = data
                self.send(websocket, {"response": response})

    def cloud_widget(self, kind: str, key: str) -> dict | None:
        widget_id = self.database["moblinCloud"][key]
        if widget_id is None:
            return None
        widget = find(self.database["widgets"], widget_id)
        return widget if widget is not None and widget["type"] == kind else None

    def wheel(self) -> dict | None:
        widget = self.cloud_widget("Wheel of luck", "wheelOfLuckWidgetId")
        return wheel_of(widget["wheelOfLuck"]["options"]) if widget is not None else None

    def send_wheel(self):
        with self._lock:
            websocket = self._websockets.get("cloud")
        if websocket is not None:
            self.send(websocket, {"event": {"data": {"wheelOfLuck": {"wheel": self.wheel()}}}})

    def change_wheel(self, options: list[dict] | None):
        cloud = self.database["moblinCloud"]
        if options is None:
            cloud["wheelOfLuckWidgetId"] = None
        else:
            widget = self.cloud_widget("Wheel of luck", "wheelOfLuckWidgetId") or next(
                (widget for widget in self.database["widgets"] if widget["type"] == "Wheel of luck"), None
            )
            if widget is None:
                widget = wheel_widget(options)
                self.database["widgets"].append(widget)
            widget["wheelOfLuck"]["options"] = options
            cloud["wheelOfLuckWidgetId"] = widget["id"]
        self.send_wheel()

    def media(self) -> dict:
        if self.cloud_widget("Browser", "mediaShareWidgetId") is None:
            return {"unavailable": {}}
        with self._media_lock:
            if self.media_playing is not None:
                return {"playing": {"requestId": self.media_playing["requestId"]}}
            if self.media_last_ended is not None:
                return {"idle": {"lastEnded": self.media_last_ended}}
            return {"idle": {}}

    def send_media(self):
        self.send_event({"mediaShare": {"state": self.media()}})

    def change_media(self, on: bool):
        widget = next((widget for widget in self.database["widgets"] if widget["type"] == "Browser"), None)
        self.database["moblinCloud"]["mediaShareWidgetId"] = (
            widget["id"] if on and widget is not None else None
        )
        self.send_media()

    def play_media(self, playing: dict):
        with self._media_lock:
            if self.cloud_widget("Browser", "mediaShareWidgetId") is None:
                return
            self.media_playing = playing
            if self.media_seconds is not None:
                seconds = min(self.media_seconds, playing["kind"]["mediaShare"]["duration"])
                timer = threading.Timer(seconds, self.finish_media, [playing["requestId"]])
                timer.daemon = True
                timer.start()
        self.send_media()

    def finish_media(self, request_id: str | None = None, reason: str = "finished") -> bool:
        with self._media_lock:
            playing = self.media_playing
            if playing is None or request_id not in (None, playing["requestId"]):
                return False
            self.media_last_ended = {"requestId": playing["requestId"], "reason": {reason: {}}}
            self.media_playing = None
        self.send_media()
        return True

    def change_icon(self, icon: str):
        self.icon = icon
        self.database["iconImage"] = icon
        with self._lock:
            websocket = self._websockets.get("cloud")
        if websocket is not None:
            self.send(websocket, {"event": {"data": {"icon": {"id": self.icon}}}})

    def send(self, websocket: ClientConnection, message: dict):
        with self._lock:
            websocket.send(json.dumps(message))

    def send_cloud(self, message: dict):
        with self._lock:
            websocket = self._websockets.get("cloud")
        if websocket is not None:
            try:
                self.send(websocket, message)
            except Exception as error:
                LOGGER.debug("Could not send: %s", error)

    def send_event(self, data: dict):
        self.send_cloud({"event": {"data": data}})

    def request(self, data: dict, timeout: float = 10) -> dict:
        """Asks the backend like Moblin does, and returns its response."""
        answered = threading.Event()
        responses: list[dict] = []
        with self._lock:
            self._next_own_request_id += 1
            request_id = self._next_own_request_id
            self._own_requests[request_id] = (answered, responses)
        self.send_cloud({"request": {"id": request_id, "data": data}})
        if not answered.wait(timeout):
            raise TimeoutError(f"The backend did not answer {next(iter(data))} in {timeout} seconds.")
        return responses[0]

    def change_state(self, **changes):
        changes = {key: value for key, value in changes.items() if self.state.get(key) != value}
        self.state.update(changes)
        if changes and self._status_requested.is_set():
            self.send_event({"state": {"data": changes}})
        if "streaming" in changes:
            self.send_event({"live": {"on": changes["streaming"]}})

    def enabled_stream(self) -> dict:
        return next(stream for stream in self.database["streams"] if stream["enabled"])

    def enabled_scenes(self) -> list[dict]:
        return [scene for scene in self.database["scenes"] if scene.get("enabled", True)]

    def is_last_enabled_scene(self, scene: dict) -> bool:
        return scene.get("enabled", True) and len(self.enabled_scenes()) == 1

    def scenes_changed(self):
        selected = self.state["scene"]
        enabled = self.enabled_scenes()
        if enabled and not any(same_id(scene["id"], selected) for scene in enabled):
            self.change_state(scene=enabled[0]["id"].upper())

    def remove_dead_scene_widgets(self):
        for scene in self.database["scenes"]:
            scene["widgets"] = [
                scene_widget
                for scene_widget in scene.get("widgets", [])
                if find(self.database["widgets"], scene_widget.get("widgetId", "")) is not None
            ]

    def scene_request(self, kind: str, body: dict) -> tuple[dict, dict | None] | None:
        handlers = {
            "getScenes": lambda: (OK, {"getScenes": {"scenes": self.database["scenes"]}}),
            "getWidgets": lambda: (
                OK,
                {
                    "getWidgets": {
                        "widgets": [
                            self.shown(WIDGET_SECRETS, widget, body) for widget in self.database["widgets"]
                        ]
                    }
                },
            ),
            "getVideoSources": lambda: (OK, {"getVideoSources": {"videoSources": video_sources()}}),
            "getAlertsMediaGallery": lambda: (OK, {"getAlertsMediaGallery": {"gallery": self.gallery()}}),
            "getEditorOptions": lambda: (
                OK,
                {"getEditorOptions": {"options": editor_options(self.ids, self.database)}},
            ),
            "createScene": lambda: self.create_item("scenes", body["scene"]),
            "createWidget": lambda: self.create_widget(
                self.created(WIDGET_SECRETS, body["widget"], body), body["widget"], body["sceneIds"]
            ),
            "updateScene": lambda: self.update_item("scenes", body["scene"]),
            "updateWidget": lambda: self.update_widget(
                self.kept(
                    WIDGET_SECRETS, body["widget"], find(self.database["widgets"], body["widget"]["id"]), body
                ),
                body["widget"],
            ),
            "patchScene": lambda: self.patch_item(
                self.database["scenes"], [], body, lambda scene: self.update_item("scenes", scene)
            ),
            "patchWidget": lambda: self.patch_item(
                self.database["widgets"],
                WIDGET_SECRETS,
                body,
                lambda widget: self.update_widget(widget, body["patch"]),
            ),
            "deleteScene": lambda: self.delete_item("scenes", body["id"]),
            "deleteWidget": lambda: self.delete_item("widgets", body["id"]),
            "setScoreboardPlayers": lambda: self.set_scoreboard_players(body["players"]),
            "getVideoSourceSnapshot": lambda: self.get_video_source_snapshot(body["id"]),
            **self.stream_handlers(body),
            "getChat": lambda: (
                OK,
                {"getChat": {"chat": self.shown(CHAT_SECRETS, self.database["chat"], body)}},
            ),
            "updateChat": lambda: self.update_chat(
                self.kept(CHAT_SECRETS, body["chat"], self.database["chat"], body)
            ),
            "patchChat": lambda: self.patch(self.database["chat"], CHAT_SECRETS, body, self.update_chat),
            "getAudio": lambda: (OK, {"getAudio": {"audio": self.database["audio"]}}),
            "updateAudio": lambda: self.update_audio(body["audio"]),
            "patchAudio": lambda: self.patch(self.database["audio"], [], body, self.update_audio),
            "getDisplay": lambda: (OK, {"getDisplay": {"display": self.database["display"]}}),
            "updateDisplay": lambda: self.update_display(body["display"]),
            "patchDisplay": lambda: self.patch_display(body),
            "getCamera": lambda: (OK, {"getCamera": {"camera": self.database["camera"]}}),
            "updateCamera": lambda: self.update_camera(body["camera"]),
            "patchCamera": lambda: self.patch_camera(body),
            "getLocation": lambda: (OK, {"getLocation": {"location": self.location(body["secrets"])}}),
            "updateLocation": lambda: self.update_location(body["location"], body["secrets"]),
            "patchLocation": lambda: self.patch_location(body),
            "resetLocationData": lambda: self.reset_location_data(body["split"]),
            "getIngests": lambda: (
                OK,
                {"getIngests": {"ingests": shown_ingests(self.database["ingests"], body["secrets"])}},
            ),
            "updateIngests": lambda: self.update_ingests(body["ingests"], body["secrets"]),
            "patchIngests": lambda: self.patch_ingests(body),
            "getMacros": lambda: (OK, {"getMacros": {"macros": self.database["macros"]["macros"]}}),
            "createMacro": lambda: self.create_macro(body["macro"]),
            "updateMacro": lambda: self.update_macro(body["macro"], body["macro"]),
            "patchMacro": lambda: self.patch_item(
                self.database["macros"]["macros"],
                [],
                body,
                lambda macro: self.update_macro(macro, body["patch"]),
            ),
            "deleteMacro": lambda: self.delete_macro(body["id"]),
            "setMacrosOrder": lambda: self.set_macros_order(body["ids"]),
            "platformAction": lambda: self.platform_action(body["platform"], body["action"]),
        }
        handler = handlers.get(kind)
        return handler() if handler is not None else None

    def platform_action(self, platform: str, action: dict) -> tuple[dict, dict | None]:
        [(name, arguments)] = action.items()
        result = "ok"
        if name in ("createPoll", "createPrediction"):
            if (platform, name) in self.running:
                result = "refused"
            self.running.add((platform, name))
        elif "nobody" in (arguments.get("user"), arguments.get("channel")):
            result = "refused"
        if result == "ok":
            self.platform_actions.append({platform: action})
        return OK, {"platformAction": {"result": result}}

    def stream_handlers(self, body: dict) -> dict:
        return {
            "getStream": lambda: self.get_stream(body["id"], body),
            "createStream": lambda: self.create_stream(self.created(STREAM_SECRETS, body["stream"], body)),
            "updateStream": lambda: self.update_stream(
                self.kept(
                    STREAM_SECRETS, body["stream"], find(self.database["streams"], body["stream"]["id"]), body
                )
            ),
            "patchStream": lambda: self.patch_item(
                self.database["streams"], STREAM_SECRETS, body, self.update_stream
            ),
            "deleteStream": lambda: self.delete_stream(body["id"]),
        }

    def get_stream(self, stream_id: str, body: dict) -> tuple[dict, dict | None]:
        stream = find(self.database["streams"], stream_id)
        if stream is None:
            return ERROR, None
        return OK, {"getStream": {"stream": self.shown(STREAM_SECRETS, stream, body)}}

    @staticmethod
    def shown(secrets: list[list[str]], item: dict, body: dict) -> dict:
        if body["secrets"]:
            return item
        shown = copy.deepcopy(item)
        for path in secrets:
            set_path(shown, path, None)
        for path in [["url"], ["previewStream", "url"]]:
            url = get_path(item, path)
            if isinstance(url, str) and "://" in url:
                set_path(shown, path, url.split("://")[0] + "://")
        for destination in get_path(shown, ["multiStreaming", "destinations"]) or []:
            url = destination.get("url")
            destination["url"] = url.split("://")[0] + "://" if isinstance(url, str) and "://" in url else ""
        return shown

    @staticmethod
    def kept(secrets: list[list[str]], item: dict, old: dict | None, body: dict) -> dict:
        if body["secrets"]:
            return item
        kept = copy.deepcopy(item)
        for path in secrets:
            set_path(kept, path, get_path(old or {}, path))
        return kept

    def patch_item(
        self, items: list[dict], secrets: list[list[str]], body: dict, update: Any
    ) -> tuple[dict, dict | None]:
        old = find(items, body["id"])
        if old is None:
            return ERROR, None
        return self.patch(old, secrets, body, update)

    def patch(self, old: dict, secrets: list[list[str]], body: dict, update: Any) -> tuple[dict, dict | None]:
        patched = merge_patch(old, body["patch"]) if isinstance(body["patch"], dict) else REFUSED
        if patched is REFUSED or patched.get("id") != old.get("id"):
            return ERROR, None
        return update(self.kept(secrets, patched, old, {"secrets": body.get("secrets", True)}))

    @staticmethod
    def created(secrets: list[list[str]], item: dict, body: dict) -> dict:
        created = FakeMoblin.kept(secrets, item, None, body)
        if not body["secrets"] and secrets is STREAM_SECRETS:
            created["url"] = "srt://my_public_ip:4000"
        return created

    def stream_name_taken(self, stream: dict) -> bool:
        return any(
            other["name"] == stream["name"] and not same_id(other["id"], stream["id"])
            for other in self.database["streams"]
        )

    def create_stream(self, stream: dict) -> tuple[dict, dict | None]:
        streams = self.database["streams"]
        if find(streams, stream["id"]) is not None or self.stream_name_taken(stream):
            return ERROR, None
        name = stream.get("name") or "My stream"
        number = 1
        while any(other["name"] == name for other in streams):
            name = f"My stream {number}"
            number += 1
        streams.append({**stream, "name": name, "enabled": False})
        return OK, None

    def update_stream(self, stream: dict) -> tuple[dict, dict | None]:
        streams = self.database["streams"]
        index = index_of(streams, stream["id"])
        if index is None or not stream.get("name") or self.stream_name_taken(stream):
            return ERROR, None
        old = streams[index]
        busy = self.state["streaming"] or self.state["recording"]
        if busy and stream.get("url", old.get("url")) != old.get("url"):
            return ERROR, None
        streams[index] = {**stream, "id": old["id"], "enabled": old["enabled"]}
        return OK, None

    @staticmethod
    def valid_permissions(old: dict, new: dict) -> bool:
        tier = new.get("minimumSubscriberTier", 1)
        cooldown = new.get("cooldown")
        return (tier == old.get("minimumSubscriberTier", 1) or tier in [1, 2, 3]) and (
            cooldown == old.get("cooldown") or cooldown in [None, 1, 2, 3, 5, 10, 15, 30, 60]
        )

    @staticmethod
    def valid_alias(old: list[dict], new: dict) -> bool:
        old_alias = find(old, new["id"]) or {"alias": "!myalias", "replacement": "!moblin"}
        alias = new.get("alias", "")
        replacement = new.get("replacement", "")
        return (
            alias == old_alias.get("alias")
            or (
                alias.startswith("!")
                and len(alias) > 1
                and not alias.startswith("!moblin")
                and len(alias.split(" ")) == 1
            )
        ) and (
            replacement == old_alias.get("replacement")
            or (replacement.startswith("!moblin") and len(replacement.split()) > 1)
        )

    def valid_chat(self, chat: dict) -> bool:
        old = self.database["chat"]
        lists = [
            chat.get("usernamesToIgnore", []),
            chat.get("nicknames", {}).get("nicknames", []),
            chat.get("customCommands", []),
            chat.get("aliases", []),
        ]
        urls = [
            get_path(chat, ["botCommandAi", "baseUrl"]),
            get_path(chat, ["botCommandSnapshot", "webRemoteControlUrl"]),
        ]
        commands = chat.get("botCommandPermissions", {})
        old_commands = old.get("botCommandPermissions", {})
        return (
            all(
                key not in chat or chat[key] == old.get(key) or low <= chat[key] <= high
                for key, (low, high) in CHAT_RANGES.items()
            )
            and all(len({item["id"].upper() for item in items}) == len(items) for items in lists)
            and all(not url or url.startswith(("http://", "https://")) for url in urls)
            and not any(
                changed_to_blank(get_path(old, ["nicknames", "nicknames"]) or [], lists[1], key)
                for key in ["user", "nickname"]
            )
            and all(self.valid_permissions(old_commands.get(name, {}), commands[name]) for name in commands)
            and all(self.valid_custom_command(old, command) for command in chat.get("customCommands", []))
            and all(self.valid_alias(old.get("aliases", []), alias) for alias in chat.get("aliases", []))
        )

    def valid_custom_command(self, old: dict, command: dict) -> bool:
        old_command = find(old.get("customCommands", []), command["id"]) or {}
        return (command.get("name", "") == old_command.get("name") or bool(command.get("name"))) and (
            self.valid_permissions(old_command.get("permissions", {}), command.get("permissions", {}))
        )

    def update_chat(self, chat: dict) -> tuple[dict, dict | None]:
        if "aliases" in chat:
            chat["aliases"] = [
                {**alias, "id": alias.get("id") or str(uuid.uuid4()).upper()} for alias in chat["aliases"]
            ]
        if not self.valid_chat(chat):
            return ERROR, None
        old = self.database["chat"]
        self.database["chat"] = {
            **{key: value for key, value in chat.items() if key not in CHAT_PHONE_ONLY},
            **{key: old[key] for key in CHAT_PHONE_ONLY if key in old},
        }
        return OK, None

    def update_audio(self, audio: dict) -> tuple[dict, dict | None]:
        old = self.database["audio"]
        new = {**AUDIO_DEFAULTS, **{key: audio[key] for key in AUDIO_DEFAULTS if key in audio}}
        channels = {**AUDIO_CHANNELS, **audio.get("audioOutputToInputChannelsMap", {})}
        old_channels = old["audioOutputToInputChannelsMap"]
        busy = self.state["streaming"] or self.state["recording"]
        mixer = all(
            new[key] == old[key] or (not busy and new[key] in values) for key, values in AUDIO_MIXER.items()
        )
        valid = (
            in_ranges(old, new, AUDIO_RANGES)
            and in_ranges(old_channels, channels, AUDIO_CHANNEL_RANGES)
            and not (busy and channels != old_channels)
            and mixer
        )
        if not valid:
            return ERROR, None
        self.database["audio"] = {**old, **new, "audioOutputToInputChannelsMap": channels}
        return OK, None

    def location(self, secrets: bool) -> dict:
        location = copy.deepcopy(self.database["location"])
        return location if secrets else {**location, "privacyRegions": []}

    @staticmethod
    def privacy_regions_allowed(regions: Any) -> bool:
        ranges = {
            "latitude": (-90, 90),
            "longitude": (-180, 180),
            "latitudeDelta": (0, 180),
            "longitudeDelta": (0, 360),
        }
        if not isinstance(regions, list) or len(regions) > 50:
            return False
        ids = [element_id(region) for region in regions]
        if None in ids or len(set(ids)) != len(ids):
            return False
        return all(
            isinstance(region.get(key), (int, float))
            and not isinstance(region[key], bool)
            and low <= region[key] <= high
            and (not key.endswith("Delta") or region[key] > 0)
            for region in regions
            for key, (low, high) in ranges.items()
        )

    @staticmethod
    def location_picked(location: dict, key: str) -> bool:
        return is_enum_case(location[key]) and next(iter(location[key])) in LOCATION_PICKS[key]

    def patch_location(self, body: dict) -> tuple[dict, dict | None]:
        def picked(location: dict) -> tuple[dict, dict | None]:
            if not all(self.location_picked(location, key) for key in LOCATION_PICKS):
                return ERROR, None
            return self.update_location(location, body["secrets"])

        return self.patch(self.location(body["secrets"]), [], body, picked)

    def update_location(self, location: dict, secrets: bool) -> tuple[dict, dict | None]:
        new = {**LOCATION_DEFAULTS, **{key: location[key] for key in LOCATION_DEFAULTS if key in location}}
        if secrets:
            new["privacyRegions"] = location.get("privacyRegions", [])
            if not self.privacy_regions_allowed(new["privacyRegions"]):
                return ERROR, None
        for key in LOCATION_PICKS:
            if not self.location_picked(new, key):
                new[key] = LOCATION_DEFAULTS[key]
        self.database["location"] = {**self.database["location"], **new}
        return OK, None

    def update_ingests(self, ingests: dict, secrets: bool) -> tuple[dict, dict | None]:
        updated = updated_ingests(self.database["ingests"], ingests, secrets)
        if updated is None:
            return ERROR, None
        self.database["ingests"] = updated
        return OK, None

    def patch_ingests(self, body: dict) -> tuple[dict, dict | None]:
        def known(ingests: dict) -> tuple[dict, dict | None]:
            return (
                self.update_ingests(ingests, body["secrets"]) if is_known_ingests(ingests) else (ERROR, None)
            )

        return self.patch(self.database["ingests"], [], body, known)

    def reset_location_data(self, split: bool) -> tuple[dict, dict | None]:
        for key in LOCATION_SPLIT_DATA if split else LOCATION_DATA:
            self.database["location"][key] = 0.0
        return OK, None

    def patch_camera(self, body: dict) -> tuple[dict, dict | None]:
        def picked(camera: dict) -> tuple[dict, dict | None]:
            picks = [camera[key] in values for key, values in CAMERA_PICKS.items()]
            if not all(picks) or camera["color"]["space"] not in CAMERA_COLOR_SPACES:
                return ERROR, None
            return self.update_camera(camera)

        return self.patch(self.database["camera"], [], body, picked)

    @staticmethod
    def camera_zoom_presets(old: list[dict], new: list[dict], max_x: float) -> list[dict] | None:
        presets = []
        for new_preset in new:
            preset = find(old, new_preset.get("id", ""))
            x = new_preset.get("x", 1.0)
            if (preset is None or preset["x"] != x) and not 0.5 <= x <= max_x:
                return None
            if "id" not in new_preset:
                return None
            if preset is None or preset["x"] != x:
                preset = {"id": new_preset["id"], "name": f"{x:.1f}x".replace(".0", ""), "x": x}
            presets.append(preset)
        if not presets or len({preset["id"].upper() for preset in presets}) != len(presets):
            return None
        return presets

    @staticmethod
    def camera_zoom_switch_to(old: dict, new: dict, zoom_x: tuple[float, float]) -> dict | None:
        x = new.get("x", 1.0)
        if x != old["x"] and not zoom_x[0] <= x <= zoom_x[1]:
            return None
        return {**old, "enabled": new.get("enabled", False), "x": x}

    def camera_zoom(self, old: dict, new: dict) -> dict | None:
        speed = new.get("speed", 5.0)
        zoom = {
            "back": self.camera_zoom_presets(old["back"], new.get("back", []), CAMERA_ZOOM_X["back"][1]),
            "front": self.camera_zoom_presets(old["front"], new.get("front", []), CAMERA_ZOOM_X["front"][1]),
            "switchToBack": self.camera_zoom_switch_to(
                old["switchToBack"], new.get("switchToBack", {}), CAMERA_ZOOM_X["back"]
            ),
            "switchToFront": self.camera_zoom_switch_to(
                old["switchToFront"], new.get("switchToFront", {}), CAMERA_ZOOM_X["front"]
            ),
            "speed": speed,
            "backgroundColor": new.get("backgroundColor", CAMERA_ZOOM_COLOR),
        }
        if None in zoom.values() or (speed != old["speed"] and not 1 <= speed <= 10):
            return None
        return zoom

    @staticmethod
    def camera_disk_luts(old: list[dict], new: list[dict]) -> list[dict] | None:
        luts = [find(old, lut.get("id", "")) for lut in new]
        if None in luts or len({lut["id"].upper() for lut in luts if lut}) != len(luts):
            return None
        return [{**lut, "name": new_lut.get("name", "")} for lut, new_lut in zip(luts, new) if lut]

    def camera_color(self, old: dict, new: dict) -> dict | None:
        space = new.get("space", "Standard RGB")
        if space not in CAMERA_COLOR_SPACES:
            space = "Standard RGB"
        locked = self.state["streaming"] or self.state["recording"]
        if space != old["space"] and (locked or space not in CAMERA_SUPPORTED_COLOR_SPACES):
            return None
        cube = self.camera_disk_luts(old["diskLutsCube"], new.get("diskLutsCube", []))
        pngs = self.camera_disk_luts(old["diskLutsPng"], new.get("diskLutsPng", []))
        if cube is None or pngs is None:
            return None
        lut = new.get("lut", "")
        if not same_id(lut, old["lut"]) and find([*old["bundledLuts"], *cube, *pngs], lut) is None:
            return None
        return {
            **old,
            "space": space,
            "lutEnabled": new.get("lutEnabled", True),
            "lut": lut,
            "diskLutsCube": cube,
            "diskLutsPng": pngs,
        }

    def update_camera(self, camera: dict) -> tuple[dict, dict | None]:
        old = self.database["camera"]
        new = {**CAMERA_DEFAULTS, **{key: camera[key] for key in CAMERA_DEFAULTS if key in camera}}
        for key, values in CAMERA_PICKS.items():
            if new[key] not in values:
                new[key] = CAMERA_DEFAULTS[key]
        zoom = self.camera_zoom(old["zoom"], camera.get("zoom", {}))
        color = self.camera_color(old["color"], camera.get("color", {}))
        if zoom is None or color is None:
            return ERROR, None
        self.database["camera"] = {**old, **new, "zoom": {**old["zoom"], **zoom}, "color": color}
        return OK, None

    def patch_display(self, body: dict) -> tuple[dict, dict | None]:
        def picked(display: dict) -> tuple[dict, dict | None]:
            if any(display[key] not in values for key, values in DISPLAY_PICKS.items()):
                return ERROR, None
            return self.update_display(display)

        return self.patch(self.database["display"], [], body, picked)

    def display_button(self, old: list[dict], new: dict) -> dict | None:
        button = next((button for button in old if button["type"] == new.get("type")), None)
        if button is None:
            return None
        page = new.get("page", 1)
        enabled = new.get("enabled", True)
        is_on = self.state.get(DISPLAY_BUTTON_STATES.get(button["type"], ""), False)
        if page != button["page"] and page not in range(1, 6):
            return None
        if enabled != button["enabled"] and is_on and not enabled:
            return None
        color = new.get("backgroundColor", DISPLAY_BUTTON_COLOR)
        return {**button, "enabled": enabled, "page": page, "backgroundColor": color}

    @staticmethod
    def display_network_interface_name(old: list[dict], new: dict) -> dict | None:
        name = find(old, new.get("id", ""))
        if name is None or new.get("interfaceName", "") != name["interfaceName"]:
            return None
        return {**name, "name": new.get("name", "")}

    def update_display(self, display: dict) -> tuple[dict, dict | None]:
        old = self.database["display"]
        new = {**DISPLAY_DEFAULTS, **{key: display[key] for key in DISPLAY_DEFAULTS if key in display}}
        for key, values in DISPLAY_PICKS.items():
            if new[key] not in values:
                new[key] = DISPLAY_DEFAULTS[key]
        quick_buttons = {
            key: display.get("quickButtons", {}).get(key, default)
            for key, default in DISPLAY_QUICK_BUTTONS.items()
        }
        show = {
            key: display.get("show", {}).get(key, key not in DISPLAY_SHOW_OFF)
            for key in old["show"]
            if key != "audioBar"
        }
        buttons = [self.display_button(old["buttons"], button) for button in display.get("buttons", [])]
        names = [
            self.display_network_interface_name(old["networkInterfaceNames"], name)
            for name in display.get("networkInterfaceNames", [])
        ]
        valid = (
            in_ranges(old, new, DISPLAY_RANGES)
            and len(buttons) == len(old["buttons"])
            and None not in buttons
            and None not in names
            and len({button["type"] for button in buttons if button}) == len(buttons)
            and len({name["id"].upper() for name in names if name}) == len(names)
        )
        if not valid:
            return ERROR, None
        self.database["display"] = {
            **old,
            **new,
            "quickButtons": {**old["quickButtons"], **quick_buttons},
            "show": {**old["show"], **show},
            "buttons": buttons,
            "networkInterfaceNames": names,
        }
        return OK, None

    def valid_macro_action(self, old: dict, new: dict, macro_ids: set[str]) -> bool:
        def changed(key: str, default: Any) -> bool:
            return new.get(key, default) != old.get(key, default)

        def known(key: str, ids: list[str]) -> bool:
            value = new.get(key)
            return not changed(key, None) or value is None or value.upper() in ids

        def known_all(key: str, ids: list[str]) -> bool:
            return all(value.upper() in ids for value in set(new.get(key, [])) - set(old.get(key, [])))

        settings = self.database
        scene_ids = [scene["id"].upper() for scene in settings["scenes"]]
        sounds = (
            settings["alertsMediaGallery"]["bundledSounds"] + settings["alertsMediaGallery"]["customSounds"]
        )
        zoom = new.get("zoomX", 1)
        return (
            (not changed("zoomX", 1) or zoom >= 0.5)
            and (not changed("delay", 3) or 1 <= new.get("delay", 3) <= 60)
            and (not changed("ifRunCount", 1) or 1 <= new.get("ifRunCount", 1) <= 10)
            and known("sceneId", scene_ids)
            and known("eventSceneId", scene_ids)
            and known_all("sceneIds", scene_ids)
            and known(
                "autoSceneSwitcherId", [item["id"] for item in settings["autoSceneSwitchers"]["switchers"]]
            )
            and known("gimbalPresetId", [item["id"] for item in settings["gimbal"]["presets"]])
            and known("soundId", [item["id"] for item in sounds])
            and known("macroId", list(macro_ids))
            and known_all("djiDevices", [item["id"] for item in settings["djiDevices"]["devices"]])
            and set(new.get("filters", [])) - set(old.get("filters", [])) <= MACRO_FILTERS
        )

    def valid_macros(self, macros: list[dict]) -> bool:
        old_macros = self.database["macros"]["macros"]
        macro_ids = {macro["id"].upper() for macro in macros}
        if len(macro_ids) != len(macros):
            return False
        for macro in macros:
            old = find(old_macros, macro["id"]) or {"name": None, "actions": []}
            name = macro.get("name", "")
            if name != old["name"] and (
                not name or any(other["id"] != macro["id"] and other.get("name") == name for other in macros)
            ):
                return False
            count = macro.get("repeatCount", 5)
            if count != old.get("repeatCount", 5) and not 1 <= count <= 1_000_000:
                return False
            actions = macro.get("actions", [])
            if len({action["id"].upper() for action in actions}) != len(actions):
                return False
            if not all(
                self.valid_macro_action(find(old.get("actions", []), action["id"]) or {}, action, macro_ids)
                for action in actions
            ):
                return False
        return True

    def create_macro(self, macro: dict) -> tuple[dict, dict | None]:
        macros = self.database["macros"]["macros"]
        if find(macros, macro["id"]) is not None or self.has_unused_macro_fields(macro, macro):
            return ERROR, None
        if not macro.get("name", "My macro"):
            names = [other.get("name") for other in macros]
            macro = {
                **macro,
                "name": next(
                    name
                    for name in itertools.chain(
                        ["My macro"], (f"My macro {number}" for number in itertools.count(1))
                    )
                    if name not in names
                ),
            }
        return self.set_macros([*macros, macro])

    @staticmethod
    def has_unused_macro_fields(macro: dict, sent: dict) -> bool:
        return list_has_unused_fields(
            MACRO_ACTION_FIELDS, macro.get("actions", []), sent.get("actions", []), "function"
        )

    def update_macro(self, macro: dict, sent: dict) -> tuple[dict, dict | None]:
        macros = self.database["macros"]["macros"]
        index = index_of(macros, macro["id"])
        if index is None or self.has_unused_macro_fields(macro, sent):
            return ERROR, None
        macro = {
            **macro,
            "actions": [
                used_fields(MACRO_ACTION_FIELDS, action, action.get("function"))
                for action in macro.get("actions", [])
            ],
        }
        return self.set_macros([*macros[:index], macro, *macros[index + 1 :]])

    def delete_macro(self, macro_id: str) -> tuple[dict, dict | None]:
        macros = self.database["macros"]["macros"]
        if find(macros, macro_id) is None:
            return ERROR, None
        return self.set_macros([macro for macro in macros if not same_id(macro["id"], macro_id)])

    def set_macros_order(self, ids: list[str]) -> tuple[dict, dict | None]:
        macros = {macro["id"].upper(): macro for macro in self.database["macros"]["macros"]}
        ids = [macro_id.upper() for macro_id in ids]
        if len(ids) != len(macros) or set(ids) != set(macros):
            return ERROR, None
        return self.set_macros([macros[macro_id] for macro_id in ids])

    def set_macros(self, macros: list[dict]) -> tuple[dict, dict | None]:
        if not self.valid_macros(macros):
            return ERROR, None
        self.database["macros"]["macros"] = macros
        running = {macro["id"]: macro["running"] for macro in self.state["macros"]}
        self.change_state(
            macros=[
                {
                    "id": macro["id"].upper(),
                    "name": macro["name"],
                    "running": running.get(macro["id"].upper(), False),
                }
                for macro in macros
            ]
        )
        return OK, None

    def delete_stream(self, stream_id: str) -> tuple[dict, dict | None]:
        streams = self.database["streams"]
        stream = find(streams, stream_id)
        if stream is None or stream["enabled"]:
            return ERROR, None
        streams.remove(stream)
        return OK, None

    def gallery(self) -> dict:
        return self.database["alertsMediaGallery"]

    def create_widget(self, widget: dict, sent: dict, scene_ids: list[str]) -> tuple[dict, dict | None]:
        if has_refused_widget_fields(widget, sent):
            return ERROR, None
        scenes = [find(self.database["scenes"], scene_id) for scene_id in scene_ids]
        if len({scene_id.upper() for scene_id in scene_ids}) != len(scene_ids) or None in scenes:
            return ERROR, None
        result = self.create_item("widgets", used_widget_fields(widget))
        if result[0] != OK:
            return result
        for scene in scenes:
            assert scene is not None
            scene.setdefault("widgets", []).append(new_scene_widget(str(uuid.uuid4()).upper(), widget["id"]))
        self.scenes_changed()
        return OK, None

    def update_widget(self, widget: dict, sent: dict) -> tuple[dict, dict | None]:
        if has_refused_widget_fields(widget, sent):
            return ERROR, None
        return self.update_item("widgets", used_widget_fields(widget))

    def create_item(self, kind: str, item: dict) -> tuple[dict, dict | None]:
        items = self.database[kind]
        if find(items, item["id"]) is not None or not valid_alerts(None, item):
            return ERROR, None
        fix_new_alerts(None, item, self.gallery())
        items.append(item)
        self.remove_dead_scene_widgets()
        self.scenes_changed()
        return OK, None

    def update_item(self, kind: str, item: dict) -> tuple[dict, dict | None]:
        items = self.database[kind]
        index = index_of(items, item["id"])
        if index is None:
            return ERROR, None
        if kind == "scenes" and not item.get("enabled", True) and self.is_last_enabled_scene(items[index]):
            return ERROR, None
        if not valid_alerts(items[index], item):
            return ERROR, None
        fix_new_alerts(items[index], item, self.gallery())
        items[index] = item
        self.remove_dead_scene_widgets()
        self.scenes_changed()
        self.widget_changed(kind, item["id"])
        return OK, None

    def delete_item(self, kind: str, item_id: str) -> tuple[dict, dict | None]:
        items = self.database[kind]
        index = index_of(items, item_id)
        if index is None:
            return ERROR, None
        if kind == "scenes" and self.is_last_enabled_scene(items[index]):
            return ERROR, None
        del items[index]
        if kind == "scenes":
            for widget in self.database["widgets"]:
                if same_id(widget.get("scene", {}).get("sceneId") or "", item_id):
                    widget["scene"]["sceneId"] = None
        self.remove_dead_scene_widgets()
        self.scenes_changed()
        self.widget_changed(kind, item_id)
        return OK, None

    def widget_changed(self, kind: str, item_id: str):
        picked = self.database["moblinCloud"]["wheelOfLuckWidgetId"]
        if kind == "widgets" and picked is not None and same_id(picked, item_id):
            self.send_wheel()
        picked = self.database["moblinCloud"]["mediaShareWidgetId"]
        if kind == "widgets" and picked is not None and same_id(picked, item_id):
            self.send_media()

    def get_video_source_snapshot(self, widget_id: str) -> tuple[dict, dict | None]:
        found = find(self.database["widgets"], widget_id)
        if found is None or found.get("type") != "Video source":
            return ERROR, None
        return OK, {"getVideoSourceSnapshot": {"image": base64.b64encode(self.frame()).decode()}}

    def set_scoreboard_players(self, players: list[dict]) -> tuple[dict, dict | None]:
        if len({player["id"].upper() for player in players}) != len(players):
            return ERROR, None
        self.database["scoreboardPlayers"] = players
        return OK, None

    def settings(self) -> dict:
        tips = {key: value for key, value in self.database["moblinCloud"].items() if value is not None}
        return {
            "streams": [{"id": stream["id"], "name": stream["name"]} for stream in self.database["streams"]],
            "currentStreamId": self.enabled_stream()["id"],
            "scenes": [{"id": scene["id"], "name": scene["name"]} for scene in self.enabled_scenes()],
            "autoSceneSwitchers": [
                {"id": switcher["id"], "name": switcher["name"]}
                for switcher in self.database["autoSceneSwitchers"]["switchers"]
            ],
            "bitratePresets": [
                {"id": self.ids["B1"], "bitrate": 5000000},
                {"id": self.ids["B2"], "bitrate": 2500000},
            ],
            "mics": [{"id": "built-in", "name": "Built-in"}, {"id": "bt", "name": "Headset"}],
            "srt": {
                "connectionPrioritiesEnabled": self.priorities_enabled,
                "connectionPriorities": self.priorities,
            },
            "moblinCloud": tips,
            "tips": tips,
            "zoomPresets": {
                camera: [
                    {"id": preset["id"], "name": preset["name"], "x": float(preset["x"])}
                    for preset in self.database["camera"]["zoom"].get(camera, [])
                ]
                for camera in ("front", "back")
            },
        }

    def run_status(self):
        while self._status_requested.is_set() and not self._stopped.is_set():
            status = self.status()
            sent = self._status_sent
            event = {"topRight": status["topRight"]}
            for part in ("general", "topLeft"):
                if sent.get(part) != status[part]:
                    event[part] = sent[part] = status[part]
            self.send_event({"status": event})
            self._stopped.wait(self.push_interval)

    def frame(self) -> bytes:
        width, height = 256, 144
        scene = self.state["scene"]
        top, bottom = (
            ((40, 30, 70), (120, 40, 160)) if scene == self.ids["C2"] else ((70, 130, 200), (40, 90, 50))
        )
        light = int(40 * self.state["torchLevel"]) if self.state["torchOn"] else 0
        line = int(time.time() * 40) % width
        bar_width = max(2, int(6 * float(self.state["zoom"])))
        canvas = bytearray()
        for y in range(height):
            mix = y / (height - 1)
            pixel = bytes(min(255, int(top[i] + (bottom[i] - top[i]) * mix) + light) for i in range(3))
            canvas += (
                pixel * line
                + b"\xff\xff\xff" * min(bar_width, width - line)
                + pixel * max(0, width - line - bar_width)
            )
        for scene_widget in self.shown_scene_widgets():
            self.draw_widget(canvas, width, height, scene_widget)
        rows = bytearray()
        for y in range(height):
            row = canvas[3 * width * y : 3 * width * (y + 1)]
            if self.filters.get("grayScale") or self.filters.get("sepia"):
                for x in range(width):
                    gray = sum(row[3 * x : 3 * x + 3]) // 3
                    if self.filters.get("sepia"):
                        row[3 * x : 3 * x + 3] = bytes((min(255, gray + 40), min(255, gray + 20), gray))
                    else:
                        row[3 * x : 3 * x + 3] = bytes((gray, gray, gray))
            if self.filters.get("movie") and (y < 18 or y >= height - 18):
                row = bytearray(3 * width)
            rows += b"\x00" + row
        return png(width, height, bytes(rows))

    def shown_scene_widgets(self) -> list[dict]:
        scene = find(self.database["scenes"], self.state["scene"])
        if scene is None:
            return []
        return [
            scene_widget
            for scene_widget in scene.get("widgets", [])
            if (widget := find(self.database["widgets"], scene_widget.get("widgetId", ""))) is not None
            and widget.get("enabled", True)
            and widget["type"] != "Scene"
        ]

    def draw_widget(self, canvas: bytearray, width: int, height: int, scene_widget: dict):
        widget = find(self.database["widgets"], scene_widget["widgetId"])
        assert widget is not None
        size = float(scene_widget.get("size", 100)) / 100
        sized = widget["type"] in ("Image", "Browser", "Video source", "Map", "QR code", "Snapshot")
        box_width = 48
        box_height = 14
        if sized:
            content_width = width * float(scene_widget.get("cropWidth", 1))
            content_height = height * float(scene_widget.get("cropHeight", 1))
            scale = min(width * size / content_width, height * size / content_height)
            box_width = int(content_width * scale)
            box_height = int(content_height * scale)
        alignment = scene_widget.get("alignment", "TopLeft")
        x_offset = int(width * float(scene_widget.get("x", 0)) / 100)
        y_offset = int(height * float(scene_widget.get("y", 0)) / 100)
        if alignment in ("TopCenter", "BottomCenter", "Center"):
            left = (width - box_width) // 2 + x_offset
        elif "Right" in alignment:
            left = width - x_offset - box_width
        else:
            left = x_offset
        if alignment in ("LeftCenter", "RightCenter", "Center"):
            top = (height - box_height) // 2 + y_offset
        elif "Bottom" in alignment:
            top = height - y_offset - box_height
        else:
            top = y_offset
        colors = {
            "Text": (250, 250, 250),
            "Image": (240, 200, 60),
            "Browser": (90, 200, 120),
            "Video source": (230, 120, 90),
        }
        color = bytes(colors.get(widget["type"], (200, 120, 220)))
        crop_x = float(scene_widget.get("cropX", 0))
        crop_y = float(scene_widget.get("cropY", 0))
        edges_x = []
        if crop_x <= 0.0001:
            edges_x.append(left)
        if crop_x + float(scene_widget.get("cropWidth", 1)) >= 0.9999:
            edges_x.append(left + box_width - 1)
        edges_y = []
        if crop_y <= 0.0001:
            edges_y.append(top)
        if crop_y + float(scene_widget.get("cropHeight", 1)) >= 0.9999:
            edges_y.append(top + box_height - 1)
        for y in range(max(0, top), min(height, top + box_height)):
            for x in range(max(0, left), min(width, left + box_width)):
                if y in edges_y or x in edges_x or not sized:
                    canvas[3 * (y * width + x) : 3 * (y * width + x) + 3] = color

    def run_preview(self):
        while self._preview_requested.is_set() and not self._stopped.is_set():
            self.send_cloud({"preview": {"preview": base64.b64encode(self.frame()).decode()}})
            self._stopped.wait(self.push_interval)

    def handle(self, data: dict) -> tuple[dict, dict | None]:
        kind, body = next(iter(data.items()))
        result: dict = {"ok": {}}
        if kind == "importSettings":
            self.import_settings(body["data"])
        elif kind == "getStatus":
            return {"ok": {}}, {"getStatus": self.status()}
        elif kind == "getSettings":
            return {"ok": {}}, {"getSettings": {"data": self.settings()}}
        elif kind == "startStatus":
            self.send_event({"state": {"data": self.state}})
            self._status_sent = {}
            self._status_requested.set()
            if self._status_thread is None or not self._status_thread.is_alive():
                self._status_thread = threading.Thread(target=self.run_status, daemon=True)
                self._status_thread.start()
        elif kind == "stopStatus":
            self._status_requested.clear()
        elif kind == "startPreview":
            self._preview_requested.set()
            if self._preview_thread is None or not self._preview_thread.is_alive():
                self._preview_thread = threading.Thread(target=self.run_preview, daemon=True)
                self._preview_thread.start()
        elif kind == "stopPreview":
            self._preview_requested.clear()
        elif (answer := self.scene_request(kind, body)) is not None:
            LOGGER.debug("Scene request %s", kind)
            return answer
        elif kind == "triggerReaction" and next(iter(body["reaction"])) not in REACTIONS:
            LOGGER.debug("Unknown reaction %s", body)
            result = {"unknownRequest": {}}
        elif kind == "setFilter" and next(iter(body["filter"])) not in FILTERS:
            LOGGER.debug("Unknown filter %s", body)
            result = {"unknownRequest": {}}
        elif kind == "tip" and "message" in body["kind"] and self.refuse_tips:
            LOGGER.debug("Refusing tip %s", body)
            result = {"error": {}}
        elif kind == "tip":
            request_id = body.get("requestId")
            if request_id in self.handled_request_ids:
                LOGGER.debug("Request %s already handled", request_id)
            else:
                if request_id is not None:
                    self.handled_request_ids.add(request_id)
                LOGGER.debug("Got %s %s", kind, body)
                if "mediaShare" in body["kind"]:
                    self.play_media(body)
        else:
            return self.control(kind, body)
        return result, None

    def control(self, kind: str, body: dict) -> tuple[dict, dict | None]:
        LOGGER.debug("Control %s %s", kind, body)
        self.controls.append({kind: body})
        changes = {
            "setMute": lambda: {"muted": body["on"]},
            "setLive": lambda: {"streaming": body["on"]},
            "setRecord": lambda: {"recording": body["on"]},
            "setStealthMode": lambda: {"stealthMode": body["on"]},
            "setTorch": lambda: {
                "torchOn": body["on"],
                "torchLevel": max(0.01, min(1.0, body.get("level", self.state["torchLevel"]))),
            },
            "setZoom": lambda: {"zoom": body["x"]},
            "setScene": lambda: {"scene": body["id"].upper()},
            "setMic": lambda: {"mic": body["id"]},
            "setBitratePreset": lambda: {"bitrate": body["id"].upper()},
            "setGimbalTracking": lambda: {"gimbalTracking": body["on"]},
            "setPreviewStream": lambda: {"previewStream": body["on"]},
        }
        if not self.known(kind, body):
            return {"error": {}}, None
        if kind in changes:
            self.change_state(**changes[kind]())
        elif kind == "setZoomPreset":
            preset = find(self.database["camera"]["zoom"]["back"], body["id"])
            assert preset is not None
            self.change_state(zoomPreset=preset["id"], zoom=float(preset["x"]))
        elif kind in (
            "setMoblinCloudAlertsWidget",
            "setMoblinCloudWheelOfLuckWidget",
            "setTipsAlertsWidget",
            "setTipsWheelOfLuckWidget",
        ):
            wheel = kind in ("setMoblinCloudWheelOfLuckWidget", "setTipsWheelOfLuckWidget")
            widget_id = body.get("id")
            key = "wheelOfLuckWidgetId" if wheel else "alertsWidgetId"
            self.database["moblinCloud"][key] = None if widget_id is None else widget_id.upper()
            if wheel:
                self.send_wheel()
        elif kind == "setTipsMediaShareWidget":
            widget_id = body.get("id")
            self.database["moblinCloud"]["mediaShareWidgetId"] = (
                None if widget_id is None else widget_id.upper()
            )
            self.send_media()
        elif kind == "skipMediaShare":
            if not self.finish_media(reason="skipped"):
                return ERROR, None
        elif kind == "setStream":
            stream = find(self.database["streams"], body["id"])
            assert stream is not None
            if not stream["enabled"]:
                if self.state["streaming"] or self.state["recording"]:
                    return {"error": {}}, None
                for item in self.database["streams"]:
                    item["enabled"] = item is stream
        elif kind == "setSrtConnectionPrioritiesEnabled":
            self.priorities_enabled = body["enabled"]
        elif kind == "setSrtConnectionPriority":
            priority = find(self.priorities, body["id"])
            assert priority is not None
            priority["priority"] = max(1, min(10, body["priority"]))
            priority["enabled"] = body["enabled"]
        elif kind == "setAutoSceneSwitcher":
            switcher = body.get("id")
            self.database["autoSceneSwitchers"]["switcherId"] = switcher and switcher.upper()
            self.change_state(autoSceneSwitcher={"id": switcher.upper()} if switcher else {})
        elif kind == "setFilter":
            changed = next(iter(body["filter"]))
            if self.filters.get(changed) != body["on"]:
                self.filters[changed] = body["on"]
                pairs: list[Any] = []
                for name, on in self.filters.items():
                    pairs += [{name: {}}, on]
                self.state["filters"] = pairs
                if self._status_requested.is_set():
                    self.send_event({"state": {"data": {"filters": [{changed: {}}, body["on"]]}}})
        elif kind in ("startMacro", "stopMacro"):
            macros = [
                {
                    **macro,
                    "running": macro["running"]
                    if macro["id"] != body["id"].upper()
                    else kind == "startMacro",
                }
                for macro in self.state["macros"]
            ]
            self.change_state(macros=macros)
        return {"ok": {}}, None

    def known(self, kind: str, body: dict) -> bool:
        settings = self.settings()
        items = {
            "setStream": settings["streams"],
            "setScene": settings["scenes"],
            "setMic": settings["mics"],
            "setBitratePreset": settings["bitratePresets"],
            "startMacro": self.database["macros"]["macros"],
            "stopMacro": self.database["macros"]["macros"],
            "setZoomPreset": self.database["camera"]["zoom"]["back"],
            "setSrtConnectionPriority": self.priorities,
            "setAutoSceneSwitcher": self.database["autoSceneSwitchers"]["switchers"],
        }
        types = {
            "setMoblinCloudAlertsWidget": "Alerts",
            "setTipsAlertsWidget": "Alerts",
            "setMoblinCloudWheelOfLuckWidget": "Wheel of luck",
            "setTipsWheelOfLuckWidget": "Wheel of luck",
            "setTipsMediaShareWidget": "Browser",
        }
        item_id = body.get("id")
        if item_id is None:
            return kind in types or kind == "setAutoSceneSwitcher" or kind not in items
        if kind in types:
            widget = find(self.database["widgets"], item_id)
            return widget is not None and widget["type"] == types[kind]
        return kind not in items or find(items[kind], item_id) is not None

    def status(self) -> dict:
        live = self.state["streaming"]
        top_right: dict = {
            "audioInfo": {
                "audioLevel": {"muted": {}}
                if self.state["muted"]
                else {"value": {"_0": -23.5 + random.uniform(-6, 6)}},
                "numberOfAudioChannels": 1,
            },
        }
        if live:
            cellular = 400000 + random.randint(-50000, 50000)
            wifi = 250000 + random.randint(-50000, 50000)
            bits = 8 * (cellular + wifi)
            top_right.update(
                {
                    "bitrate": {"message": f"{bits / 1e6:.1f} Mbps (1.2 GB)", "ok": True},
                    "bitrateInfo": {"bitsPerSecond": bits, "totalBytes": 1200000000},
                    "uptime": {"message": "1:02:03", "ok": True},
                    "srtla": {"message": "62% Cellular, 38% WiFi", "ok": True},
                    "srtlaRtts": {"message": "45 ms Cellular, 30 ms WiFi", "ok": True},
                    "bondingInfo": [
                        {"name": "Cellular", "bytesPerSecond": cellular, "rtt": 40 + random.randint(0, 10)},
                        {"name": "WiFi", "bytesPerSecond": wifi, "rtt": 25 + random.randint(0, 10)},
                    ],
                }
            )
        if self.state["recording"]:
            top_right["recording"] = {"message": "0:10:00", "ok": True}
        return {
            "general": {
                "batteryLevel": 87,
                "batteryCharging": False,
                "flame": "White",
                "wiFiSsid": "Fake",
                "isLive": live,
                "isRecording": self.state["recording"],
                "isMuted": self.state["muted"],
            },
            "topLeft": {
                "stream": {
                    "message": f"{self.enabled_stream()['name']} (1080p, 30, SRT, H.265 VBR 5 Mbps, AAC 128 Kbps)",
                    "ok": True,
                },
                "camera": {"message": "Back", "ok": True},
                "mic": {"message": "Built-in" if self.state["mic"] == "built-in" else "Headset", "ok": True},
                "zoom": {"message": f"{self.state['zoom']:.1f}x", "ok": True},
                "chat": {"message": "Connected", "ok": True},
                "viewers": {"message": "12", "ok": True},
            },
            "topRight": top_right,
        }

    def import_settings(self, data: str):
        archive = zipfile.ZipFile(io.BytesIO(base64.b64decode(data)))
        settings = json.loads(archive.read("settings.json"))
        self.url = settings["remoteControl"]["server"]["url"]
        moblin_cloud = settings["moblinCloud"]
        self.key = moblin_cloud["key"] if moblin_cloud["enabled"] else None
        self.database["widgets"] = [
            widget for widget in self.database["widgets"] if widget["type"] != "Wheel of luck"
        ] + (settings.get("widgets") or [])
        self.database["moblinCloud"]["wheelOfLuckWidgetId"] = moblin_cloud.get("wheelOfLuckWidgetId")
        self.close("cloud")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("api_url", help="Where Moblin Cloud connects, like Moblin's MOBLIN_CLOUD_API_URL.")
    parser.add_argument("--control", help="Where the remote control streamer connects at first.")
    parser.add_argument("--key", help="The Moblin Cloud key, instead of waiting for imported settings.")
    parser.add_argument("--device-id", help="The id Moblin identifies itself with (random by default).")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    LOGGER.setLevel(logging.DEBUG)
    fake = FakeMoblin(args.control, args.api_url, args.key, args.device_id)
    fake.start()
    threading.Event().wait()


if __name__ == "__main__":
    main()
