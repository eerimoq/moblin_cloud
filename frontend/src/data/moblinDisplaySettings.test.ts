import { describe, expect, test } from "vitest";
import {
  defaultDisplay,
  normalizeDisplay,
  quickButtonIsOn,
  quickButtonName,
  quickButtonsOnPage,
} from "./moblinDisplaySettings";

describe("normalizeDisplay", () => {
  test("fills a bare display with Moblin's decode defaults", () => {
    expect(normalizeDisplay({})).toEqual(defaultDisplay());
  });

  test("keeps what is given and what a newer Moblin adds", () => {
    const display = normalizeDisplay({
      vibrate: true,
      show: { chat: false, audioBar: true },
      quickButtons: { bigButtons: true, backgroundImageOpacity: 0.5 },
      nightMode: true,
    }) as unknown as Record<string, unknown>;
    expect([display.vibrate, display.nightMode, display.lowBitrateWarning]).toEqual([
      true,
      true,
      true,
    ]);
    expect(display.show).toMatchObject({ chat: false, viewers: true, audioBar: true });
    expect(display.quickButtons).toEqual({
      enableScroll: true,
      twoColumns: true,
      bigButtons: true,
      showName: true,
      backgroundImageOpacity: 0.5,
    });
  });

  test("fills the buttons and the network interface names", () => {
    const display = normalizeDisplay({
      buttons: [
        { id: "A", type: "Torch", isOn: true },
        { type: "Mute", page: 2 },
      ],
      networkInterfaceNames: [{ id: "B", interfaceName: "en5" }],
    });
    expect(display.buttons[0]).toEqual({
      id: "A",
      type: "Torch",
      isOn: true,
      enabled: true,
      backgroundColor: { red: 63, green: 63, blue: 63 },
      page: 1,
    });
    expect([display.buttons[1].type, display.buttons[1].page]).toEqual(["Mute", 2]);
    expect(display.networkInterfaceNames).toEqual([{ id: "B", interfaceName: "en5", name: "" }]);
  });
});

describe("quick buttons", () => {
  test("are named like in Moblin, and by their type when unknown", () => {
    expect(["Black screen", "Image", "Privacy", "Teleport"].map(quickButtonName)).toEqual([
      "Stealth mode",
      "Camera",
      "Blur background",
      "Teleport",
    ]);
  });

  test("are on when the device says so", () => {
    expect([
      quickButtonIsOn("Mute", { muted: true }),
      quickButtonIsOn("Mute", {}),
      quickButtonIsOn("Grid", { muted: true }),
    ]).toEqual([true, false, false]);
  });

  test("of a page are listed last first, like in Moblin", () => {
    const buttons = normalizeDisplay({
      buttons: [
        { id: "A", type: "Torch" },
        { id: "B", type: "Mute", page: 2 },
        { id: "C", type: "Record" },
      ],
    }).buttons;
    expect(quickButtonsOnPage(buttons, 1).map((button) => button.id)).toEqual(["C", "A"]);
  });
});
