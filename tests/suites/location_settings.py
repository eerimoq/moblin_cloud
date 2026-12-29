"""The location settings' requests through the device control route, against the fake Moblin."""

import copy

from ..utils.context import Context
from ..utils.fake_twitch import user_id_of
from .scene_editor import SceneEditorTestCase

REFUSED = "Moblin refused the change. Reload the location settings and try again."


class LocationSettingsTestCase(SceneEditorTestCase):
    login = "locationsettings"

    def setup(self):
        super().setup()
        self.original = copy.deepcopy(self.location())

    def location(self) -> dict:
        return self.control({"getLocation": {}})["location"]

    def update(self, **changes) -> dict:
        return self.control({"updateLocation": {"location": {**self.location(), **changes}}})

    def patch(self, **patch) -> dict:
        return self.control({"patchLocation": {"patch": patch}})

    def teardown(self):
        self.control({"updateLocation": {"location": self.original}})


class LocationSettingsChanges(LocationSettingsTestCase):
    """Read and change the location settings, with Moblin's refusals answered 409."""

    def run(self):
        location = self.location()
        self.assert_equal(
            [location["enabled"], location["desiredAccuracy"], location["distanceFilter"]],
            [True, {"best": {}}, {"none": {}}],
        )
        self.update(enabled=False, desiredAccuracy={"hundredMeters": {}}, resetWhenGoingLive=True)
        self.patch(distanceFilter={"fiftyMeters": {}})
        self.assert_backend_error(409, lambda: self.patch(distanceFilter={"oneMile": {}}), REFUSED)
        self.assert_backend_error(409, lambda: self.patch(enabled="yes"))
        location = self.location()
        self.assert_equal(
            [
                location["enabled"],
                location["desiredAccuracy"],
                location["distanceFilter"],
                location["resetWhenGoingLive"],
            ],
            [False, {"hundredMeters": {}}, {"fiftyMeters": {}}, True],
        )


class LocationSettingsPrivacyRegions(LocationSettingsTestCase):
    """The streamer reads and changes the privacy regions, and Moblin refuses ones off the map."""

    def run(self):
        regions = self.location()["privacyRegions"]
        self.assert_equal(regions, self.moblin.privacy_regions())
        self.assert_equal(len(regions), 1)
        added = {
            "id": "2A0C7E0B-6E0B-4C35-9F0C-0B1E3A5D7F90",
            "latitude": 59.3,
            "longitude": 18.1,
            "latitudeDelta": 0.02,
            "longitudeDelta": 0.03,
        }
        self.update(privacyRegions=[*regions, added])
        self.patch(privacyRegions=[{"id": regions[0]["id"], "latitude": 57.8}, {"id": added["id"]}])
        self.assert_equal(self.moblin.privacy_regions(), [{**regions[0], "latitude": 57.8}, added])
        for change in [{"latitude": 91}, {"longitudeDelta": 0}, {"id": regions[0]["id"]}]:
            refused = [regions[0], {**added, **change}]
            self.assert_backend_error(
                409, lambda refused=refused: self.update(privacyRegions=refused), REFUSED
            )
        self.update(privacyRegions=[added])
        self.assert_equal(self.location()["privacyRegions"], [added])


class LocationSettingsSecrets(LocationSettingsTestCase):
    """An assistant only sees and changes the privacy regions when the streamer lets them see secrets."""

    def run(self):
        assistant = self.sign_in("location_secrets_mod")
        assistant_id = user_id_of("location_secrets_mod")
        self.dashboard.add_assistant("twitch", "location_secrets_mod")
        self.dashboard.set_assistant_remote_control("twitch", assistant_id, "control")
        regions = self.moblin.privacy_regions()

        def as_assistant(control: dict) -> dict:
            return assistant.control_device(self.page_id, self.device, control)

        location = as_assistant({"getLocation": {"secrets": True}})["location"]
        self.assert_equal(location["privacyRegions"], [])
        as_assistant({"updateLocation": {"location": {**location, "enabled": False}, "secrets": True}})
        as_assistant({"patchLocation": {"patch": {"privacyRegions": []}, "secrets": True}})
        self.assert_equal(self.moblin.privacy_regions(), regions)
        self.assert_equal(self.location()["enabled"], False)
        self.dashboard.set_assistant_secrets("twitch", assistant_id, True)
        location = as_assistant({"getLocation": {}})["location"]
        self.assert_equal(location["privacyRegions"], regions)
        as_assistant({"updateLocation": {"location": {**location, "privacyRegions": []}}})
        self.assert_equal(self.moblin.privacy_regions(), [])

    def teardown(self):
        self.dashboard.remove_assistant("twitch", user_id_of("location_secrets_mod"))
        super().teardown()


class LocationSettingsData(LocationSettingsTestCase):
    """The counted distances are Moblin's own: they are reset on request but never set."""

    def run(self):
        location = self.location()
        self.assert_equal([location["distance"], location["splitDistance"]], [1200, 300])
        self.update(distance=5, splitDistance=5)
        self.assert_equal(self.location()["distance"], 1200)
        self.control({"resetLocationData": {"split": True}})
        location = self.location()
        self.assert_equal(
            [location["distance"], location["splitDistance"], location["splitAltitudeAscent"]],
            [1200, 0, 0],
        )
        self.control({"resetLocationData": {"split": False}})
        location = self.location()
        self.assert_equal([location["distance"], location["altitudeAscent"]], [0, 0])


class LocationSettingsView(LocationSettingsTestCase):
    """An assistant who only views reads the location settings but can't change them."""

    def run(self):
        assistant = self.sign_in("location_mod")
        self.dashboard.add_assistant("twitch", "location_mod")
        self.dashboard.set_assistant_remote_control("twitch", user_id_of("location_mod"), "view")

        def as_assistant(control: dict) -> dict:
            return assistant.control_device(self.page_id, self.device, control)

        location = as_assistant({"getLocation": {}})["location"]
        self.assert_equal(location, {**self.location(), "privacyRegions": []})
        self.assert_backend_error(403, lambda: as_assistant({"updateLocation": {"location": location}}))
        self.assert_backend_error(403, lambda: as_assistant({"patchLocation": {"patch": {"enabled": True}}}))
        self.assert_backend_error(403, lambda: as_assistant({"resetLocationData": {"split": True}}))

    def teardown(self):
        self.dashboard.remove_assistant("twitch", user_id_of("location_mod"))
        super().teardown()


def tests(context: Context):
    return [
        LocationSettingsChanges(context),
        LocationSettingsPrivacyRegions(context),
        LocationSettingsSecrets(context),
        LocationSettingsData(context),
        LocationSettingsView(context),
    ]
