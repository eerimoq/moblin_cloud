import { describe, expect, test } from "vitest";
import {
  defaultEffect,
  defaultScene,
  defaultSceneWidget,
  defaultWidget,
  encodeEffect,
  encodeScene,
  encodeWidget,
  makeUniqueName,
  migrateChatWidgetSizesToLayouts,
  normalizeScene,
  normalizeWidget,
  widgetTypes,
} from "./moblinSettings";

const widgetId = "6F1C3A2B-0D4E-4F5A-8B7C-9D0E1F2A3B4C";
const sceneId = "1A2B3C4D-5E6F-4A7B-8C9D-0E1F2A3B4C5D";

const roundTrip = <T>(value: T) => JSON.parse(JSON.stringify(value)) as Record<string, unknown>;

describe("normalizeWidget", () => {
  test.each(widgetTypes)("fills a bare %s widget with the defaults", (type) => {
    const widget = normalizeWidget({ id: widgetId, type, name: "Widget" });
    expect(widget.type).toBe(type);
    expect(widget.name).toBe("Widget");
    expect(Object.keys(widget).sort()).toEqual(
      Object.keys({ ...defaultWidget(widgetId, type), name: "Widget" }).sort(),
    );
  });

  test.each(widgetTypes)("normalizing a %s widget again changes nothing", (type) => {
    const widget = normalizeWidget({ id: widgetId, type });
    expect(normalizeWidget(roundTrip(widget))).toEqual(widget);
  });

  test.each(widgetTypes)("normalizing a default %s widget changes nothing", (type) => {
    const widget = defaultWidget(widgetId, type);
    expect(normalizeWidget(roundTrip(widget))).toEqual(widget);
  });

  test("enum values are Moblin's, not merged with the default case", () => {
    const widget = normalizeWidget({
      id: widgetId,
      type: "Scoreboard",
      scoreboard: { generic: { clock: { direction: { down: {} } } } },
    });
    expect(widget.scoreboard.generic.clock.direction).toEqual({ down: {} });
  });

  test("ids derived for missing UUIDs are the same every time", () => {
    const raw = {
      id: widgetId,
      type: "Wheel of luck",
      wheelOfLuck: { options: [{ text: "One" }, { text: "Two" }] },
      effects: [{}],
    };
    const first = normalizeWidget(roundTrip(raw));
    const second = normalizeWidget(roundTrip(raw));
    expect(first).toEqual(second);
    const [one, two] = first.wheelOfLuck.options;
    expect(one!.text).toBe("One");
    expect(one!.id).not.toBe(two!.id);
    expect(first.effects).toHaveLength(1);
  });

  test("a wheel option's sound is kept, and none when missing", () => {
    const soundId = "5F0E6F0C-6F5B-4C0E-9A57-3C1D6E2B7A11";
    const widget = normalizeWidget({
      id: widgetId,
      type: "Wheel of luck",
      wheelOfLuck: {
        options: [{ text: "One", function: "Play sound", soundId }, { text: "Two" }],
      },
    });
    const [one, two] = widget.wheelOfLuck.options;
    expect(one!.function).toBe("Play sound");
    expect(one!.soundId).toBe(soundId);
    expect(two!.soundId).toBeNull();
  });

  test("keeps fields it does not know", () => {
    const widget = normalizeWidget({
      id: widgetId,
      type: "Text",
      fromNewerMoblin: 1,
      text: { formatString: "{time}", alsoNewer: true },
    });
    expect(widget.text.formatString).toBe("{time}");
    expect((widget as unknown as Record<string, unknown>).fromNewerMoblin).toBe(1);
    expect((widget.text as unknown as Record<string, unknown>).alsoNewer).toBe(true);
  });

  test("a scene widget's scene is optional", () => {
    const sceneOf = (scene?: unknown) =>
      normalizeWidget({ id: widgetId, type: "Scene", scene }).scene.sceneId;
    expect(defaultWidget(widgetId, "Scene").scene.sceneId).toBeNull();
    expect(sceneOf()).toBeNull();
    expect(sceneOf({})).toBeNull();
    expect(sceneOf({ sceneId: null })).toBeNull();
    expect(sceneOf({ sceneId })).toBe(sceneId);
    expect(encodeWidget(defaultWidget(widgetId, "Scene")).scene).toEqual({ sceneId: null });
  });

  test("an unknown type is read as a text widget", () => {
    expect(normalizeWidget({ id: widgetId, type: "Hologram" }).type).toBe("Text");
  });
});

describe("normalizeScene", () => {
  test("fills a bare scene with the defaults", () => {
    const scene = normalizeScene({ id: sceneId, name: "Main" });
    expect(scene).toEqual({ ...defaultScene(sceneId), name: "Main", cameraPosition: "Back" });
  });

  test("normalizing again changes nothing", () => {
    const scene = normalizeScene({
      id: sceneId,
      enabled: false,
      widgets: [{ widgetId, x: 10 }, { widgetId }],
    });
    expect(normalizeScene(roundTrip(scene))).toEqual(scene);
    expect(scene.enabled).toBe(false);
    expect(scene.widgets.map((widget) => widget.x)).toEqual([10, 0]);
    expect(scene.widgets[0]!.id).not.toBe(scene.widgets[1]!.id);
  });

  test.each([
    ["Center", 0, 0],
    ["TopCenter", 0, 20],
    ["LeftCenter", 10, 0],
    ["BottomRight", 10, 20],
  ])("an old Moblin's %s widget gets no center offset", (alignment, x, y) => {
    const scene = normalizeScene({ id: sceneId, widgets: [{ widgetId, x: 10, y: 20, alignment }] });
    expect(scene.widgets[0]).toMatchObject({ x, y, centerOffsetMigrated: true });
  });

  test("a center offset is kept once migrated", () => {
    const scene = normalizeScene({
      id: sceneId,
      widgets: [{ widgetId, x: 10, y: 20, alignment: "Center", centerOffsetMigrated: true }],
    });
    expect(scene.widgets[0]).toMatchObject({ x: 10, y: 20 });
    expect(normalizeScene(roundTrip(scene))).toEqual(scene);
  });
});

describe("migrateChatWidgetSizesToLayouts", () => {
  const chatFixture = (sceneWidget: Record<string, unknown> = {}) => {
    const widget = normalizeWidget({
      id: widgetId,
      type: "Chat",
      chat: { fontSize: 24, height: 0.5 },
    });
    const scene = normalizeScene({ id: sceneId, widgets: [{ widgetId, ...sceneWidget }] });
    return { widget, scene, sceneWidget: scene.widgets[0]! };
  };

  test.each([
    [1920, 25],
    [1080, 48000 / 1080],
    [1280, 37.5],
  ])(
    "an old chat scene widget's width on a %s wide canvas comes from the font size",
    (canvasWidth, expected) => {
      const fixture = chatFixture();
      migrateChatWidgetSizesToLayouts([fixture.scene], [fixture.widget], canvasWidth);
      expect(fixture.sceneWidget.width).toBeCloseTo(expected, 4);
    },
  );

  test("an old chat scene widget's height comes from the chat height", () => {
    const fixture = chatFixture();
    migrateChatWidgetSizesToLayouts([fixture.scene], [fixture.widget], 1920);
    expect(fixture.sceneWidget.height).toBe(50);
    expect(fixture.sceneWidget.widthAndHeightMigrated).toBe(true);
  });

  test("a migrated chat scene widget is not migrated again", () => {
    const fixture = chatFixture({ width: 60, height: 70, widthAndHeightMigrated: true });
    migrateChatWidgetSizesToLayouts([fixture.scene], [fixture.widget], 1920);
    expect(fixture.sceneWidget).toMatchObject({ width: 60, height: 70 });
  });

  test("a new chat scene widget is not migrated", () => {
    const fixture = chatFixture();
    const sceneWidget = defaultSceneWidget(widgetId, "Chat");
    fixture.scene.widgets = [sceneWidget];
    migrateChatWidgetSizesToLayouts([fixture.scene], [fixture.widget], 1920);
    expect(sceneWidget).toMatchObject({ width: 20, height: 100 });
  });
});

test("makeUniqueName", () => {
  expect(makeUniqueName("Text", [])).toBe("Text");
  expect(makeUniqueName("Text", ["Text"])).toBe("Text 1");
  expect(makeUniqueName("Text", ["Text", "Text 1"])).toBe("Text 2");
});

describe("encodeWidget", () => {
  test.each(widgetTypes)("sends only the settings of a %s widget, like Moblin", (type) => {
    const widget = defaultWidget(widgetId, type);
    const encoded = encodeWidget(widget);
    const subObjects = Object.keys(encoded).filter(
      (key) => !["name", "id", "type", "enabled", "effects"].includes(key),
    );
    expect(subObjects.length).toBeLessThanOrEqual(1);
    if (type === "Image") {
      expect(subObjects).toEqual([]);
    } else {
      expect(subObjects).toHaveLength(1);
      expect(encoded[subObjects[0]!]).toBeDefined();
    }
    expect(normalizeWidget(roundTrip(encoded))).toEqual(widget);
  });

  test("keeps the settings of the widget's type and drops the others", () => {
    const widget = defaultWidget(widgetId, "Browser");
    widget.browser.url = "https://example.com";
    widget.text.formatString = "{time}";
    const encoded = encodeWidget(widget);
    expect(encoded.browser).toEqual(widget.browser);
    expect(encoded.text).toBeUndefined();
    expect(normalizeWidget(roundTrip(encoded)).text.formatString).toBe("{shortTime}");
  });

  test("keeps fields it does not know", () => {
    const widget = normalizeWidget({ id: widgetId, type: "Text", fromNewerMoblin: 1 });
    expect(encodeWidget(widget).fromNewerMoblin).toBe(1);
  });

  test("sends only the camera id of the video source's position", () => {
    const widget = defaultWidget(widgetId, "Video source");
    widget.videoSource.cameraPosition = "RTMP";
    widget.videoSource.rtmpCameraId = "rtmp";
    widget.videoSource.backCameraId = "back";
    const encoded = encodeWidget(widget).videoSource as Record<string, unknown>;
    expect(encoded.cameraPosition).toBe("RTMP");
    expect(encoded.rtmpCameraId).toBe("rtmp");
    expect(encoded.backCameraId).toBeUndefined();
    expect(encoded.externalCameraName).toBeUndefined();
    expect(encoded.rotation).toBe(widget.videoSource.rotation);
    const vTuber = defaultWidget(widgetId, "VTuber");
    vTuber.vTuber.cameraPosition = "External";
    expect(Object.keys(encodeWidget(vTuber).vTuber as object)).toEqual(
      expect.arrayContaining(["externalCameraId", "externalCameraName", "modelName"]),
    );
    expect(encodeWidget(vTuber).vTuber).not.toHaveProperty("frontCameraId");
    const pngTuber = defaultWidget(widgetId, "PNGTuber");
    pngTuber.pngTuber.cameraPosition = "None";
    expect(encodeWidget(pngTuber).pngTuber).not.toHaveProperty("backCameraId");
  });

  test("sends only the settings of each effect's type", () => {
    const widget = defaultWidget(widgetId, "Text");
    widget.effects = [defaultEffect("E1"), { ...defaultEffect("E2"), type: "grayScale" }];
    widget.effects[0]!.type = "opacity";
    const [opacity, grayScale] = encodeWidget(widget).effects as Record<string, unknown>[];
    expect(Object.keys(opacity!).sort()).toEqual(["enabled", "id", "opacity", "type"]);
    expect(Object.keys(grayScale!).sort()).toEqual(["enabled", "id", "type"]);
    expect(encodeEffect(widget.effects[0]!)).toEqual(opacity);
  });
});

describe("encodeScene", () => {
  test("sends only the camera id of the scene's position", () => {
    const scene = defaultScene(sceneId);
    scene.cameraPosition = "Front";
    scene.frontCameraId = "front";
    const encoded = encodeScene(scene);
    expect(encoded.frontCameraId).toBe("front");
    expect(encoded.backCameraId).toBeUndefined();
    expect(encoded.widgets).toEqual(scene.widgets);
    expect(normalizeScene(roundTrip(encoded))).toEqual(scene);
  });
});
