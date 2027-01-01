"""The ingests' requests through the device control route, against the fake Moblin."""

import copy

from ..utils.context import Context
from ..utils.fake_twitch import user_id_of
from .scene_editor import SceneEditorTestCase

REFUSED = "Moblin refused the change. Reload the ingests and try again."
NEW_ID = "2A0C7E0B-6E0B-4C35-9F0C-0B1E3A5D7F90"


class IngestsSettingsTestCase(SceneEditorTestCase):
    login = "ingestssettings"

    def setup(self):
        super().setup()
        self.original = copy.deepcopy(self.ingests())

    def ingests(self) -> dict:
        return self.control({"getIngests": {}})["ingests"]

    def update(self, ingests: dict) -> dict:
        return self.control({"updateIngests": {"ingests": ingests}})

    def patch(self, **patch) -> dict:
        return self.control({"patchIngests": {"patch": patch}})

    def teardown(self):
        self.update(self.original)


class IngestsSettingsChanges(IngestsSettingsTestCase):
    """Read and change the ingests, with streams added, renamed and removed."""

    def run(self):
        ingests = self.ingests()
        drone = ingests["rtmpServer"]["streams"][0]
        self.assert_equal(
            [ingests["rtmpServer"]["enabled"], drone["name"], drone["streamKey"], ingests["mobcamClient"]],
            [True, "Drone", "dronekey", None],
        )
        ingests["ristServer"]["enabled"] = True
        ingests["ristServer"]["port"] = 6600
        ingests["softwareVideoDecoding"] = True
        self.update(ingests)
        self.patch(
            rtmpServer={
                "streams": [
                    {"id": drone["id"], "name": "Big drone"},
                    {"id": NEW_ID, "name": "Action camera", "streamKey": " actionkey "},
                ]
            }
        )
        self.assert_equal(
            self.ingests(),
            {
                **ingests,
                "rtmpServer": {
                    "enabled": True,
                    "port": 1935,
                    "streams": [
                        {**drone, "name": "Big drone"},
                        {
                            "id": NEW_ID,
                            "name": "Action camera",
                            "streamKey": "actionkey",
                            "latency": 2000,
                        },
                    ],
                },
            },
        )
        self.patch(rtmpServer={"streams": [{"id": NEW_ID}]})
        self.assert_equal([stream["id"] for stream in self.ingests()["rtmpServer"]["streams"]], [NEW_ID])


class IngestsSettingsRefusals(IngestsSettingsTestCase):
    """What Moblin refuses is answered 409 and changes nothing."""

    def run(self):
        drone = self.original["rtmpServer"]["streams"][0]
        for patch in [
            {"rtmpServer": {"port": 0}},
            {"rtmpServer": {"streams": [drone, {**drone, "id": NEW_ID, "name": "Other"}]}},
            {"rtmpServer": {"streams": [drone, {**drone, "id": NEW_ID, "streamKey": "other"}]}},
            {"rtmpServer": {"streams": [{**drone, "latency": 4}]}},
            {"srtlaServer": {"srtPort": 5001}},
            {"srtlaServer": {"srtlaPort": 65535}},
            {"srtlaServer": {"streams": [{"id": NEW_ID, "name": "Bad", "streamId": "a-b"}]}},
            {"ristServer": {"port": 4000}},
            {"ristServer": {"streams": [{"id": NEW_ID, "virtualDestinationPort": 3}]}},
            {"srtClient": {"streams": [{"id": NEW_ID, "url": "srt://192.168.1.5"}]}},
            {"rtspClient": {"streams": [{"id": NEW_ID, "url": "http://192.168.1.5"}]}},
            {"whepClient": {"streams": [{"id": NEW_ID}]}},
            {"mobcamClient": {"streams": []}},
            {"whipServer": {"unknown": True}},
        ]:
            self.assert_backend_error(409, lambda patch=patch: self.patch(**patch), REFUSED)
        self.assert_equal(self.ingests(), self.original)


class IngestsSettingsSecrets(IngestsSettingsTestCase):
    """An assistant only sees and changes stream keys and addresses when the streamer lets them."""

    def run(self):
        assistant = self.sign_in("ingests_secrets_mod")
        assistant_id = user_id_of("ingests_secrets_mod")
        self.dashboard.add_assistant("twitch", "ingests_secrets_mod")
        self.dashboard.set_assistant_remote_control("twitch", assistant_id, "control")

        def as_assistant(control: dict) -> dict:
            return assistant.control_device(self.page_id, self.device, control)

        ingests = as_assistant({"getIngests": {"secrets": True}})["ingests"]
        drone = ingests["rtmpServer"]["streams"][0]
        self.assert_equal(
            [
                drone["streamKey"],
                ingests["srtlaServer"]["streams"][0]["streamId"],
                ingests["rtspClient"]["streams"][0]["url"],
            ],
            ["", "", "rtsp://"],
        )
        drone["name"] = "Renamed"
        drone["streamKey"] = "stolen"
        ingests["rtmpServer"]["streams"].append({"id": NEW_ID, "name": "New", "streamKey": "known"})
        as_assistant({"updateIngests": {"ingests": ingests, "secrets": True}})
        saved = self.ingests()
        streams = saved["rtmpServer"]["streams"]
        self.assert_equal([streams[0]["name"], streams[0]["streamKey"]], ["Renamed", "dronekey"])
        self.assert_not_in(streams[1]["streamKey"], ["", "known"])
        self.assert_equal(saved["rtspClient"], self.original["rtspClient"])
        client = {"id": NEW_ID, "name": "New", "url": "srt://192.168.1.5:4000"}
        self.assert_backend_error(
            409,
            lambda: as_assistant({"patchIngests": {"patch": {"srtClient": {"streams": [client]}}}}),
            REFUSED,
        )
        self.dashboard.set_assistant_secrets("twitch", assistant_id, True)
        self.assert_equal(as_assistant({"getIngests": {}})["ingests"], saved)
        typed = {**client, "url": " SRT://192.168.1.5: 4000"}
        as_assistant({"patchIngests": {"patch": {"srtClient": {"streams": [typed]}}}})
        self.assert_equal(self.ingests()["srtClient"], {"streams": [{**client, "enabled": False}]})

    def teardown(self):
        self.dashboard.remove_assistant("twitch", user_id_of("ingests_secrets_mod"))
        super().teardown()


class IngestsSettingsView(IngestsSettingsTestCase):
    """An assistant who only views reads the ingests but can't change them."""

    def run(self):
        assistant = self.sign_in("ingests_mod")
        self.dashboard.add_assistant("twitch", "ingests_mod")
        self.dashboard.set_assistant_remote_control("twitch", user_id_of("ingests_mod"), "view")

        def as_assistant(control: dict) -> dict:
            return assistant.control_device(self.page_id, self.device, control)

        ingests = as_assistant({"getIngests": {}})["ingests"]
        self.assert_equal(ingests["rtmpServer"]["streams"][0]["name"], "Drone")
        self.assert_backend_error(403, lambda: as_assistant({"updateIngests": {"ingests": ingests}}))
        self.assert_backend_error(403, lambda: as_assistant({"patchIngests": {"patch": {}}}))

    def teardown(self):
        self.dashboard.remove_assistant("twitch", user_id_of("ingests_mod"))
        super().teardown()


def tests(context: Context):
    return [
        IngestsSettingsChanges(context),
        IngestsSettingsRefusals(context),
        IngestsSettingsSecrets(context),
        IngestsSettingsView(context),
    ]
