import math

import requests

from ..utils.context import Context
from ..utils.fake_twitch import user_id_of
from ..utils.test_case import TestCase

STOCKHOLM = {
    "latitude": 59.33,
    "longitude": 18.07,
    "name": "Stockholm",
    "date": "2025-06-21",
    "text": "Midsummer",
    "links": [
        {"url": "https://youtu.be/dQw4w9WgXcQ"},
        {"url": "https://example.com/harbour.jpg", "description": "The harbour"},
    ],
}
INVALID = "A place needs a name of at most 100 characters, and its links must start with https://."


class PlacesTestCase(TestCase):
    def places(self, page_id: str) -> list:
        response = requests.get(f"{self.backend.url}/pages/{page_id}/places", timeout=10)
        response.raise_for_status()
        places: list = response.json()["places"]
        return places

    def has_map(self, page_id: str) -> bool:
        response = requests.get(f"{self.backend.url}/pages/{page_id}", timeout=10)
        response.raise_for_status()
        has_map: bool = response.json()["map"]
        return has_map

    def read_tile(self, zoom: int, latitude: float, longitude: float) -> dict:
        size = 2**zoom
        x = int((longitude + 180) / 360 * size)
        y = int((1 - math.asinh(math.tan(math.radians(latitude))) / math.pi) / 2 * size)
        response = requests.get(f"{self.backend.url}/places/tiles/{zoom}/{x}/{y}", timeout=10)
        response.raise_for_status()
        self.assert_equal(response.headers["cache-control"], "public, max-age=600")
        tile: dict = response.json()
        return tile

    def tile(self, zoom: int, latitude: float, longitude: float) -> list:
        places: list = self.read_tile(zoom, latitude, longitude)["places"]
        return places

    def tile_streamers(self, zoom: int, latitude: float, longitude: float) -> dict:
        streamers: dict = self.read_tile(zoom, latitude, longitude)["streamers"]
        return streamers


class PlacesMap(PlacesTestCase):
    """Keep the places a streamer has been, with their dates, texts and described links, show them to anyone newest first, and remove them with the account."""

    def run(self):
        streamer = self.sign_in("mapstreamer")
        page_id = streamer.page_id()
        self.assert_equal([self.places(page_id), self.has_map(page_id)], [[], False])
        stockholm = streamer.add_place(page_id, STOCKHOLM)
        self.assert_equal(stockholm, {**STOCKHOLM, "id": stockholm["id"]})
        undated = streamer.add_place(page_id, {"latitude": -33.87, "longitude": 151.21, "name": " Sydney "})
        self.assert_equal(undated["name"], "Sydney")
        older = streamer.add_place(
            page_id, {"latitude": 35.69, "longitude": 139.75, "name": "Tokyo", "date": "2019-04-01"}
        )
        self.assert_equal([place["name"] for place in self.places(page_id)], ["Stockholm", "Tokyo", "Sydney"])
        self.assert_true(self.has_map(page_id))
        moved = streamer.update_place(page_id, older["id"], {**older, "date": "2026-01-01", "text": "Again"})
        self.assert_equal([moved["id"], moved["text"]], [older["id"], "Again"])
        self.backend.restart()
        self.assert_equal([place["name"] for place in self.places(page_id)], ["Tokyo", "Stockholm", "Sydney"])
        streamer.remove_place(page_id, undated["id"])
        self.assert_backend_error(
            404, lambda: streamer.remove_place(page_id, undated["id"]), "This place is no longer on the map."
        )
        self.assert_equal(len(self.places(page_id)), 2)
        streamer.delete_account()
        response = requests.get(f"{self.backend.url}/pages/{page_id}/places", timeout=10)
        self.assert_equal(response.status_code, 404)
        again = self.sign_in("mapstreamer")
        self.assert_equal(self.places(again.page_id()), [])


class PlacesInvalid(PlacesTestCase):
    """Refuse places without a name, off the map, with dates that do not exist or links that are not https."""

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
            {"text": "x" * 1001},
            {"links": [{"url": "http://example.com/a.jpg"}]},
            {"links": [{"url": "javascript:alert(1)"}]},
            {"links": [{"url": "https://example.com"}] * 11},
            {"links": [{"url": "https://example.com", "description": "x" * 101}]},
            {"links": [{"url": "http://example.com", "description": "Plain"}]},
        ]:
            self.assert_backend_error(
                422, lambda changes=changes: streamer.add_place(page_id, {**STOCKHOLM, **changes}), INVALID
            )
        self.assert_refused(lambda: streamer.add_place(page_id, {**STOCKHOLM, "text": "x" * 20_000}))
        self.assert_equal(self.places(page_id), [])


class PlacesAssistants(PlacesTestCase):
    """Let only the streamer and the assistants who may edit tips change the places."""

    def run(self):
        streamer = self.sign_in("mapowner")
        assistant = self.sign_in("mapmod")
        page_id = streamer.page_id()
        place = streamer.add_place(page_id, STOCKHOLM)
        self.assert_backend_error(403, lambda: assistant.add_place(page_id, STOCKHOLM))
        streamer.add_assistant("twitch", "mapmod")
        refused = "The streamer has not let you edit tips."
        self.assert_backend_error(403, lambda: assistant.add_place(page_id, STOCKHOLM), refused)
        self.assert_backend_error(
            403, lambda: assistant.update_place(page_id, place["id"], STOCKHOLM), refused
        )
        self.assert_backend_error(403, lambda: assistant.remove_place(page_id, place["id"]), refused)
        streamer.set_assistant_edit_tips("twitch", user_id_of("mapmod"), True)
        renamed = assistant.update_place(page_id, place["id"], {**STOCKHOLM, "name": "Gamla stan"})
        self.assert_equal(self.places(page_id), [renamed])
        assistant.remove_place(page_id, place["id"])
        self.assert_equal(self.places(page_id), [])
        self.assert_backend_error(
            404,
            lambda: assistant.update_place(assistant.page_id(), place["id"], STOCKHOLM),
            "This place is no longer on the map.",
        )


class PlacesShared(PlacesTestCase):
    """Show every streamer's places to anyone as tiles, clustered where they are close, and the newest of them with their streamers."""

    def run(self):
        first = self.sign_in("mapshared")
        second = self.sign_in("mapsharedtoo")
        reykjavik = first.add_place(
            first.page_id(),
            {**STOCKHOLM, "latitude": 64.15, "longitude": -21.94, "name": "Reykjavik", "date": "2031-02-01"},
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
            self.tile(12, 64.15, -21.94),
            [
                {
                    "id": reykjavik["id"],
                    "page": first.page_id(),
                    "latitude": 64.15,
                    "longitude": -21.94,
                    "name": "Reykjavik",
                    "picture": "https://example.com/harbour.jpg",
                }
            ],
        )
        self.assert_equal(self.tile(12, 0, 0), [])
        self.assert_equal(
            self.tile_streamers(12, 64.15, -21.94),
            {
                first.page_id(): {
                    "twitch": {"login": "mapshared", "name": "mapshared", "avatar": None},
                    "kick": None,
                }
            },
        )
        response = requests.get(f"{self.backend.url}/places/tiles/19/0/0", timeout=10)
        self.assert_equal(response.status_code, 404)
        response = requests.get(f"{self.backend.url}/places/latest", timeout=10)
        response.raise_for_status()
        self.assert_equal(response.headers["cache-control"], "public, max-age=600")
        latest = response.json()
        self.assert_equal(
            [[place["name"], place["page"], place["date"]] for place in latest["places"][:2]],
            [
                ["Reykjavik", first.page_id(), "2031-02-01"],
                ["Hafnarfjordur", second.page_id(), "2031-01-01"],
            ],
        )
        self.assert_true("text" not in latest["places"][0])
        self.assert_equal(
            [latest["streamers"][user.page_id()]["twitch"]["login"] for user in [first, second]],
            ["mapshared", "mapsharedtoo"],
        )


def tests(context: Context):
    return [PlacesMap(context), PlacesInvalid(context), PlacesAssistants(context), PlacesShared(context)]
