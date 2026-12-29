import { describe, expect, test } from "vitest";
import {
  allLuts,
  defaultCamera,
  isColorSpaceLocked,
  normalizeCamera,
  zoomPresetName,
  zoomXRange,
} from "./moblinCameraSettings";

describe("normalizeCamera", () => {
  test("fills a bare camera with Moblin's decode defaults", () => {
    expect(normalizeCamera({})).toEqual(defaultCamera());
  });

  test("keeps what is given and what a newer Moblin adds", () => {
    const camera = normalizeCamera({
      tapToFocus: true,
      zoom: { speed: 7, switchToBack: { enabled: true, level: 2 } },
      color: { space: "P3 D65", diskLuts: [] },
      nightMode: true,
    }) as unknown as Record<string, unknown>;
    expect([camera.tapToFocus, camera.nightMode, camera.mirrorFrontCamera]).toEqual([
      true,
      true,
      "Stream and screen",
    ]);
    expect(camera.zoom).toMatchObject({
      speed: 7,
      switchToBack: { enabled: true, x: 1, level: 2 },
      switchToFront: { enabled: false, x: 1 },
      back: [],
    });
    expect(camera.color).toMatchObject({ space: "P3 D65", lutEnabled: true, diskLuts: [] });
  });

  test("fills the zoom presets and the LUTs", () => {
    const camera = normalizeCamera({
      zoom: { back: [{ id: "A", x: 2 }, { name: "3x" }] },
      color: {
        bundledLuts: [{ id: "B", name: "Meme", enabled: true }],
        diskLutsPng: [{ id: "C" }],
      },
    });
    expect(camera.zoom.back[0]).toEqual({ id: "A", name: "1x", x: 2 });
    expect(camera.zoom.back[1]).toMatchObject({ name: "3x", x: 1 });
    expect(camera.zoom.back[1].id).not.toBe("");
    expect(camera.color.bundledLuts).toEqual([
      { id: "B", type: "bundled", name: "Meme", enabled: true },
    ]);
    expect(camera.color.diskLutsPng).toEqual([{ id: "C", type: "disk", name: "" }]);
    expect(allLuts(camera.color).map((lut) => lut.id)).toEqual(["B", "C"]);
  });
});

describe("zoom", () => {
  test("a preset is named by its zoom like Moblin does", () => {
    expect([0.5, 1, 2.5, 10, 3.14].map(zoomPresetName)).toEqual([
      "0.5x",
      "1x",
      "2.5x",
      "10x",
      "3.1x",
    ]);
  });

  test("the range is only known for the camera in use", () => {
    const state = { zoomCamera: { position: "back" as const, minX: 0.5, maxX: 15 } };
    expect(zoomXRange("back", state)).toEqual({ minimum: 0.5, maximum: 15 });
    expect(zoomXRange("front", state)).toBeUndefined();
    expect(zoomXRange("back", {})).toBeUndefined();
  });
});

test("the color space is locked while live or recording", () => {
  expect(isColorSpaceLocked({})).toBe(false);
  expect(isColorSpaceLocked({ streaming: true })).toBe(true);
  expect(isColorSpaceLocked({ recording: true })).toBe(true);
});
