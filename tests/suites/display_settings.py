"""The display settings' requests through the device control route, against the fake Moblin."""

import copy

from ..utils.context import Context
from ..utils.fake_twitch import user_id_of
from .scene_editor import SceneEditorTestCase
from .scene_editor import new_id

REFUSED = "Moblin refused the change. Reload the display settings and try again."


class DisplaySettingsTestCase(SceneEditorTestCase):
    login = "displaysettings"

    def setup(self):
        super().setup()
        self.original = copy.deepcopy(self.display())

    def display(self) -> dict:
        return self.control({"getDisplay": {}})["display"]

    def update(self, **changes) -> dict:
        return self.control({"updateDisplay": {"display": {**self.display(), **changes}}})

    def patch(self, **patch) -> dict:
        return self.control({"patchDisplay": {"patch": patch}})

    def buttons(self, button_type: str, **changes) -> list[dict]:
        return [
            {**button, **changes} if button["type"] == button_type else button
            for button in self.display()["buttons"]
        ]

    def button(self, button_type: str) -> dict:
        return next(button for button in self.display()["buttons"] if button["type"] == button_type)

    def teardown(self):
        self.control({"setMute": {"on": False}})
        left = [name["id"] for name in self.display()["networkInterfaceNames"]]
        names = [name for name in self.original["networkInterfaceNames"] if name["id"] in left]
        self.control({"updateDisplay": {"display": {**self.original, "networkInterfaceNames": names}}})


class DisplaySettingsChanges(DisplaySettingsTestCase):
    """Read and change the display settings, with Moblin's refusals answered 409."""

    def run(self):
        display = self.display()
        self.assert_equal(
            [display["lowBitrateWarning"], display["vibrate"], display["externalDisplayContent"]],
            [True, False, "Stream"],
        )
        self.update(vibrate=True, externalDisplayContent="Chat", show={**display["show"], "chat": False})
        self.update(quickButtons={**display["quickButtons"], "bigButtons": True, "blackScreenShowChat": True})
        display = self.display()
        self.assert_equal(
            [
                display["vibrate"],
                display["externalDisplayContent"],
                display["show"]["chat"],
                display["show"]["viewers"],
                display["quickButtons"]["bigButtons"],
                display["quickButtons"]["blackScreenShowChat"],
            ],
            [True, "Chat", False, True, True, False],
        )
        self.assert_backend_error(409, lambda: self.update(portraitVideoOffsetFromTop=1.5), REFUSED)
        self.update(portraitVideoOffsetFromTop=0.5, portrait=True)
        self.patch(show={"viewers": False}, zoomAndSceneButtonsLayout="Vertical")
        self.assert_backend_error(409, lambda: self.patch(zoomAndSceneButtonsLayout="Diagonal"))
        self.assert_backend_error(409, lambda: self.patch(vibrate="yes"))
        display = self.display()
        self.assert_equal(
            [
                display["show"]["viewers"],
                display["show"]["chat"],
                display["zoomAndSceneButtonsLayout"],
                display["portrait"],
                display["portraitVideoOffsetFromTop"],
            ],
            [False, False, "Vertical", True, 0.5],
        )


class DisplaySettingsButtons(DisplaySettingsTestCase):
    """The quick buttons are moved, recolored and disabled, but never added, removed or retyped."""

    def run(self):
        buttons = self.display()["buttons"]
        red = {"red": 200, "green": 0, "blue": 0}
        self.update(buttons=self.buttons("Torch", page=3, backgroundColor=red))
        torch = self.button("Torch")
        self.assert_equal([torch["page"], torch["backgroundColor"]], [3, red])
        self.update(buttons=list(reversed(self.display()["buttons"])))
        self.assert_equal(self.display()["buttons"][0]["type"], buttons[-1]["type"])
        self.assert_backend_error(409, lambda: self.update(buttons=self.buttons("Torch", page=6)), REFUSED)
        self.assert_backend_error(409, lambda: self.update(buttons=self.buttons("Torch", page=0)))
        self.assert_backend_error(409, lambda: self.update(buttons=self.buttons("Torch", type="Mute")))
        self.assert_backend_error(409, lambda: self.update(buttons=self.buttons("Torch", id=new_id())))
        self.assert_backend_error(409, lambda: self.update(buttons=self.display()["buttons"][1:]))
        self.assert_backend_error(
            409, lambda: self.update(buttons=[*self.display()["buttons"], {**torch, "id": new_id()}])
        )
        self.control({"setMute": {"on": True}})
        self.assert_backend_error(409, lambda: self.update(buttons=self.buttons("Mute", enabled=False)))
        self.control({"setMute": {"on": False}})
        self.update(buttons=self.buttons("Mute", enabled=False))
        self.assert_equal(self.button("Mute")["enabled"], False)
        everything = [{"id": button["id"]} for button in self.display()["buttons"]]
        grid = self.button("Grid")["id"]
        self.patch(
            buttons=[{**button, "enabled": True} if button["id"] == grid else button for button in everything]
        )
        self.assert_equal([self.button("Grid")["enabled"], self.button("Torch")["page"]], [True, 3])
        self.assert_backend_error(409, lambda: self.patch(buttons=[{"id": grid, "enabled": False}]))


class DisplaySettingsNetworkInterfaceNames(DisplaySettingsTestCase):
    """A network interface is renamed and removed, but never added, so the removed one stays gone."""

    def run(self):
        first, second = self.display()["networkInterfaceNames"]
        self.update(networkInterfaceNames=[first, {**second, "name": "Ethernet"}])
        self.assert_equal(self.display()["networkInterfaceNames"][1]["name"], "Ethernet")
        self.assert_backend_error(
            409,
            lambda: self.update(networkInterfaceNames=[first, {**second, "interfaceName": "en7"}]),
            REFUSED,
        )
        self.assert_backend_error(
            409,
            lambda: self.update(
                networkInterfaceNames=[first, second, {"id": new_id(), "interfaceName": "en7", "name": ""}]
            ),
        )
        self.assert_backend_error(409, lambda: self.update(networkInterfaceNames=[first, first]))
        self.update(networkInterfaceNames=[first])
        self.assert_equal(self.display()["networkInterfaceNames"], [first])


class DisplaySettingsView(DisplaySettingsTestCase):
    """An assistant who only views reads the display settings but can't change them."""

    def run(self):
        assistant = self.sign_in("display_mod")
        self.dashboard.add_assistant("twitch", "display_mod")
        self.dashboard.set_assistant_remote_control("twitch", user_id_of("display_mod"), "view")

        def as_assistant(control: dict) -> dict:
            return assistant.control_device(self.page_id, self.device, control)

        display = as_assistant({"getDisplay": {}})["display"]
        self.assert_equal(display, self.display())
        self.assert_backend_error(403, lambda: as_assistant({"updateDisplay": {"display": display}}))
        self.assert_backend_error(403, lambda: as_assistant({"patchDisplay": {"patch": {"vibrate": True}}}))

    def teardown(self):
        self.dashboard.remove_assistant("twitch", user_id_of("display_mod"))
        super().teardown()


def tests(context: Context):
    return [
        DisplaySettingsChanges(context),
        DisplaySettingsButtons(context),
        DisplaySettingsNetworkInterfaceNames(context),
        DisplaySettingsView(context),
    ]
