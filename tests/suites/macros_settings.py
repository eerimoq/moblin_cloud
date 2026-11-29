"""The macros settings' requests through the device control route, against the fake Moblin."""

import copy

from ..utils.context import Context
from ..utils.fake_twitch import user_id_of
from .scene_editor import SceneEditorTestCase
from .scene_editor import new_id


class MacrosSettingsTestCase(SceneEditorTestCase):
    login = "macrossettings"

    def setup(self):
        super().setup()
        self.original = copy.deepcopy(self.macros())

    def macros(self) -> list[dict]:
        return self.control({"getMacros": {}})["macros"]

    def update(self, macros: list[dict]) -> dict:
        return self.control({"updateMacros": {"macros": macros}})

    def teardown(self):
        self.update(self.original)


class MacrosSettingsChanges(MacrosSettingsTestCase):
    """Read and change the macros, with Moblin's refusals answered 409."""

    def run(self):
        macros = self.macros()
        self.assert_equal([macro["name"] for macro in macros], ["Intro", "Scene loop"])
        intro = macros[0]
        delay = {"id": new_id(), "function": "Delay", "delay": 10}
        renamed = {**intro, "name": "Outro", "actions": [*intro["actions"], delay]}
        created = {"id": new_id(), "name": "My macro", "actions": [], "repeatMode": "count", "repeatCount": 3}
        self.update([renamed, macros[1], created])
        macros = self.macros()
        self.assert_equal(
            [[macro["name"] for macro in macros], macros[0]["actions"][1]],
            [["Outro", "Scene loop", "My macro"], delay],
        )
        self.assert_backend_error(
            409,
            lambda: self.update([{**renamed, "actions": [*intro["actions"], {**delay, "delay": 61}]}]),
            "Moblin refused the change. Reload the macros and try again.",
        )
        self.assert_backend_error(409, lambda: self.update([{**renamed, "name": ""}]))
        self.assert_backend_error(409, lambda: self.update([renamed, {**created, "name": "Outro"}]))
        self.assert_backend_error(409, lambda: self.update([renamed, renamed]))
        self.assert_backend_error(
            409, lambda: self.update([{**renamed, "actions": [{**delay, "sceneId": new_id()}]}])
        )
        self.assert_backend_error(
            409, lambda: self.update([{**renamed, "actions": [{**delay, "filters": ["Torch"]}]}])
        )
        self.update(
            [{**renamed, "actions": [{**delay, "function": "Macro", "macroId": created["id"]}]}, created]
        )
        self.assert_equal([macro["name"] for macro in self.macros()], ["Outro", "My macro"])


class MacrosSettingsViewers(MacrosSettingsTestCase):
    """Assistants with view access read the macros but change nothing."""

    def run(self):
        assistant = self.sign_in("macros_mod")
        self.dashboard.add_assistant("twitch", "macros_mod")
        assistant_id = user_id_of("macros_mod")
        self.dashboard.set_assistant_remote_control("twitch", assistant_id, "view")

        def as_assistant(control: dict) -> dict:
            return assistant.control_device(self.page_id, self.device, control)

        macros = as_assistant({"getMacros": {}})["macros"]
        self.assert_equal(macros[0]["name"], "Intro")
        self.assert_backend_error(403, lambda: as_assistant({"updateMacros": {"macros": macros}}))

    def teardown(self):
        self.dashboard.remove_assistant("twitch", user_id_of("macros_mod"))
        super().teardown()


def tests(context: Context):
    return [
        MacrosSettingsChanges(context),
        MacrosSettingsViewers(context),
    ]
