import { For, Match, Show, Switch } from "solid-js";
import { createFlash } from "../../flash";
import { copyText } from "../CopyButton";
import {
  LinkRow,
  MenuRow,
  NumberRow,
  PickerRow,
  Section,
  SliderRow,
  TextRow,
  ToggleRow,
} from "../sceneEditor/Form";
import { TextFormatPage } from "../sceneEditor/settings/widgets/Text";
import type { MacrosFormProps } from "./MacrosSettings";
import type { Named } from "../../data/account";
import { sameId } from "../../data/moblinSettings";
import {
  macroActionFunctions,
  macroEventMinimumAmountTitle,
  macroEvents,
  macroEventTextTitle,
  macroEventVariables,
  macroFilters,
  macroIfComparisons,
  macroName,
  macroReactions,
  reactionOf,
  type MacroActionFunction,
  type MacroEvent,
  type MacroIfComparison,
  type MacroVariable,
  type SettingsMacro,
  type SettingsMacroAction,
} from "../../data/moblinMacros";
import { t } from "../../i18n";

export const sceneItems = (props: MacrosFormProps) => props.remote.settings?.scenes ?? [];

const autoSceneSwitcherItems = (props: MacrosFormProps) =>
  props.remote.settings?.autoSceneSwitchers ?? [];

const gimbalPresetItems = (props: MacrosFormProps) => props.remote.state.gimbalPresets ?? [];

const soundItems = (props: MacrosFormProps) =>
  props.gallery ? [...props.gallery.bundledSounds, ...props.gallery.customSounds] : [];

const nameOf = (items: Named[], id: string | null) =>
  items.find((item) => sameId(item.id, id))?.name;

const none = () => ({ id: "", name: t("-- None --") });

const optional = (id: string) => (id === "" ? null : id);

export const functionName = (action: SettingsMacroAction) =>
  macroActionFunctions().find((item) => item.id === action.function)?.name ??
  (action.function === null ? t("-- None --") : t("Unknown 😢"));

const eventName = (event: MacroEvent) =>
  macroEvents().find((item) => item.id === event)?.name ?? event;

const onOff = (on: boolean) => (on ? t("On") : t("Off"));

export const actionSummary = (
  props: MacrosFormProps,
  action: SettingsMacroAction,
): string | undefined => {
  switch (action.function) {
    case "Scene":
      return nameOf(sceneItems(props), action.sceneId);
    case "Enable/disable scenes":
      return String(action.sceneIds.length);
    case "Auto scene switcher":
      return nameOf(autoSceneSwitcherItems(props), action.autoSceneSwitcherId);
    case "Zoom":
      return action.zoomX.toFixed(1);
    case "Move to gimbal preset":
      return nameOf(gimbalPresetItems(props), action.gimbalPresetId);
    case "Send chat message":
      return action.chatMessage;
    case "Notification":
      return action.notificationMessage;
    case "Play sound":
      return nameOf(soundItems(props), action.soundId);
    case "Delay":
      return t("{seconds}s", { seconds: Math.floor(action.delay) });
    case "DJI devices":
      return String(action.djiDevices.length);
    case "Filters":
      return String(action.filters.length);
    case "Record":
      return action.record ? t("Start") : t("Stop");
    case "Mute":
      return onOff(action.mute);
    case "Torch":
      return onOff(action.torch);
    case "Reaction":
      return macroReactions().find((item) => item.id === reactionOf(action.reaction))?.name;
    case "Wait for event": {
      const scene =
        action.event === "Scene switched"
          ? nameOf(sceneItems(props), action.eventSceneId)
          : undefined;
      const detail = scene ?? (action.eventText === "" ? undefined : action.eventText);
      return detail === undefined
        ? eventName(action.event)
        : `${eventName(action.event)} (${detail})`;
    }
    case "If": {
      const comparison =
        macroIfComparisons().find((item) => item.id === action.ifComparison)?.name ??
        action.ifComparison;
      return `${action.ifValue} ${comparison} ${action.ifOtherValue}`;
    }
    case "Macro":
      return macroName(props.macros, action.macroId);
    default:
      return undefined;
  }
};

function MacroVariableRow(props: { variable: MacroVariable }) {
  const [copied, flashCopied] = createFlash(1500);
  return (
    <div class="flex flex-col px-4 py-2">
      <button
        type="button"
        class="text-left text-[20px] text-phone-tint"
        onClick={async () => {
          if (await copyText(props.variable.name)) {
            flashCopied();
          }
        }}
      >
        {copied()
          ? t("Copied {variable} to clipboard", { variable: props.variable.name })
          : props.variable.name}
      </button>
      <span class="text-[17px]">{props.variable.description}</span>
    </div>
  );
}

function SelectedToggles(props: {
  items: Named[];
  selected: string[];
  onChange: (selected: string[]) => void;
}) {
  return (
    <For each={props.items}>
      {(item) => (
        <ToggleRow
          label={item.name}
          on={props.selected.some((id) => sameId(id, item.id))}
          onToggle={(on) =>
            props.onChange(
              on
                ? [...props.selected, item.id]
                : props.selected.filter((id) => !sameId(id, item.id)),
            )
          }
        />
      )}
    </For>
  );
}

function ActionFooter(props: { action: SettingsMacroAction }) {
  return (
    <Switch>
      <Match when={props.action.function === "Wait for event"}>
        {props.action.event === "Twitch reward" || props.action.event === "Kick reward"
          ? t(
              "Wait until a viewer redeems the reward, then continue with the following actions. Leave reward empty to wait for any reward.",
            )
          : t("Wait until the event happens, then continue with the following actions.")}
      </Match>
      <Match when={props.action.function === "Send Twitch shoutout"}>
        {t(
          "Send a Twitch shoutout to the channel in {variable}, typically set by an earlier Twitch raid event.",
          { variable: "{twitchRaidChannelId}" },
        )}
      </Match>
      <Match when={props.action.function === "If"}>
        {t("Run given number of following actions if the condition is met.")}
      </Match>
    </Switch>
  );
}

function ActionSettings(
  props: MacrosFormProps & {
    action: SettingsMacroAction;
    editAction: (change: (action: SettingsMacroAction) => void) => void;
  },
) {
  const action = () => props.action;
  const picker = (
    label: string,
    items: Named[],
    selected: string | null,
    onPick: (id: string | null) => void,
    empty = none(),
  ) => (
    <PickerRow
      stack={props.stack}
      label={label}
      items={[empty, ...items]}
      selected={selected ?? ""}
      onPick={(id) => onPick(optional(id))}
    />
  );
  const textFormat = (
    label: string,
    value: string,
    suggestions: boolean,
    onCommit: (text: string) => void,
  ) => (
    <LinkRow
      label={label}
      value={value}
      onClick={() =>
        props.stack.push({
          title: label,
          render: () => (
            <TextFormatPage
              options={props.options}
              stack={props.stack}
              widget={false}
              suggestions={suggestions}
              value={value}
              onCommit={onCommit}
            />
          ),
        })
      }
    />
  );
  const onOffItems = () => [
    { id: "on", name: t("On") },
    { id: "off", name: t("Off") },
  ];
  return (
    <>
      <Section footer={<ActionFooter action={action()} />}>
        <PickerRow
          stack={props.stack}
          label={t("Function")}
          items={[none(), ...macroActionFunctions()]}
          selected={action().function ?? ""}
          onPick={(id) =>
            props.editAction((draft) => {
              draft.function = id === "" ? null : (id as MacroActionFunction);
            })
          }
        />
        <Switch>
          <Match when={action().function === "Scene"}>
            {picker(t("Scene"), sceneItems(props), action().sceneId, (id) =>
              props.editAction((draft) => {
                draft.sceneId = id;
              }),
            )}
          </Match>
          <Match when={action().function === "Enable/disable scenes"}>
            <SelectedToggles
              items={sceneItems(props)}
              selected={action().sceneIds}
              onChange={(selected) =>
                props.editAction((draft) => {
                  draft.sceneIds = selected;
                })
              }
            />
          </Match>
          <Match when={action().function === "Auto scene switcher"}>
            {picker(
              t("Auto scene switcher"),
              autoSceneSwitcherItems(props),
              action().autoSceneSwitcherId,
              (id) =>
                props.editAction((draft) => {
                  draft.autoSceneSwitcherId = id;
                }),
            )}
          </Match>
          <Match when={action().function === "Zoom"}>
            <TextRow
              stack={props.stack}
              label={t("X")}
              value={String(action().zoomX)}
              validate={(text) =>
                text === "" || !Number.isFinite(Number(text)) ? t("Not a number") : null
              }
              onSubmit={(text) =>
                props.editAction((draft) => {
                  draft.zoomX = Math.max(Number(text), 0.5);
                })
              }
            />
          </Match>
          <Match when={action().function === "Move to gimbal preset"}>
            {picker(t("Preset"), gimbalPresetItems(props), action().gimbalPresetId, (id) =>
              props.editAction((draft) => {
                draft.gimbalPresetId = id;
              }),
            )}
          </Match>
          <Match when={action().function === "Send chat message"}>
            {textFormat(t("Message"), action().chatMessage, true, (text) =>
              props.editAction((draft) => {
                draft.chatMessage = text;
              }),
            )}
          </Match>
          <Match when={action().function === "Notification"}>
            {textFormat(t("Message"), action().notificationMessage, true, (text) =>
              props.editAction((draft) => {
                draft.notificationMessage = text;
              }),
            )}
          </Match>
          <Match when={action().function === "Play sound"}>
            {picker(t("Sound"), soundItems(props), action().soundId, (id) =>
              props.editAction((draft) => {
                draft.soundId = id;
              }),
            )}
          </Match>
          <Match when={action().function === "Delay"}>
            <SliderRow
              label={t("Delay")}
              value={action().delay}
              minimum={1}
              maximum={60}
              step={1}
              format={(value) => t("{seconds}s", { seconds: Math.floor(value) })}
              onChange={(value) =>
                props.editAction((draft) => {
                  draft.delay = value;
                })
              }
            />
          </Match>
          <Match when={action().function === "DJI devices"}>
            <SelectedToggles
              items={props.options?.djiDevices ?? []}
              selected={action().djiDevices}
              onChange={(selected) =>
                props.editAction((draft) => {
                  draft.djiDevices = selected;
                })
              }
            />
          </Match>
          <Match when={action().function === "Record"}>
            <MenuRow
              label={t("Record")}
              items={[
                { id: "on", name: t("Start") },
                { id: "off", name: t("Stop") },
              ]}
              selected={action().record ? "on" : "off"}
              onPick={(id) =>
                props.editAction((draft) => {
                  draft.record = id === "on";
                })
              }
            />
          </Match>
          <Match when={action().function === "Mute"}>
            <MenuRow
              label={t("Mute")}
              items={onOffItems()}
              selected={action().mute ? "on" : "off"}
              onPick={(id) =>
                props.editAction((draft) => {
                  draft.mute = id === "on";
                })
              }
            />
          </Match>
          <Match when={action().function === "Torch"}>
            <MenuRow
              label={t("Torch")}
              items={onOffItems()}
              selected={action().torch ? "on" : "off"}
              onPick={(id) =>
                props.editAction((draft) => {
                  draft.torch = id === "on";
                })
              }
            />
          </Match>
          <Match when={action().function === "Filters"}>
            <SelectedToggles
              items={macroFilters()}
              selected={action().filters}
              onChange={(selected) =>
                props.editAction((draft) => {
                  draft.filters = macroFilters()
                    .map((filter) => filter.id)
                    .filter((filter) => selected.includes(filter));
                })
              }
            />
          </Match>
          <Match when={action().function === "Reaction"}>
            <MenuRow
              label={t("Reaction")}
              items={macroReactions()}
              selected={reactionOf(action().reaction)}
              onPick={(id) =>
                props.editAction((draft) => {
                  draft.reaction = { [id]: {} };
                })
              }
            />
          </Match>
          <Match when={action().function === "Wait for event"}>
            <PickerRow
              stack={props.stack}
              label={t("Event")}
              items={macroEvents()}
              selected={action().event}
              onPick={(id) =>
                props.editAction((draft) => {
                  draft.event = id as MacroEvent;
                })
              }
            />
            <Show when={macroEventMinimumAmountTitle(action().event)}>
              {(title) => (
                <NumberRow
                  stack={props.stack}
                  label={title()}
                  value={action().eventMinimumAmount}
                  integer
                  onSubmit={(value) =>
                    props.editAction((draft) => {
                      draft.eventMinimumAmount = value;
                    })
                  }
                />
              )}
            </Show>
            <Show when={macroEventTextTitle(action().event)}>
              {(title) => (
                <TextRow
                  stack={props.stack}
                  label={title()}
                  value={action().eventText}
                  onSubmit={(value) =>
                    props.editAction((draft) => {
                      draft.eventText = value;
                    })
                  }
                />
              )}
            </Show>
            <Show when={action().event === "Scene switched"}>
              {picker(
                t("Scene"),
                sceneItems(props),
                action().eventSceneId,
                (id) =>
                  props.editAction((draft) => {
                    draft.eventSceneId = id;
                  }),
                { id: "", name: t("-- Any --") },
              )}
            </Show>
          </Match>
          <Match when={action().function === "If"}>
            {textFormat(t("Value"), action().ifValue, false, (text) =>
              props.editAction((draft) => {
                draft.ifValue = text;
              }),
            )}
            <MenuRow
              label={t("Comparison")}
              items={macroIfComparisons()}
              selected={action().ifComparison}
              onPick={(id) =>
                props.editAction((draft) => {
                  draft.ifComparison = id as MacroIfComparison;
                })
              }
            />
            {textFormat(t("Other value"), action().ifOtherValue, false, (text) =>
              props.editAction((draft) => {
                draft.ifOtherValue = text;
              }),
            )}
            <MenuRow
              label={t("Actions to run")}
              items={Array.from({ length: 10 }, (_, index) => ({
                id: String(index + 1),
                name: String(index + 1),
              }))}
              selected={String(action().ifRunCount)}
              onPick={(id) =>
                props.editAction((draft) => {
                  draft.ifRunCount = Number(id);
                })
              }
            />
          </Match>
          <Match when={action().function === "Macro"}>
            {picker(t("Macro"), props.macros, action().macroId, (id) =>
              props.editAction((draft) => {
                draft.macroId = id;
              }),
            )}
          </Match>
        </Switch>
      </Section>
      <Show
        when={
          action().function === "Wait for event" && macroEventVariables(action().event).length > 0
        }
      >
        <Section
          header={t("Variables")}
          footer={t(
            "Variables set by the event. Following actions can use them in text. Tap a variable to copy it to the clipboard.",
          )}
        >
          <For each={macroEventVariables(action().event)}>
            {(variable) => <MacroVariableRow variable={variable} />}
          </For>
        </Section>
      </Show>
    </>
  );
}

export function ActionPage(props: MacrosFormProps & { macroId: string; actionId: string }) {
  const find = (macros: SettingsMacro[]) =>
    macros
      .find((macro) => sameId(macro.id, props.macroId))
      ?.actions.find((action) => sameId(action.id, props.actionId));
  return (
    <Show when={find(props.macros)}>
      {(action) => (
        <ActionSettings
          {...props}
          action={action()}
          editAction={(change) =>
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
