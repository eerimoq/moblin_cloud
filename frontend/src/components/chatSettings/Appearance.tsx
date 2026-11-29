import { Show } from "solid-js";
import { PickerRow, Section } from "../sceneEditor/Form";
import { FontRows } from "../sceneEditor/settings/widgets/shared";
import {
  ChatColor,
  ChatSlider,
  ChatToggle,
  showAllSettings,
  ToggleLink,
  type ChatFormProps,
} from "./ChatSettings";
import type { ChatDisplayStyle } from "../../data/moblinChatSettings";
import { t } from "../../i18n";

const displayStyles = (): { id: ChatDisplayStyle; name: string }[] => [
  { id: "internationalName", name: t("International name") },
  { id: "internationalNameAndUsername", name: t("International name (Username)") },
  { id: "username", name: t("Username") },
];

const whole = (value: number) => String(Math.round(value));

export function AppearanceSettings(props: ChatFormProps) {
  return (
    <>
      <Section header={t("Font")}>
        <ChatSlider
          form={props}
          label={t("Size")}
          field="fontSize"
          minimum={10}
          maximum={30}
          step={1}
          format={whole}
        />
        <Show when={showAllSettings(props)}>
          <FontRows
            fonts={props.options?.fonts ?? []}
            stack={props.stack}
            family={props.chat.fontFamily}
            style={props.chat.fontStyle}
            onChange={(family, style) =>
              props.edit((draft) => {
                draft.fontFamily = family;
                draft.fontStyle = style;
              })
            }
          />
          <ChatToggle form={props} label={t("Bold name")} field="boldUsername" />
          <ChatToggle form={props} label={t("Bold message")} field="boldMessage" />
        </Show>
      </Section>
      <Show when={showAllSettings(props)}>
        <Section header={t("General")}>
          <ChatSlider
            form={props}
            label={t("Big GIF scale")}
            field="bigGifScale"
            minimum={1}
            maximum={10}
            step={1}
            format={whole}
          />
          <PickerRow
            stack={props.stack}
            label={t("Display style")}
            items={displayStyles()}
            selected={props.chat.displayStyle}
            onPick={(id) =>
              props.edit((draft) => {
                draft.displayStyle = id as ChatDisplayStyle;
              })
            }
          />
          <ChatToggle form={props} label={t("Timestamp")} field="timestampColorEnabled" />
          <ChatToggle form={props} label={t("Badges")} field="badges" />
          <ChatToggle form={props} label={t("Animated emotes")} field="animatedEmotes" />
          <ChatToggle form={props} label={t("Shared chat icons")} field="sharedChatIcons" />
          <ChatToggle form={props} label={t("Compact events")} field="compactEvents" />
        </Section>
      </Show>
      <Section header={t("Colors")}>
        <Show when={showAllSettings(props)}>
          <ChatColor form={props} label={t("Timestamp")} field="timestampColor" />
          <ChatColor form={props} label={t("Name")} field="usernameColor" />
          <ChatToggle
            form={props}
            label={t("Same color for all names")}
            field="sameUsernameColor"
          />
          <ChatColor form={props} label={t("Message")} field="messageColor" />
        </Show>
        <ToggleLink
          label={t("Background")}
          on={props.chat.backgroundColorEnabled}
          onToggle={(on) =>
            props.edit((draft) => {
              draft.backgroundColorEnabled = on;
            })
          }
        >
          <ChatColor form={props} label={t("Background")} field="backgroundColor" />
        </ToggleLink>
        <ToggleLink
          label={t("Border")}
          on={props.chat.shadowColorEnabled}
          onToggle={(on) =>
            props.edit((draft) => {
              draft.shadowColorEnabled = on;
            })
          }
        >
          <ChatColor form={props} label={t("Border")} field="shadowColor" />
        </ToggleLink>
        <Show when={showAllSettings(props)}>
          <ChatToggle form={props} label={t("Me in name color")} field="meInUsernameColor" />
        </Show>
      </Section>
    </>
  );
}
