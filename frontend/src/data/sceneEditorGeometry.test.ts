import { describe, expect, test } from "vitest";
import { defaultWidget, type SettingsAlignment } from "./moblinSettings";
import {
  sceneEditorAlignedLayout,
  sceneEditorCropEdgeRange,
  sceneEditorCroppedEdges,
  sceneEditorCroppedLayout,
  sceneEditorCroppedRect,
  sceneEditorFixedPoint,
  sceneEditorHandlePoint,
  sceneEditorLayout,
  sceneEditorResizeAxis,
  sceneEditorResizedRect,
  sceneEditorSnapAxis,
  sceneEditorSnapEdge,
  sceneEditorTapSelection,
  sceneEditorUncroppedRect,
  type SceneEditorEdge,
} from "./sceneEditorGeometry";
import {
  browserMatchSceneSizeLayout,
  cropFields,
  fullCrop,
  layoutCrop,
  layoutPosition,
  layoutScale,
  sceneEditorVideoSourceSize,
  type Layout,
  type LayoutCrop,
  type Point,
  type Rect,
  type Size,
  widgetOutlineSize,
} from "./widgetOutlines";

const canvasSize = { width: 1920, height: 1080 };

const corners: SettingsAlignment[] = ["TopLeft", "TopRight", "BottomLeft", "BottomRight"];

const allAlignments: SettingsAlignment[] = [
  ...corners,
  "TopCenter",
  "BottomCenter",
  "LeftCenter",
  "RightCenter",
  "Center",
];

const makeLayout = (alignment: SettingsAlignment): Layout => ({
  x: 0,
  y: 0,
  size: 100,
  alignment,
});

const expectLayout = (actual: Layout, expected: Layout) => {
  expect(actual.alignment).toBe(expected.alignment);
  const values = (layout: Layout) => {
    const crop = layoutCrop(layout);
    return [layout.x, layout.y, layout.size, crop.x, crop.y, crop.width, crop.height];
  };
  const expectedValues = values(expected);
  values(actual).forEach((value, index) => expect(value).toBeCloseTo(expectedValues[index]!, 3));
};

const sizeOf = (rect: Rect): Size => ({ width: rect.width, height: rect.height });

const expectPoint = (actual: Point, expected: Point) => {
  expect(actual.x).toBeCloseTo(expected.x, 3);
  expect(actual.y).toBeCloseTo(expected.y, 3);
};

const expectPercentage = (value: number) => {
  expect(value).toBeGreaterThanOrEqual(0);
  expect(value).toBeLessThanOrEqual(100);
};

describe("SceneEditorGeometrySuite", () => {
  test.each<[string, Size, number, Size]>([
    ["Same aspect ratio as canvas", { width: 3840, height: 2160 }, 0, { width: 960, height: 540 }],
    [
      "Narrow window is limited by height",
      { width: 800, height: 1200 },
      0,
      { width: 360, height: 540 },
    ],
    [
      "Wide window is limited by width",
      { width: 2000, height: 500 },
      0,
      { width: 960, height: 240 },
    ],
    [
      "Quarter turn swaps width and height",
      { width: 2000, height: 500 },
      90,
      { width: 135, height: 540 },
    ],
    [
      "Quarter turn of canvas sized source is portrait",
      { width: 1920, height: 1080 },
      90,
      { width: 303.75, height: 540 },
    ],
  ])("videoSourceSizeFitsLayout %s", (_, size, rotation, expected) => {
    const layout = { ...makeLayout("TopLeft"), size: 50 };
    expect(sceneEditorVideoSourceSize(size, rotation, layout, canvasSize)).toEqual(expected);
  });

  test.each(corners)("layoutPositionMatchesRect %s", (alignment) => {
    const rects = [
      { x: 500, y: 300, width: 400, height: 300 },
      { x: 0, y: 780, width: 400, height: 300 },
      { x: 1520, y: 0, width: 400, height: 300 },
    ];
    for (const rect of rects) {
      const layout = sceneEditorLayout(makeLayout(alignment), rect, canvasSize);
      expect(layout.alignment).toBe(alignment);
      expectPoint(layoutPosition(layout, sizeOf(rect), canvasSize), rect);
      expectPercentage(layout.x);
      expectPercentage(layout.y);
    }
  });

  test("moveKeepsAlignment", () => {
    const rect = { x: 1500, y: 780, width: 400, height: 300 };
    const layout = sceneEditorLayout(makeLayout("TopLeft"), rect, canvasSize);
    expect(layout.alignment).toBe("TopLeft");
    expectPoint(layoutPosition(layout, sizeOf(rect), canvasSize), rect);
  });

  test.each(allAlignments)("moveMatchesRect %s", (alignment) => {
    const rect = { x: 100, y: 200, width: 400, height: 300 };
    const layout = sceneEditorLayout(makeLayout(alignment), rect, canvasSize);
    expect(layout.alignment).toBe(alignment);
    expectPoint(layoutPosition(layout, sizeOf(rect), canvasSize), rect);
  });

  test("moveToCenterGivesZeroCenterOffset", () => {
    const rect = { x: 760, y: 390, width: 400, height: 300 };
    const layout = sceneEditorLayout(makeLayout("Center"), rect, canvasSize);
    expect(layout.x).toBe(0);
    expect(layout.y).toBe(0);
  });

  test("moveRightAndDownGivesPositiveCenterOffset", () => {
    const rect = { x: 952, y: 498, width: 400, height: 300 };
    const layout = sceneEditorLayout(makeLayout("Center"), rect, canvasSize);
    expectPoint(layout, { x: 10, y: 10 });
  });

  test.each(allAlignments)("alignCenteredWidgetKeepsPosition %s", (alignment) => {
    const rect = { x: 760, y: 390, width: 400, height: 300 };
    const layout = sceneEditorLayout(makeLayout("TopLeft"), rect, canvasSize);
    const aligned = sceneEditorAlignedLayout(layout, alignment, sizeOf(rect), canvasSize);
    expect(aligned.alignment).toBe(alignment);
    expect(aligned.size).toBe(layout.size);
    expectPoint(layoutPosition(aligned, sizeOf(rect), canvasSize), rect);
  });

  test.each(allAlignments)("alignOffCenterWidgetKeepsPosition %s", (alignment) => {
    const rect = { x: 100, y: 150, width: 400, height: 300 };
    const layout = sceneEditorLayout(makeLayout("BottomRight"), rect, canvasSize);
    const aligned = sceneEditorAlignedLayout(layout, alignment, sizeOf(rect), canvasSize);
    expect(aligned.alignment).toBe(alignment);
    expectPoint(layoutPosition(aligned, sizeOf(rect), canvasSize), rect);
  });

  test.each(allAlignments)("alignFromCenterKeepsPosition %s", (alignment) => {
    const rect = { x: 100, y: 150, width: 400, height: 300 };
    const layout = sceneEditorLayout(makeLayout("Center"), rect, canvasSize);
    const aligned = sceneEditorAlignedLayout(layout, alignment, sizeOf(rect), canvasSize);
    expectPoint(layoutPosition(aligned, sizeOf(rect), canvasSize), rect);
  });

  test.each(corners)("alignCornerWidgetKeepsPosition %s", (alignment) => {
    for (const size of [
      { width: 400, height: 300 },
      { width: 0, height: 0 },
    ]) {
      const rect = { x: 100, y: 150, ...size };
      const layout = sceneEditorLayout(makeLayout("BottomRight"), rect, canvasSize);
      const aligned = sceneEditorAlignedLayout(layout, alignment, size, canvasSize);
      expectPoint(layoutPosition(aligned, size, canvasSize), rect);
    }
  });

  test.each(allAlignments)("resizeKeepsAlignedPoint %s", (alignment) => {
    const rect = { x: 500, y: 300, width: 400, height: 300 };
    const fixed = sceneEditorFixedPoint(rect, alignment, alignment);
    const resized = sceneEditorResizedRect(rect, fixed, 1.5);
    expectPoint(sceneEditorFixedPoint(resized, alignment, alignment), fixed);
    expect(sizeOf(resized)).toEqual({ width: 600, height: 450 });
  });

  test.each<[SettingsAlignment, SettingsAlignment, Point]>([
    ["TopLeft", "BottomRight", { x: 900, y: 600 }],
    ["TopLeft", "TopRight", { x: 900, y: 300 }],
    ["BottomRight", "TopLeft", { x: 500, y: 300 }],
    ["TopCenter", "BottomRight", { x: 700, y: 600 }],
    ["LeftCenter", "BottomRight", { x: 900, y: 450 }],
    ["Center", "TopLeft", { x: 700, y: 450 }],
  ])("resizeFixedPointIsOppositeHandleUnlessCentered %s %s", (alignment, anchor, expected) => {
    const rect = { x: 500, y: 300, width: 400, height: 300 };
    expect(sceneEditorFixedPoint(rect, alignment, anchor)).toEqual(expected);
  });

  test.each(corners)("resizeFromAnyCornerKeepsOppositeCorner %s", (anchor) => {
    const rect = { x: 500, y: 300, width: 400, height: 300 };
    const fixed = sceneEditorFixedPoint(rect, "TopLeft", anchor);
    const resized = sceneEditorResizedRect(rect, fixed, 0.5);
    const layout = sceneEditorLayout(makeLayout("TopLeft"), resized, canvasSize);
    const position = layoutPosition(layout, sizeOf(resized), canvasSize);
    const moved = { ...position, ...sizeOf(resized) };
    expectPoint(sceneEditorFixedPoint(moved, "TopLeft", anchor), fixed);
  });

  test.each(allAlignments)("resizeWidthAndHeightKeepsAlignedPoint %s", (alignment) => {
    const rect = { x: 500, y: 300, width: 400, height: 300 };
    const fixed = sceneEditorFixedPoint(rect, alignment, alignment);
    const resized = sceneEditorResizedRect(rect, fixed, 1.5, 0.5);
    expectPoint(sceneEditorFixedPoint(resized, alignment, alignment), fixed);
    expect(sizeOf(resized)).toEqual({ width: 600, height: 150 });
  });

  test.each([
    [1100, 1.5],
    [700, 0.5],
    [5000, 2],
    [300, 0.25],
  ])("resizeAxisFactorFollowsHandleWithinLimits %s", (current, expected) => {
    expect(sceneEditorResizeAxis(900, current, 500, [500, 900], [0.25, 2], 1, []).factor).toBe(
      expected,
    );
  });

  test("resizeAxisSnapsEdgeToTarget", () => {
    const resize = sceneEditorResizeAxis(900, 1103, 500, [500, 900], [0.25, 2], 10, [1100]);
    expect(resize.factor).toBe(1.5);
    expect(resize.guide).toBe(1100);
  });

  test("handleIsOppositeAlignedCorner", () => {
    const rect = { x: 500, y: 300, width: 400, height: 300 };
    expect(sceneEditorHandlePoint(rect, "TopLeft")).toEqual({ x: 900, y: 600 });
    expect(sceneEditorHandlePoint(rect, "TopRight")).toEqual({ x: 500, y: 600 });
    expect(sceneEditorHandlePoint(rect, "BottomLeft")).toEqual({ x: 900, y: 300 });
    expect(sceneEditorHandlePoint(rect, "BottomRight")).toEqual({ x: 500, y: 300 });
    expect(sceneEditorHandlePoint(rect, "Center")).toEqual({ x: 900, y: 600 });
  });

  test.each([
    [-300, 400, -300],
    [-500, 400, -400],
    [1800, 400, 1800],
    [2500, 400, 1920],
    [300, 2000, 300],
  ])("snapAxisKeepsWidgetTouchingCanvas %d %d", (position, length, expected) => {
    expect(sceneEditorSnapAxis(position, length, 1920, 10, []).position).toBe(expected);
  });

  test.each(corners)("snapAxisBoundsMatchLayoutBounds %s", (alignment) => {
    const size = { width: 400, height: 300 };
    for (const position of [
      { x: -1000, y: -1000 },
      { x: 3000, y: 3000 },
    ]) {
      const x = sceneEditorSnapAxis(position.x, size.width, 1920, 10, []);
      const y = sceneEditorSnapAxis(position.y, size.height, 1080, 10, []);
      const rect = { x: x.position, y: y.position, ...size };
      const layout = sceneEditorLayout(makeLayout(alignment), rect, canvasSize);
      for (const offset of [layout.x, layout.y]) {
        expect(offset).toBeGreaterThanOrEqual(-100);
        expect(offset).toBeLessThanOrEqual(100);
      }
    }
  });

  test("snapAxisSnapsToEdgesAndCenter", () => {
    expect(sceneEditorSnapAxis(-5, 400, 1920, 10, []).position).toBe(0);
    expect(sceneEditorSnapAxis(1525, 400, 1920, 10, []).position).toBe(1520);
    const center = sceneEditorSnapAxis(765, 400, 1920, 10, []);
    expect(center.position).toBe(760);
    expect(center.guide).toBe(960);
    const unsized = sceneEditorSnapAxis(955, 0, 1920, 10, []);
    expect(unsized.position).toBe(960);
    expect(unsized.guide).toBe(960);
  });

  test("snapAxisSnapsToOtherWidgets", () => {
    const snap = sceneEditorSnapAxis(1003, 400, 1920, 10, [1000]);
    expect(snap.position).toBe(1000);
    expect(snap.guide).toBe(1000);
  });

  test("tapSelectsTopWidget", () => {
    expect(sceneEditorTapSelection(["small", "big"], null, false)).toBe("small");
    expect(sceneEditorTapSelection(["small", "big"], "big", false)).toBe("small");
    expect(sceneEditorTapSelection([], "big", false)).toBeNull();
  });

  test("tapOnSelectedInFrontDeselects", () => {
    expect(sceneEditorTapSelection(["small", "big"], "small", false)).toBeNull();
    expect(sceneEditorTapSelection(["big"], "big", false)).toBeNull();
  });

  test("tapAtSameLocationCycles", () => {
    const hits = ["small", "medium", "big"];
    expect(sceneEditorTapSelection(hits, "small", true)).toBe("medium");
    expect(sceneEditorTapSelection(hits, "medium", true)).toBe("big");
    expect(sceneEditorTapSelection(hits, "big", true)).toBeNull();
    expect(sceneEditorTapSelection(hits, null, true)).toBe("small");
  });
});

describe("sceneEditorLayout", () => {
  test("layoutOfWidgetLargerThanCanvasStaysWithinMoblinsBounds", () => {
    const rect = { x: -2000, y: -1200, width: 2000, height: 1200 };
    const layout = sceneEditorLayout(makeLayout("TopLeft"), rect, canvasSize);
    expect(layout.x).toBe(-100);
    expect(layout.y).toBe(-100);
  });
});

describe("SceneEditorGeometrySuite crop", () => {
  const uncroppedRect = { x: 480, y: 270, width: 960, height: 540 };
  const croppedRect = { x: 720, y: 270, width: 480, height: 540 };

  test("uncroppedRectContainsCroppedRectAtCrop", () => {
    const crop = { x: 0.25, y: 0.5, width: 0.5, height: 0.25 };
    expect(sceneEditorUncroppedRect({ x: 200, y: 150, width: 200, height: 50 }, crop)).toEqual({
      x: 100,
      y: 50,
      width: 400,
      height: 200,
    });
  });

  test.each(allAlignments)("croppedLayoutKeepsRemainingContentInPlace %s", (alignment) => {
    const layout = sceneEditorCroppedLayout(
      makeLayout(alignment),
      croppedRect,
      uncroppedRect,
      canvasSize,
    );
    expectPoint(layoutPosition(layout, sizeOf(croppedRect), canvasSize), croppedRect);
  });

  test("croppedLayoutKeepsContentScale", () => {
    const layout = sceneEditorCroppedLayout(
      makeLayout("TopLeft"),
      croppedRect,
      uncroppedRect,
      canvasSize,
    );
    expect(layoutScale(layout, { width: 480, height: 540 }, canvasSize)).toBe(1);
  });

  test("croppedLayoutCropIsFractionOfUncroppedRect", () => {
    const layout = sceneEditorCroppedLayout(
      makeLayout("TopLeft"),
      croppedRect,
      uncroppedRect,
      canvasSize,
    );
    expect(layoutCrop(layout)).toEqual({ x: 0.25, y: 0, width: 0.5, height: 1 });
  });

  test.each(allAlignments)("uncroppingRestoresLayout %s", (alignment) => {
    const original = sceneEditorLayout(
      { ...makeLayout(alignment), size: 50 },
      uncroppedRect,
      canvasSize,
    );
    const cropped = sceneEditorCroppedLayout(original, croppedRect, uncroppedRect, canvasSize);
    expectLayout(
      sceneEditorCroppedLayout(cropped, uncroppedRect, uncroppedRect, canvasSize),
      original,
    );
  });

  test("croppedLayoutLargerThanCanvasIsScaledDownToFullSize", () => {
    const rect = { x: 0, y: 0, width: 3840, height: 1080 };
    expect(sceneEditorCroppedLayout(makeLayout("TopLeft"), rect, rect, canvasSize).size).toBe(100);
  });

  test.each<[SceneEditorEdge, [number, number]]>([
    ["left", [480, 1152]],
    ["right", [768, 1440]],
    ["top", [270, 783]],
    ["bottom", [297, 810]],
  ])("cropEdgeStaysInsideUncroppedRectWithMinimumSize %s", (edge, expected) => {
    expect(sceneEditorCropEdgeRange(croppedRect, uncroppedRect, canvasSize, edge)).toEqual(
      expected,
    );
  });

  test("cropEdgeDoesNotMakeWidgetLargerThanCanvas", () => {
    const rect = { x: 0, y: 0, width: 1000, height: 540 };
    const uncropped = { x: -1000, y: 0, width: 4000, height: 540 };
    expect(sceneEditorCropEdgeRange(rect, uncropped, canvasSize, "right")).toEqual([200, 1920]);
  });

  test.each<[SceneEditorEdge, Rect]>([
    ["left", { x: 800, y: 270, width: 400, height: 540 }],
    ["right", { x: 720, y: 270, width: 80, height: 540 }],
    ["top", { x: 720, y: 800, width: 480, height: 10 }],
    ["bottom", { x: 720, y: 270, width: 480, height: 530 }],
  ])("croppedRectMovesOnlyDraggedEdge %s", (edge, expected) => {
    expect(sceneEditorCroppedRect(croppedRect, edge, 800)).toEqual(expected);
  });

  test("cropEdgeSnapsToCloseTarget", () => {
    expect(sceneEditorSnapEdge(957, [480, 1152], 4, [100, 960])).toEqual({
      position: 960,
      guide: 960,
    });
  });

  test("cropEdgeDoesNotSnapToTargetOutsideRange", () => {
    expect(sceneEditorSnapEdge(1151, [480, 1152], 4, [1153])).toEqual({ position: 1151 });
  });

  test("cropEdgeIsClampedToRange", () => {
    expect(sceneEditorSnapEdge(2000, [480, 1152], 4, []).position).toBe(1152);
  });

  test.each<[LayoutCrop, SceneEditorEdge[]]>([
    [{ x: 0, y: 0, width: 1, height: 1 }, []],
    [{ x: 0.1, y: 0, width: 0.9, height: 1 }, ["left"]],
    [{ x: 0, y: 0, width: 0.9, height: 1 }, ["right"]],
    [{ x: 0, y: 0.1, width: 1, height: 0.9 }, ["top"]],
    [{ x: 0, y: 0, width: 1, height: 0.9 }, ["bottom"]],
    [{ x: 0.1, y: 0.1, width: 0.8, height: 0.8 }, ["left", "right", "top", "bottom"]],
  ])("croppedEdgesAreEdgesInsideContent %o", (crop, expected) => {
    expect(sceneEditorCroppedEdges(crop)).toEqual(expected);
  });
});

describe("widgetOutlineSize", () => {
  test("vrmVTuberIsSquareAndLive2DFillsLayoutBox", () => {
    const widget = defaultWidget("6F1C3A2B-0D4E-4F5A-8B7C-9D0E1F2A3B4C", "VTuber");
    const layout = { ...makeLayout("TopLeft"), size: 50 };
    expect(widgetOutlineSize(widget, layout, canvasSize)).toEqual({ width: 540, height: 540 });
    widget.vTuber.type = "Live2D";
    expect(widgetOutlineSize(widget, layout, canvasSize)).toEqual({ width: 960, height: 540 });
  });

  test("videoSourceFollowsRotationAndIsSquareWithFaceTracking", () => {
    const widget = defaultWidget("6F1C3A2B-0D4E-4F5A-8B7C-9D0E1F2A3B4C", "Video source");
    const layout = { ...makeLayout("TopLeft"), size: 50 };
    expect(widgetOutlineSize(widget, layout, canvasSize)).toEqual({ width: 960, height: 540 });
    widget.videoSource.rotation = 90;
    expect(widgetOutlineSize(widget, layout, canvasSize)).toEqual({ width: 303.75, height: 540 });
    widget.videoSource.trackFaceEnabled = true;
    expect(widgetOutlineSize(widget, layout, canvasSize)).toEqual({ width: 540, height: 540 });
  });
});

describe("BrowserEffectSuite", () => {
  test.each<[string, number, LayoutCrop, Size, Size]>([
    [
      "Square limited by height",
      50,
      fullCrop,
      { width: 500, height: 500 },
      { width: 28.125, height: 50 },
    ],
    [
      "Wide limited by width",
      50,
      fullCrop,
      { width: 1000, height: 100 },
      { width: 50, height: (5 * 16) / 9 },
    ],
    [
      "Cropped to left half",
      50,
      { x: 0, y: 0, width: 0.5, height: 1 },
      { width: 1000, height: 500 },
      { width: 56.25, height: 50 },
    ],
    [
      "Limited to the canvas",
      100,
      { x: 0, y: 0, width: 0.5, height: 0.5 },
      { width: 500, height: 500 },
      { width: 100, height: 100 },
    ],
  ])("matchSceneSizeLayoutKeepsSizeInScene %s", (_, size, crop, browserSize, expected) => {
    const layout = browserMatchSceneSizeLayout(
      { x: 0, y: 0, size, width: 100, height: 100, alignment: "TopLeft", ...cropFields(crop) },
      browserSize,
      canvasSize,
    );
    expect(layout.width).toBeCloseTo(expected.width, 4);
    expect(layout.height).toBeCloseTo(expected.height, 4);
  });

  test("matchSceneSizeOutlineIsWidthAndHeight", () => {
    const widget = defaultWidget("5D4B7A3E-0000-4000-8000-000000000001", "Browser");
    widget.browser.matchSceneSize = true;
    const layout = { x: 0, y: 0, size: 10, width: 50, height: 25, alignment: "TopLeft" as const };
    expect(widgetOutlineSize(widget, layout, canvasSize)).toEqual({ width: 960, height: 270 });
    expect(
      widgetOutlineSize(
        widget,
        { ...layout, ...cropFields({ x: 0, y: 0, width: 0.5, height: 1 }) },
        canvasSize,
      ),
    ).toEqual({ width: 480, height: 270 });
  });
});
