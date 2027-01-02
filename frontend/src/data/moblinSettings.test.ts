import { describe, expect, test } from "vitest";
import {
  defaultEffect,
  defaultScene,
  defaultSceneWidget,
  defaultWidget,
  encodeEffect,
  encodeScene,
  defaultWheelOption,
  encodeWidget,
  fixNewAlerts,
  makeUniqueName,
  migrateWidgetSizesToLayouts,
  newWidget,
  normalizeScene,
  normalizeWidget,
  screenCaptureSourceId,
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

describe("migrateWidgetSizesToLayouts", () => {
  const landscape = { width: 1920, height: 1080 };
  const otherSceneId = "2B3C4D5E-6F7A-4B8C-9D0E-1F2A3B4C5D6E";
  const otherWidgetId = "3C4D5E6F-7A8B-4C9D-8E0F-2A3B4C5D6E7F";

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
    [1920, 1080, 25],
    [1080, 1920, 44.444444],
    [1280, 720, 37.5],
  ])(
    "an old chat scene widget's width on a %s by %s canvas comes from the font size",
    (width, height, expected) => {
      const fixture = chatFixture();
      migrateWidgetSizesToLayouts([fixture.scene], [fixture.widget], { width, height });
      expect(fixture.sceneWidget.width).toBeCloseTo(expected, 4);
    },
  );

  test("an old chat scene widget's height comes from the chat height", () => {
    const fixture = chatFixture();
    migrateWidgetSizesToLayouts([fixture.scene], [fixture.widget], landscape);
    expect(fixture.sceneWidget.height).toBe(50);
    expect(fixture.sceneWidget.widthAndHeightMigrated).toBe(true);
  });

  test("a migrated chat scene widget is not migrated again", () => {
    const fixture = chatFixture({ width: 60, height: 70, widthAndHeightMigrated: true });
    migrateWidgetSizesToLayouts([fixture.scene], [fixture.widget], landscape);
    expect(fixture.sceneWidget).toMatchObject({ width: 60, height: 70 });
  });

  test("a new chat scene widget is not migrated", () => {
    const fixture = chatFixture();
    const sceneWidget = defaultSceneWidget(widgetId, "Chat");
    fixture.scene.widgets = [sceneWidget];
    migrateWidgetSizesToLayouts([fixture.scene], [fixture.widget], landscape);
    expect(sceneWidget).toMatchObject({ width: 20, height: 100 });
  });

  const twoScenesFixture = (type: string, settings: Record<string, unknown>) => {
    const key = type === "Pomodoro timer" ? "pomodoroTimer" : "wheelOfLuck";
    const widget = normalizeWidget({ id: widgetId, type, [key]: settings });
    const first = normalizeScene({
      id: sceneId,
      widgets: [{ widgetId, size: 20, widthAndHeightMigrated: true }],
    });
    const second = normalizeScene({
      id: otherSceneId,
      widgets: [
        { widgetId: otherWidgetId, widthAndHeightMigrated: true },
        { widgetId, size: 40, widthAndHeightMigrated: true },
      ],
    });
    return {
      widget,
      scenes: [first, second],
      first: first.widgets[0]!,
      other: second.widgets[0]!,
      second: second.widgets[1]!,
    };
  };

  test.each([
    [1920, 1080, 20, 1.6, 18, 8.4],
    [1080, 1920, 20, 1.6, 32, 4.725],
    [1280, 720, 50, 5, 100, 21],
    [1920, 1080, 1, 1, 1, 1],
  ])(
    "an old Pomodoro timer on a %s by %s canvas with size %s and width %s is %s by %s",
    (width, height, size, ratio, expectedWidth, expectedHeight) => {
      const fixture = twoScenesFixture("Pomodoro timer", { width: ratio });
      fixture.first.size = size;
      migrateWidgetSizesToLayouts(fixture.scenes, [fixture.widget], { width, height });
      expect(fixture.first.width).toBeCloseTo(expectedWidth, 4);
      expect(fixture.first.height).toBeCloseTo(expectedHeight, 4);
    },
  );

  test("an old Pomodoro timer is migrated in every scene", () => {
    const fixture = twoScenesFixture("Pomodoro timer", { width: 2 });
    migrateWidgetSizesToLayouts(fixture.scenes, [fixture.widget], landscape);
    expect(fixture.second.width).toBeCloseTo(45, 4);
    expect(fixture.second.height).toBeCloseTo(16.8, 4);
  });

  test("the Pomodoro timer migration leaves other widgets untouched", () => {
    const fixture = twoScenesFixture("Pomodoro timer", { width: 2 });
    migrateWidgetSizesToLayouts(fixture.scenes, [fixture.widget], landscape);
    expect(fixture.other).toMatchObject({ x: 0, y: 0, size: 100, width: 100, height: 100 });
  });

  test("a migrated Pomodoro timer is not migrated again", () => {
    const fixture = twoScenesFixture("Pomodoro timer", { width: 2, layoutMigrated: true });
    migrateWidgetSizesToLayouts(fixture.scenes, [fixture.widget], landscape);
    expect(fixture.first).toMatchObject({ width: 100, height: 100 });
  });

  test("a new Pomodoro timer is not migrated", () => {
    const fixture = twoScenesFixture("Pomodoro timer", { width: 2 });
    const widget = newWidget("Pomodoro timer");
    const sceneWidget = defaultSceneWidget(widget.id, "Pomodoro timer");
    fixture.scenes[0]!.widgets = [sceneWidget];
    migrateWidgetSizesToLayouts(fixture.scenes, [widget], landscape);
    expect(sceneWidget).toMatchObject({ width: 18, height: 8.4 });
  });

  test.each([
    [1920, 1080, 37.037037],
    [1080, 1920, 20.833333],
    [1280, 720, 37.037037],
  ])("an old wheel of luck on a %s by %s canvas gets size %s", (width, height, expected) => {
    const fixture = twoScenesFixture("Wheel of luck", {});
    migrateWidgetSizesToLayouts(fixture.scenes, [fixture.widget], { width, height });
    expect(fixture.first.size).toBeCloseTo(expected, 4);
  });

  test("an old wheel of luck is migrated in every scene", () => {
    const fixture = twoScenesFixture("Wheel of luck", {});
    migrateWidgetSizesToLayouts(fixture.scenes, [fixture.widget], landscape);
    expect(fixture.second.size).toBeCloseTo(37.037037, 4);
  });

  test("the wheel of luck migration leaves other widgets untouched", () => {
    const fixture = twoScenesFixture("Wheel of luck", {});
    migrateWidgetSizesToLayouts(fixture.scenes, [fixture.widget], landscape);
    expect(fixture.other).toMatchObject({ x: 0, y: 0, size: 100, width: 100, height: 100 });
  });

  test("a migrated wheel of luck is not migrated again", () => {
    const fixture = twoScenesFixture("Wheel of luck", { layoutMigrated: true });
    migrateWidgetSizesToLayouts(fixture.scenes, [fixture.widget], landscape);
    expect(fixture.first.size).toBe(20);
  });

  test("a new wheel of luck is not migrated", () => {
    const fixture = twoScenesFixture("Wheel of luck", {});
    const widget = newWidget("Wheel of luck");
    const sceneWidget = defaultSceneWidget(widget.id, "Wheel of luck");
    fixture.scenes[0]!.widgets = [sceneWidget];
    migrateWidgetSizesToLayouts(fixture.scenes, [widget], landscape);
    expect(sceneWidget.size).toBe(37);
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

  test("keeps the HTML of a browser widget", () => {
    const widget = normalizeWidget({
      id: widgetId,
      type: "Browser",
      browser: { source: "HTML", html: "<h1>Hello</h1>" },
    });
    const encoded = encodeWidget(widget).browser as Record<string, unknown>;
    expect([encoded.source, encoded.html]).toEqual(["HTML", "<h1>Hello</h1>"]);
  });

  test("a browser widget from an older Moblin has no HTML", () => {
    const widget = normalizeWidget({
      id: widgetId,
      type: "Browser",
      browser: { source: "URL", url: "https://example.com" },
    });
    expect([widget.browser.source, widget.browser.html]).toEqual(["URL", ""]);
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
    expect(encodeWidget(pngTuber).pngTuber).not.toHaveProperty("screenCaptureCameraId");
    pngTuber.pngTuber.cameraPosition = "Screen capture";
    expect((encodeWidget(pngTuber).pngTuber as Record<string, unknown>).screenCaptureCameraId).toBe(
      screenCaptureSourceId,
    );
    pngTuber.pngTuber.cameraPosition = "Mobcam";
    pngTuber.pngTuber.mobcamCameraId = "mobcam";
    const mobcam = encodeWidget(pngTuber).pngTuber as Record<string, unknown>;
    expect(mobcam.mobcamCameraId).toBe("mobcam");
    expect(mobcam.screenCaptureCameraId).toBeUndefined();
  });

  test("sends a video source widget without the shape and crop Moblin moved to its effects", () => {
    const encoded = encodeWidget(defaultWidget(widgetId, "Video source")).videoSource as object;
    expect(Object.keys(encoded).sort()).toEqual([
      "cameraPosition",
      "faceEffectsEnabled",
      "mirror",
      "rotation",
      "trackFaceEnabled",
      "trackFaceZoom",
    ]);
  });

  test("sends only the field a wheel of luck option's function uses", () => {
    const widget = defaultWidget(widgetId, "Wheel of luck");
    widget.wheelOfLuck.options = [
      { ...defaultWheelOption("O1", "Nothing"), sceneId: "S1" },
      { ...defaultWheelOption("O2", "Scene"), function: "Scene", sceneId: "S1", soundId: "A1" },
      { ...defaultWheelOption("O3", "Nod"), function: "Gimbal animate" },
      { ...defaultWheelOption("O4", "Sound"), function: "Play sound" },
    ];
    expect(encodeWidget(widget).wheelOfLuck).toEqual({
      ...widget.wheelOfLuck,
      options: [
        { id: "O1", text: "Nothing", weight: 1, function: "Unused" },
        { id: "O2", text: "Scene", weight: 1, function: "Scene", sceneId: "S1" },
        {
          id: "O3",
          text: "Nod",
          weight: 1,
          function: "Gimbal animate",
          gimbalMotion: { kapow: {} },
        },
        { id: "O4", text: "Sound", weight: 1, function: "Play sound", soundId: null },
      ],
    });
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

describe("fixNewAlerts", () => {
  const gallery = {
    bundledImages: [{ id: "11111111-1111-4111-8111-111111111111", name: "Pixels" }],
    customImages: [{ id: "22222222-2222-4222-8222-222222222222", name: "Mine" }],
    bundledSounds: [{ id: "33333333-3333-4333-8333-333333333333", name: "Notification" }],
    customSounds: [],
  };

  test("a new widget's alerts get Moblin's first image and sound", () => {
    const widget = defaultWidget(widgetId, "Alerts");
    widget.alerts.twitch.raids.imageId = "22222222-2222-4222-8222-222222222222";
    widget.alerts.twitch.raids.soundId = null;
    expect(fixNewAlerts(widget, undefined, gallery)).toBe(true);
    expect([
      widget.alerts.twitch.follows.imageId,
      widget.alerts.twitch.follows.soundId,
      widget.alerts.twitch.cheerBits[0].alert.imageId,
      widget.alerts.twitch.raids.imageId,
      widget.alerts.twitch.raids.soundId,
    ]).toEqual([
      "11111111-1111-4111-8111-111111111111",
      "33333333-3333-4333-8333-333333333333",
      "11111111-1111-4111-8111-111111111111",
      "22222222-2222-4222-8222-222222222222",
      null,
    ]);
    expect(fixNewAlerts(widget, undefined, gallery)).toBe(false);
  });

  test("only the alerts Moblin does not have are fixed", () => {
    const old = defaultWidget(widgetId, "Alerts");
    const widget = defaultWidget(widgetId, "Alerts");
    const follows = widget.alerts.twitch.follows.imageId;
    widget.alerts.twitch.cheerBits.push({
      ...widget.alerts.twitch.cheerBits[0],
      alert: { ...widget.alerts.twitch.follows, id: "44444444-4444-4444-8444-444444444444" },
    });
    expect(fixNewAlerts(widget, old, gallery)).toBe(true);
    expect([
      widget.alerts.twitch.follows.imageId === follows,
      widget.alerts.twitch.cheerBits[1].alert.imageId,
    ]).toEqual([true, "11111111-1111-4111-8111-111111111111"]);
  });

  test("other widgets are left alone", () => {
    expect(fixNewAlerts(defaultWidget(widgetId, "Text"), undefined, gallery)).toBe(false);
  });
});
