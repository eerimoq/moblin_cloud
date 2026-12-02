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
  parentsEnabled: boolean;
  first: boolean;
};

export type ResolvedScene = { widgets: ResolvedSceneWidget[]; sceneIds: string[] };

export const resolvedEnabled = (resolved: ResolvedSceneWidget) =>
  resolved.parentsEnabled && resolved.widget.enabled;

export const firstWidgets = (resolved: ResolvedScene) =>
  resolved.widgets.filter((widget) => widget.first);

export type AddableWidget = { widget: SettingsWidget; conflictingScene: SettingsScene | undefined };

export const isSceneWidgetShowing = (widget: SettingsWidget, scene: SettingsScene) =>
  widget.type === "Scene" && sameId(widget.scene.sceneId, scene.id);

type Change =
  | { add: { sceneId: string; widgetId: string } }
  | { setScene: { widgetId: string; sceneId: string } };

const duplicatedWidgetCounts = (resolved: ResolvedScene) => {
  const counts = new Map<string, number>();
  for (const widget of resolved.widgets) {
    if (!widget.first) {
      const key = widget.widget.id.toUpperCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
};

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
    return this.walk(scene, includeDisabledSceneWidgets, undefined);
  }

  addableWidgets(scene: SettingsScene) {
    return this.addableWidgetConflicts(scene)
      .filter((addable) => !addable.conflictingScene)
      .map((addable) => addable.widget);
  }

  addableWidgetConflicts(scene: SettingsScene): AddableWidget[] {
    const before = this.resolveAll();
    return this.widgets
      .filter((widget) => !isSceneWidgetShowing(widget, scene))
      .map((widget) => ({
        widget,
        conflictingScene: this.duplicatingScene(
          { add: { sceneId: scene.id, widgetId: widget.id } },
          before,
        ),
      }))
      .filter(
        (addable) => !addable.conflictingScene || !sameId(addable.conflictingScene.id, scene.id),
      );
  }

  selectableScenes(widget: SettingsWidget) {
    const before = this.resolveAll();
    return this.scenes.filter(
      (scene) =>
        !this.introducesDuplicates(
          { setScene: { widgetId: widget.id, sceneId: scene.id } },
          before,
        ),
    );
  }

  private resolveAll() {
    return this.scenes.map((scene) => this.walk(scene, true, undefined));
  }

  private introducesDuplicates(change: Change, before: ResolvedScene[]) {
    return this.duplicatingScene(change, before) !== undefined;
  }

  private duplicatingScene(change: Change, before: ResolvedScene[]) {
    const candidates = this.scenes.map((scene, index) => ({ scene, resolved: before[index]! }));
    if ("add" in change) {
      const index = candidates.findIndex(({ scene }) => sameId(scene.id, change.add.sceneId));
      if (index >= 0) {
        candidates.unshift(...candidates.splice(index, 1));
      }
    }
    return candidates.find(({ scene, resolved }) => {
      if ("add" in change) {
        if (!resolved.sceneIds.some((id) => sameId(id, change.add.sceneId))) {
          return false;
        }
      } else if (
        !resolved.widgets.some((widget) => sameId(widget.widget.id, change.setScene.widgetId))
      ) {
        return false;
      }
      const beforeCounts = duplicatedWidgetCounts(resolved);
      const afterCounts = duplicatedWidgetCounts(this.walk(scene, true, change));
      return [...afterCounts].some(
        ([widgetId, count]) => count > (beforeCounts.get(widgetId) ?? 0),
      );
    })?.scene;
  }

  private sceneWidgets(scene: SettingsScene, change: Change | undefined): SettingsSceneWidget[] {
    if (change && "add" in change && sameId(change.add.sceneId, scene.id)) {
      return [
        ...scene.widgets,
        {
          id: "added",
          widgetId: change.add.widgetId,
          x: 0,
          y: 0,
          size: 100,
          alignment: "TopLeft",
          cropX: 0,
          cropY: 0,
          cropWidth: 1,
          cropHeight: 1,
          centerOffsetMigrated: true,
        },
      ];
    }
    return scene.widgets;
  }

  private walk(
    scene: SettingsScene,
    includeDisabledSceneWidgets: boolean,
    change: Change | undefined,
  ) {
    const resolved: ResolvedScene = { widgets: [], sceneIds: [scene.id] };
    const widgetIds = new Set<string>();
    const visit = (
      current: SettingsScene,
      sceneWidgets: SettingsSceneWidget[],
      parentsEnabled: boolean,
    ) => {
      for (const sceneWidget of sceneWidgets) {
        const widget = this.findWidget(sceneWidget.widgetId);
        if (!widget) {
          continue;
        }
        const key = widget.id.toUpperCase();
        const first = !widgetIds.has(key);
        widgetIds.add(key);
        resolved.widgets.push({ scene: current, sceneWidget, widget, parentsEnabled, first });
        if (widget.type !== "Scene" || !(widget.enabled || includeDisabledSceneWidgets)) {
          continue;
        }
        let nestedSceneId = widget.scene.sceneId;
        if (change && "setScene" in change && sameId(change.setScene.widgetId, widget.id)) {
          nestedSceneId = change.setScene.sceneId;
        }
        const nested = this.findScene(nestedSceneId);
        if (!nested || resolved.sceneIds.some((id) => sameId(id, nested.id))) {
          continue;
        }
        resolved.sceneIds.push(nested.id);
        visit(nested, this.sceneWidgets(nested, change), parentsEnabled && widget.enabled);
      }
    };
    visit(scene, this.sceneWidgets(scene, change), true);
    return resolved;
  }
}
