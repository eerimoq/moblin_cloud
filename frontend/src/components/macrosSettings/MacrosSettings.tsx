import { createSignal, For, onSettled, Show } from "solid-js";
import { Loading, type Remote } from "../MoblinParts";
import {
  ButtonRow,
  ErrorText,
  LinkRow,
  MenuRow,
  NumberRow,
  ReorderableList,
  Section,
  ToggleRow,
} from "../sceneEditor/Form";
import type { Stack } from "../sceneEditor/Stack";
import { ActionPage, actionSummary, functionName } from "./Action";
import { createMacros, type Macros } from "./store";
import { type AlertsMediaGallery, type EditorOptions, editById } from "../../data/moblinSettings";
import { sameId } from "../../data/moblinSettings";
import {
  macroActionIfBars,
  macroRepeatModes,
  newMacro,
  newMacroAction,
  type MacroIfBar,
  type MacroRepeatMode,
  type SettingsMacro,
} from "../../data/moblinMacros";
import { SettingsPanel } from "../SettingsPanel";
import { moved, removeWhere } from "../../store";
import { NameRow } from "../sceneEditor/settings/SceneSettings";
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
        <NameRow
          stack={props.stack}
          name={macro().name}
          existing={props.macros.map((candidate) => candidate.name)}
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
              removeWhere(draft.actions, (candidate) => sameId(candidate.id, action.id));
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
  const macro = () => props.macros.find((macro) => sameId(macro.id, props.id));
  return (
    <Show when={macro()}>
      {(macro) => (
        <MacroSettings
          {...props}
          macro={macro()}
          editMacro={(change) => props.edit((draft) => editById(draft, props.id, change))}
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
              removeWhere(draft, (candidate) => sameId(candidate.id, macro.id));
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
  return (
    <SettingsPanel
      title={t("Macros")}
      remote={props.remote}
      onBack={props.onBack}
      create={(request) => createMacros(request, () => props.remote.readOnly)}
      render={(store, stack) => <MacrosPage store={store} remote={props.remote} stack={stack} />}
    />
  );
}
