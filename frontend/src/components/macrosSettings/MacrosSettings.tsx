import { createSignal, For, onCleanup, onSettled, Show } from "solid-js";
import { Empty, Loading, PanelView, type Remote } from "../MoblinParts";
import {
  ButtonRow,
  ErrorText,
  LinkRow,
  MenuRow,
  NumberRow,
  ReadOnly,
  ReorderableList,
  Section,
  TextRow,
  ToggleRow,
} from "../sceneEditor/Form";
import { createStack, type Stack } from "../sceneEditor/Stack";
import { StackPanel } from "../streamSettings/StreamsSettings";
import { moved } from "../chatSettings/ChatSettings";
import { ActionPage, actionSummary, functionName } from "./Action";
import { createMacros, type Macros } from "./store";
import type { AlertsMediaGallery, EditorOptions } from "../../data/moblinSettings";
import { sameId } from "../../data/moblinSettings";
import {
  macroActionIfBars,
  macroNameError,
  macroRepeatModes,
  newMacro,
  newMacroAction,
  type MacroIfBar,
  type MacroRepeatMode,
  type SettingsMacro,
} from "../../data/moblinMacros";
import { t } from "../../i18n";

export type MacrosFormProps = {
  store: Macros;
  remote: Remote;
  stack: Stack;
  macros: SettingsMacro[];
  options: EditorOptions | null;
  gallery: AlertsMediaGallery | null;
  edit: (change: (macros: SettingsMacro[]) => void) => void;
};

const ifBarColors = ["bg-phone-tint", "bg-phone-purple", "bg-phone-orange", "bg-phone-teal"];

function IfBars(props: { bars: MacroIfBar[] }) {
  const levels = () => Math.max(-1, ...props.bars.map((bar) => bar.level)) + 1;
  return (
    <div class="flex shrink-0 gap-[2px] self-stretch pl-[3px]">
      <For each={Array.from({ length: levels() }, (_, level) => level)}>
        {(level) => {
          const bar = () => props.bars.find((candidate) => candidate.level === level);
          return (
            <div class="flex w-[3px] flex-col">
              <Show when={bar()?.isFirst}>
                <div class="flex-1" />
              </Show>
              <div
                class={[
                  "flex-1",
                  bar() ? ifBarColors[level % ifBarColors.length] : "",
                  { "mb-1": bar()?.isLast === true },
                ]}
              />
            </div>
          );
        }}
      </For>
    </div>
  );
}

function RunButton(props: MacrosFormProps & { macro: SettingsMacro }) {
  const state = () => props.remote.state.macros?.find((macro) => sameId(macro.id, props.macro.id));
  const running = () => state()?.running === true;
  const kind = () => (running() ? "stopMacro" : "startMacro");
  return (
    <ButtonRow
      label={running() ? t("Cancel") : t("Run")}
      destructive={running()}
      disabled={state() === undefined || props.remote.disabled(`${kind()}:${props.macro.id}`)}
      onClick={() =>
        void props.remote.control(
          running()
            ? { stopMacro: { id: props.macro.id } }
            : { startMacro: { id: props.macro.id } },
        )
      }
    />
  );
}

function MacroSettings(
  props: MacrosFormProps & {
    macro: SettingsMacro;
    editMacro: (change: (macro: SettingsMacro) => void) => void;
  },
) {
  const macro = () => props.macro;
  const ifBars = () => macroActionIfBars(macro().actions);
  return (
    <>
      <Section footer={<ErrorText text={props.store.state.error} />}>
        <TextRow
          stack={props.stack}
          label={t("Name")}
          value={macro().name}
          validate={(name) => macroNameError(name, macro(), props.macros)}
          onSubmit={(name) =>
            props.editMacro((draft) => {
              draft.name = name;
            })
          }
        />
      </Section>
      <Section header={t("Actions")}>
        <ReorderableList
          items={macro().actions}
          render={(action) => (
            <div class="flex items-stretch">
              <IfBars bars={ifBars()[macro().actions.indexOf(action)] ?? []} />
              <div class="min-w-0 flex-1">
                <LinkRow
                  label={functionName(action)}
                  value={actionSummary(props, action)}
                  onClick={() =>
                    props.stack.push({
                      title: t("Action"),
                      render: () => (
                        <ActionPage {...props} macroId={macro().id} actionId={action.id} />
                      ),
                    })
                  }
                />
              </div>
            </div>
          )}
          onMove={(from, to) =>
            props.editMacro((draft) => {
              moved(draft.actions, from, to);
            })
          }
          onDelete={(action) =>
            props.editMacro((draft) => {
              draft.actions.splice(
                draft.actions.findIndex((candidate) => sameId(candidate.id, action.id)),
                1,
              );
            })
          }
        />
        <ButtonRow
          label={t("Create")}
          onClick={() =>
            props.editMacro((draft) => {
              draft.actions.push(newMacroAction());
            })
          }
        />
      </Section>
      <Section>
        <MenuRow
          label={t("Repeat")}
          items={macroRepeatModes()}
          selected={macro().repeatMode}
          onPick={(id) =>
            props.editMacro((draft) => {
              draft.repeatMode = id as MacroRepeatMode;
            })
          }
        />
        <Show when={macro().repeatMode === "count"}>
          <NumberRow
            stack={props.stack}
            label={t("Count")}
            value={macro().repeatCount}
            integer
            onSubmit={(count) =>
              props.editMacro((draft) => {
                draft.repeatCount = Math.min(Math.max(count, 1), 1_000_000);
              })
            }
          />
        </Show>
      </Section>
      <Section
        footer={t(
          "Run at app start is useful for macros that wait for events, for example to run actions when someone follows. Set repeat to forever to wait again after each event.",
        )}
      >
        <ToggleRow
          label={t("Close macros panel on run")}
          on={macro().closePanelOnRun}
          onToggle={(on) =>
            props.editMacro((draft) => {
              draft.closePanelOnRun = on;
            })
          }
        />
        <ToggleRow
          label={t("Run at app start")}
          on={macro().runAtAppStart}
          onToggle={(on) =>
            props.editMacro((draft) => {
              draft.runAtAppStart = on;
            })
          }
        />
      </Section>
      <Section>
        <RunButton {...props} />
      </Section>
    </>
  );
}

function MacroPage(props: MacrosFormProps & { id: string }) {
  const find = (macros: SettingsMacro[]) => macros.find((macro) => sameId(macro.id, props.id));
  return (
    <Show when={find(props.macros)}>
      {(macro) => (
        <MacroSettings
          {...props}
          macro={macro()}
          editMacro={(change) =>
            props.edit((draft) => {
              const found = find(draft);
              if (found) {
                change(found);
              }
            })
          }
        />
      )}
    </Show>
  );
}

function MacrosRoot(props: MacrosFormProps) {
  return (
    <>
      <Section>
        <p class="px-4 py-2.5 text-[17px]">
          {t(
            "A macro is a sequence of actions that can change settings, filters, etc. with a single button tap. It can also wait for events, for example new followers, before continuing.",
          )}
        </p>
      </Section>
      <Section footer={<ErrorText text={props.store.state.error} />}>
        <ReorderableList
          items={props.macros}
          render={(macro) => (
            <LinkRow
              label={macro.name}
              onClick={() =>
                props.stack.push({
                  title: t("Macro"),
                  render: () => <MacroPage {...props} id={macro.id} />,
                })
              }
            />
          )}
          onMove={(from, to) =>
            props.edit((draft) => {
              moved(draft, from, to);
            })
          }
          onDelete={(macro) =>
            props.edit((draft) => {
              draft.splice(
                draft.findIndex((candidate) => sameId(candidate.id, macro.id)),
                1,
              );
            })
          }
        />
        <ButtonRow
          label={t("Create")}
          onClick={() =>
            props.edit((draft) => {
              draft.push(newMacro(draft));
            })
          }
        />
      </Section>
    </>
  );
}

function MacrosPage(props: { store: Macros; remote: Remote; stack: Stack }) {
  const [gallery, setGallery] = createSignal<AlertsMediaGallery | null>(null);
  onSettled(() => {
    void props.store.load();
    void props.remote
      .request?.<{ gallery: AlertsMediaGallery }>({ getAlertsMediaGallery: {} })
      .then((answer) => setGallery(answer.gallery))
      .catch(() => undefined);
  });
  const form = (): MacrosFormProps | undefined => {
    const macros = props.store.state.value;
    if (!macros) {
      return undefined;
    }
    return {
      store: props.store,
      remote: props.remote,
      stack: props.stack,
      get macros() {
        return props.store.state.value ?? macros;
      },
      get options() {
        return props.store.state.options;
      },
      get gallery() {
        return gallery();
      },
      edit: props.store.edit,
    };
  };
  return (
    <Show
      when={form()}
      fallback={
        <Show when={props.store.state.error} fallback={<Loading />}>
          <ErrorText text={props.store.state.error} />
        </Show>
      }
    >
      {(form) => <MacrosRoot {...form()} />}
    </Show>
  );
}

export default function MacrosSettings(props: { remote: Remote; onBack: () => void }) {
  const stack = createStack();
  const request = props.remote.request;
  if (!request) {
    return (
      <PanelView title={t("Macros")} back={{ label: t("Settings"), onBack: props.onBack }}>
        <Empty text={t("This Moblin can't be configured remotely.")} />
      </PanelView>
    );
  }
  const store = createMacros(request, () => props.remote.readOnly);
  onCleanup(() => {
    void store.flush().finally(() => store.dispose());
  });
  return (
    <ReadOnly value={() => props.remote.readOnly}>
      <StackPanel
        stack={stack}
        root={{
          title: t("Macros"),
          render: () => <MacrosPage store={store} remote={props.remote} stack={stack} />,
        }}
        back={{ label: t("Settings"), onBack: props.onBack }}
      />
    </ReadOnly>
  );
}
