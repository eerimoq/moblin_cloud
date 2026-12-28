import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { flush } from "solid-js";
import { createEditor } from "./store";
import type { Control } from "../../data/account";

const mainId = "1A2B3C4D-5E6F-4A7B-8C9D-0E1F2A3B4C5D";
const brbId = "2B3C4D5E-6F7A-4B8C-9D0E-1F2A3B4C5D6E";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("a read-only editor shows the scenes but changes and sends nothing", async () => {
  const sent: Control[] = [];
  const answers: Record<string, unknown> = {
    getScenes: {
      scenes: [
        { id: mainId, name: "Main", widgets: [] },
        { id: brbId, name: "BRB", widgets: [] },
      ],
    },
    getWidgets: { widgets: [] },
    getVideoSources: { videoSources: [] },
    getAlertsMediaGallery: { gallery: {} },
    getEditorOptions: {
      options: { scoreboardPlayers: [], canvasSize: { width: 1920, height: 1080 } },
    },
  };
  const request = async <T>(control: Control): Promise<T> => {
    sent.push(control);
    return answers[Object.keys(control)[0]] as T;
  };
  const control = async (control: Control) => {
    sent.push(control);
  };
  const editor = createEditor(
    request,
    control,
    () => mainId,
    () => false,
    () => true,
  );
  await vi.runAllTimersAsync();
  expect(editor.state.scenes.map((scene) => scene.name)).toEqual(["Main", "BRB"]);
  editor.editScene(mainId, (draft) => {
    draft.name = "Renamed";
  });
  editor.removeScene(brbId);
  editor.selectScene(brbId);
  await editor.flush();
  await vi.runAllTimersAsync();
  expect(editor.state.scenes.map((scene) => scene.name)).toEqual(["Main", "BRB"]);
  expect(editor.state.sceneId).toBe(brbId);
  expect(sent.map((control) => Object.keys(control)[0])).toEqual([
    "getScenes",
    "getWidgets",
    "getVideoSources",
    "getAlertsMediaGallery",
    "getEditorOptions",
  ]);
  editor.dispose();
});

test("an enabled scene is switched to once the device has it enabled", async () => {
  const sent: Control[] = [];
  const answers: Record<string, unknown> = {
    getScenes: {
      scenes: [
        { id: mainId, name: "Main", widgets: [] },
        { id: brbId, name: "BRB", enabled: false, widgets: [] },
      ],
    },
    getWidgets: { widgets: [] },
    getVideoSources: { videoSources: [] },
    getAlertsMediaGallery: { gallery: {} },
    getEditorOptions: {
      options: { scoreboardPlayers: [], canvasSize: { width: 1920, height: 1080 } },
    },
  };
  const request = async <T>(control: Control): Promise<T> => {
    sent.push(control);
    return (answers[Object.keys(control)[0]!] ?? {}) as T;
  };
  const control = async (control: Control) => {
    sent.push(control);
  };
  const editor = createEditor(
    request,
    control,
    () => mainId,
    () => false,
    () => false,
  );
  await vi.runAllTimersAsync();
  sent.length = 0;
  editor.editScene(brbId, (draft) => {
    draft.enabled = true;
  });
  editor.selectScene(brbId);
  flush();
  expect(editor.state.sceneId).toBe(brbId);
  await editor.flush();
  await vi.runAllTimersAsync();
  expect(sent.map((control) => Object.keys(control)[0])).toEqual(["updateScene", "setScene"]);
  expect(editor.state.sceneId).toBeNull();
  editor.dispose();
});

test("a layout change is undone, an unchanged one is not kept and another scene forgets them", async () => {
  const widgetId = "3C4D5E6F-7A8B-4C9D-8E1F-2A3B4C5D6E7F";
  const sceneWidgetId = "4D5E6F7A-8B9C-4D0E-9F2A-3B4C5D6E7F8A";
  const answers: Record<string, unknown> = {
    getScenes: {
      scenes: [
        {
          id: mainId,
          name: "Main",
          widgets: [{ id: sceneWidgetId, widgetId, x: 10, y: 20, size: 30 }],
        },
        { id: brbId, name: "BRB", widgets: [] },
      ],
    },
    getWidgets: { widgets: [{ id: widgetId, name: "Image", type: "Image" }] },
    getVideoSources: { videoSources: [] },
    getAlertsMediaGallery: { gallery: {} },
    getEditorOptions: {
      options: { scoreboardPlayers: [], canvasSize: { width: 1920, height: 1080 } },
    },
  };
  const request = async <T>(control: Control): Promise<T> =>
    (answers[Object.keys(control)[0]!] ?? {}) as T;
  const editor = createEditor(
    request,
    async () => {},
    () => mainId,
    () => false,
    () => false,
  );
  await vi.runAllTimersAsync();
  const layout = () => {
    const sceneWidget = editor.state.scenes[0]!.widgets[0]!;
    return [sceneWidget.x, sceneWidget.y, sceneWidget.size];
  };
  const move = (x: number) => {
    editor.layoutChangeStarted(mainId, sceneWidgetId);
    editor.editScene(mainId, (draft) => {
      draft.widgets[0]!.x = x;
    });
    editor.layoutChangeEnded();
  };
  move(40);
  move(40);
  move(50);
  flush();
  expect(layout()).toEqual([50, 20, 30]);
  expect(editor.state.undos.length).toBe(2);
  editor.undo();
  flush();
  expect(layout()).toEqual([40, 20, 30]);
  editor.undo();
  editor.undo();
  flush();
  expect(layout()).toEqual([10, 20, 30]);
  expect(editor.state.undos).toEqual([]);
  move(60);
  editor.selectScene(mainId);
  flush();
  expect(editor.state.undos.length).toBe(1);
  editor.selectScene(brbId);
  flush();
  expect(editor.state.undos).toEqual([]);
  editor.dispose();
});

test("a scene is disabled after another is enabled, and not switched to with switch to scene off", async () => {
  const sent: Control[] = [];
  const answers: Record<string, unknown> = {
    getScenes: {
      scenes: [
        { id: mainId, name: "Main", widgets: [] },
        { id: brbId, name: "BRB", enabled: false, widgets: [] },
      ],
    },
    getWidgets: { widgets: [] },
    getVideoSources: { videoSources: [] },
    getAlertsMediaGallery: { gallery: {} },
    getEditorOptions: {
      options: { scoreboardPlayers: [], canvasSize: { width: 1920, height: 1080 } },
    },
  };
  const request = async <T>(control: Control): Promise<T> => {
    sent.push(control);
    return (answers[Object.keys(control)[0]!] ?? {}) as T;
  };
  const control = async (control: Control) => {
    sent.push(control);
  };
  const editor = createEditor(
    request,
    control,
    () => mainId,
    () => false,
    () => false,
  );
  await vi.runAllTimersAsync();
  sent.length = 0;
  expect(editor.sceneLive()).toBe(true);
  editor.setSwitchToScene(false);
  editor.editScene(mainId, (draft) => {
    draft.enabled = false;
  });
  editor.editScene(brbId, (draft) => {
    draft.enabled = true;
  });
  editor.selectScene(brbId);
  flush();
  expect(editor.state.sceneId).toBe(brbId);
  expect(editor.sceneLive()).toBe(false);
  await editor.flush();
  await vi.runAllTimersAsync();
  expect(
    sent.map(
      (control) => (control as { updateScene: { scene: { name: string } } }).updateScene.scene.name,
    ),
  ).toEqual(["BRB", "Main"]);
  expect(editor.state.sceneId).toBe(brbId);
  editor.setSwitchToScene(true);
  await vi.runAllTimersAsync();
  expect(Object.keys(sent.at(-1)!)).toEqual(["setScene"]);
  expect(editor.state.sceneId).toBeNull();
  editor.dispose();
});
