import { createMemo, For, Match, Show, Switch } from "solid-js";
import Icon from "../Icon";
import { Empty, Loading, rowClass } from "../MoblinParts";
import { ButtonRow, ErrorText, ReadOnly, Section } from "./Form";
import { widgetIcon } from "./icons";
import { BingoCardQuickControls } from "./settings/widgets/BingoCard";
import { WheelOfLuckQuickControls } from "./settings/widgets/WheelOfLuck";
import { createStack, NavigationView } from "./Stack";
import type { Editor } from "./store";
import { hasQuickButtonControls, sameId, type SettingsWidget } from "../../data/moblinSettings";
import { drawnWidgets, SceneResolver } from "../../data/sceneResolver";
import { t } from "../../i18n";

export default function SceneWidgetsPanel(props: {
  editor: Editor;
  sceneId: string | undefined;
  onOpenSceneEditor: () => void;
}) {
  const editor = props.editor;
  const stack = createStack();
  const scene = createMemo(() =>
    editor.state.scenes.find((candidate) => sameId(candidate.id, props.sceneId)),
  );
  const widgets = createMemo(() => {
    const current = scene();
    if (!current) {
      return [];
    }
    const resolver = new SceneResolver(editor.state.scenes, editor.state.widgets);
    return drawnWidgets(resolver.resolve(current)).filter((resolved) =>
      hasQuickButtonControls(resolved.widget),
    );
  });
  const edit = (id: string) => (change: (widget: SettingsWidget) => void) =>
    editor.editWidget(id, change);
  const root = {
    title: t("Widget controls"),
    render: () => (
      <Show
        when={editor.state.loaded}
        fallback={
          <Show when={editor.state.error} fallback={<Loading />}>
            {(error) => <Empty text={error()} />}
          </Show>
        }
      >
        <Show
          when={widgets().length > 0}
          fallback={<Empty text={t("No widgets with controls in this scene")} />}
        >
          <Section>
            <For each={widgets()}>
              {(resolved) => (
                <>
                  <div class={rowClass}>
                    <Icon
                      name={widgetIcon(resolved.widget.type)}
                      class="size-[18px] shrink-0 text-phone-tint"
                    />
                    <span class="min-w-0 flex-1 truncate">{resolved.widget.name}</span>
                  </div>
                  <Switch>
                    <Match when={resolved.widget.type === "Wheel of luck"}>
                      <WheelOfLuckQuickControls edit={edit(resolved.widget.id)} />
                    </Match>
                    <Match when={resolved.widget.type === "Bingo card"}>
                      <BingoCardQuickControls
                        widget={resolved.widget}
                        edit={edit(resolved.widget.id)}
                      />
                    </Match>
                  </Switch>
                </>
              )}
            </For>
          </Section>
        </Show>
        <ReadOnly value={() => false}>
          <Section>
            <ButtonRow label={t("Scene editor")} onClick={() => props.onOpenSceneEditor()} />
          </Section>
        </ReadOnly>
        <ErrorText text={editor.state.error} />
      </Show>
    ),
  };
  return <NavigationView stack={stack} root={root} />;
}
