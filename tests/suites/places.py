import base64
import math
import time
from datetime import datetime
from datetime import timedelta
from datetime import timezone

import requests

from ..utils.context import Context
from ..utils.fake_moblin import SNAPSHOT
from ..utils.fake_twitch import user_id_of
from ..utils.frontend import Dashboard
from ..utils.test_case import TestCase

STOCKHOLM = {
    "latitude": 59.33,
    "longitude": 18.07,
    "name": "Stockholm",
    "date": "2025-06-21",
    "endDate": "2025-06-23",
    "text": "Midsummer",
    "picture": "https://example.com/square.jpg",
    "links": [
        {"url": "https://youtu.be/dQw4w9WgXcQ", "spot": 0},
        {"url": "https://example.com/harbour.jpg", "description": "The harbour"},
    ],
    "spots": [
        {
            "latitude": 59.32,
            "longitude": 18.09,
            "name": "Skeppsholmen",
            "picture": "https://example.com/island.jpg",
        }
    ],
    "tags": ["midsummer", "old town"],
}
INVALID = "A place needs a name of at most 100 characters, its links must start with https://, its picture must be a link to an image and it takes at most 10 tags of at most 30 characters."


class PlacesTestCase(TestCase):
    def listed(self, page_id: str) -> list:
        response = requests.get(f"{self.backend.url}/pages/{page_id}/places", timeout=10)
        response.raise_for_status()
        places: list = response.json()["places"]
        return places

    def places(self, page_id: str) -> list:
        places = self.listed(page_id)
        for place in places:
            self.assert_true(isinstance(place.pop("updatedAt"), int))
        return places

    def has_map(self, page_id: str) -> bool:
        response = requests.get(f"{self.backend.url}/pages/{page_id}", timeout=10)
        response.raise_for_status()
        has_map: bool = response.json()["map"]
        return has_map

    def read_tile(self, zoom: int, latitude: float, longitude: float, *tags: str, **days: str) -> dict:
        size = 2**zoom
        x = int((longitude + 180) / 360 * size)
        y = int((1 - math.asinh(math.tan(math.radians(latitude))) / math.pi) / 2 * size)
        response = requests.get(
            f"{self.backend.url}/places/tiles/{zoom}/{x}/{y}",
            params={"tag": tags, **days},
            timeout=10,
        )
        response.raise_for_status()
        self.assert_equal(response.headers["cache-control"], "public, max-age=600")
        tile: dict = response.json()
        return tile

    def read_latest(self, zoom: int, latitude: float, longitude: float, *tags: str, **days: str) -> dict:
        """Lists the latest places in a tile's bounds, like the shared map for a view that is that tile."""
        size = 2**zoom
        x = int((longitude + 180) / 360 * size)
        y = int((1 - math.asinh(math.tan(math.radians(latitude))) / math.pi) / 2 * size)
        north, south = (
            math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * row / size)))) for row in [y, y + 1]
        )
        response = requests.get(
            f"{self.backend.url}/places/latest",
            params={
                "west": x / size * 360 - 180,
                "south": south,
                "east": (x + 1) / size * 360 - 180,
                "north": north,
                "tag": tags,
                **days,
            },
            timeout=10,
        )
        response.raise_for_status()
        self.assert_equal(response.headers["cache-control"], "public, max-age=600")
        latest: dict = response.json()
        return latest

    def find_tags(self, prefix: str) -> list:
        response = requests.get(f"{self.backend.url}/places/tags", params={"prefix": prefix}, timeout=10)
        response.raise_for_status()
        tags: list = response.json()["tags"]
        return tags

    def find_streamers(self, prefix: str) -> list:
        response = requests.get(f"{self.backend.url}/places/streamers", params={"prefix": prefix}, timeout=10)
        response.raise_for_status()
        streamers: list = response.json()["streamers"]
        return streamers

    def tile(self, zoom: int, latitude: float, longitude: float) -> list:
        places: list = self.read_tile(zoom, latitude, longitude)["places"]
        return places

    def tile_streamers(self, zoom: int, latitude: float, longitude: float) -> dict:
        streamers: dict = self.read_tile(zoom, latitude, longitude)["streamers"]
        return streamers


class PlacesMap(PlacesTestCase):
    """Keep the places a streamer has been, with their days, texts, pictures and described links, show the published ones to anyone newest first, and remove them one by one, several at once and with the account."""

    def run(self):
        streamer = self.sign_in("mapstreamer")
        page_id = streamer.page_id()
        self.assert_equal([self.places(page_id), self.has_map(page_id)], [[], False])

        def tagged() -> int:
            return sum(tag["count"] for tag in self.find_tags("midsummer"))

        before = tagged()
        stockholm = streamer.add_place(page_id, STOCKHOLM, publish=False)
        self.assert_equal(stockholm, {**STOCKHOLM, "id": stockholm["id"], "public": False})
        self.assert_equal([self.places(page_id), self.has_map(page_id)], [[], False])
        self.assert_equal([place["public"] for place in streamer.own_places(page_id)], [False])
        self.assert_equal(tagged(), before)
        streamer.publish_places(page_id, [stockholm["id"]])
        self.assert_equal(self.places(page_id), [{**STOCKHOLM, "id": stockholm["id"]}])
        self.assert_equal(tagged(), before + 1)
        streamer.publish_places(page_id, [stockholm["id"]], False)
        self.assert_equal([self.places(page_id), self.has_map(page_id)], [[], False])
        self.assert_equal(tagged(), before)
        streamer.publish_places(page_id, [stockholm["id"]])
        undated = streamer.add_place(
            page_id, {"latitude": -33.87, "longitude": 151.21, "name": " Sydney ", "date": "2018-04-01"}
        )
        self.assert_equal(undated["name"], "Sydney")
        undated_id = streamer.add_place(
            page_id, {"latitude": 0, "longitude": 0, "name": "Someday"}, publish=False
        )["id"]
        self.assert_backend_error(
            422,
            lambda: streamer.publish_places(page_id, [undated_id]),
            "Add a date to publish this place.",
        )
        streamer.remove_place(page_id, undated_id)
        older = streamer.add_place(
            page_id, {"latitude": 35.69, "longitude": 139.75, "name": "Tokyo", "date": "2019-04-01"}
        )
        self.assert_equal([place["name"] for place in self.places(page_id)], ["Stockholm", "Tokyo", "Sydney"])
        self.assert_true(self.has_map(page_id))
        moved = streamer.update_place(
            page_id, older["id"], {**older, "date": "2026-01-01", "endDate": "2026-01-01", "text": "Again"}
        )
        self.assert_equal([moved["id"], moved["text"], "endDate" in moved], [older["id"], "Again", False])
        self.backend.restart()
        self.assert_equal([place["name"] for place in self.places(page_id)], ["Tokyo", "Stockholm", "Sydney"])
        streamer.remove_place(page_id, undated["id"])
        self.assert_backend_error(
            404, lambda: streamer.remove_place(page_id, undated["id"]), "This place is no longer on the map."
        )
        self.assert_equal(len(self.places(page_id)), 2)
        streamer.remove_places(page_id, [stockholm["id"], undated["id"]])
        self.assert_equal([place["name"] for place in self.places(page_id)], ["Tokyo"])
        streamer.delete_account()
        response = requests.get(f"{self.backend.url}/pages/{page_id}/places", timeout=10)
        self.assert_equal(response.status_code, 404)
        again = self.sign_in("mapstreamer")
        self.assert_equal(self.places(again.page_id()), [])


class PlacesBackup(PlacesTestCase):
    """Keep a backup of the places from before they change, at most one a day, tell what restoring it changes, and restore it with the places' ids, also after a restart."""

    def run(self):
        streamer = self.sign_in("mapbackup")
        page_id = streamer.page_id()
        stockholm = streamer.add_place(page_id, STOCKHOLM)
        self.assert_equal(
            [[backup["cause"], backup["places"]] for backup in streamer.backups()], [["streamer", 1]]
        )
        shown = self.places(page_id)
        tokyo = streamer.add_place(
            page_id, {"latitude": 35.69, "longitude": 139.75, "name": "Tokyo", "date": "2019-04-01"}
        )
        streamer.update_place(page_id, stockholm["id"], {**STOCKHOLM, "name": "Gamla stan"})
        saved = streamer.backups()
        self.assert_equal(len(saved), 1)
        self.backend.restart()
        changes = streamer.backup_changes(saved[0]["id"])
        self.assert_equal(
            [changes["added"]["count"], changes["removed"]["names"], changes["changed"]],
            [0, ["Tokyo"], [{"name": "Gamla stan", "fields": ["name", "public"]}]],
        )
        self.assert_equal(len(self.places(page_id)), 2)
        streamer.restore_backup(saved[0]["id"])
        self.assert_equal(self.places(page_id), [])
        streamer.publish_places(page_id, [stockholm["id"]])
        self.assert_equal(self.places(page_id), shown)
        self.assert_equal(streamer.backups(), saved)
        self.assert_backend_error(404, lambda: streamer.update_place(page_id, tokyo["id"], STOCKHOLM))
        other = self.sign_in("mapbackupother")
        self.assert_equal(other.backups(), [])
        for call in [other.backup_changes, other.restore_backup]:
            self.assert_backend_error(
                404, lambda call=call: call(saved[0]["id"]), "This backup no longer exists."
            )
        self.assert_equal(self.places(page_id), shown)


class PlacesBackupSettings(PlacesTestCase):
    """Restore the page settings from a backup, without a premium look for an account that is no longer premium, a paid feature turned on without a payment account or another currency for what is turned on."""

    def run(self):
        streamer = self.sign_in_premium("mapbackuplook")
        self.context.page_with_paypal(streamer)
        tips = {"amounts": [500], "enabled": True}
        off = {**tips, "enabled": False}
        streamer.change_settings(accent="#12ab34", font="pixel", message="Hello", tips=tips)
        self.assert_equal(streamer.backups(), [])
        streamer.change_settings(accent=None, font=None, message="Bye")
        saved = streamer.backups()[0]["id"]

        def look() -> list:
            settings = streamer.account()["settings"]
            return [settings[field] for field in ["currency", "accent", "font", "message", "tips"]]

        self.assert_equal(streamer.backup_changes(saved)["settings"], ["accent", "font", "message"])
        streamer.restore_backup(saved)
        self.assert_equal(look(), ["USD", "#12ab34", "pixel", "Hello", tips])
        streamer.change_settings(tips=off)
        streamer.change_settings(currency="SEK")
        streamer.change_settings(tips=tips)
        refused = "This backup has another currency. Turn off tips, the wheel, effects and videos before restoring it."
        self.assert_backend_error(409, lambda: streamer.backup_changes(saved), refused)
        self.assert_backend_error(409, lambda: streamer.restore_backup(saved), refused)
        self.assert_equal(look()[0], "SEK")
        streamer.change_settings(tips=off)
        streamer.restore_backup(saved)
        self.assert_equal(look(), ["USD", "#12ab34", "pixel", "Hello", tips])
        streamer.change_settings(message="Bye", tips=off)
        streamer.disconnect_paypal()
        self.assert_equal(streamer.backup_changes(saved)["settings"], ["message"])
        streamer.restore_backup(saved)
        self.assert_equal(look(), ["USD", "#12ab34", "pixel", "Hello", off])
        self.assert_none(self.frontend.viewer(streamer.page_id()).tips())
        streamer.change_settings(accent="pink", font=None, message="Bye")
        admin = self.sign_in("admin")
        admin.set_premium(self.account_id_of(admin, "mapbackuplook"), False)
        self.assert_equal(streamer.backup_changes(saved)["settings"], ["message"])
        streamer.restore_backup(saved)
        self.assert_equal(look(), ["USD", "pink", None, "Hello", off])
        kept = [backup["id"] for backup in streamer.backups()]
        self.assert_equal(kept, [saved])


class PlacesBackupLimits(PlacesTestCase):
    """Take 10 restores a minute from an account."""

    def run(self):
        streamer = self.sign_in("mapbackuplimits")
        page_id = streamer.page_id()
        streamer.add_place(page_id, STOCKHOLM)
        streamer.add_place(page_id, {**STOCKHOLM, "name": "Uppsala"})
        saved = streamer.backups()[0]["id"]
        for _ in range(10):
            streamer.restore_backup(saved)
        self.assert_backend_error(
            429, lambda: streamer.restore_backup(saved), "Too many restores. Wait a minute and try again."
        )
        self.assert_equal(len(streamer.backups()), 1)
        other = self.sign_in("mapbackupunlimited")
        other.add_place(other.page_id(), STOCKHOLM)
        other.add_place(other.page_id(), {**STOCKHOLM, "name": "Uppsala"})
        other.restore_backup(other.backups()[0]["id"])
        self.assert_equal(self.places(other.page_id()), [])


class PlacesInvalid(PlacesTestCase):
    """Refuse places without a name, off the map, with days that do not exist or end before they start, links that are not https or in a spot the place does not have, spots off the map, with too long names, with pictures that are not links to images or too many, pictures that are not links to images or too many or too long tags."""

    def run(self):
        streamer = self.sign_in("mapinvalid")
        page_id = streamer.page_id()
        for changes in [
            {"name": " "},
            {"name": "x" * 101},
            {"latitude": 90.5},
            {"longitude": 181},
            {"date": "2025-02-30"},
            {"date": "last summer"},
            {"endDate": "2025-06-20"},
            {"endDate": "2025-06-31"},
            {"date": None},
            {"text": "x" * 1001},
            {"links": [{"url": "http://example.com/a.jpg"}]},
            {"links": [{"url": "javascript:alert(1)"}]},
            {"links": [{"url": "https://example.com"}] * 11},
            {"links": [{"url": "https://example.com", "description": "x" * 101}]},
            {"links": [{"url": "http://example.com", "description": "Plain"}]},
            {"links": [{"url": "https://example.com", "spot": 1}]},
            {"spots": [{"latitude": 59.32, "longitude": 180.5}]},
            {"spots": [{"latitude": 59.32, "longitude": 18.09, "name": "x" * 101}]},
            {"spots": [{"latitude": 59.32, "longitude": 18.09}] * 11},
            {"spots": [{"latitude": 59.32, "longitude": 18.09, "picture": "https://example.com/a.gif"}]},
            {"picture": "http://example.com/a.jpg"},
            {"picture": "https://youtu.be/dQw4w9WgXcQ"},
            {"picture": "https://example.com/a.gif"},
            {"picture": "https://example.com/" + "x" * 500 + ".jpg"},
            {"tags": ["x" * 31]},
            {"tags": [str(number) for number in range(11)]},
        ]:
            self.assert_backend_error(
                422, lambda changes=changes: streamer.add_place(page_id, {**STOCKHOLM, **changes}), INVALID
            )
        self.assert_refused(lambda: streamer.add_place(page_id, {**STOCKHOLM, "text": "x" * 20_000}))
        self.assert_equal(self.places(page_id), [])


class PlacesAssistants(PlacesTestCase):
    """Let only the streamer and the assistants who may edit the settings change the places."""

    def run(self):
        streamer = self.sign_in("mapowner")
        assistant = self.sign_in("mapmod")
        page_id = streamer.page_id()
        place = streamer.add_place(page_id, STOCKHOLM)
        self.assert_backend_error(403, lambda: assistant.add_place(page_id, STOCKHOLM))
        streamer.add_assistant("twitch", "mapmod")
        refused = "The streamer has not let you edit the settings."
        self.assert_backend_error(403, lambda: assistant.add_place(page_id, STOCKHOLM), refused)
        self.assert_backend_error(
            403, lambda: assistant.update_place(page_id, place["id"], STOCKHOLM), refused
        )
        self.assert_backend_error(403, lambda: assistant.remove_place(page_id, place["id"]), refused)
        self.assert_backend_error(403, lambda: assistant.publish_places(page_id, [place["id"]]), refused)
        self.assert_backend_error(403, lambda: assistant.own_places(page_id), refused)
        streamer.set_assistant_edit_settings("twitch", user_id_of("mapmod"), True)
        renamed = assistant.update_place(page_id, place["id"], {**STOCKHOLM, "name": "Gamla stan"})
        self.assert_equal(streamer.own_places(page_id)[0]["public"], True)
        assistant.publish_places(page_id, [place["id"]], False)
        self.assert_equal(self.places(page_id), [])
        self.assert_equal(assistant.own_places(page_id)[0]["public"], False)
        assistant.publish_places(page_id, [place["id"]])
        del renamed["public"]
        self.assert_equal(self.places(page_id), [renamed])
        assistant.remove_place(page_id, place["id"])
        self.assert_equal(self.places(page_id), [])
        self.assert_backend_error(
            404,
            lambda: assistant.update_place(assistant.page_id(), place["id"], STOCKHOLM),
            "This place is no longer on the map.",
        )


class PlacesShared(PlacesTestCase):
    """Show every streamer's places to anyone as tiles, clustered where they are close, and the newest in view with their streamers."""

    def run(self):
        first = self.sign_in("mapshared")
        second = self.sign_in("mapsharedtoo")
        reykjavik = first.add_place(
            first.page_id(),
            {
                **STOCKHOLM,
                "latitude": 64.15,
                "longitude": -21.94,
                "name": "Reykjavik",
                "date": "2031-02-01",
                "endDate": "2031-02-04",
            },
        )
        second.add_place(
            second.page_id(),
            {"latitude": 64.07, "longitude": -21.95, "name": "Hafnarfjordur", "date": "2031-01-01"},
        )
        [cluster] = self.tile(4, 64.15, -21.94)
        self.assert_equal(
            [round(cluster["latitude"], 3), round(cluster["longitude"], 3), cluster["count"]],
            [64.11, -21.945, 2],
        )
        self.assert_equal(
            [cluster["south"], cluster["west"], cluster["north"], cluster["east"]],
            [64.07, -21.95, 64.15, -21.94],
        )
        self.assert_true(isinstance(cluster["updatedAt"], int))
        [pin] = self.tile(12, 64.15, -21.94)
        self.assert_true(isinstance(pin.pop("updatedAt"), int))
        self.assert_equal(
            pin,
            {
                "id": reykjavik["id"],
                "page": first.page_id(),
                "latitude": 64.15,
                "longitude": -21.94,
                "name": "Reykjavik",
                "picture": "https://example.com/square.jpg",
            },
        )
        self.assert_equal(self.tile(12, 0, 0), [])
        self.assert_equal(
            self.tile_streamers(12, 64.15, -21.94),
            {
                first.page_id(): {
                    "twitch": {"login": "mapshared", "name": "mapshared", "avatar": None},
                    "name": "mapshared",
                    "handle": "mapshared",
                    "kick": None,
                    "accent": "blue",
                    "verified": False,
                }
            },
        )
        response = requests.get(f"{self.backend.url}/places/tiles/19/0/0", timeout=10)
        self.assert_equal(response.status_code, 404)
        latest = self.read_latest(4, 64.15, -21.94)
        self.assert_equal(
            [
                [place["name"], place["page"], place["date"], place.get("endDate")]
                for place in latest["latest"]
            ],
            [
                ["Reykjavik", first.page_id(), "2031-02-01", "2031-02-04"],
                ["Hafnarfjordur", second.page_id(), "2031-01-01", None],
            ],
        )
        self.assert_true("text" not in latest["latest"][0])
        self.assert_equal(
            [latest["streamers"][user.page_id()]["twitch"]["login"] for user in [first, second]],
            ["mapshared", "mapsharedtoo"],
        )


class PlacesLatestInView(PlacesTestCase):
    """List the latest places of the view itself, not of the tiles around it, which may have newer places elsewhere."""

    def run(self):
        first = self.sign_in("maplatest")
        second = self.sign_in("maplatesttoo")
        kerguelen = first.add_place(
            first.page_id(),
            {"latitude": -49.35, "longitude": 70.2, "name": "Kerguelen", "date": "2020-01-01"},
        )
        newer = [
            second.add_place(
                second.page_id(),
                {"latitude": -49.0, "longitude": 80.0, "name": f"Newer {index}", "date": "2030-01-01"},
                publish=False,
            )["id"]
            for index in range(60)
        ]
        second.publish_places(second.page_id(), newer)
        view = {"west": 68, "south": -50.5, "east": 72, "north": -48}
        response = requests.get(f"{self.backend.url}/places/latest", params=view, timeout=10)
        response.raise_for_status()
        self.assert_equal(response.headers["cache-control"], "public, max-age=600")
        latest = response.json()
        self.assert_equal([place["id"] for place in latest["latest"]], [kerguelen["id"]])
        self.assert_equal(
            [[traveler["page"], traveler["count"]] for traveler in latest["travelers"]],
            [[first.page_id(), 1]],
        )
        self.assert_equal(list(latest["streamers"]), [first.page_id()])
        response = requests.get(
            f"{self.backend.url}/places/latest", params={**view, "south": -47}, timeout=10
        )
        self.assert_equal(response.status_code, 404)


class PlacesUpdated(PlacesTestCase):
    """Keep when each place was last saved, through restarts, and list a tile's places most recently updated first when asked."""

    def run(self):
        streamer = self.sign_in("mapupdated")
        page_id = streamer.page_id()
        qaanaaq = {"latitude": 77.47, "longitude": -69.23}
        saved = {}
        for name, date in [["Late", "2025-06-01"], ["Early", "2019-01-01"], ["Middle", "2022-01-01"]]:
            saved[name] = streamer.add_place(page_id, {**qaanaaq, "name": name, "date": date})

        def updated() -> dict:
            return {place["name"]: place["updatedAt"] for place in self.listed(page_id)}

        def latest(**sort: str) -> list:
            return [place["name"] for place in self.read_latest(12, 77.47, -69.23, **sort)["latest"]]

        before = updated()
        self.assert_true(before["Late"] <= before["Early"] <= before["Middle"])
        self.backend.restart()
        self.assert_equal(updated(), before)
        self.assert_equal(latest(), ["Late", "Middle", "Early"])
        self.assert_equal(latest(sort="updated"), ["Middle", "Early", "Late"])
        self.assert_equal(latest(sort="updated", to="2023-01-01"), ["Middle", "Early"])
        time.sleep(1)
        early = saved["Early"]
        streamer.update_place(page_id, early["id"], {k: v for k, v in early.items() if k != "id"})
        self.assert_true(updated()["Early"] > before["Middle"])
        self.assert_equal(latest(sort="updated", to="2024-01-01"), ["Early", "Middle"])
        streamer.delete_account()


class PlacesDays(PlacesTestCase):
    """Show only the places of the days asked for in a tile, up to a day for the visited ones and after a day for the planned ones, soonest first."""

    def run(self):
        streamer = self.sign_in("mapdays")
        page_id = streamer.page_id()
        nuuk = {"latitude": 64.18, "longitude": -51.72}
        for name, date, tags in [
            ["Visited", "2020-05-01", ["boats"]],
            ["Later", "2031-03-01", ["trains"]],
            ["Soon", "2031-02-01", ["trains"]],
        ]:
            streamer.add_place(page_id, {**nuuk, "name": name, "date": date, "tags": tags})
        streamer.add_place(page_id, {**nuuk, "name": "Trip", "date": "2025-01-15", "endDate": "2025-01-20"})
        streamer.add_place(page_id, {**nuuk, "name": "Oldest", "date": "2019-05-01"})

        def found(*tags: str, **days: str) -> list:
            tile = self.read_tile(12, 64.18, -51.72, *tags, **days)
            return [
                [place["name"] for place in self.read_latest(12, 64.18, -51.72, *tags, **days)["latest"]],
                [entry.get("count", entry.get("name")) for entry in tile["places"]],
                [tag["tag"] for tag in tile["tags"]],
            ]

        self.assert_equal(found(), [["Later", "Soon", "Trip", "Visited", "Oldest"], [5], ["trains", "boats"]])
        self.assert_equal(found(to="2026-01-01"), [["Trip", "Visited", "Oldest"], [3], ["boats"]])
        self.assert_equal(found(after="2026-01-01"), [["Soon", "Later"], [2], ["trains"]])
        self.assert_equal(found(after="2025-01-15"), [["Soon", "Later"], [2], ["trains"]])
        self.assert_equal(found(after="2025-01-14"), [["Trip", "Soon", "Later"], [3], ["trains"]])
        self.assert_equal(found(**{"from": "2025-01-20"}), [["Later", "Soon", "Trip"], [3], ["trains"]])
        self.assert_equal(found("trains", to="2026-01-01"), [[], [], ["boats"]])
        self.assert_equal(found(**{"from": "2025-01-20", "to": "2025-01-31"}), [["Trip"], ["Trip"], []])
        self.assert_equal(found(**{"from": "2025-01-21", "to": "2025-01-31"}), [[], [], []])
        for days in [{"to": "tomorrow"}, {"from": "2025-02-30"}, {"after": "2025-13-01"}]:
            response = requests.get(f"{self.backend.url}/places/tiles/0/0/0", params=days, timeout=10)
            self.assert_equal(response.status_code, 404)
        streamer.delete_account()


class PlacesTags(PlacesTestCase):
    """Keep a place's tags lowercased and once each, show only the places with every tag asked for in a tile, with the tags used in each tile, and find the tags by how they start."""

    def run(self):
        first = self.sign_in("maptags")
        second = self.sign_in("maptagstoo")
        nuuk = first.add_place(
            first.page_id(),
            {
                "latitude": 64.18,
                "longitude": -51.72,
                "name": "Nuuk",
                "date": "2025-06-01",
                "tags": [" Ice ", "#Boats", "ice", " "],
            },
        )
        self.assert_equal(nuuk["tags"], ["ice", "boats"])
        second.add_place(
            second.page_id(),
            {"latitude": 64.2, "longitude": -51.7, "name": "Nuussuaq", "date": "2025-06-01", "tags": ["ice"]},
        )
        second.add_place(
            second.page_id(),
            {"latitude": 64.19, "longitude": -51.71, "name": "Untagged", "date": "2025-07-01"},
        )
        self.backend.restart()
        self.assert_equal(self.places(first.page_id())[0]["tags"], ["ice", "boats"])
        self.assert_equal(self.places(second.page_id())[0]["tags"], [])
        everything = self.read_tile(4, 64.18, -51.72)
        self.assert_equal(everything["places"][0]["count"], 3)
        self.assert_equal(everything["tags"], [{"tag": "ice", "count": 2}, {"tag": "boats", "count": 1}])
        boats = self.read_tile(4, 64.18, -51.72, "Boats")
        self.assert_equal([place["name"] for place in boats["places"]], ["Nuuk"])
        self.assert_equal(
            [place["name"] for place in self.read_latest(4, 64.18, -51.72, "Boats")["latest"]], ["Nuuk"]
        )
        self.assert_equal(list(boats["streamers"]), [first.page_id()])
        self.assert_equal(boats["tags"], everything["tags"])
        self.assert_equal(self.read_tile(4, 64.18, -51.72, "ice")["places"][0]["count"], 2)
        self.assert_equal(self.read_tile(4, 64.18, -51.72, "trains")["places"], [])
        both = self.read_tile(4, 64.18, -51.72, "ice", "Boats")
        self.assert_equal([place["name"] for place in both["places"]], ["Nuuk"])
        self.assert_equal(self.read_tile(4, 64.18, -51.72, "ice", "trains")["places"], [])
        self.assert_equal(self.find_tags("#B"), [{"tag": "boats", "count": 1}])
        self.assert_equal(self.find_tags("i"), [{"tag": "ice", "count": 2}])
        self.assert_equal(self.find_tags("oats"), [])
        first.update_place(first.page_id(), nuuk["id"], {**nuuk, "tags": ["ice"]})
        self.assert_equal(self.find_tags("b"), [])
        self.assert_equal(self.read_tile(5, 64.18, -51.72, "boats")["places"], [])
        first.delete_account()
        self.assert_equal(self.read_tile(6, 64.18, -51.72)["tags"], [{"tag": "ice", "count": 1}])


class PlacesCountries(PlacesTestCase):
    """List the countries of the places in view with their places and streamers, following the tags and the days like the streamers."""

    def run(self):
        first = self.sign_in("mapcountries")
        second = self.sign_in("mapcountriestoo")
        nuuk = {"latitude": 64.18, "longitude": -51.72}
        first.add_place(
            first.page_id(), {**nuuk, "name": "Nuuk", "date": "2020-05-01", "tags": ["Greenland"]}
        )
        first.add_place(
            first.page_id(), {**nuuk, "name": "Oldest", "date": "2019-05-01", "tags": ["greenland", "ice"]}
        )
        first.add_place(first.page_id(), {**nuuk, "name": "Private", "tags": ["greenland"]}, publish=False)
        second.add_place(
            second.page_id(),
            {
                "latitude": 64.2,
                "longitude": -51.7,
                "name": "Nuussuaq",
                "date": "2031-05-03",
                "tags": ["greenland"],
            },
        )
        second.add_place(
            second.page_id(),
            {
                "latitude": -8.52,
                "longitude": 179.2,
                "name": "Funafuti",
                "date": "2025-06-01",
                "tags": ["tuvalu"],
            },
        )

        def counted(*tags: str, **days: str) -> list:
            return [
                [country["tag"], country["count"], country["streamers"]]
                for country in self.read_latest(12, 64.18, -51.72, *tags, **days)["countries"]
            ]

        self.assert_equal(counted(), [["greenland", 3, 2]])
        self.assert_equal(counted(to="2026-01-01"), [["greenland", 2, 1]])
        self.assert_equal(counted(after="2026-01-01"), [["greenland", 1, 1]])
        self.assert_equal(counted("ice"), [["greenland", 1, 1]])
        self.assert_equal(counted("trains"), [])
        self.assert_equal(
            [country["tag"] for country in self.read_latest(1, -8.52, 179.2)["countries"]], ["tuvalu"]
        )
        first.delete_account()
        second.delete_account()


class PlacesStreamers(PlacesTestCase):
    """Find the streamers with a place by how their name, display name or login starts, and none without a place."""

    def run(self):
        first = self.sign_in("mapfinder")
        self.sign_in("mapfindertoo")
        self.assert_equal(self.find_streamers("mapfind"), [])
        place = first.add_place(
            first.page_id(), {"latitude": 60.39, "longitude": 5.32, "name": "Bergen", "date": "2025-06-01"}
        )
        self.backend.restart()
        found = [
            {
                "page": first.page_id(),
                "handle": "mapfinder",
                "twitch": {"login": "mapfinder", "name": "mapfinder", "avatar": None},
                "name": "mapfinder",
                "kick": None,
                "accent": "blue",
                "verified": False,
            }
        ]
        self.assert_equal(self.find_streamers(" MapFind"), found)
        self.assert_equal(self.find_streamers("mapfindert"), [])
        self.assert_equal(self.find_streamers("finder"), [])
        self.assert_equal(self.find_streamers(""), [])
        first.set_names("mapfinder", "Åsa the Finder")
        self.backend.restart()
        named = [{**found[0], "name": "Åsa the Finder"}]
        self.assert_equal(self.find_streamers("åsa THE f"), named)
        self.assert_equal(self.find_streamers("mapfind"), named)
        self.assert_equal(self.find_streamers("the finder"), [])
        first.remove_place(first.page_id(), place["id"])
        self.assert_equal(self.find_streamers("mapfind"), [])


class PlacesClips(PlacesTestCase):
    """Find the linked Twitch clips and the streamer's clips around a date or its days, featured and then most viewed first, to suggest them and their thumbnails for a place, for the streamer and the assistants who may edit the settings."""

    def run(self):
        streamer = self.sign_in("mapclips")
        assistant = self.sign_in("mapclipsmod")
        page_id = streamer.page_id()
        channel = f"https://static-cdn.jtvnw.net/{user_id_of('mapclips')}/2025-06-20_2025-06-22"
        stay = f"https://static-cdn.jtvnw.net/{user_id_of('mapclips')}/2025-06-20_2025-06-24"
        linked = [
            {
                "slug": "Harbour",
                "title": "Clip Harbour",
                "thumbnail": "https://static-cdn.jtvnw.net/Harbour.jpg",
            }
        ]
        dated = [
            {"slug": "FeaturedClip", "title": "Featured clip", "thumbnail": f"{channel}/Featured.jpg"},
            {"slug": "FirstClip", "title": "First clip", "thumbnail": f"{channel}/First.jpg"},
            {"slug": "SecondClip", "title": "Second clip", "thumbnail": f"{channel}/Second.jpg"},
        ]
        self.assert_equal(
            streamer.place_clips(page_id, "2025-06-21", ["Harbour", "MissingClip"]),
            {"linked": linked, "dated": dated, "failed": False},
        )
        self.assert_equal(
            streamer.place_clips(page_id, None, ["Harbour"]), {"linked": linked, "dated": [], "failed": False}
        )
        self.assert_equal(
            streamer.place_clips(page_id, "2025-06-21", [], "2025-06-23"),
            {
                "linked": [],
                "dated": [
                    {"slug": "FeaturedClip", "title": "Featured clip", "thumbnail": f"{stay}/Featured.jpg"},
                    {"slug": "FirstClip", "title": "First clip", "thumbnail": f"{stay}/First.jpg"},
                    {"slug": "SecondClip", "title": "Second clip", "thumbnail": f"{stay}/Second.jpg"},
                ],
                "failed": False,
            },
        )
        none = {"linked": [], "dated": [], "failed": False}
        self.assert_equal(streamer.place_clips(page_id, None, []), none)
        invalid = "Twitch clips are looked up for a date and at most 10 links."
        self.assert_backend_error(422, lambda: streamer.place_clips(page_id, "2025-02-30", []), invalid)
        self.assert_backend_error(
            422, lambda: streamer.place_clips(page_id, "2025-06-21", [], "2025-06-20"), invalid
        )
        self.assert_backend_error(422, lambda: streamer.place_clips(page_id, None, [], "2025-06-23"), invalid)
        self.assert_backend_error(422, lambda: streamer.place_clips(page_id, None, ["a/b"]), invalid)
        self.assert_backend_error(422, lambda: streamer.place_clips(page_id, None, ["a"] * 11), invalid)
        self.assert_backend_error(403, lambda: assistant.place_clips(page_id, "2025-06-21", []))
        streamer.add_assistant("twitch", "mapclipsmod")
        self.assert_backend_error(
            403,
            lambda: assistant.place_clips(page_id, "2025-06-21", []),
            "The streamer has not let you edit the settings.",
        )
        streamer.set_assistant_edit_settings("twitch", user_id_of("mapclipsmod"), True)
        self.assert_equal(
            assistant.place_clips(page_id, "2025-06-21", []), {"linked": [], "dated": dated, "failed": False}
        )
        self.backend.fake_twitch.down = True
        self.assert_equal(
            streamer.place_clips(page_id, "2025-06-21", ["Harbour"]),
            {"linked": [], "dated": [], "failed": True},
        )

    def teardown(self):
        self.backend.fake_twitch.down = False


class PlacesKickClips(PlacesTestCase):
    """Look the thumbnail of a linked Kick clip up when its place is saved, once, and link a clip Kick does not have without one."""

    def run(self):
        streamer = self.sign_in("mapkickclips")
        page_id = streamer.page_id()
        clip = "https://kick.com/mapkickclips/clips/clip_01Harbour"
        missing = "https://kick.com/mapkickclips/clips/clip_Missing"
        thumbnail = "https://clips.kick.com/clips/1d/clip_01Harbour/thumbnail.webp"
        place = {"latitude": 59.33, "longitude": 18.07, "name": "Stockholm", "date": "2025-06-01"}
        added = streamer.add_place(
            page_id, {**place, "links": [{"url": clip, "description": "The harbour"}, {"url": missing}]}
        )
        links = [{"url": clip, "description": "The harbour", "thumbnail": thumbnail}, {"url": missing}]
        self.assert_equal(added["links"], links)
        self.assert_equal(self.places(page_id)[0]["links"], links)
        looked_up = ["mapkickclips/clip_01Harbour", "mapkickclips/clip_Missing"]
        self.assert_equal(self.backend.fake_kick.clips, looked_up)
        updated = streamer.update_place(page_id, added["id"], {**place, "links": [{"url": clip}]})
        self.assert_equal(updated["links"], [{"url": clip, "thumbnail": thumbnail}])
        self.assert_equal(self.backend.fake_kick.clips, looked_up)

    def teardown(self):
        self.backend.fake_kick.clips = []


class PlacesKickClipBeforeSaving(PlacesTestCase):
    """Answer the place editor the thumbnail of a Kick clip before its place is saved, and save the place without asking Kick for it again."""

    def run(self):
        streamer = self.sign_in("mapkickeditor")
        page_id = streamer.page_id()
        clip = "https://kick.com/mapkickeditor/clips/clip_01Square"
        thumbnail = "https://clips.kick.com/clips/1d/clip_01Square/thumbnail.webp"
        self.assert_equal(streamer.kick_thumbnail(page_id, clip), thumbnail)
        self.assert_equal(streamer.kick_thumbnail(page_id, clip), thumbnail)
        self.assert_equal(
            streamer.kick_thumbnail(page_id, "https://kick.com/mapkickeditor/clips/clip_Missing"), None
        )
        self.assert_equal(streamer.kick_thumbnail(page_id, "https://example.com/square.jpg"), None)
        added = streamer.add_place(
            page_id,
            {
                "latitude": 59.33,
                "longitude": 18.07,
                "name": "Stockholm",
                "date": "2025-06-01",
                "links": [{"url": clip}],
            },
        )
        self.assert_equal(added["links"], [{"url": clip, "thumbnail": thumbnail}])
        self.assert_equal(
            self.backend.fake_kick.clips, ["mapkickeditor/clip_01Square", "mapkickeditor/clip_Missing"]
        )

    def teardown(self):
        self.backend.fake_kick.clips = []


class PlacesAutoClips(PlacesTestCase):
    """Add a premium streamer's featured and then most viewed Twitch clips to their places around today once they turn it on, never adding again a clip they removed while still suggesting it, and only for premium accounts."""

    def links(self, streamer: Dashboard, page_id: str, place_id: str) -> tuple:
        place = next(place for place in streamer.own_places(page_id) if place["id"] == place_id)
        return [link["url"] for link in place["links"]], place["picture"]

    def run(self):
        streamer = self.sign_in("mapauto")
        page_id = streamer.page_id()
        now = datetime.now(timezone.utc)
        today = now.date().isoformat()
        window = (
            f"{(now - timedelta(days=1)).date().isoformat()}_{(now + timedelta(days=1)).date().isoformat()}"
        )
        here = streamer.add_place(
            page_id, {"latitude": 59.33, "longitude": 18.07, "name": "Stockholm", "date": today}
        )
        old = streamer.add_place(
            page_id, {"latitude": 35.69, "longitude": 139.75, "name": "Tokyo", "date": "2019-04-01"}
        )
        self.assert_backend_error(
            403,
            lambda: streamer.set_auto_clips(page_id, True),
            "Adding clips automatically is only for premium accounts.",
        )
        admin = self.sign_in("admin")
        admin.set_premium(self.account_id_of(admin, "mapauto"), True)
        self.assert_equal(streamer.set_auto_clips(page_id, True), {"autoClips": True})
        self.assert_equal(streamer.account()["autoClips"], True)
        featured = "https://clips.twitch.tv/FeaturedClip"
        first = "https://clips.twitch.tv/FirstClip"
        second = "https://clips.twitch.tv/SecondClip"
        thumbnail = f"https://static-cdn.jtvnw.net/{user_id_of('mapauto')}/{window}/Featured.jpg"
        self.wait_until(
            lambda: self.links(streamer, page_id, here["id"]) == ([featured, first, second], thumbnail),
            "the clips to be added",
        )
        streamer.update_place(
            page_id,
            here["id"],
            {
                "latitude": 59.33,
                "longitude": 18.07,
                "name": "Stockholm",
                "date": today,
                "links": [{"url": second, "description": "Second clip"}],
            },
        )
        time.sleep(2.5)
        self.assert_equal(self.links(streamer, page_id, here["id"]), ([second], None))
        self.assert_equal(
            [clip["slug"] for clip in streamer.place_clips(page_id, today, [])["dated"]],
            ["FeaturedClip", "FirstClip", "SecondClip"],
        )
        self.assert_equal(self.links(streamer, page_id, old["id"]), ([], None))
        self.assert_equal(streamer.set_auto_clips(page_id, False), {"autoClips": False})


class PlacesLive(PlacesTestCase):
    """Show a premium streamer as live at their current place while they stream on Twitch, in any category, and stop when they leave it, end the stream or are no longer premium."""

    def live(self, page_id: str) -> list:
        response = requests.get(f"{self.backend.url}/places/live", timeout=10)
        response.raise_for_status()
        self.assert_equal(response.headers["cache-control"], "public, max-age=60")
        answer: dict = response.json()
        streams: list = [stream for stream in answer["streams"] if stream["page"] == page_id]
        for stream in streams:
            self.assert_equal(answer["streamers"][page_id]["handle"], "maplive")
        return streams

    def run(self):
        twitch = self.backend.fake_twitch
        streamer = self.sign_in("maplive")
        page_id = streamer.page_id()
        today = datetime.now(timezone.utc).date().isoformat()
        here = streamer.add_place(
            page_id,
            {
                "latitude": 59.33,
                "longitude": 18.07,
                "name": "Stockholm",
                "date": "2025-06-21",
                "endDate": today,
                "tags": ["Walking", "#Sweden"],
            },
        )
        streamer.add_place(
            page_id, {"latitude": 35.69, "longitude": 139.75, "name": "Tokyo", "date": "2019-04-01"}
        )
        twitch.go_live("maplive", "Walking in Stockholm", 120)
        time.sleep(2.5)
        self.assert_equal(self.live(page_id), [])
        admin = self.sign_in("admin")
        account_id = self.account_id_of(admin, "maplive")
        admin.set_premium(account_id, True)
        self.wait_until(lambda: self.live(page_id) != [], "the streamer to be live")
        stream = self.live(page_id)[0]
        self.assert_true(isinstance(stream.pop("startedAt"), str))
        self.assert_equal(
            stream,
            {
                "page": page_id,
                "place": here["id"],
                "name": "Stockholm",
                "latitude": 59.33,
                "longitude": 18.07,
                "platform": "twitch",
                "login": "maplive",
                "title": "Walking in Stockholm",
                "viewers": 120,
                "thumbnail": "https://static-cdn.jtvnw.net/previews-ttv/live_user_maplive-440x248.jpg",
                "tags": ["walking", "sweden"],
                "date": "2025-06-21",
                "endDate": today,
            },
        )
        streamer.publish_places(page_id, [here["id"]], False)
        self.wait_until(lambda: self.live(page_id) == [], "an unpublished place to not be live")
        streamer.publish_places(page_id, [here["id"]])
        self.wait_until(lambda: self.live(page_id) != [], "the published place to be live")
        twitch.go_offline("maplive")
        self.wait_until(lambda: self.live(page_id) == [], "an ended stream to not be live")
        twitch.go_live("maplive", "Walking in Stockholm", 120)
        self.wait_until(lambda: self.live(page_id) != [], "the stream to be live again")
        admin.set_premium(account_id, False)
        self.wait_until(lambda: self.live(page_id) == [], "a streamer no longer premium to not be live")

    def teardown(self):
        self.backend.fake_twitch.go_offline("maplive")


class PlacesLiveFromMoblin(PlacesTestCase):
    """Show any streamer as live at their current place while their Moblin says it streams, without premium and without asking Twitch, and stop when it ends the stream or disconnects."""

    def live(self, page_id: str) -> list:
        response = requests.get(f"{self.backend.url}/places/live", timeout=10)
        response.raise_for_status()
        return [stream for stream in response.json()["streams"] if stream["page"] == page_id]

    def run(self):
        moblin = self.context.moblin
        streamer = self.sign_in("mapmoblinlive")
        page_id = streamer.page_id()
        today = datetime.now(timezone.utc).date().isoformat()
        here = streamer.add_place(
            page_id, {"latitude": 59.33, "longitude": 18.07, "name": "Stockholm", "date": today}
        )
        moblin.set_live(False)
        moblin.connect_to_backend(streamer.moblin_cloud_key())
        time.sleep(2.5)
        self.assert_equal(self.live(page_id), [])
        moblin.set_live(True)
        self.wait_until(lambda: self.live(page_id) != [], "the streamer to be live")
        stream = self.live(page_id)[0]
        self.assert_true(isinstance(stream.pop("startedAt"), str))
        self.assert_equal(
            stream,
            {
                "page": page_id,
                "place": here["id"],
                "name": "Stockholm",
                "latitude": 59.33,
                "longitude": 18.07,
                "platform": "twitch",
                "login": "mapmoblinlive",
                "title": "",
                "viewers": 0,
                "tags": [],
                "date": today,
            },
        )
        streamer.publish_places(page_id, [here["id"]], False)
        self.wait_until(lambda: self.live(page_id) == [], "an unpublished place to not be live")
        streamer.publish_places(page_id, [here["id"]])
        self.wait_until(lambda: self.live(page_id) != [], "the published place to be live")
        moblin.set_live(False)
        self.wait_until(lambda: self.live(page_id) == [], "an ended stream to not be live")
        moblin.set_live(True)
        self.wait_until(lambda: self.live(page_id) != [], "the stream to be live again")
        moblin.disconnect_from_backend()
        self.wait_until(lambda: self.live(page_id) == [], "a disconnected Moblin to not be live")

    def teardown(self):
        self.context.moblin.set_live(True)


class PlacesFromMoblin(PlacesTestCase):
    """Answer Moblin's requests for the streamer's places, 25 at a time with the current one, and let it create, update and delete places, keeping what it does not show."""

    def run(self):
        moblin = self.context.moblin
        streamer = self.sign_in("mapmoblin")
        page_id = streamer.page_id()
        moblin.connect_to_backend(streamer.moblin_cloud_key())
        today = datetime.now(timezone.utc).date().isoformat()
        midsummer = streamer.add_place(page_id, STOCKHOLM, publish=False)
        stockholm = {
            key: midsummer[key]
            for key in ["id", "name", "latitude", "longitude", "date", "endDate", "public"]
        }
        stockholm["hasPicture"] = True
        listed = moblin.get_places()
        self.assert_equal(
            [listed["result"], listed["data"]],
            [{"ok": {}}, {"getPlaces": {"places": [stockholm], "more": False}}],
        )
        visby: dict = {
            "name": "Visby",
            "latitude": 57.64,
            "longitude": 18.29,
            "date": today,
            "public": True,
        }
        created = moblin.create_place({**visby, "countryCode": "SE"})
        self.assert_equal([created["result"], "data" in created], [{"ok": {}}, False])
        [public] = self.places(page_id)
        visby["id"] = public["id"]
        visby["hasPicture"] = False
        self.assert_equal([public["name"], public["tags"]], ["Visby", ["sweden"]])
        self.assert_equal(
            moblin.get_places()["data"]["getPlaces"],
            {"places": [visby, stockholm], "more": False, "current": visby},
        )
        moved = {**stockholm, "name": "Solna", "latitude": 59.36, "date": today, "public": True}
        del moved["endDate"]
        self.assert_equal(moblin.update_place(moved)["result"], {"ok": {}})
        self.assert_equal(
            moblin.get_places()["data"]["getPlaces"],
            {"places": [visby, moved], "more": False, "current": visby},
        )
        kept = {**midsummer, **moved}
        del kept["endDate"], kept["public"], kept["hasPicture"]
        self.assert_equal(self.places(page_id)[1], kept)
        undated = {key: value for key, value in moved.items() if key != "date"}
        refused = moblin.update_place(undated)
        self.assert_equal(
            [refused["result"], refused["data"]],
            [{"error": {}}, {"error": {"message": "A published place needs a date."}}],
        )
        self.assert_equal(moblin.update_place({**undated, "public": False})["result"], {"ok": {}})
        self.assert_equal([place["name"] for place in self.places(page_id)], ["Visby"])
        self.assert_equal(moblin.update_place({**visby, "public": False})["result"], {"ok": {}})
        self.assert_equal("current" in moblin.get_places()["data"]["getPlaces"], False)
        self.assert_equal(moblin.delete_place(visby["id"])["result"], {"ok": {}})
        self.assert_equal(self.places(page_id), [])
        gone = moblin.delete_place(visby["id"])
        self.assert_equal(
            [gone["result"], gone["data"]],
            [{"error": {}}, {"error": {"message": "This place is no longer on the map."}}],
        )
        for index in range(26):
            streamer.add_place(
                page_id, {"latitude": 59.33, "longitude": 18.07, "name": f"Later {index}"}, publish=False
            )
        feed = moblin.get_places()["data"]["getPlaces"]
        self.assert_equal([len(feed["places"]), feed["more"]], [25, True])
        feed = moblin.get_places(offset=25)["data"]["getPlaces"]
        self.assert_equal([len(feed["places"]), feed["more"]], [2, False])
        refused = moblin.create_place({**visby, "name": " "})
        self.assert_equal(
            [refused["result"], refused["data"]],
            [{"error": {}}, {"error": {"message": "A place needs a name of at most 100 characters."}}],
        )


class PlacePictureFromMoblin(PlacesTestCase):
    """Keep a snapshot a premium streamer's Moblin sends as the picture of the current place when it has none, and delete it from the storage once the place no longer shows it."""

    def run(self):
        moblin = self.context.moblin
        streamer = self.sign_in("mapsnapshot")
        page_id = streamer.page_id()
        moblin.connect_to_backend(streamer.moblin_cloud_key())
        today = datetime.now(timezone.utc).date().isoformat()
        visby = {"name": "Visby", "latitude": 57.64, "longitude": 18.29, "date": today}

        def refused(message: str):
            answer = moblin.set_current_place_picture()
            self.assert_equal(
                [answer["result"], answer["data"]], [{"error": {}}, {"error": {"message": message}}]
            )

        refused("Place pictures from Moblin are only for premium accounts.")
        admin = self.sign_in("admin")
        admin.set_premium(self.account_id_of(admin, "mapsnapshot"), True)
        refused("There is no current place.")
        self.assert_equal(moblin.create_place({**visby, "public": True})["result"], {"ok": {}})
        self.assert_equal(moblin.get_places()["data"]["getPlaces"]["current"]["hasPicture"], False)
        self.assert_equal(moblin.set_current_place_picture()["result"], {"ok": {}})
        [place] = self.places(page_id)
        storage = self.backend.fake_s3
        [key] = [key for key in storage.objects if key.startswith(f"places/{place['id']}/")]
        self.assert_equal(place["picture"], f"{storage.public_url}/{key}")
        response = requests.get(place["picture"], timeout=10)
        self.assert_equal([response.status_code, response.content], [200, base64.b64decode(SNAPSHOT)])
        self.assert_equal(moblin.get_places()["data"]["getPlaces"]["current"]["hasPicture"], True)
        refused("The current place already has a picture.")
        streamer.update_place(page_id, place["id"], {**visby, "picture": place["picture"]})
        time.sleep(2)
        self.assert_true(key in storage.objects)
        streamer.update_place(page_id, place["id"], visby)
        self.wait_until(lambda: key not in storage.objects, "the removed picture to leave the storage")
        self.assert_equal(moblin.set_current_place_picture()["result"], {"ok": {}})
        streamer.remove_place(page_id, place["id"])
        self.wait_until(
            lambda: not any(key.startswith(f"places/{place['id']}/") for key in storage.objects),
            "the removed place's picture to leave the storage",
        )


def tests(context: Context):
    return [
        PlacesMap(context),
        PlacesBackup(context),
        PlacesBackupSettings(context),
        PlacesBackupLimits(context),
        PlacesInvalid(context),
        PlacesAssistants(context),
        PlacesShared(context),
        PlacesLatestInView(context),
        PlacesUpdated(context),
        PlacesDays(context),
        PlacesTags(context),
        PlacesCountries(context),
        PlacesStreamers(context),
        PlacesClips(context),
        PlacesKickClips(context),
        PlacesKickClipBeforeSaving(context),
        PlacesAutoClips(context),
        PlacesLive(context),
        PlacesLiveFromMoblin(context),
        PlacesFromMoblin(context),
        PlacePictureFromMoblin(context),
    ]
