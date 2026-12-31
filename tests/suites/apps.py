"""AI apps using Moblin Cloud through its MCP server, against the fake Moblin."""

from collections.abc import Callable

from ..utils.context import Context
from ..utils.mcp import McpClient
from ..utils.mcp import ToolError
from .scene_editor import SceneEditorTestCase


class AppsTestCase(SceneEditorTestCase):
    login = "apps"

    def client(self) -> McpClient:
        return McpClient(f"{self.backend.url}/mcp")

    def connected_client(self, **permissions: bool | str) -> McpClient:
        client = self.client()
        answer = client.connect(self.dashboard, permissions)
        self.assert_equal(answer["state"], "the-state")
        self.assert_equal(answer["iss"], self.backend.url)
        return client

    def assert_tool_error(self, call: Callable[[], object], text: str):
        try:
            call()
        except ToolError as error:
            self.assert_equal(str(error), text)
            return
        raise Exception("Expected the tool to fail.")

    def teardown(self):
        for app in self.dashboard.get("/account/apps")["apps"]:
            self.dashboard.post(f"/account/apps/{app['id']}/remove")


class AppsConnect(AppsTestCase):
    """Connect an app from the MCP address alone, refresh its token, and disconnect it."""

    def run(self):
        cancelled = self.client()
        self.assert_equal(cancelled.connect(self.dashboard, None)["error"], "access_denied")
        self.assert_equal(self.dashboard.get("/account/apps")["apps"], [])
        client = self.connected_client()
        self.assert_in("get_page_settings", client.tools())
        self.assert_not_in("get_status", client.tools())
        self.assert_true(client.refresh().ok)
        pages = client.call("list_pages")["pages"]
        self.assert_equal(pages[0]["id"], self.page_id)
        app = self.dashboard.get("/account/apps")["apps"][0]
        self.assert_equal(app["name"], "Test AI")
        permissions = f"/account/apps/{app['id']}/permissions"
        self.dashboard.post(permissions, {"remoteControl": "control"})
        self.assert_in("set_switch", client.tools())
        self.dashboard.post(permissions, {})
        self.assert_not_in("set_switch", client.tools())
        self.dashboard.post(f"/account/apps/{app['id']}/remove")
        self.assert_equal(client.post("tools/list").status_code, 401)
        refused = client.refresh()
        self.assert_equal([refused.status_code, refused.json()["error"]], [400, "invalid_grant"])


class AppsControl(AppsTestCase):
    """Control Moblin and change its settings with the tools the streamer allowed."""

    def run(self):
        client = self.connected_client(remoteControl="control")
        scenes = client.call("list_items", {"kind": "scene"})["items"]
        self.assert_equal([scene["name"] for scene in scenes], ["Main", "BRB", "Night"])
        self.assert_equal(
            client.call("list_items", {"kind": "mic"})["items"],
            [{"id": "built-in", "name": "Built-in"}, {"id": "bt", "name": "Headset"}],
        )
        presets = client.call("list_items", {"kind": "bitrate"})["items"]
        self.assert_equal([preset["bitrate"] for preset in presets], [5000000, 2500000])
        state = client.call("get_status")["state"]
        self.assert_equal(state["mic"], {"id": "built-in", "name": "Built-in"})
        self.assert_equal(state["bitrate"], {"id": presets[0]["id"], "bitrate": 5000000})
        events = self.dashboard.device_events(self.page_id, self.device)
        try:
            events.wait_for("snapshot")
            client.call("select", {"kind": "scene", "id": scenes[1]["id"]})
            self.wait_until(
                lambda: (
                    client.call("get_status")["state"].get("scene") == {"id": scenes[1]["id"], "name": "BRB"}
                ),
                "the scene to be switched",
            )
            client.call("set_torch", {"on": True, "level": 0.5})
            self.wait_until(
                lambda: client.call("get_status")["state"].get("torchLevel") == 0.5,
                "the torch to be dimmed",
            )
        finally:
            events.close()
            client.call("select", {"kind": "scene", "id": scenes[0]["id"]})
            client.call("set_torch", {"on": False, "level": 1})
        self.assert_tool_error(
            lambda: client.call("set_live", {"on": True}),
            "This app may not go live. The streamer can allow it under AI apps in Moblin Cloud's dashboard.",
        )
        stream = client.call("list_items", {"kind": "stream"})["items"][0]
        before = self.control({"getStream": {"id": stream["id"], "secrets": True}})["stream"]
        client.call(
            "update_item", {"kind": "stream", "id": stream["id"], "changes": {"name": "Changed by AI"}}
        )
        after = self.control({"getStream": {"id": stream["id"], "secrets": True}})["stream"]
        self.assert_equal(after, {**before, "name": "Changed by AI"})
        client.call(
            "update_item", {"kind": "stream", "id": stream["id"], "changes": {"name": before["name"]}}
        )
        audio = client.call("get_settings", {"kind": "audio"})
        client.call("update_settings", {"kind": "audio", "changes": {"gainDb": 6}})
        self.assert_equal(client.call("get_settings", {"kind": "audio"}), {**audio, "gainDb": 6})
        client.call("update_settings", {"kind": "audio", "changes": {"gainDb": audio["gainDb"]}})
        self.assert_in(
            "audioOutputToInputChannelsMap", client.call("get_schema", {"kind": "audio"})["fields"]
        )
        display = client.call("get_settings", {"kind": "display"})
        client.call("update_settings", {"kind": "display", "changes": {"show": {"chat": False}}})
        self.assert_equal(
            client.call("get_settings", {"kind": "display"}),
            {**display, "show": {**display["show"], "chat": False}},
        )
        client.call(
            "update_settings", {"kind": "display", "changes": {"show": {"chat": display["show"]["chat"]}}}
        )
        self.assert_in("networkInterfaceNames", client.call("get_schema", {"kind": "display"})["fields"])
        camera = client.call("get_settings", {"kind": "camera"})
        client.call("update_settings", {"kind": "camera", "changes": {"zoom": {"speed": 3}}})
        self.assert_equal(
            client.call("get_settings", {"kind": "camera"}),
            {**camera, "zoom": {**camera["zoom"], "speed": 3}},
        )
        client.call(
            "update_settings", {"kind": "camera", "changes": {"zoom": {"speed": camera["zoom"]["speed"]}}}
        )
        self.assert_in("videoStabilizationMode", client.call("get_schema", {"kind": "camera"})["fields"])
        ingests = client.call("get_settings", {"kind": "ingests"})
        self.assert_equal(ingests["rtmpServer"]["streams"][0]["streamKey"], "")
        client.call("update_settings", {"kind": "ingests", "changes": {"whipServer": {"port": 8311}}})
        self.assert_equal(
            client.call("get_settings", {"kind": "ingests"}),
            {**ingests, "whipServer": {**ingests["whipServer"], "port": 8311}},
        )
        client.call("update_settings", {"kind": "ingests", "changes": {"whipServer": {"port": 8310}}})
        self.assert_in("rtmpServer", client.call("get_schema", {"kind": "ingests"})["fields"])
        location = client.call("get_settings", {"kind": "location"})
        self.assert_not_in("privacyRegions", location)
        client.call(
            "update_settings",
            {"kind": "location", "changes": {"distanceFilter": {"tenMeters": {}}, "privacyRegions": []}},
        )
        self.assert_equal(
            client.call("get_settings", {"kind": "location"}),
            {**location, "distanceFilter": {"tenMeters": {}}},
        )
        client.call(
            "update_settings", {"kind": "location", "changes": {"distanceFilter": location["distanceFilter"]}}
        )
        self.assert_equal(len(self.moblin.privacy_regions()), 1)
        client.call("reset_location_data", {"split": True})
        reset = client.call("get_settings", {"kind": "location"})
        self.assert_equal([reset["splitDistance"], reset["distance"]], [0, location["distance"]])
        self.assert_in("distanceFilter", client.call("get_schema", {"kind": "location"})["fields"])


class AppsPlatforms(AppsTestCase):
    """Start channel events, limit the chat and moderate a viewer, only with the app's permission for it."""

    login = "appsplatforms"

    def run(self):
        client = self.connected_client(remoteControl="control")
        poll = {
            "kind": "poll",
            "platform": "twitch",
            "title": "Pizza?",
            "options": ["Yes", "No"],
            "seconds": 300,
        }
        client.call("start_channel_event", poll)
        self.assert_tool_error(
            lambda: client.call("start_channel_event", poll),
            "Twitch refused this. One may already be running, or the channel can't have polls.",
        )
        client.call("start_channel_event", {**poll, "kind": "prediction", "platform": "kick"})
        client.call("start_channel_event", {"kind": "raid", "platform": "twitch", "channel": "friend"})
        client.call("set_chat_mode", {"kind": "slow", "platform": "kick", "on": True, "seconds": 30})
        client.call("set_chat_mode", {"kind": "slow", "platform": "kick", "on": False})
        self.assert_not_in("moderate_user", client.tools())
        moderator = self.connected_client(remoteControl="control", moderate=True)
        timeout = {"kind": "timeout", "platform": "twitch", "user": "troll", "seconds": 600}
        moderator.call("moderate_user", timeout)
        self.assert_tool_error(
            lambda: moderator.call("moderate_user", {**timeout, "user": "nobody"}),
            "Twitch refused this. There may be no such user, or they may already be that or can't be.",
        )


class AppsFrame(AppsTestCase):
    """Get a picture of the stream, only with the app's own permission for it."""

    def run(self):
        blind = self.connected_client(remoteControl="control")
        self.assert_not_in("get_frame", blind.tools())
        self.assert_tool_error(
            lambda: blind.image("get_frame"),
            "This app may not do this. It needs Preview, which the streamer can allow under AI apps in Moblin Cloud's dashboard.",
        )
        client = self.connected_client(remoteControl="view", preview=True)
        self.assert_in("get_frame", client.tools())
        kind, picture = client.image("get_frame")
        self.assert_equal(kind, "image/png")
        self.assert_equal(picture[:8], b"\x89PNG\r\n\x1a\n")
        apps = self.dashboard.get("/account/apps")["apps"]
        app = next(app for app in apps if app["permissions"]["preview"])
        changed = self.dashboard.post(f"/account/apps/{app['id']}/permissions", {"preview": True})
        self.assert_equal([app["permissions"]["preview"] for app in changed["apps"]], [False, False])
        self.assert_not_in("get_frame", client.tools())


class AppsSecrets(AppsTestCase):
    """See and change a stream's URL, only with the app's own permission for the secrets."""

    def run(self):
        blind = self.connected_client(remoteControl="control")
        stream_id = blind.call("list_items", {"kind": "stream"})["items"][1]["id"]
        stream = {"kind": "stream", "id": stream_id}

        def saved_url() -> str:
            return self.control({"getStream": {"id": stream_id, "secrets": True}})["stream"]["url"]

        url = saved_url()
        self.assert_equal(url, "rtmps://kick.example/app/key")
        self.assert_equal(blind.call("get_item", stream)["url"], "rtmps://")
        blind.call("update_item", {**stream, "changes": {"url": "rtmp://other.example/app/key"}})
        self.assert_equal(saved_url(), url)
        self.moblin.set_live(False)
        client = self.connected_client(remoteControl="control", secrets=True)
        self.assert_equal(client.call("list_pages")["pages"][0]["maySeeSecrets"], True)
        self.assert_equal(client.call("get_item", stream)["url"], url)
        try:
            client.call("update_item", {**stream, "changes": {"url": "rtmp://other.example/app/key"}})
            self.assert_equal(saved_url(), "rtmp://other.example/app/key")
        finally:
            client.call("update_item", {**stream, "changes": {"url": url}})
        self.assert_not_in("privacyRegions", client.call("get_settings", {"kind": "location"}))
        client.call("update_settings", {"kind": "location", "changes": {"privacyRegions": []}})
        self.assert_equal(len(self.moblin.privacy_regions()), 1)
        apps = self.dashboard.get("/account/apps")["apps"]
        app = next(app for app in apps if app["permissions"]["secrets"])
        self.dashboard.post(f"/account/apps/{app['id']}/permissions", {"remoteControl": "view"})
        self.assert_equal(client.call("get_item", stream)["url"], "rtmps://")

    def teardown(self):
        self.moblin.set_live(True)
        super().teardown()


class AppsToken(AppsTestCase):
    """Use an app token, for an AI app that can't sign in."""

    def run(self):
        created = self.dashboard.post(
            "/account/apps/tokens", {"name": "LM Studio", "permissions": {"remoteControl": "view"}}
        )
        client = McpClient(created["url"])
        client.token = created["token"]
        self.assert_equal(client.call("get_status")["connected"], True)
        settings = client.call("get_page_settings")
        self.assert_not_in("merchantId", settings)
        self.assert_not_in("moblinCloudKey", str(settings))
        self.assert_refused(lambda: type(self.dashboard)(self.backend.url, created["token"]).account())


class AppsAssistant(AppsTestCase):
    """Keep an assistant's app away from the streamer's page until the streamer allows AI apps."""

    def run(self):
        assistant = self.sign_in("appsassistant")
        account = self.dashboard.add_assistant("twitch", "appsassistant")
        assistant_id = account["twitchAssistants"][0]["id"]
        created = assistant.post(
            "/account/apps/tokens", {"name": "LM Studio", "permissions": {"remoteControl": "control"}}
        )
        client = McpClient(created["url"])
        client.token = created["token"]
        try:
            self.dashboard.set_assistant_remote_control("twitch", assistant_id, "view")
            self.assert_equal(len(client.call("list_pages")["pages"]), 1)
            self.dashboard.set_assistant_ai_apps("twitch", assistant_id, True)
            self.assert_equal(client.call("list_pages")["pages"][1]["remoteControl"], "view")
            self.assert_equal(client.call("get_status", {"page": self.page_id})["connected"], True)
            self.assert_tool_error(
                lambda: client.call("set_switch", {"kind": "mute", "page": self.page_id, "on": True}),
                "The streamer has not let you control Moblin.",
            )
        finally:
            self.dashboard.remove_assistant("twitch", assistant_id)
            assistant.post(f"/account/apps/{created['apps'][0]['id']}/remove")


def tests(context: Context):
    return [
        AppsConnect(context),
        AppsControl(context),
        AppsPlatforms(context),
        AppsFrame(context),
        AppsSecrets(context),
        AppsToken(context),
        AppsAssistant(context),
    ]
