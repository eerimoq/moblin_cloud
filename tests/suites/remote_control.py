from ..utils.context import Context
from ..utils.fake_moblin import FakeMoblin
from ..utils.moblin import Moblin
from ..utils.moblin import wheel_option
from ..utils.test_case import TestCase

WHEEL = [wheel_option("Dance"), wheel_option("Spin again", 4)]


class RemoteControlTestCase(TestCase):
    """The streamer's Moblin connected to the backend with the Moblin Cloud key from the dashboard."""

    login = "streamer"

    def setup(self):
        self.dashboard = self.sign_in(self.login)
        self.viewer = self.frontend.viewer(self.dashboard.page_id())

    @property
    def moblin(self) -> Moblin:
        return self.context.moblin

    def connected(self) -> bool:
        return self.dashboard.account()["settings"]["connected"]


class RemoteControlConnects(RemoteControlTestCase):
    """Show in the dashboard that Moblin is connected."""

    def run(self):
        self.moblin.disconnect_from_backend()
        self.wait_until(lambda: not self.connected(), "Moblin to be disconnected")
        self.moblin.connect_to_backend(self.dashboard.moblin_cloud_key())
        self.wait_until(self.connected, "Moblin to be connected")
        self.moblin.disconnect_from_backend()
        self.wait_until(lambda: not self.connected(), "Moblin to be disconnected")


class RemoteControlReconnects(RemoteControlTestCase):
    """Show Moblin as connected again after its connection drops."""

    def run(self):
        self.moblin.connect_to_backend(self.dashboard.moblin_cloud_key())
        old = self.moblin.disconnect()
        self.moblin.wait_for_backend_connection(self.dashboard.moblin_cloud_key(), other_than=old)
        self.wait_until(self.connected, "Moblin to be connected again")


class RemoteControlWheel(RemoteControlTestCase):
    """Show the wheel picked in Moblin's Moblin Cloud settings on the page, and no wheel without one."""

    def run(self):
        self.moblin.connect_to_backend(self.dashboard.moblin_cloud_key(), WHEEL)
        expected = {"options": [{"text": option["text"], "weight": option["weight"]} for option in WHEEL]}
        self.wait_until(lambda: self.viewer.spin()["wheel"] == expected, "the wheel to be on the page")
        wheel = self.moblin.wheel()
        assert wheel is not None
        self.assert_equal(wheel["options"][1]["text"], "Spin again")
        self.moblin.connect_to_backend(self.dashboard.moblin_cloud_key())
        self.wait_until(lambda: self.viewer.spin()["wheel"] is None, "the wheel to be gone")


class RemoteControlWheelChanges(RemoteControlTestCase):
    """Follow changes to Moblin's wheel while it stays connected."""

    def run(self):
        self.moblin.connect_to_backend(self.dashboard.moblin_cloud_key(), WHEEL)
        expected = {"options": [{"text": option["text"], "weight": option["weight"]} for option in WHEEL]}
        self.wait_until(lambda: self.viewer.spin()["wheel"] == expected, "the wheel to be on the page")
        self.moblin.change_wheel(None)
        self.wait_until(lambda: self.viewer.spin()["wheel"] is None, "the removed wheel to be gone")
        self.moblin.change_wheel(WHEEL)
        self.wait_until(lambda: self.viewer.spin()["wheel"] == expected, "the wheel to be back on the page")


class RemoteControlIcon(RemoteControlTestCase):
    """Show the icon in the top right of Moblin's UI on the page, and follow changes to it."""

    def run(self):
        self.moblin.connect_to_backend(self.dashboard.moblin_cloud_key())
        self.wait_until(lambda: self.viewer.profile()["icon"] is not None, "the icon to be on the page")
        self.assert_equal(self.viewer.profile()["icon"], "plain")
        self.moblin.change_icon()
        self.wait_until(lambda: self.viewer.profile()["icon"] == "king", "the new icon to be on the page")


class RemoteControlNewMoblinCloudKeyDisconnects(RemoteControlTestCase):
    """Disconnect Moblin when the streamer replaces the Moblin Cloud key, until it gets the new one."""

    def run(self):
        self.moblin.connect_to_backend(self.dashboard.moblin_cloud_key())
        old_key = self.moblin.connected_key()
        assert old_key is not None
        position = self.moblin.rejected_keys_position()
        new_key = self.dashboard.new_moblin_cloud_key()["key"]
        self.assert_false(self.dashboard.account()["settings"]["connected"])
        self.moblin.wait_for_rejected_key(old_key, start=position)
        self.assert_false(self.connected())
        self.moblin.connect_to_backend(new_key)
        self.wait_until(self.connected, "Moblin to be connected with the new Moblin Cloud key")


class RemoteControlTestDeliveries(RemoteControlTestCase):
    """Send a free test tip and wheel spin from the dashboard, which Moblin gets like paid ones."""

    def run(self):
        self.moblin.connect_to_backend(self.dashboard.moblin_cloud_key(), WHEEL)
        self.wait_until(lambda: self.viewer.spin()["wheel"] is not None, "the wheel to be on the page")
        account = self.dashboard.account()
        name = account["twitch"]["name"]
        tips = account["settings"]["tips"]
        amount = tips["amounts"][0] if tips is not None and tips["enabled"] else 500
        start = self.moblin.backend_requests_position()
        self.assert_equal(self.dashboard.test_tip("Testing tips"), {})
        tip = self.moblin.wait_for_new_backend_request("message", start)
        self.assert_equal(
            {key: value for key, value in tip.body.items() if key != "requestId"},
            {
                "name": name,
                "message": "Testing tips",
                "amount": f"{amount // 100}.{amount % 100:02}",
                "currency": account["settings"]["currency"],
            },
        )
        spin = account["settings"]["spin"]
        spins = spin["options"][0]["spins"] if spin is not None and spin["enabled"] else 1
        start = self.moblin.backend_requests_position()
        self.assert_equal(self.dashboard.test_spin(), {})
        request = self.moblin.wait_for_new_backend_request("wheelOfLuck", start)
        self.assert_equal([request.body["name"], request.body["count"]], [name, spins])
        self.assert_not_equal(request.body["requestId"], tip.body["requestId"])


class RemoteControlNoWheel(RemoteControlTestCase):
    """Tell the streamer to pick a wheel in Moblin when testing a spin while Moblin has none."""

    def run(self):
        self.moblin.connect_to_backend(self.dashboard.moblin_cloud_key())
        self.wait_until(lambda: self.viewer.spin()["connected"], "Moblin to be connected")
        self.assert_equal(self.viewer.spin()["wheel"], None)
        self.assert_backend_error(
            409,
            self.dashboard.test_spin,
            "Pick a wheel of luck in Moblin's Moblin Cloud settings first.",
        )


class RemoteControlDevices(RemoteControlTestCase):
    """Send spins to the first device with a wheel and tips to every device, all connected with the one Moblin Cloud key."""

    login = "devices"

    def connected(self):
        return [device for device in self.dashboard.account()["devices"] if device["connected"]]

    def run(self):
        key = self.dashboard.moblin_cloud_key()
        self.moblin.connect_to_backend(key, WHEEL)
        self.wait_until(lambda: self.viewer.spin()["wheel"] is not None, "the wheel to be on the page")
        self.second = FakeMoblin(None, self.backend.url, key=key, device_id="SECOND", reconnect_delay=0.1)
        self.second.start()
        self.wait_until(lambda: len(self.connected()) == 2, "the second device to connect")
        devices = self.connected()
        self.assert_equal([(device["id"], device["wheel"]) for device in devices][1], ("SECOND", False))
        self.assert_true(devices[0]["wheel"])
        start = self.moblin.backend_requests_position()
        self.dashboard.test_tip()
        self.moblin.wait_for_new_backend_request("message", start)
        self.wait_until(lambda: len(self.second.handled_request_ids) == 1, "the second device to get the tip")
        self.second.stop()
        self.wait_until(lambda: len(self.connected()) == 1, "the second device to disconnect")

    def teardown(self):
        if hasattr(self, "second"):
            self.second.stop()


class RemoteControlDeviceStatus(RemoteControlTestCase):
    """Watch a device's status on its device page, which Moblin pushes while someone watches, and control it."""

    login = "status"

    def run(self):
        self.moblin.connect_to_backend(self.dashboard.moblin_cloud_key(), WHEEL)
        self.wait_until(self.connected, "Moblin to connect")
        page_id = self.dashboard.page_id()
        device = self.dashboard.account()["devices"][0]["id"]
        events = self.dashboard.device_events(page_id, device)
        try:
            name, snapshot = events.next()
            self.assert_equal(name, "snapshot")
            self.assert_true(snapshot["connected"])
            state = events.wait_for("state")
            self.assert_in("muted", state["data"])
            settings = events.wait_for("settings")
            self.assert_true(len(settings["data"]["scenes"]) > 0)
            status = events.wait_for("status")
            self.assert_in("audioInfo", status["topRight"])
            self.assert_equal(status["sample"]["bonding"][0]["name"], "Cellular")
            self.dashboard.control_device(page_id, device, {"triggerReaction": {"reaction": {"hearts": {}}}})
            self.assert_backend_error(
                502,
                lambda: self.dashboard.control_device(
                    page_id, device, {"triggerReaction": {"reaction": {"thumbsUp": {}}}}
                ),
                "Moblin could not answer. Try again.",
            )
            self.assert_backend_error(
                502,
                lambda: self.dashboard.control_device(
                    page_id, device, {"setFilter": {"filter": {"fishEye": {}}, "on": True}}
                ),
            )
            self.dashboard.control_device(page_id, device, {"setMute": {"on": True}})
            self.wait_until(
                lambda: events.wait_for("state")["data"].get("muted") is True, "the mute to be reported"
            )
            self.dashboard.control_device(page_id, device, {"setMute": {"on": False}})
            self.wait_until(
                lambda: events.wait_for("state")["data"].get("muted") is False, "the unmute to be reported"
            )
            self.assert_backend_error(
                422, lambda: self.dashboard.control_device(page_id, device, {"tip": {"name": "x"}})
            )
        finally:
            events.close()


class RemoteControlDeviceScreen(RemoteControlTestCase):
    """Set a filter on a device and show its preview on its device page, as the fake Moblin does until
    Moblin Cloud forwards these requests."""

    login = "screen"

    def run(self):
        self.moblin.connect_to_backend(self.dashboard.moblin_cloud_key(), WHEEL)
        self.wait_until(self.connected, "Moblin to connect")
        page_id = self.dashboard.page_id()
        device = self.dashboard.account()["devices"][0]["id"]
        events = self.dashboard.device_events(page_id, device)
        try:
            self.dashboard.control_device(
                page_id, device, {"setFilter": {"filter": {"grayScale": {}}, "on": True}}
            )
            self.wait_until(
                lambda: {"grayScale": {}} in (events.wait_for("state")["data"].get("filters") or []),
                "the filter to be reported",
            )
        finally:
            events.close()
        preview = self.dashboard.device_preview(page_id, device)
        try:
            self.assert_true(len(preview.wait_for("frame")["image"]) > 0)
        finally:
            preview.close()


class RemoteControlMoblinCloudSettings(RemoteControlTestCase):
    """Pick the wheel of luck and alerts widgets Moblin Cloud uses from the device page, like in
    Moblin's Moblin Cloud settings."""

    login = "cloudsettings"

    def run(self):
        self.moblin.connect_to_backend(self.dashboard.moblin_cloud_key(), WHEEL)
        self.wait_until(self.connected, "Moblin to connect")
        self.wait_until(lambda: self.viewer.spin()["wheel"] is not None, "the wheel to be on the page")
        page_id = self.dashboard.page_id()
        device = self.dashboard.account()["devices"][0]["id"]
        events = self.dashboard.device_events(page_id, device)
        try:
            settings = events.wait_for("settings")["data"]
            cloud = settings["tips"]
            self.assert_equal(settings["moblinCloud"], cloud)
            wheel = cloud["wheelOfLuckWidgetId"]
            widgets = self.dashboard.control_device(page_id, device, {"getWidgets": {}})["widgets"]
            self.assert_in(wheel, [widget["id"] for widget in widgets if widget["type"] == "Wheel of luck"])
            self.assert_true("alertsWidgetId" not in cloud, "no alerts widget is picked at first")
            alerts = next(widget["id"] for widget in widgets if widget["type"] == "Alerts")
            self.dashboard.control_device(page_id, device, {"setMoblinCloudWheelOfLuckWidget": {}})
            self.wait_until(lambda: self.viewer.spin()["wheel"] is None, "the wheel to be gone from the page")
            self.wait_until(
                lambda: "wheelOfLuckWidgetId" not in events.wait_for("settings")["data"]["moblinCloud"],
                "the settings to show no wheel",
            )
            self.dashboard.control_device(page_id, device, {"setMoblinCloudAlertsWidget": {"id": alerts}})
            self.wait_until(
                lambda: events.wait_for("settings")["data"]["moblinCloud"].get("alertsWidgetId") == alerts,
                "the alerts widget to be picked",
            )
            self.dashboard.control_device(page_id, device, {"setMoblinCloudWheelOfLuckWidget": {"id": wheel}})
            self.wait_until(
                lambda: self.viewer.spin()["wheel"] is not None, "the wheel to be back on the page"
            )
            self.assert_backend_error(
                422,
                lambda: self.dashboard.control_device(
                    page_id, device, {"setMoblinCloudWheelOfLuckWidget": {"id": "W"}}
                ),
            )
            self.assert_backend_error(
                502,
                lambda: self.dashboard.control_device(
                    page_id, device, {"setMoblinCloudWheelOfLuckWidget": {"id": alerts}}
                ),
            )
            self.dashboard.control_device(page_id, device, {"setTipsWheelOfLuckWidget": {}})
            self.wait_until(lambda: self.viewer.spin()["wheel"] is None, "the wheel to be gone again")
            self.dashboard.control_device(page_id, device, {"setTipsWheelOfLuckWidget": {"id": wheel}})
            self.wait_until(lambda: self.viewer.spin()["wheel"] is not None, "the wheel to be back again")
            self.dashboard.control_device(page_id, device, {"setTipsAlertsWidget": {}})
            self.wait_until(
                lambda: "alertsWidgetId" not in events.wait_for("settings")["data"]["moblinCloud"],
                "the settings to show no alerts widget",
            )
        finally:
            events.close()


def tests(context: Context):
    return [
        RemoteControlConnects(context),
        RemoteControlReconnects(context),
        RemoteControlWheel(context),
        RemoteControlWheelChanges(context),
        RemoteControlIcon(context),
        RemoteControlNewMoblinCloudKeyDisconnects(context),
        RemoteControlTestDeliveries(context),
        RemoteControlNoWheel(context),
        RemoteControlDevices(context),
        RemoteControlDeviceStatus(context),
        RemoteControlDeviceScreen(context),
        RemoteControlMoblinCloudSettings(context),
    ]
