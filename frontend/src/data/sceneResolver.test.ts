import { describe, expect, test } from "vitest";
import {
  defaultScene,
  defaultWidget,
  newUuid,
  type SettingsScene,
  type SettingsWidget,
} from "./moblinSettings";
import {
  drawnWidgets,
  resolvedEnabled,
  SceneResolver,
  showsScene,
  uniqueSceneWidgets,
  type ResolvedSceneWidget,
} from "./sceneResolver";

const makeWidget = (name: string, enabled = true): SettingsWidget => ({
  ...defaultWidget(newUuid(), "Text"),
  name,
  enabled,
});

const makeSceneWidget = (name: string, scene: SettingsScene, enabled = true): SettingsWidget => {
  const widget = { ...defaultWidget(newUuid(), "Scene"), name, enabled };
  widget.scene.sceneId = scene.id;
  return widget;
};

const sceneWidgetOf = (widget: SettingsWidget) => ({
  id: newUuid(),
  widgetId: widget.id,
  x: 0,
  y: 0,
  size: 100,
  width: 100,
  height: 100,
  alignment: "TopLeft" as const,
  cropX: 0,
  cropY: 0,
  cropWidth: 1,
  cropHeight: 1,
  centerOffsetMigrated: true,
  widthAndHeightMigrated: true,
});

const makeScene = (name: string, widgets: SettingsWidget[]): SettingsScene => ({
  ...defaultScene(newUuid()),
  name,
  widgets: widgets.map(sceneWidgetOf),
});

const makePriorityFixture = (sceneNames: [string, string[]][]) => {
  const scenes = sceneNames.map(([name]) => ({ ...defaultScene(newUuid()), name }));
  const widgets = new Map<string, SettingsWidget>();
  const widget = (name: string) => {
    let found = widgets.get(name);
    if (!found) {
      const shown = scenes.find((scene) => name === `Show ${scene.name}`);
      const hidden = scenes.find((scene) => name === `Hide ${scene.name}`);
      found = shown
        ? makeSceneWidget(name, shown)
        : hidden
          ? makeSceneWidget(name, hidden, false)
          : makeWidget(name);
      widgets.set(name, found);
    }
    return found;
  };
  scenes.forEach((scene, index) => {
    scene.widgets = sceneNames[index]![1].map((name) => sceneWidgetOf(widget(name)));
  });
  return {
    resolver: new SceneResolver(scenes, [...widgets.values()]),
    scenes,
    main: scenes[0]!,
  };
};

const describeWidget = (widget: ResolvedSceneWidget) =>
  `${widget.widget.name} in ${widget.scene.name}${resolvedEnabled(widget) ? "" : ", disabled"}`;

const widgetNames = (resolved: { widget: SettingsWidget }[]) =>
  resolved.map((item) => item.widget.name);

describe("SceneResolverSuite", () => {
  test("nestedScene", () => {
    const text = makeWidget("Text");
    const image = makeWidget("Image");
    const nested = makeScene("Nested", [image]);
    const sceneWidget = makeSceneWidget("Scene", nested);
    const main = makeScene("Main", [text, sceneWidget]);
    const resolver = new SceneResolver([main, nested], [text, image, sceneWidget]);
    const resolved = resolver.resolve(main);
    expect(widgetNames(resolved.widgets)).toEqual(["Text", "Scene", "Image"]);
    expect(resolved.widgets.map((widget) => widget.scene.name)).toEqual(["Main", "Main", "Nested"]);
  });

  test("disabledSceneWidget", () => {
    const image = makeWidget("Image");
    const nested = makeScene("Nested", [image]);
    const sceneWidget = makeSceneWidget("Scene", nested, false);
    const main = makeScene("Main", [sceneWidget]);
    const resolver = new SceneResolver([main, nested], [image, sceneWidget]);
    expect(widgetNames(resolver.resolve(main).widgets)).toEqual(["Scene"]);
    expect(drawnWidgets(resolver.resolve(main))).toEqual([]);
    const resolved = resolver.resolve(main, true);
    expect(widgetNames(resolved.widgets)).toEqual(["Scene", "Image"]);
    expect(resolved.widgets.map(resolvedEnabled)).toEqual([false, false]);
    expect(drawnWidgets(resolved)).toEqual([]);
  });

  test("disabledNestedSceneWidgetDisablesItsContent", () => {
    const image = makeWidget("Image");
    const innerScene = makeScene("Inner", [image]);
    const innerWidget = makeSceneWidget("Inner scene", innerScene, false);
    const outerScene = makeScene("Outer", [innerWidget]);
    const outerWidget = makeSceneWidget("Outer scene", outerScene);
    const main = makeScene("Main", [outerWidget]);
    const resolver = new SceneResolver(
      [main, outerScene, innerScene],
      [image, innerWidget, outerWidget],
    );
    const resolved = resolver.resolve(main, true);
    expect(widgetNames(resolved.widgets)).toEqual(["Outer scene", "Inner scene", "Image"]);
    expect(resolved.widgets.map(resolvedEnabled)).toEqual([true, false, false]);
    expect(widgetNames(drawnWidgets(resolved))).toEqual(["Outer scene"]);
  });

  test("duplicatedWidgetIsDrawnOnce", () => {
    const text = makeWidget("Text");
    const nested = makeScene("Nested", [text]);
    const sceneWidget = makeSceneWidget("Scene", nested);
    const main = makeScene("Main", [text, sceneWidget]);
    const resolver = new SceneResolver([main, nested], [text, sceneWidget]);
    const resolved = resolver.resolve(main);
    expect(resolved.widgets.map((widget) => widget.front)).toEqual([false, true, true]);
    expect(
      resolved.widgets.filter((widget) => widget.front).map((widget) => widget.scene.name),
    ).toEqual(["Main", "Nested"]);
  });

  test("cyclicScenes", () => {
    const first = makeScene("First", []);
    const second = makeScene("Second", []);
    const firstWidget = makeSceneWidget("First", first);
    const secondWidget = makeSceneWidget("Second", second);
    first.widgets = [sceneWidgetOf(secondWidget)];
    second.widgets = [sceneWidgetOf(firstWidget)];
    const resolver = new SceneResolver([first, second], [firstWidget, secondWidget]);
    expect(widgetNames(resolver.resolve(first).widgets)).toEqual(["Second", "First"]);
  });

  test("addableWidgets", () => {
    const text = makeWidget("Text");
    const image = makeWidget("Image");
    const nested = makeScene("Nested", [image]);
    const sceneWidget = makeSceneWidget("Scene", nested);
    const main = makeScene("Main", [text, sceneWidget]);
    const other = makeScene("Other", []);
    const resolver = new SceneResolver([main, nested, other], [text, image, sceneWidget]);
    expect(resolver.addableWidgets(main).map((widget) => widget.name)).toEqual(["Image"]);
    expect(resolver.addableWidgets(nested).map((widget) => widget.name)).toEqual(["Text"]);
    expect(resolver.addableWidgets(other).map((widget) => widget.name)).toEqual([
      "Text",
      "Image",
      "Scene",
    ]);
  });

  test.each<[string, [string, string[]][], string[]]>([
    [
      "widget behind scene widget",
      [
        ["Main", ["Text", "Show Nested"]],
        ["Nested", ["Text"]],
      ],
      ["Show Nested in Main", "Text in Nested"],
    ],
    [
      "widget in front of scene widget",
      [
        ["Main", ["Show Nested", "Text"]],
        ["Nested", ["Text"]],
      ],
      ["Show Nested in Main", "Text in Main"],
    ],
    [
      "deeper nested scene behind",
      [
        ["Main", ["Show First", "Show Second"]],
        ["First", ["Show Inner"]],
        ["Inner", ["Text"]],
        ["Second", ["Text"]],
      ],
      ["Show First in Main", "Show Inner in First", "Show Second in Main", "Text in Second"],
    ],
    [
      "deeper nested scene in front",
      [
        ["Main", ["Show Second", "Show First"]],
        ["First", ["Show Inner"]],
        ["Inner", ["Text"]],
        ["Second", ["Text"]],
      ],
      ["Show Second in Main", "Show First in Main", "Show Inner in First", "Text in Inner"],
    ],
    [
      "disabled copy in front of enabled copy",
      [
        ["Main", ["Show First", "Hide Second"]],
        ["First", ["Text"]],
        ["Second", ["Text"]],
      ],
      ["Show First in Main", "Text in First", "Hide Second in Main, disabled"],
    ],
    [
      "scene shown in front and nested behind",
      [
        ["Main", ["Show First", "Show Second"]],
        ["First", ["Show Second", "Text"]],
        ["Second", ["Text"]],
      ],
      ["Show First in Main", "Show Second in Main", "Text in Second"],
    ],
    [
      "scene shown behind and nested in front",
      [
        ["Main", ["Show Second", "Show First"]],
        ["First", ["Show Second", "Text"]],
        ["Second", ["Text"]],
      ],
      ["Show First in Main", "Show Second in First", "Text in First"],
    ],
    [
      "only disabled copies",
      [
        ["Main", ["Hide First", "Hide Second"]],
        ["First", ["Text"]],
        ["Second", ["Text"]],
      ],
      ["Hide First in Main, disabled", "Hide Second in Main, disabled", "Text in Second, disabled"],
    ],
    [
      "scene shown by enabled and then disabled scene widget",
      [
        ["Main", ["Show Nested", "Hide Nested"]],
        ["Nested", ["Text"]],
      ],
      ["Show Nested in Main", "Text in Nested", "Hide Nested in Main, disabled"],
    ],
    [
      "scene shown by disabled and then enabled scene widget",
      [
        ["Main", ["Hide Nested", "Show Nested"]],
        ["Nested", ["Text"]],
      ],
      ["Hide Nested in Main, disabled", "Show Nested in Main", "Text in Nested"],
    ],
  ])("frontWidgetPriority: %s", (_, scenes, frontWidgets) => {
    const fixture = makePriorityFixture(scenes);
    expect(
      fixture.resolver
        .resolve(fixture.main, true)
        .widgets.filter((widget) => widget.front)
        .map(describeWidget),
    ).toEqual(frontWidgets);
  });

  test.each<[string, [string, string[]][], string[]]>([
    [
      "copies in main and nested scene",
      [
        ["Main", ["Text", "Show Nested"]],
        ["Nested", ["Text"]],
      ],
      ["Text in Main, hidden", "Show Nested in Main", "Text in Nested"],
    ],
    [
      "scene shown by disabled and enabled scene widget",
      [
        ["Main", ["Hide Nested", "Show Nested"]],
        ["Nested", ["Text"]],
      ],
      ["Hide Nested in Main, disabled", "Show Nested in Main", "Text in Nested"],
    ],
    [
      "hidden copy in scene shown by disabled and enabled scene widget",
      [
        ["Main", ["Hide Nested", "Show Nested", "Text"]],
        ["Nested", ["Text"]],
      ],
      [
        "Hide Nested in Main, disabled",
        "Show Nested in Main",
        "Text in Nested, hidden",
        "Text in Main",
      ],
    ],
  ])("uniqueSceneWidgets: %s", (_, scenes, widgets) => {
    const fixture = makePriorityFixture(scenes);
    expect(
      uniqueSceneWidgets(fixture.resolver.resolve(fixture.main, true)).map(
        (widget) => `${describeWidget(widget)}${widget.front ? "" : ", hidden"}`,
      ),
    ).toEqual(widgets);
  });

  test.each<[string, [string, string[]][], string[]]>([
    [
      "scene shown in front and nested behind",
      [
        ["Main", ["Show First", "Show Second"]],
        ["First", ["Show Second", "Text"]],
        ["Second", ["Text"]],
      ],
      [
        "Show First in Main",
        "Show Second in First under Show First in Main",
        "Text in First under Show First in Main",
        "Show Second in Main",
        "Text in Second under Show Second in Main",
      ],
    ],
    [
      "scene shown behind and nested in front",
      [
        ["Main", ["Show Second", "Show First"]],
        ["First", ["Show Second", "Text"]],
        ["Second", ["Text"]],
      ],
      [
        "Show Second in Main",
        "Show First in Main",
        "Show Second in First under Show First in Main",
        "Text in Second under Show Second in First",
        "Text in First under Show First in Main",
      ],
    ],
  ])("parentSceneWidgets: %s", (_, scenes, widgets) => {
    const fixture = makePriorityFixture(scenes);
    const resolved = fixture.resolver.resolve(fixture.main);
    expect(
      resolved.widgets.map((widget) => {
        const parent = resolved.widgets.find(
          (candidate) => candidate.sceneWidget === widget.parentSceneWidget,
        );
        return (
          `${widget.widget.name} in ${widget.scene.name}` +
          (parent ? ` under ${parent.widget.name} in ${parent.scene.name}` : "")
        );
      }),
    ).toEqual(widgets);
  });

  test.each<[string, [string, string[]][], string[]]>([
    [
      "no scene widgets",
      [
        ["Main", ["Text"]],
        ["Other", ["Text"]],
      ],
      [],
    ],
    [
      "nested scene",
      [
        ["Main", ["Show Nested"]],
        ["Nested", []],
        ["Other", []],
      ],
      ["Nested"],
    ],
    [
      "deeper nested scene",
      [
        ["Main", ["Show Nested"]],
        ["Nested", ["Show Inner"]],
        ["Inner", []],
      ],
      ["Nested", "Inner"],
    ],
    [
      "scene in disabled scene widget",
      [
        ["Main", ["Hide Nested"]],
        ["Nested", ["Show Inner"]],
        ["Inner", []],
      ],
      [],
    ],
  ])("showsScene: %s", (_, scenes, shownScenes) => {
    const fixture = makePriorityFixture(scenes);
    const resolved = fixture.resolver.resolve(fixture.main);
    expect(
      fixture.scenes.filter((scene) => showsScene(resolved, scene)).map((scene) => scene.name),
    ).toEqual(shownScenes);
  });

  test("sceneWidgetShowingSceneIsNotAddable", () => {
    const text = makeWidget("Text");
    const scene = makeScene("Scene", []);
    const sceneWidget = makeSceneWidget("Scene widget", scene);
    const resolver = new SceneResolver([scene], [text, sceneWidget]);
    expect(resolver.addableWidgets(scene).map((widget) => widget.name)).toEqual(["Text"]);
  });

  test("addableWidgetsWithOldDuplicates", () => {
    const text = makeWidget("Text");
    const image = makeWidget("Image");
    const main = makeScene("Main", [text, text]);
    const resolver = new SceneResolver([main], [text, image]);
    expect(resolver.addableWidgets(main).map((widget) => widget.name)).toEqual(["Image"]);
  });

  test("sceneWidgetWithoutScene", () => {
    const sceneWidget = { ...defaultWidget(newUuid(), "Scene"), name: "Scene" };
    const main = makeScene("Main", [sceneWidget]);
    const resolved = new SceneResolver([main], [sceneWidget]).resolve(main);
    expect(widgetNames(resolved.widgets)).toEqual(["Scene"]);
  });
});
