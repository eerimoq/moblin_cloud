import json
import shutil
import urllib.request
from collections import defaultdict
from pathlib import Path
from typing import Any

SOURCE = (
    "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/"
    "geojson/ne_10m_admin_0_countries{}.geojson"
)
DE_FACTO = {"RS", "XK"}
OUTPUT = Path(__file__).resolve().parent.parent / "frontend" / "public" / "countries"

Point = tuple[float, float]
Shapes = list[list[list[Point]]]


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


def shapes_of(geometry: dict[str, Any]) -> Shapes:
    shapes = [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"]
    return [[[(point[0], point[1]) for point in ring[:-1]] for ring in shape] for shape in shapes]


def extent(shapes: Shapes) -> float:
    points = [point for shape in shapes for ring in shape for point in ring]
    return max(
        max(point[index] for point in points) - min(point[index] for point in points) for index in range(2)
    )


def pieces(ring: list[Point], owners: dict[Point, frozenset[str]]) -> list[list[Point]]:
    count = len(ring)
    fixed = [
        index
        for index in range(count)
        if owners[ring[index]] != owners[ring[index - 1]]
        or owners[ring[index]] != owners[ring[(index + 1) % count]]
    ]
    if not fixed:
        return [ring + [ring[0]]]
    start = fixed[0]
    turned = ring[start:] + ring[:start]
    ends = [index - start for index in fixed] + [count]
    turned.append(turned[0])
    return [turned[first : last + 1] for first, last in zip(ends, ends[1:])]


def piece_simplified(piece: list[Point], tolerance: float) -> list[Point]:
    backwards = piece[1] > piece[-2] if piece[0] == piece[-1] else piece[0] > piece[-1]
    if backwards:
        return simplified(piece[::-1], tolerance)[::-1]
    return simplified(piece, tolerance)


def outline(
    shapes: Shapes,
    owners: dict[Point, frozenset[str]],
    tolerances: dict[str, float],
    digits: int,
) -> list[list[list[list[float]]]]:
    drawn = []
    for shape in shapes:
        rings = []
        for ring in shape:
            points: list[list[float]] = []
            for piece in pieces(ring, owners):
                shared = owners[piece[1]] if len(piece) > 2 else owners[piece[0]] & owners[piece[-1]]
                tolerance = min(tolerances[code] for code in shared)
                for longitude, latitude in piece_simplified(piece, tolerance)[1:]:
                    point = [round(latitude, digits), round(longitude, digits)]
                    if not points or points[-1] != point:
                        points.append(point)
            closed = points[-1:] + points
            if len(closed) > 1 and closed[1] == closed[0]:
                closed.pop(1)
            if len(closed) >= 4:
                rings.append(closed)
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


def write(directory: Path, code: str, drawn: list[list[list[list[float]]]]) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    (directory / f"{code}.json").write_text(json.dumps(drawn, separators=(",", ":")))


def main() -> None:
    iso = countries("_iso")
    de_facto = countries("")
    shapes = {
        code: shapes_of((de_facto[code] if code in DE_FACTO else iso[code])["geometry"])
        for code in sorted(iso.keys() | DE_FACTO)
    }
    shared: dict[Point, set[str]] = defaultdict(set)
    for code, country in shapes.items():
        for shape in country:
            for ring in shape:
                for point in ring:
                    shared[point].add(code)
    owners = {point: frozenset(codes) for point, codes in shared.items()}
    extents = {code: extent(country) for code, country in shapes.items()}
    detailed = {code: min(0.01, size / 300) for code, size in extents.items()}
    coarse = {code: min(0.05, size / 300) for code, size in extents.items()}
    shutil.rmtree(OUTPUT, ignore_errors=True)
    for code, country in shapes.items():
        drawn = outline(country, owners, detailed, 3)
        if drawn:
            write(OUTPUT, code, drawn)
            write(OUTPUT / "coarse", code, outline(country, owners, coarse, 2) or drawn)


if __name__ == "__main__":
    main()
