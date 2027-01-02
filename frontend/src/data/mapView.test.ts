import { describe, expect, it } from "vitest";
import {
  contains,
  fitting,
  nearTo,
  padded,
  smallestZoom,
  spotAt,
  stillTiles,
  viewAround,
  viewOf,
  worldSpot,
  wrappedLongitude,
  wrappedView,
} from "./mapView";

describe("worldSpot", () => {
  it("is undone by spotAt", () => {
    const { x, y } = worldSpot(59.3, 18.1);
    const spot = spotAt(x, y);
    expect(spot.latitude).toBeCloseTo(59.3);
    expect(spot.longitude).toBeCloseTo(18.1);
  });

  it("keeps the poles on the map", () => {
    expect(worldSpot(90, 0).y).toBeCloseTo(0, 5);
    expect(worldSpot(-90, 0).y).toBeCloseTo(1, 5);
  });
});

describe("viewAround", () => {
  it("is what a map of a size shows", () => {
    const view = viewAround({ latitude: 0, longitude: 10 }, 1, 256, 256);
    expect(view.west).toBeCloseTo(-80);
    expect(view.east).toBeCloseTo(100);
    expect(view.north).toBeCloseTo(66.5133);
    expect(view.south).toBeCloseTo(-66.5133);
  });

  it("is undone by fitting", () => {
    const centre = { latitude: 48.9, longitude: 2.4 };
    const found = fitting(viewAround(centre, 7.3, 390, 760), 390, 760);
    expect(found.zoom).toBeCloseTo(7.3);
    expect(found.centre.latitude).toBeCloseTo(48.9);
    expect(found.centre.longitude).toBeCloseTo(2.4);
  });

  it("goes past the date line until it is wrapped", () => {
    const view = viewAround({ latitude: 0, longitude: 175 }, 3, 256, 256);
    expect(view.east).toBeCloseTo(197.5);
    expect(wrappedView(view).east).toBeCloseTo(-162.5);
    expect(wrappedView(view).west).toBeCloseTo(152.5);
    expect(contains(view, 0, nearTo(175, -170))).toBe(true);
  });

  it("is the whole world when wider than it", () => {
    const view = wrappedView(viewAround({ latitude: 0, longitude: 50 }, 0, 800, 256));
    expect([view.west, view.east]).toEqual([-180, 180]);
  });
});

describe("viewOf", () => {
  it("takes the copies nearest the centre", () => {
    const spots = [
      { latitude: 10, longitude: 179 },
      { latitude: -5, longitude: -178 },
    ];
    expect(viewOf(spots, 170)).toEqual({ west: 179, south: -5, east: 182, north: 10 });
  });

  it("fits one spot at any zoom", () => {
    const view = padded(viewOf([{ latitude: 10, longitude: 20 }], 0), 0.3);
    expect(fitting(view, 400, 300).zoom).toBe(Infinity);
  });
});

describe("wrappedLongitude", () => {
  it("moves to the middle world", () => {
    expect(wrappedLongitude(180)).toBe(180);
    expect(wrappedLongitude(190)).toBe(-170);
    expect(wrappedLongitude(-540.5)).toBeCloseTo(179.5);
  });
});

describe("smallestZoom", () => {
  it("fills the longest side with one world", () => {
    expect(smallestZoom(512, 300)).toBe(1);
    expect(smallestZoom(300, 1024)).toBe(2);
  });
});

describe("stillTiles", () => {
  it("covers the picture with the tiles of the view", () => {
    const tiles = stillTiles(
      viewAround({ latitude: 48.9, longitude: 2.4 }, 9.5, 360, 270),
      360,
      270,
    );
    expect(tiles.every(({ z }) => z === 10)).toBe(true);
    expect(Math.min(...tiles.map(({ left }) => left))).toBeLessThanOrEqual(0);
    expect(Math.min(...tiles.map(({ top }) => top))).toBeLessThanOrEqual(0);
    expect(Math.max(...tiles.map(({ left, width }) => left + width))).toBeGreaterThanOrEqual(100);
    expect(Math.max(...tiles.map(({ top, height }) => top + height))).toBeGreaterThanOrEqual(100);
    expect(tiles.length).toBeLessThanOrEqual(12);
  });

  it("wraps the columns around the date line", () => {
    const tiles = stillTiles(viewAround({ latitude: 0, longitude: 180 }, 4, 360, 270), 360, 270);
    expect(tiles.some(({ x }) => x === 15)).toBe(true);
    expect(tiles.some(({ x }) => x === 0)).toBe(true);
  });
});
