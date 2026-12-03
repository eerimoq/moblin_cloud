import {
  sameId,
  type SettingsScene,
  type SettingsSceneWidget,
  type SettingsWidget,
} from "./moblinSettings";

export type ResolvedSceneWidget = {
  scene: SettingsScene;
  sceneWidget: SettingsSceneWidget;
  widget: SettingsWidget;
  parentSceneWidget: SettingsSceneWidget | undefined;
  parentsEnabled: boolean;
  front: boolean;
};

export type ResolvedScene = { widgets: ResolvedSceneWidget[] };

export const resolvedEnabled = (resolved: ResolvedSceneWidget) =>
  resolved.parentsEnabled && resolved.widget.enabled;

export const resolvedDrawn = (resolved: ResolvedSceneWidget) =>
  resolved.front && resolvedEnabled(resolved);

export const drawnWidgets = (resolved: ResolvedScene) => resolved.widgets.filter(resolvedDrawn);

export const showsScene = (resolved: ResolvedScene, scene: SettingsScene) =>
  resolved.widgets.some(
    (widget) => resolvedEnabled(widget) && isSceneWidgetShowing(widget.widget, scene),
  );

export const uniqueSceneWidgets = (resolved: ResolvedScene) => {
  const rank = (widget: ResolvedSceneWidget) => (widget.front ? 2 : widget.parentsEnabled ? 1 : 0);
  const bestIndexes = new Map<string, number>();
  resolved.widgets.forEach((widget, index) => {
    const bestIndex = bestIndexes.get(widget.sceneWidget.id);
    if (bestIndex !== undefined && rank(resolved.widgets[bestIndex]!) >= rank(widget)) {
      return;
    }
    bestIndexes.set(widget.sceneWidget.id, index);
  });
  return resolved.widgets.filter(
    (widget, index) => bestIndexes.get(widget.sceneWidget.id) === index,
  );
};

const markFrontWidgets = (widgets: ResolvedSceneWidget[]) => {
  const frontIndexes = new Map<string, number>();
  widgets.forEach((widget, index) => {
    const key = widget.widget.id.toUpperCase();
    const frontIndex = frontIndexes.get(key);
    if (frontIndex !== undefined && widgets[frontIndex]!.parentsEnabled && !widget.parentsEnabled) {
      return;
    }
    frontIndexes.set(key, index);
  });
  widgets.forEach((widget, index) => {
    widget.front = frontIndexes.get(widget.widget.id.toUpperCase()) === index;
  });
};

export const isSceneWidgetShowing = (widget: SettingsWidget, scene: SettingsScene) =>
  widget.type === "Scene" && sameId(widget.scene.sceneId, scene.id);

export class SceneResolver {
  constructor(
    private readonly scenes: SettingsScene[],
    private readonly widgets: SettingsWidget[],
  ) {}

  findScene(id: string | null | undefined) {
    return this.scenes.find((scene) => sameId(scene.id, id));
  }

  findWidget(id: string | null | undefined) {
    return this.widgets.find((widget) => sameId(widget.id, id));
  }

  resolve(scene: SettingsScene, includeDisabledSceneWidgets = false): ResolvedScene {
    const widgets: ResolvedSceneWidget[] = [];
    const visited = new Set([`${scene.id.toUpperCase()} true`]);
    const visit = (
      current: SettingsScene,
      sceneWidgets: SettingsSceneWidget[],
      parentSceneWidget: SettingsSceneWidget | undefined,
      parentsEnabled: boolean,
    ) => {
      for (const sceneWidget of sceneWidgets.slice().reverse()) {
        const widget = this.findWidget(sceneWidget.widgetId);
        if (!widget) {
          continue;
        }
        const enabled = parentsEnabled && widget.enabled;
        if (widget.type === "Scene" && (widget.enabled || includeDisabledSceneWidgets)) {
          const nested = this.findScene(widget.scene.sceneId);
          const key = nested && `${nested.id.toUpperCase()} ${enabled}`;
          if (nested && key && !visited.has(key)) {
            visited.add(key);
            visit(nested, nested.widgets, sceneWidget, enabled);
          }
        }
        widgets.push({
          scene: current,
          sceneWidget,
          widget,
          parentSceneWidget,
          parentsEnabled,
          front: false,
        });
      }
    };
    visit(scene, scene.widgets, undefined, true);
    widgets.reverse();
    markFrontWidgets(widgets);
    return { widgets };
  }

  addableWidgets(scene: SettingsScene) {
    return this.widgets.filter(
      (widget) =>
        !scene.widgets.some((sceneWidget) => sameId(sceneWidget.widgetId, widget.id)) &&
        !isSceneWidgetShowing(widget, scene),
    );
  }
}
