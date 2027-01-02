"""The scene editor's requests through the device control route, against the fake Moblin."""

import uuid

from ..utils.context import Context
from ..utils.fake_twitch import user_id_of
from .remote_control import RemoteControlTestCase


def new_id() -> str:
    return str(uuid.uuid4()).upper()


class SceneEditorTestCase(RemoteControlTestCase):
    login = "editor"

    def setup(self):
        super().setup()
        self.moblin.connect_to_backend(self.dashboard.moblin_cloud_key())
        self.wait_until(self.connected, "Moblin to connect")
        self.page_id = self.dashboard.page_id()
        self.device = self.dashboard.account()["devices"][0]["id"]

    def control(self, control: dict) -> dict:
        return self.dashboard.control_device(self.page_id, self.device, control)

    def scenes(self) -> list[dict]:
        return self.control({"getScenes": {}})["scenes"]

    def widgets(self) -> list[dict]:
        return self.control({"getWidgets": {}})["widgets"]


class SceneEditorReads(SceneEditorTestCase):
    """Read the scenes, widgets, video sources, media gallery and editor options Moblin answers."""

    def run(self):
        scenes = self.scenes()
        self.assert_equal([scene["name"] for scene in scenes], ["Main", "BRB", "Night"])
        self.assert_equal(scenes[0]["widgets"][0]["x"], 2.0)
        widgets = self.widgets()
        self.assert_in("Clock", [widget["name"] for widget in widgets])
        self.assert_in(
            "Front", [source["name"] for source in self.control({"getVideoSources": {}})["videoSources"]]
        )
        gallery = self.control({"getAlertsMediaGallery": {}})["gallery"]
        self.assert_equal(len(gallery["bundledSounds"]), 2)
        options = self.control({"getEditorOptions": {}})["options"]
        self.assert_equal(options["showAllSettings"], True)
        self.assert_in("fonts", options)
        self.assert_equal(options["canvasSize"], {"width": 1920, "height": 1080})
        video_source = next(widget for widget in widgets if widget["type"] == "Video source")
        self.assert_true(self.control({"getVideoSourceSnapshot": {"id": video_source["id"]}})["image"])
        self.assert_backend_error(
            409, lambda: self.control({"getVideoSourceSnapshot": {"id": widgets[0]["id"]}})
        )


class SceneEditorChanges(SceneEditorTestCase):
    """Create, change, reorder and delete scenes and widgets, with Moblin's refusals answered 409."""

    def run(self):
        events = self.dashboard.device_events(self.page_id, self.device)
        try:
            events.wait_for("snapshot")
            widget_id = new_id()
            widget = {
                "id": widget_id,
                "name": "Remote text",
                "type": "Text",
                "enabled": True,
                "text": {"formatString": "{time}"},
            }
            self.control({"createWidget": {"widget": widget, "sceneIds": []}})
            self.assert_backend_error(
                409, lambda: self.control({"createWidget": {"widget": widget, "sceneIds": []}})
            )
            for alerts in [
                {"chatBot": {"commands": [{"id": new_id(), "name": " "}]}},
                {"speechToText": {"strings": [{"id": new_id(), "string": ""}]}},
            ]:
                blank = {"id": new_id(), "name": "Blank", "type": "Alerts", "enabled": True, "alerts": alerts}
                self.assert_backend_error(
                    409,
                    lambda blank=blank: self.control({"createWidget": {"widget": blank, "sceneIds": []}}),
                )
            scene_id = new_id()
            scene = {
                "id": scene_id,
                "name": "Remote",
                "cameraPosition": "Back",
                "enabled": True,
                "widgets": [
                    {
                        "id": new_id(),
                        "widgetId": widget_id,
                        "x": 10.0,
                        "y": 10.0,
                        "size": 50.0,
                        "alignment": "TopLeft",
                    }
                ],
            }
            self.control({"createScene": {"scene": scene}})
            self.assert_in("Remote", [scene["name"] for scene in self.scenes()])
            while scene_id not in [scene["id"] for scene in events.wait_for("settings")["data"]["scenes"]]:
                pass
            added = {**widget, "id": new_id(), "name": "Remote added text"}
            self.assert_backend_error(
                409, lambda: self.control({"createWidget": {"widget": added, "sceneIds": [new_id()]}})
            )
            self.control({"createWidget": {"widget": added, "sceneIds": [scene_id]}})
            self.assert_equal(
                [
                    scene_widget["widgetId"]
                    for scene_widget in next(scene for scene in self.scenes() if scene["id"] == scene_id)[
                        "widgets"
                    ]
                ],
                [widget_id, added["id"]],
            )
            self.control({"deleteWidget": {"id": added["id"]}})
            self.control({"updateScene": {"scene": {**scene, "name": "Renamed"}}})
            self.assert_equal(
                next(scene for scene in self.scenes() if scene["id"] == scene_id)["name"], "Renamed"
            )
            self.assert_backend_error(
                409, lambda: self.control({"updateScene": {"scene": {**scene, "id": new_id()}}})
            )
            self.assert_backend_error(
                422, lambda: self.control({"updateScene": {"scene": {"name": "No id"}}})
            )
            self.control({"patchScene": {"id": scene_id, "patch": {"name": "Patched"}}})
            self.assert_equal(
                next(scene for scene in self.scenes() if scene["id"] == scene_id),
                {**scene, "name": "Patched"},
            )
            for refused in [
                {"id": new_id(), "patch": {"name": "Other"}},
                {"id": scene_id, "patch": {"id": new_id()}},
                {"id": scene_id, "patch": {"name": 1}},
                {"id": scene_id, "patch": {"widgets": [{"x": 1}]}},
            ]:
                self.assert_backend_error(409, lambda refused=refused: self.control({"patchScene": refused}))
            self.assert_backend_error(422, lambda: self.control({"patchScene": {"patch": {"name": "No id"}}}))
            image_widget = next(widget for widget in self.widgets() if widget["type"] == "Image")
            self.assert_backend_error(
                422,
                lambda: self.control({"setWidgetImage": {"id": image_widget["id"], "image": "iVBORw0KGgo="}}),
            )
            player = {"id": new_id(), "name": "Remote player"}
            self.control({"setScoreboardPlayers": {"players": [player]}})
            self.assert_equal(
                self.control({"getEditorOptions": {}})["options"]["scoreboardPlayers"], [player]
            )
            self.control({"deleteWidget": {"id": widget_id}})
            self.assert_equal(
                next(scene for scene in self.scenes() if scene["id"] == scene_id)["widgets"], []
            )
            nesting_id = new_id()
            nesting = {
                "id": nesting_id,
                "name": "Remote scene",
                "type": "Scene",
                "enabled": True,
                "scene": {"sceneId": scene_id},
            }
            self.control({"createWidget": {"widget": nesting, "sceneIds": []}})
            self.control({"deleteScene": {"id": scene_id}})
            self.assert_backend_error(409, lambda: self.control({"deleteScene": {"id": scene_id}}))
            self.assert_not_in(scene_id, [scene["id"] for scene in self.scenes()])
            self.assert_equal(
                next(widget for widget in self.widgets() if widget["id"] == nesting_id)["scene"],
                {"sceneId": None},
            )
            self.control({"deleteWidget": {"id": nesting_id}})
        finally:
            events.close()


class SceneEditorRefusesUnusedFields(SceneEditorTestCase):
    """A widget is refused with a field its type, effect or wheel option does not use, like in Moblin."""

    def run(self):
        option = {"id": new_id(), "text": "Scene", "weight": 1, "function": "Scene", "sceneId": None}
        effect = {"id": new_id(), "enabled": True, "type": "opacity", "opacity": {"opacity": 0.5}}
        wheel = {
            "id": new_id(),
            "name": "Remote wheel",
            "type": "Wheel of luck",
            "enabled": True,
            "effects": [effect],
            "wheelOfLuck": {"options": [option]},
        }
        camera: dict = {
            "id": new_id(),
            "name": "Remote camera",
            "type": "Video source",
            "enabled": True,
            "effects": [],
            "videoSource": {"cameraPosition": "None", "mirror": False},
        }
        refusals: list[dict] = [
            {**wheel, "text": {}},
            {**wheel, "effects": [{**effect, "shape": {}}]},
            {**wheel, "wheelOfLuck": {"options": [{**option, "soundId": None}]}},
            {**camera, "videoSource": {**camera["videoSource"], "cornerRadius": 0}},
        ]
        for refused in refusals:
            self.assert_backend_error(
                409,
                lambda refused=refused: self.control({"createWidget": {"widget": refused, "sceneIds": []}}),
            )
        for widget in [wheel, camera]:
            self.control({"createWidget": {"widget": widget, "sceneIds": []}})
        for refused in refusals:
            self.assert_backend_error(
                409, lambda refused=refused: self.control({"updateWidget": {"widget": refused}})
            )
        sound = {"id": option["id"], "function": "Play sound", "soundId": None}
        self.control({"patchWidget": {"id": wheel["id"], "patch": {"wheelOfLuck": {"options": [sound]}}}})
        patched = next(widget for widget in self.widgets() if widget["id"] == wheel["id"])
        self.assert_not_in("sceneId", patched["wheelOfLuck"]["options"][0])
        for widget in [wheel, camera]:
            self.control({"deleteWidget": {"id": widget["id"]}})


class SceneEditorNeedsControl(SceneEditorTestCase):
    """An assistant who may only view the device reads the scenes but changes nothing."""

    def run(self):
        assistant = self.sign_in("editor_viewer")
        self.dashboard.add_assistant("twitch", "editor_viewer")
        self.dashboard.set_assistant_remote_control("twitch", user_id_of("editor_viewer"), "view")
        scenes = assistant.control_device(self.page_id, self.device, {"getScenes": {}})["scenes"]
        self.assert_equal([scene["name"] for scene in scenes], ["Main", "BRB", "Night"])
        self.assert_backend_error(
            403,
            lambda: assistant.control_device(
                self.page_id, self.device, {"updateScene": {"scene": {**scenes[0], "name": "Renamed"}}}
            ),
        )

    def teardown(self):
        self.dashboard.remove_assistant("twitch", user_id_of("editor_viewer"))


def tests(context: Context):
    return [
        SceneEditorReads(context),
        SceneEditorChanges(context),
        SceneEditorRefusesUnusedFields(context),
        SceneEditorNeedsControl(context),
    ]
