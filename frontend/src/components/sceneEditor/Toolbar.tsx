import { createMemo, createSignal, For, Show } from "solid-js";
import Icon, { type IconName } from "../Icon";
import { ask, choose } from "../Modal";
import { sceneWidgetColors } from "./Canvas";
import { widgetIcon } from "./icons";
import { Popover, PopoverList, PopoverRow, PopoverSectionTitle, PopoverToggle } from "./Popover";
import type { Editor } from "./store";
import {
  defaultSceneWidget,
  hasPosition,
  sameId,
  type SettingsScene,
} from "../../data/moblinSettings";
import { SceneResolver } from "../../data/sceneResolver";
import { widgetOutlines, type Size, type WidgetOutline } from "../../data/widgetOutlines";
import { t } from "../../i18n";

export function ToolButton(props: {
  icon: IconName;
  label: string;
  disabled?: boolean;
  red?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={props.label}
      disabled={props.disabled}
      class={[
        "grid size-[44px] shrink-0 place-items-center disabled:opacity-35",
        props.red ? "text-phone-live" : "text-phone-tint",
      ]}
      onClick={() => props.onClick()}
    >
      <Icon name={props.icon} class="size-[22px]" />
    </button>
  );
}

function Divider(props: { vertical: boolean }) {
  return (
    <div
      class={[
        "shrink-0 bg-phone-border",
        props.vertical ? "my-px h-px w-[32px]" : "mx-px h-[32px] w-px",
      ]}
    />
  );
}

function PopoverButton(props: {
  icon: IconName;
  label: string;
  red?: boolean;
  disabled?: boolean;
  vertical: boolean;
  onOpen: (offset: number) => void;
}) {
  let element: HTMLDivElement | undefined;
  return (
    <div ref={(node) => (element = node)} class="shrink-0">
      <ToolButton
        icon={props.icon}
        label={props.label}
        red={props.red}
        disabled={props.disabled}
        onClick={() =>
          props.onOpen(
            props.vertical
              ? (element?.offsetTop ?? 0) - (element?.parentElement?.scrollTop ?? 0)
              : (element?.offsetLeft ?? 0) - (element?.parentElement?.scrollLeft ?? 0),
          )
        }
      />
    </div>
  );
}

export default function Toolbar(props: {
  editor: Editor;
  scene: SettingsScene | undefined;
  selected: WidgetOutline | undefined;
  outlines: WidgetOutline[];
  canvas: Size;
  vertical: boolean;
  width: number;
  height: number;
  onClose: () => void;
  onCreateScene: () => void;
  onCreateWidget: (sceneId: string) => void;
}) {
  type Kind = "scenes" | "add" | "addNested" | "widgets";
  const [open, setOpen] = createSignal<Kind | null>(null);
  const [popoverOffset, setPopoverOffset] = createSignal(0);
  const close = () => setOpen(null);
  const openAt = (kind: Kind) => (offset: number) => {
    setPopoverOffset(
      Math.max(4, Math.min(offset, (props.vertical ? props.height : props.width) - 240)),
    );
    setOpen(kind);
  };
  const resolver = createMemo(
    () => new SceneResolver(props.editor.state.scenes, props.editor.state.widgets),
  );
  const nestedScene = createMemo(() => {
    const widget = props.selected?.widget;
    return widget?.type === "Scene" ? resolver().findScene(widget.scene.sceneId) : undefined;
  });
  const addScene = () => (open() === "addNested" ? nestedScene() : props.scene);
  const addable = createMemo(() => {
    const scene = addScene();
    return scene ? resolver().addableWidgets(scene) : [];
  });
  const selectedScene = () => {
    const id = props.selected?.scene.id;
    return props.editor.state.scenes.find((candidate) => sameId(candidate.id, id));
  };

  const drawOrderTarget = (up: boolean) => {
    const scene = selectedScene();
    const selected = props.selected;
    if (!scene || !selected) {
      return null;
    }
    const index = scene.widgets.findIndex(
      (sceneWidget) => sceneWidget.id === selected.sceneWidget.id,
    );
    if (index < 0) {
      return null;
    }
    const hasOutline = (widgetId: string) => {
      const widget = resolver().findWidget(widgetId);
      return widget !== undefined && (widget.type === "Scene" || hasPosition(widget.type));
    };
    const step = up ? 1 : -1;
    let target = index + step;
    while (
      target >= 0 &&
      target < scene.widgets.length &&
      !hasOutline(scene.widgets[target]!.widgetId)
    ) {
      target += step;
    }
    return target >= 0 && target < scene.widgets.length ? { index, target } : null;
  };
  const moveInDrawOrder = (up: boolean) => {
    const move = drawOrderTarget(up);
    const scene = selectedScene();
    if (!move || !scene) {
      return;
    }
    props.editor.editScene(scene.id, (draft) => {
      const [sceneWidget] = draft.widgets.splice(move.index, 1);
      draft.widgets.splice(move.target, 0, sceneWidget!);
    });
  };

  const removeWidget = async () => {
    const selected = props.selected;
    const scene = selectedScene();
    if (!selected || !scene) {
      return;
    }
    const picked = await choose(selected.widget.name, [
      t("Remove widget from scene"),
      t("Delete widget"),
    ]);
    if (picked === 0) {
      props.editor.editScene(scene.id, (draft) => {
        draft.widgets = draft.widgets.filter(
          (candidate) => candidate.id !== selected.sceneWidget.id,
        );
      });
      props.editor.set((state) => {
        state.selection = null;
      });
    } else if (picked === 1) {
      props.editor.set((state) => {
        state.selection = null;
      });
      props.editor.removeWidget(selected.widget.id);
    }
  };

  const deleteScene = async () => {
    const scene = props.scene;
    if (!scene) {
      return;
    }
    if (await ask(t("Delete scene {name}?", { name: scene.name }), t("Delete"))) {
      props.editor.set((state) => {
        state.selection = null;
      });
      props.editor.removeScene(scene.id);
    }
  };

  const lastEnabledScene = () =>
    props.scene?.enabled === true &&
    props.editor.state.scenes.filter((scene) => scene.enabled).length === 1;

  const deleteWidget = async (widgetId: string, name: string) => {
    if ((await choose(name, [t("Delete widget")])) === 0) {
      props.editor.removeWidget(widgetId);
    }
  };

  const toggleSceneEnabled = () => {
    const scene = props.scene;
    if (!scene) {
      return;
    }
    props.editor.editScene(scene.id, (draft) => {
      draft.enabled = !draft.enabled;
    });
    props.editor.selectScene(scene.id);
  };

  const pickScene = (scene: SettingsScene) => {
    const widgetId = props.selected?.widget.id;
    const selection =
      widgetOutlines(scene, resolver(), props.canvas).find(
        (outline) => sameId(outline.widget.id, widgetId) && outline.front,
      )?.id ?? null;
    props.editor.set((state) => {
      state.selection = selection;
    });
    props.editor.selectScene(scene.id);
    close();
  };

  const addWidget = (widgetId: string) => {
    const scene = addScene();
    const widget = props.editor.state.widgets.find((candidate) => sameId(candidate.id, widgetId));
    if (!scene || !widget) {
      return;
    }
    const sceneWidget = defaultSceneWidget(widget.id, widget.type, widget.scoreboard.type);
    props.editor.editScene(scene.id, (draft) => {
      draft.widgets.push(sceneWidget);
    });
    props.editor.set((state) => {
      state.selection = sceneWidget.id;
    });
    close();
  };

  type WidgetSection = {
    title: string | undefined;
    color: string | undefined;
    outlines: WidgetOutline[];
  };
  const widgetSections = createMemo(() => {
    const outlines = props.outlines;
    const colors = sceneWidgetColors(
      outlines,
      props.editor.state.scenes,
      props.editor.state.widgets,
    );
    const parentIds: (string | undefined)[] = [undefined];
    const outlinesByParentId = new Map<string | undefined, WidgetOutline[]>();
    for (const outline of outlines) {
      const parentId = outline.parentSceneWidgetId;
      if (!outlinesByParentId.has(parentId) && parentId !== undefined) {
        parentIds.push(parentId);
      }
      outlinesByParentId.set(parentId, [...(outlinesByParentId.get(parentId) ?? []), outline]);
    }
    return parentIds.flatMap((parentId): WidgetSection[] => {
      const parentOutlines = outlinesByParentId.get(parentId);
      if (!parentOutlines) {
        return [];
      }
      if (parentId === undefined) {
        return [{ title: undefined, color: undefined, outlines: parentOutlines }];
      }
      const parent = outlines.find((outline) => outline.sceneWidget.id === parentId);
      return [
        {
          title: parent?.widget.name ?? parentOutlines[0]!.scene.name,
          color: colors.get(parentId),
          outlines: parentOutlines,
        },
      ];
    });
  });

  const toggleSettings = () =>
    props.editor.set((state) => {
      state.showingSettings = !state.showingSettings;
    });
  const side = () => (props.vertical ? "left" : "above");
  const popoverMaxHeight = () =>
    Math.min(360, props.vertical ? props.height - popoverOffset() - 4 : props.height - 52);

  return (
    <div
      class={[
        "relative flex shrink-0 items-center",
        props.vertical ? "h-full w-[52px] flex-col pt-[8px]" : "h-[52px] w-full px-[8px]",
      ]}
    >
      <Show when={props.vertical}>
        <ToolButton icon="close" label={t("Close")} onClick={() => props.onClose()} />
      </Show>
      <div
        class={[
          "flex min-h-0 min-w-0 flex-1 items-center gap-[2px] [scrollbar-width:none]",
          props.vertical ? "flex-col overflow-y-auto" : "overflow-x-auto",
        ]}
      >
        <PopoverButton
          icon="photo-on-rectangle"
          label={t("Scenes")}
          vertical={props.vertical}
          onOpen={openAt("scenes")}
        />
        <Show when={!props.editor.readOnly()}>
          <ToolButton
            icon="undo"
            label={t("Undo")}
            disabled={props.editor.state.undos.length === 0}
            onClick={() => props.editor.undo()}
          />
        </Show>
        <Show when={props.scene}>
          {(scene) => (
            <Show
              when={props.selected}
              fallback={
                <>
                  <Show when={!props.editor.readOnly()}>
                    <ToolButton
                      icon={scene().enabled ? "eye" : "eye-off"}
                      label={scene().enabled ? t("Disable scene") : t("Enable scene")}
                      disabled={lastEnabledScene()}
                      onClick={toggleSceneEnabled}
                    />
                    <PopoverButton
                      icon="plus"
                      label={t("Add widget")}
                      vertical={props.vertical}
                      onOpen={openAt("add")}
                    />
                  </Show>
                  <PopoverButton
                    icon="list"
                    label={t("Select widget")}
                    disabled={props.outlines.length === 0}
                    vertical={props.vertical}
                    onOpen={openAt("widgets")}
                  />
                  <ToolButton icon="sliders" label={t("Scene settings")} onClick={toggleSettings} />
                  <Show when={!props.editor.readOnly()}>
                    <ToolButton
                      icon="trash"
                      label={t("Delete scene")}
                      red
                      disabled={lastEnabledScene()}
                      onClick={() => void deleteScene()}
                    />
                  </Show>
                </>
              }
            >
              {(selected) => (
                <Show
                  when={!props.editor.readOnly()}
                  fallback={
                    <>
                      <Divider vertical={props.vertical} />
                      <ToolButton
                        icon="sliders"
                        label={t("Widget settings")}
                        onClick={toggleSettings}
                      />
                    </>
                  }
                >
                  <Divider vertical={props.vertical} />
                  <ToolButton
                    icon={selected().widget.enabled ? "eye" : "eye-off"}
                    label={selected().widget.enabled ? t("Disable widget") : t("Enable widget")}
                    onClick={() =>
                      props.editor.editWidget(selected().widget.id, (draft) => {
                        draft.enabled = !draft.enabled;
                      })
                    }
                  />
                  <ToolButton
                    icon="layers-up"
                    label={t("Move up")}
                    disabled={drawOrderTarget(true) === null}
                    onClick={() => moveInDrawOrder(true)}
                  />
                  <ToolButton
                    icon="layers-down"
                    label={t("Move down")}
                    disabled={drawOrderTarget(false) === null}
                    onClick={() => moveInDrawOrder(false)}
                  />
                  <Show when={nestedScene()}>
                    {(nested) => (
                      <PopoverButton
                        icon="plus"
                        label={t("Add widget to {name}", { name: nested().name })}
                        vertical={props.vertical}
                        onOpen={openAt("addNested")}
                      />
                    )}
                  </Show>
                  <ToolButton
                    icon="sliders"
                    label={t("Widget settings")}
                    onClick={toggleSettings}
                  />
                  <ToolButton
                    icon="trash"
                    label={t("Remove widget")}
                    red
                    onClick={() => void removeWidget()}
                  />
                  <span class="hidden">{scene().id}</span>
                </Show>
              )}
            </Show>
          )}
        </Show>
      </div>
      <Show when={!props.vertical}>
        <ToolButton icon="close" label={t("Close")} onClick={() => props.onClose()} />
      </Show>
      <div
        class={["absolute", props.vertical ? "right-[48px]" : "bottom-[48px]"]}
        style={props.vertical ? { top: `${popoverOffset()}px` } : { left: `${popoverOffset()}px` }}
      >
        <Popover open={open() === "scenes"} side={side()} onClose={close}>
          <PopoverList
            maxHeight={popoverMaxHeight()}
            title={t("Scene")}
            header={
              <Show when={!props.editor.readOnly()}>
                <PopoverToggle
                  label={t("Switch to scene")}
                  on={props.editor.state.switchToScene}
                  onToggle={(on) => props.editor.setSwitchToScene(on)}
                />
              </Show>
            }
            footer={
              <Show when={!props.editor.readOnly()}>
                <PopoverRow
                  icon="plus"
                  text={t("Create scene")}
                  tinted
                  onClick={() => {
                    close();
                    props.onCreateScene();
                  }}
                />
              </Show>
            }
          >
            <For each={props.editor.state.scenes}>
              {(scene) => (
                <PopoverRow
                  icon={scene.enabled ? "photo-on-rectangle" : "eye-off"}
                  text={scene.name}
                  checked={props.scene !== undefined && sameId(scene.id, props.scene.id)}
                  onClick={() => pickScene(scene)}
                />
              )}
            </For>
          </PopoverList>
        </Popover>
        <Popover open={open() === "add" || open() === "addNested"} side={side()} onClose={close}>
          <PopoverList
            maxHeight={popoverMaxHeight()}
            title={
              open() === "addNested"
                ? t("Add widget to {name}", { name: nestedScene()?.name ?? "" })
                : t("Add widget to scene")
            }
            footer={
              <PopoverRow
                icon="plus"
                text={t("Create widget")}
                tinted
                onClick={() => {
                  const scene = addScene();
                  close();
                  if (scene) {
                    props.onCreateWidget(scene.id);
                  }
                }}
              />
            }
          >
            <Show when={addable().length === 0}>
              <p class="p-[11px] text-[17px] text-phone-border">{t("No widgets to add.")}</p>
            </Show>
            <For each={addable()}>
              {(widget) => (
                <PopoverRow
                  icon={widgetIcon(widget.type)}
                  text={widget.name}
                  onClick={() => addWidget(widget.id)}
                  onDelete={() => void deleteWidget(widget.id, widget.name)}
                />
              )}
            </For>
          </PopoverList>
        </Popover>
        <Popover open={open() === "widgets"} side={side()} onClose={close}>
          <PopoverList title={t("Select widget")} maxHeight={popoverMaxHeight()}>
            <For each={widgetSections()}>
              {(section) => (
                <>
                  <Show when={section.title}>
                    {(title) => <PopoverSectionTitle text={title()} color={section.color} />}
                  </Show>
                  <For each={section.outlines}>
                    {(outline) => (
                      <PopoverRow
                        icon={widgetIcon(outline.widget.type)}
                        text={outline.widget.name}
                        onClick={() => {
                          props.editor.set((state) => {
                            state.selection = outline.id;
                          });
                          close();
                        }}
                      />
                    )}
                  </For>
                </>
              )}
            </For>
          </PopoverList>
        </Popover>
      </div>
    </div>
  );
}
