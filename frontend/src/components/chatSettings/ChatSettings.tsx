import { onCleanup, onSettled, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Empty, Loading, PanelView, Toggle, type Remote } from "../MoblinParts";
import {
  ColorRow,
  ErrorText,
  LinkRow,
  NumberRow,
  ReadOnly,
  Section,
  SliderRow,
  ToggleRow,
  useReadOnly,
} from "../sceneEditor/Form";
import { createStack, type Stack } from "../sceneEditor/Stack";
import { StackPanel } from "../streamSettings/StreamsSettings";
import { AppearanceSettings } from "./Appearance";
import { BotSettings } from "./Bot";
import { FiltersSettings } from "./Filters";
import { LayoutSettings } from "./Layout";
import { NicknamesSettings } from "./Nicknames";
import { TextToSpeechSettings } from "./TextToSpeech";
import { createChat, type Chat } from "./store";
import type { EditorOptions, RgbColor } from "../../data/moblinSettings";
import type { SettingsChat } from "../../data/moblinChatSettings";
import { t } from "../../i18n";

export type ChatFormProps = {
  store: Chat;
  remote: Remote;
  stack: Stack;
  chat: SettingsChat;
  options: EditorOptions | null;
  edit: (change: (chat: SettingsChat) => void) => void;
};

type FieldsOf<T> = {
  [Key in keyof SettingsChat]: SettingsChat[Key] extends T ? Key : never;
}[keyof SettingsChat];

export const showAllSettings = (props: ChatFormProps) => props.options?.showAllSettings ?? false;

export const moved = <T,>(items: T[], from: number, to: number) => {
  const [item] = items.splice(from, 1);
  items.splice(to, 0, item!);
};

export function ChatToggle(props: {
  form: ChatFormProps;
  label: string;
  field: FieldsOf<boolean>;
}) {
  return (
    <ToggleRow
      label={props.label}
      on={props.form.chat[props.field]}
      onToggle={(on) =>
        props.form.edit((draft) => {
          draft[props.field] = on;
        })
      }
    />
  );
}

export function ChatSlider(props: {
  form: ChatFormProps;
  label?: string;
  field: FieldsOf<number>;
  minimum: number;
  maximum: number;
  step: number;
  format?: (value: number) => string;
}) {
  return (
    <SliderRow
      label={props.label}
      value={props.form.chat[props.field]}
      minimum={props.minimum}
      maximum={props.maximum}
      step={props.step}
      format={props.format}
      onChange={(value) =>
        props.form.edit((draft) => {
          draft[props.field] = value;
        })
      }
    />
  );
}

export function ChatColor(props: {
  form: ChatFormProps;
  label: string;
  field: FieldsOf<RgbColor>;
}) {
  return (
    <ColorRow
      label={props.label}
      color={props.form.chat[props.field]}
      onChange={(color) =>
        props.form.edit((draft) => {
          draft[props.field] = color;
        })
      }
    />
  );
}

export function ToggleLink(props: {
  label: string;
  on: boolean;
  onToggle: (on: boolean) => void;
  children: JSX.Element;
}) {
  const readOnly = useReadOnly();
  return (
    <div class="flex items-center">
      <div class="min-w-0 flex-1">{props.children}</div>
      <div class="flex items-center pr-4">
        <Toggle label={props.label} on={props.on} disabled={readOnly()} onToggle={props.onToggle} />
      </div>
    </div>
  );
}

function ChatRoot(props: ChatFormProps) {
  const link = (label: string, render: () => JSX.Element, value?: string) => (
    <LinkRow
      label={label}
      value={value}
      onClick={() => props.stack.push({ title: label, render })}
    />
  );
  return (
    <>
      <Section footer={<ErrorText text={props.store.state.error} />}>
        <ChatToggle form={props} label={t("Enabled")} field="enabled" />
      </Section>
      <Section>
        <ChatToggle form={props} label={t("Activity feed")} field="activityFeed" />
        {link(t("Appearance"), () => (
          <AppearanceSettings {...props} />
        ))}
        {link(t("Layout"), () => (
          <LayoutSettings {...props} />
        ))}
        <ToggleLink
          label={t("Bot")}
          on={props.chat.botEnabled}
          onToggle={(on) =>
            props.edit((draft) => {
              draft.botEnabled = on;
            })
          }
        >
          {link(t("Bot"), () => (
            <BotSettings {...props} />
          ))}
        </ToggleLink>
        <ToggleLink
          label={t("Text to speech")}
          on={props.chat.textToSpeechEnabled}
          onToggle={(on) =>
            props.edit((draft) => {
              draft.textToSpeechEnabled = on;
            })
          }
        >
          {link(t("Text to speech"), () => (
            <TextToSpeechSettings {...props} />
          ))}
        </ToggleLink>
        <Show when={showAllSettings(props)}>
          {link(
            t("Filters"),
            () => (
              <FiltersSettings {...props} />
            ),
            String(props.chat.usernamesToIgnore.length),
          )}
          {link(
            t("Nicknames"),
            () => (
              <NicknamesSettings {...props} />
            ),
            String(props.chat.nicknames.nicknames.length),
          )}
          <ToggleLink
            label={t("Maximum age")}
            on={props.chat.maximumAgeEnabled}
            onToggle={(on) =>
              props.edit((draft) => {
                draft.maximumAgeEnabled = on;
              })
            }
          >
            <NumberRow
              stack={props.stack}
              label={t("Maximum age")}
              value={props.chat.maximumAge}
              minimum={1}
              integer
              footers={[t("Maximum message age in seconds.")]}
              onSubmit={(value) =>
                props.edit((draft) => {
                  draft.maximumAge = value;
                })
              }
            />
          </ToggleLink>
          <ChatToggle form={props} label={t("Show deleted messages")} field="showDeletedMessages" />
        </Show>
      </Section>
      <Show when={showAllSettings(props)}>
        <Section
          footer={t(
            "Enable to keep chat alive when the app is in background mode, even if not streaming.",
          )}
        >
          <ChatToggle form={props} label={t("Background chat")} field="background" />
        </Section>
      </Show>
    </>
  );
}

function ChatPage(props: { store: Chat; remote: Remote; stack: Stack }) {
  onSettled(() => void props.store.load());
  const form = (): ChatFormProps | undefined => {
    const chat = props.store.state.value;
    if (!chat) {
      return undefined;
    }
    return {
      store: props.store,
      remote: props.remote,
      stack: props.stack,
      get chat() {
        return props.store.state.value ?? chat;
      },
      get options() {
        return props.store.state.options;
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
      {(form) => <ChatRoot {...form()} />}
    </Show>
  );
}

export default function ChatSettings(props: { remote: Remote; onBack: () => void }) {
  const stack = createStack();
  const request = props.remote.request;
  if (!request) {
    return (
      <PanelView title={t("Chat")} back={{ label: t("Settings"), onBack: props.onBack }}>
        <Empty text={t("This Moblin can't be configured remotely.")} />
      </PanelView>
    );
  }
  const store = createChat(request, () => props.remote.readOnly);
  onCleanup(() => {
    void store.flush().finally(() => store.dispose());
  });
  return (
    <ReadOnly value={() => props.remote.readOnly}>
      <StackPanel
        stack={stack}
        root={{
          title: t("Chat"),
          render: () => <ChatPage store={store} remote={props.remote} stack={stack} />,
        }}
        back={{ label: t("Settings"), onBack: props.onBack }}
      />
    </ReadOnly>
  );
}
