import { describe, expect, it } from "vitest";
import { mapGestures } from "./mapGestures";

function tap(gestures: ReturnType<typeof mapGestures>, x: number, y: number, time: number) {
  return [gestures.down({ id: 1, x, y, time }), gestures.up({ id: 1, x, y, time: time + 50 })];
}

describe("mapGestures", () => {
  it("answers nothing for a single tap", () => {
    expect(tap(mapGestures(), 100, 100, 0)).toEqual([undefined, undefined]);
  });

  it("finds a double tap where the second tap went down", () => {
    const gestures = mapGestures();
    tap(gestures, 100, 100, 0);
    expect(tap(gestures, 110, 95, 200)).toEqual([
      { kind: "secondTap" },
      { kind: "doubleTap", x: 110, y: 95 },
    ]);
  });

  it("starts over after a double tap", () => {
    const gestures = mapGestures();
    tap(gestures, 100, 100, 0);
    tap(gestures, 100, 100, 200);
    expect(tap(gestures, 100, 100, 400)).toEqual([undefined, undefined]);
    expect(tap(gestures, 100, 100, 600)).toEqual([
      { kind: "secondTap" },
      { kind: "doubleTap", x: 100, y: 100 },
    ]);
  });

  it("takes a second tap 300 ms after the first and not later", () => {
    const gestures = mapGestures();
    tap(gestures, 100, 100, 0);
    expect(tap(gestures, 100, 100, 350)).toEqual([
      { kind: "secondTap" },
      { kind: "doubleTap", x: 100, y: 100 },
    ]);
    tap(gestures, 100, 100, 1000);
    expect(tap(gestures, 100, 100, 1351)).toEqual([undefined, undefined]);
  });

  it("takes a second tap 30 px from the first and not further", () => {
    const gestures = mapGestures();
    tap(gestures, 100, 100, 0);
    expect(tap(gestures, 130, 100, 200)[0]).toEqual({ kind: "secondTap" });
    tap(gestures, 100, 100, 1000);
    expect(tap(gestures, 131, 100, 1200)).toEqual([undefined, undefined]);
  });

  it("does not count a first tap that moved or was held", () => {
    const gestures = mapGestures();
    gestures.down({ id: 1, x: 100, y: 100, time: 0 });
    gestures.move({ id: 1, x: 111, y: 100, time: 20 });
    gestures.up({ id: 1, x: 100, y: 100, time: 50 });
    expect(tap(gestures, 100, 100, 200)).toEqual([undefined, undefined]);
    gestures.down({ id: 1, x: 100, y: 100, time: 1000 });
    gestures.up({ id: 1, x: 100, y: 100, time: 1301 });
    expect(tap(gestures, 100, 100, 1400)).toEqual([undefined, undefined]);
  });

  it("does not zoom when the second tap is held without moving", () => {
    const gestures = mapGestures();
    tap(gestures, 100, 100, 0);
    gestures.down({ id: 1, x: 100, y: 100, time: 200 });
    expect(gestures.up({ id: 1, x: 100, y: 100, time: 501 })).toBeUndefined();
  });

  it("drags from the second tap once it moved more than 5 px", () => {
    const gestures = mapGestures();
    tap(gestures, 100, 100, 0);
    expect(gestures.down({ id: 1, x: 100, y: 100, time: 200 })).toEqual({ kind: "secondTap" });
    expect(gestures.move({ id: 1, x: 100, y: 105, time: 220 })).toBeUndefined();
    expect(gestures.move({ id: 1, x: 100, y: 106, time: 240 })).toEqual({
      kind: "dragStart",
      x: 100,
      y: 100,
    });
    expect(gestures.move({ id: 1, x: 130, y: 60, time: 260 })).toEqual({ kind: "drag", dy: -40 });
    expect(gestures.move({ id: 1, x: 130, y: 180, time: 900 })).toEqual({ kind: "drag", dy: 80 });
    expect(gestures.up({ id: 1, x: 130, y: 180, time: 950 })).toEqual({ kind: "dragEnd" });
    expect(tap(gestures, 130, 180, 1000)).toEqual([undefined, undefined]);
  });

  it("ends the drag when another finger goes down or the touch is cancelled", () => {
    const gestures = mapGestures();
    tap(gestures, 100, 100, 0);
    gestures.down({ id: 1, x: 100, y: 100, time: 200 });
    gestures.move({ id: 1, x: 100, y: 120, time: 220 });
    expect(gestures.down({ id: 2, x: 200, y: 100, time: 240 })).toEqual({ kind: "dragEnd" });
    expect(gestures.move({ id: 1, x: 100, y: 140, time: 260 })).toBeUndefined();
    expect(gestures.up({ id: 1, x: 100, y: 140, time: 280 })).toBeUndefined();
    expect(gestures.up({ id: 2, x: 200, y: 100, time: 290 })).toBeUndefined();

    tap(gestures, 100, 100, 1000);
    gestures.down({ id: 1, x: 100, y: 100, time: 1200 });
    gestures.move({ id: 1, x: 100, y: 120, time: 1220 });
    expect(gestures.cancel(1)).toEqual({ kind: "dragEnd" });
    expect(gestures.cancel(1)).toBeUndefined();
  });

  it("finds a two-finger tap between the fingers", () => {
    const gestures = mapGestures();
    expect(gestures.down({ id: 1, x: 100, y: 100, time: 0 })).toBeUndefined();
    expect(gestures.down({ id: 2, x: 200, y: 140, time: 30 })).toBeUndefined();
    expect(gestures.move({ id: 2, x: 205, y: 140, time: 50 })).toBeUndefined();
    expect(gestures.up({ id: 1, x: 100, y: 100, time: 100 })).toBeUndefined();
    expect(gestures.up({ id: 2, x: 205, y: 140, time: 120 })).toEqual({
      kind: "twoFingerTap",
      x: 150,
      y: 120,
    });
    expect(tap(gestures, 150, 120, 200)).toEqual([undefined, undefined]);
  });

  it("does not take a pinch, a slow tap or three fingers for a two-finger tap", () => {
    const gestures = mapGestures();
    gestures.down({ id: 1, x: 100, y: 100, time: 0 });
    gestures.down({ id: 2, x: 200, y: 100, time: 10 });
    gestures.move({ id: 2, x: 211, y: 100, time: 50 });
    gestures.up({ id: 1, x: 100, y: 100, time: 100 });
    expect(gestures.up({ id: 2, x: 211, y: 100, time: 110 })).toBeUndefined();

    gestures.down({ id: 1, x: 100, y: 100, time: 1000 });
    gestures.down({ id: 2, x: 200, y: 100, time: 1010 });
    gestures.up({ id: 1, x: 100, y: 100, time: 1100 });
    expect(gestures.up({ id: 2, x: 200, y: 100, time: 1301 })).toBeUndefined();

    gestures.down({ id: 1, x: 100, y: 100, time: 2000 });
    gestures.down({ id: 2, x: 200, y: 100, time: 2010 });
    gestures.down({ id: 3, x: 300, y: 100, time: 2020 });
    gestures.up({ id: 1, x: 100, y: 100, time: 2100 });
    gestures.up({ id: 2, x: 200, y: 100, time: 2110 });
    expect(gestures.up({ id: 3, x: 300, y: 100, time: 2120 })).toBeUndefined();
  });

  it("ignores pointers it never saw go down", () => {
    const gestures = mapGestures();
    expect(gestures.move({ id: 7, x: 1, y: 1, time: 0 })).toBeUndefined();
    expect(gestures.up({ id: 7, x: 1, y: 1, time: 10 })).toBeUndefined();
    expect(gestures.cancel(7)).toBeUndefined();
  });
});
