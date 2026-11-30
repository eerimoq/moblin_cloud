import { describe, expect, it } from "vitest";
import { rgb } from "./moblinSettings";
import { cssColor, shownPreset, tallyPresets } from "./tally";

describe("shownPreset", () => {
  it("finds the preset the tally was shown with", () => {
    const [live, preview] = tallyPresets;
    expect(shownPreset(structuredClone(live!))).toBe(live);
    expect(shownPreset(structuredClone(preview!))).toBe(preview);
  });

  it("finds none for a hidden tally or one shown with other colours", () => {
    expect(shownPreset(null)).toBeUndefined();
    expect(
      shownPreset({ message: "LIVE", background: rgb(255, 0, 1), foreground: rgb(255, 255, 255) }),
    ).toBeUndefined();
    expect(
      shownPreset({
        message: "ON AIR",
        background: rgb(255, 0, 0),
        foreground: rgb(255, 255, 255),
      }),
    ).toBeUndefined();
  });
});

describe("cssColor", () => {
  it("formats the colour for CSS", () => {
    expect(cssColor(rgb(255, 200, 0))).toBe("rgb(255 200 0)");
  });
});
