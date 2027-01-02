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

    def create(self, macro: dict) -> dict:
        return self.control({"createMacro": {"macro": macro}})

    def update(self, macro: dict) -> dict:
        return self.control({"updateMacro": {"macro": macro}})

    def patch_action(self, macro_id: str, action: dict) -> dict:
        return self.control({"patchMacro": {"id": macro_id, "patch": {"actions": [action]}}})

    def delete(self, macro_id: str) -> dict:
        return self.control({"deleteMacro": {"id": macro_id}})

    def order(self, ids: list[str]) -> dict:
        return self.control({"setMacrosOrder": {"ids": ids}})

    def teardown(self):
        ids = [macro["id"] for macro in self.original]
        for macro in self.macros():
            if macro["id"] not in ids:
                self.delete(macro["id"])
        left = [macro["id"] for macro in self.macros()]
        for macro in self.original:
            if macro["id"] in left:
                self.update(macro)
            else:
                self.create(macro)
        self.order(ids)


class MacrosSettingsChanges(MacrosSettingsTestCase):
    """Read and change the macros, with Moblin's refusals answered 409."""

    def run(self):
        macros = self.macros()
        self.assert_equal([macro["name"] for macro in macros], ["Intro", "Scene loop"])
        intro = macros[0]
        delay = {"id": new_id(), "function": "Delay", "delay": 10}
        renamed = {**intro, "name": "Outro", "actions": [*intro["actions"], delay]}
        created: dict = {
            "id": new_id(),
            "name": "My macro",
            "actions": [],
            "repeatMode": "count",
            "repeatCount": 3,
        }
        self.update(renamed)
        self.create(created)
        unnamed: dict = {"id": new_id(), "name": "", "actions": []}
        self.create(unnamed)
        macros = self.macros()
        self.assert_equal(
            [[macro["name"] for macro in macros], macros[0]["actions"][1]],
            [["Outro", "Scene loop", "My macro", "My macro 1"], delay],
        )
        self.assert_backend_error(
            409,
            lambda: self.update({**renamed, "actions": [*intro["actions"], {**delay, "delay": 61}]}),
            "Moblin refused the change. Reload the macros and try again.",
        )
        self.assert_backend_error(409, lambda: self.update({**renamed, "name": ""}))
        self.assert_backend_error(409, lambda: self.update({**created, "name": "Outro"}))
        self.assert_backend_error(409, lambda: self.update({**renamed, "id": new_id()}))
        self.assert_backend_error(409, lambda: self.create(created))
        self.assert_backend_error(409, lambda: self.create({**created, "id": new_id()}))
        self.assert_backend_error(409, lambda: self.update({**renamed, "actions": [delay, delay]}))
        refusals: list[dict] = [
            {"function": "Scene", "sceneId": new_id()},
            {"function": "Filters", "filters": ["Torch"]},
            {"function": "Delay", "delay": 10, "sceneId": None},
        ]
        for refused in refusals:
            actions = [{"id": delay["id"], **refused}]
            self.assert_backend_error(
                409, lambda actions=actions: self.update({**renamed, "actions": actions})
            )
        self.update({**renamed, "actions": [delay]})
        self.patch_action(renamed["id"], {"id": delay["id"], "delay": 7})
        self.assert_equal(self.macros()[0]["actions"], [{**delay, "delay": 7}])
        run = {"id": delay["id"], "function": "Macro", "macroId": created["id"]}
        self.assert_backend_error(409, lambda: self.patch_action(renamed["id"], {**run, "delay": None}))
        self.patch_action(renamed["id"], run)
        self.assert_equal(self.macros()[0]["actions"], [run])
        self.assert_backend_error(
            409, lambda: self.control({"patchMacro": {"id": renamed["id"], "patch": {"repeatCount": 0}}})
        )
        self.delete(macros[1]["id"])
        self.assert_backend_error(409, lambda: self.delete(macros[1]["id"]))
        ids = [unnamed["id"], created["id"], renamed["id"]]
        self.assert_backend_error(409, lambda: self.order(ids[:2]))
        self.assert_backend_error(409, lambda: self.order([*ids[:2], new_id()]))
        self.order(ids)
        self.assert_equal([macro["name"] for macro in self.macros()], ["My macro 1", "My macro", "Outro"])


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
        for change in [
            {"createMacro": {"macro": {**macros[0], "id": new_id(), "name": "Mine"}}},
            {"updateMacro": {"macro": macros[0]}},
            {"patchMacro": {"id": macros[0]["id"], "patch": {"name": "Mine"}}},
            {"deleteMacro": {"id": macros[0]["id"]}},
            {"setMacrosOrder": {"ids": [macro["id"] for macro in macros]}},
        ]:
            self.assert_backend_error(403, lambda change=change: as_assistant(change))

    def teardown(self):
        self.dashboard.remove_assistant("twitch", user_id_of("macros_mod"))
        super().teardown()


def tests(context: Context):
    return [
        MacrosSettingsChanges(context),
        MacrosSettingsViewers(context),
    ]
