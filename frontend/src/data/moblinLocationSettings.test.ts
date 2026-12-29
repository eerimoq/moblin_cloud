import { describe, expect, test } from "vitest";
import {
  defaultLocation,
  desiredAccuracies,
  distanceFilters,
  enumCase,
  enumCaseName,
  newPrivacyRegion,
  normalizeLocation,
  privacyRegionBounds,
  privacyRegionOf,
} from "./moblinLocationSettings";

describe("normalizeLocation", () => {
  test("fills a bare location with Moblin's decode defaults", () => {
    expect(normalizeLocation({})).toEqual(defaultLocation());
  });

  test("keeps what is given and what a newer Moblin adds", () => {
    const location = normalizeLocation({
      enabled: true,
      distanceFilter: { tenMeters: {} },
      distance: 1200,
      privacyRegions: [],
    }) as unknown as Record<string, unknown>;
    expect(location).toEqual({
      enabled: true,
      desiredAccuracy: { best: {} },
      distanceFilter: { tenMeters: {} },
      resetWhenGoingLive: false,
      distance: 1200,
      privacyRegions: [],
    });
  });

  test("keeps the privacy regions", () => {
    const region = { ...newPrivacyRegion("A"), latitude: 57.7 };
    expect(normalizeLocation({ privacyRegions: [region] }).privacyRegions).toEqual([region]);
  });
});

test("a pick is sent as Moblin's enum case", () => {
  expect(enumCase("hundredMeters")).toEqual({ hundredMeters: {} });
  expect(enumCaseName({ fiftyMeters: {} })).toBe("fiftyMeters");
  expect(enumCaseName({})).toBeUndefined();
});

test("the pickers name every case", () => {
  expect(desiredAccuracies.map((item) => item.name)).toEqual(["Best", "10 meters", "100 meters"]);
  expect(distanceFilters.map((item) => item.name).slice(0, 3)).toEqual([
    "None",
    "1 meter",
    "3 meters",
  ]);
});

describe("a privacy region", () => {
  test("starts as Moblin's without a known location", () => {
    expect(newPrivacyRegion("A")).toEqual({
      id: "A",
      latitude: 0,
      longitude: 0,
      latitudeDelta: 30,
      longitudeDelta: 30,
    });
  });

  test("is the area around its centre", () => {
    const region = { id: "A", latitude: 57.5, longitude: 12, latitudeDelta: 1, longitudeDelta: 2 };
    const bounds = privacyRegionBounds(region);
    expect(bounds).toEqual({ south: 57, west: 11, north: 58, east: 13 });
    expect({ id: "A", ...privacyRegionOf(bounds) }).toEqual(region);
  });

  test("stays within what Moblin takes", () => {
    expect(privacyRegionOf({ south: -120, west: 170, north: 120, east: 210 })).toEqual({
      latitude: 0,
      longitude: -170,
      latitudeDelta: 180,
      longitudeDelta: 40,
    });
    expect(privacyRegionOf({ south: 0, west: -400, north: 10, east: 400 }).longitudeDelta).toBe(
      360,
    );
    expect(privacyRegionOf({ south: 5, west: 5, north: 5, east: 5 })).toMatchObject({
      latitudeDelta: 0.0001,
      longitudeDelta: 0.0001,
    });
  });
});
