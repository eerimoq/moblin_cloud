import json
import shutil
import urllib.request
from pathlib import Path
from typing import Any

SOURCE = (
    "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/"
    "geojson/ne_10m_admin_0_countries{}.geojson"
)
DE_FACTO = {"RS", "XK"}
OUTPUT = Path(__file__).resolve().parent.parent / "frontend" / "public" / "countries"

Point = tuple[float, float]


def simplified(ring: list[Point], tolerance: float) -> list[Point]:
    keep = [False] * len(ring)
    keep[0] = True
    keep[-1] = True
    stack = [(0, len(ring) - 1)]
    while stack:
        first, last = stack.pop()
        (x1, y1), (x2, y2) = ring[first], ring[last]
        dx, dy = x2 - x1, y2 - y1
        length = (dx * dx + dy * dy) ** 0.5
        farthest, distance = -1, tolerance
        for index in range(first + 1, last):
            x, y = ring[index]
            if length == 0:
                away = ((x - x1) ** 2 + (y - y1) ** 2) ** 0.5
            else:
                away = abs(dy * x - dx * y + x2 * y1 - y2 * x1) / length
            if away > distance:
                farthest, distance = index, away
        if farthest != -1:
            keep[farthest] = True
            stack.append((first, farthest))
            stack.append((farthest, last))
    return [point for point, kept in zip(ring, keep) if kept]


def rounded(ring: list[list[float]], tolerance: float) -> list[list[float]]:
    points: list[list[float]] = []
    for longitude, latitude in simplified([(point[0], point[1]) for point in ring], tolerance):
        point = [round(latitude, 3), round(longitude, 3)]
        if not points or points[-1] != point:
            points.append(point)
    return points


def polygons(geometry: dict[str, Any]) -> list[list[list[list[float]]]]:
    shapes = [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"]
    points = [point for shape in shapes for ring in shape for point in ring]
    extent = max(
        max(point[index] for point in points) - min(point[index] for point in points) for index in range(2)
    )
    tolerance = min(0.01, extent / 300)
    drawn = []
    for shape in shapes:
        rings = [rounded(ring, tolerance) for ring in shape]
        rings = [ring for ring in rings if len(ring) >= 4]
        if rings:
            drawn.append(rings)
    return drawn


def countries(edition: str) -> dict[str, dict[str, Any]]:
    with urllib.request.urlopen(SOURCE.format(edition)) as response:
        features = json.load(response)["features"]
    return {
        country["properties"]["ISO_A2_EH"]: country
        for country in features
        if country["properties"]["ISO_A2_EH"].isalpha()
    }


def main() -> None:
    iso = countries("_iso")
    de_facto = countries("")
    shutil.rmtree(OUTPUT, ignore_errors=True)
    OUTPUT.mkdir(parents=True)
    for code in sorted(iso.keys() | DE_FACTO):
        country = de_facto[code] if code in DE_FACTO else iso[code]
        outline = polygons(country["geometry"])
        if outline:
            path = OUTPUT / f"{code}.json"
            path.write_text(json.dumps(outline, separators=(",", ":")))


if __name__ == "__main__":
    main()
