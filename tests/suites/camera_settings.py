"""The camera settings' requests through the device control route, against the fake Moblin."""

import copy

from ..utils.context import Context
from ..utils.fake_twitch import user_id_of
from .scene_editor import SceneEditorTestCase
from .scene_editor import new_id

REFUSED = "Moblin refused the change. Reload the camera settings and try again."


class CameraSettingsTestCase(SceneEditorTestCase):
    login = "camerasettings"

    def setup(self):
        super().setup()
        self.original = copy.deepcopy(self.camera())

    def camera(self) -> dict:
        return self.control({"getCamera": {}})["camera"]

    def update(self, **changes) -> dict:
        return self.control({"updateCamera": {"camera": {**self.camera(), **changes}}})

    def update_zoom(self, **changes) -> dict:
        return self.update(zoom={**self.camera()["zoom"], **changes})

    def update_color(self, **changes) -> dict:
        return self.update(color={**self.camera()["color"], **changes})

    def patch(self, **patch) -> dict:
        return self.control({"patchCamera": {"patch": patch}})

    def teardown(self):
        self.control({"setRecord": {"on": False}})
        self.moblin.set_live(False)
        color = self.camera()["color"]
        self.control(
            {
                "updateCamera": {
                    "camera": {
                        **self.original,
                        "color": {
                            **self.original["color"],
                            "diskLutsCube": color["diskLutsCube"],
                            "diskLutsPng": color["diskLutsPng"],
                        },
                    }
                }
            }
        )
        self.moblin.set_live(True)


class CameraSettingsChanges(CameraSettingsTestCase):
    """Read and change the camera settings, with Moblin's refusals answered 409."""

    def run(self):
        camera = self.camera()
        self.assert_equal(
            [camera["tapToFocus"], camera["videoStabilizationMode"], camera["mirrorFrontCamera"]],
            [False, "Off", "Stream and screen"],
        )
        self.update(tapToFocus=True, videoStabilizationMode="Cinematic", mirrorFrontCamera="Off")
        self.update(controlsEnabled=True, fixedHorizon=True, alwaysAttachCameraPreview=True)
        self.patch(alwaysAttachPhotoShoot=True, mirrorFrontCamera="Screen only")
        self.assert_backend_error(409, lambda: self.patch(mirrorFrontCamera="Sideways"), REFUSED)
        self.assert_backend_error(409, lambda: self.patch(videoStabilizationMode="Wobbly"))
        self.assert_backend_error(409, lambda: self.patch(tapToFocus="yes"))
        camera = self.camera()
        self.assert_equal(
            [
                camera["tapToFocus"],
                camera["videoStabilizationMode"],
                camera["mirrorFrontCamera"],
                camera["controlsEnabled"],
                camera["fixedHorizon"],
                camera["alwaysAttachCameraPreview"],
                camera["alwaysAttachPhotoShoot"],
            ],
            [True, "Cinematic", "Screen only", True, True, True, True],
        )


class CameraSettingsZoom(CameraSettingsTestCase):
    """Zoom presets are added, changed, moved and removed within what each camera can do."""

    def run(self):
        zoom = self.camera()["zoom"]
        first, second = zoom["back"]
        third = new_id()
        self.update_zoom(speed=8, back=[{**second, "x": 3.5}, first, {"id": third, "name": "", "x": 10}])
        zoom = self.camera()["zoom"]
        self.assert_equal(zoom["speed"], 8)
        self.assert_equal(
            [(preset["name"], preset["x"]) for preset in zoom["back"]],
            [("3.5x", 3.5), ("1x", 1), ("10x", 10)],
        )
        self.assert_backend_error(409, lambda: self.update_zoom(speed=11), REFUSED)
        self.assert_backend_error(409, lambda: self.update_zoom(back=[{**first, "x": 16}]))
        self.assert_backend_error(409, lambda: self.update_zoom(back=[{**first, "x": 0.4}]))
        self.assert_backend_error(409, lambda: self.update_zoom(front=[{**zoom["front"][0], "x": 6}]))
        self.assert_backend_error(409, lambda: self.update_zoom(back=[first, first]))
        self.assert_backend_error(409, lambda: self.update_zoom(front=[]))
        self.update_zoom(back=[first])
        self.assert_equal(self.camera()["zoom"]["back"], [first])
        self.update_zoom(switchToBack={**zoom["switchToBack"], "enabled": True, "x": 0.5})
        self.assert_backend_error(
            409, lambda: self.update_zoom(switchToFront={**zoom["switchToFront"], "x": 0.5})
        )
        color = {"red": 1, "green": 2, "blue": 3, "opacity": 1}
        self.patch(zoom={"backgroundColor": color, "back": [{"id": first["id"], "x": 2}]})
        zoom = self.camera()["zoom"]
        self.assert_equal(
            [
                zoom["backgroundColor"],
                zoom["back"][0]["name"],
                zoom["switchToBack"]["enabled"],
                zoom["speed"],
            ],
            [color, "2x", True, 8],
        )


class CameraSettingsColor(CameraSettingsTestCase):
    """The color space follows what the phone has, and LUTs are renamed and deleted but never added."""

    def run(self):
        color = self.camera()["color"]
        cube = color["diskLutsCube"][0]
        png = color["diskLutsPng"][0]
        self.assert_backend_error(409, lambda: self.update_color(space="P3 D65"), REFUSED)
        self.moblin.set_live(False)
        self.update_color(space="P3 D65", lutEnabled=False, lut=cube["id"])
        self.assert_backend_error(409, lambda: self.update_color(space="Apple Log"))
        self.assert_backend_error(409, lambda: self.update_color(lut=new_id()))
        self.control({"setRecord": {"on": True}})
        self.assert_backend_error(409, lambda: self.update_color(space="Standard RGB"))
        self.update_color(lutEnabled=True)
        self.control({"setRecord": {"on": False}})
        self.update_color(diskLutsCube=[{**cube, "name": "Renamed"}])
        self.assert_backend_error(
            409,
            lambda: self.update_color(diskLutsPng=[png, {"id": new_id(), "type": "disk", "name": "New"}]),
        )
        self.assert_backend_error(409, lambda: self.update_color(diskLutsPng=[png, png]))
        self.assert_backend_error(409, lambda: self.update_color(lut=png["id"], diskLutsPng=[]))
        self.update_color(diskLutsPng=[])
        color = self.camera()["color"]
        self.assert_equal(
            [
                color["space"],
                color["lutEnabled"],
                color["lut"],
                color["diskLutsCube"][0]["name"],
                color["diskLutsPng"],
                len(color["bundledLuts"]),
            ],
            ["P3 D65", True, cube["id"], "Renamed", [], 2],
        )


class CameraSettingsView(CameraSettingsTestCase):
    """An assistant who only views reads the camera settings but can't change them."""

    def run(self):
        assistant = self.sign_in("camera_mod")
        self.dashboard.add_assistant("twitch", "camera_mod")
        self.dashboard.set_assistant_remote_control("twitch", user_id_of("camera_mod"), "view")

        def as_assistant(control: dict) -> dict:
            return assistant.control_device(self.page_id, self.device, control)

        camera = as_assistant({"getCamera": {}})["camera"]
        self.assert_equal(camera, self.camera())
        self.assert_backend_error(403, lambda: as_assistant({"updateCamera": {"camera": camera}}))
        self.assert_backend_error(403, lambda: as_assistant({"patchCamera": {"patch": {"tapToFocus": True}}}))

    def teardown(self):
        self.dashboard.remove_assistant("twitch", user_id_of("camera_mod"))
        super().teardown()


def tests(context: Context):
    return [
        CameraSettingsChanges(context),
        CameraSettingsZoom(context),
        CameraSettingsColor(context),
        CameraSettingsView(context),
    ]
