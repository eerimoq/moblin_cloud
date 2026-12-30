import { PickerRow, Section, ToggleLink, setter } from "../sceneEditor/Form";
import { FontRows, displayStyleItems } from "../sceneEditor/settings/widgets/shared";
import { ChatColor, ChatSlider, ChatToggle, type ChatFormProps } from "./ChatSettings";
import type {} from "../../data/moblinSettings";
import { t } from "../../i18n";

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
          maximum={50}
          step={1}
          format={whole}
        />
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
      </Section>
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
          items={displayStyleItems()}
          selected={props.chat.displayStyle}
          onPick={setter(props.edit, "displayStyle")}
        />
        <ChatToggle form={props} label={t("Timestamp")} field="timestampColorEnabled" />
        <ChatToggle form={props} label={t("Badges")} field="badges" />
        <ChatToggle form={props} label={t("Animated emotes")} field="animatedEmotes" />
        <ChatToggle form={props} label={t("Shared chat icons")} field="sharedChatIcons" />
        <ChatToggle form={props} label={t("Compact events")} field="compactEvents" />
      </Section>
      <Section header={t("Colors")}>
        <ChatColor form={props} label={t("Timestamp")} field="timestampColor" />
        <ChatColor form={props} label={t("Name")} field="usernameColor" />
        <ChatToggle form={props} label={t("Same color for all names")} field="sameUsernameColor" />
        <ChatColor form={props} label={t("Message")} field="messageColor" />
        <ToggleLink
          label={t("Background")}
          on={props.chat.backgroundColorEnabled}
          onToggle={setter(props.edit, "backgroundColorEnabled")}
        >
          <ChatColor form={props} label={t("Background")} field="backgroundColor" />
        </ToggleLink>
        <ToggleLink
          label={t("Border")}
          on={props.chat.shadowColorEnabled}
          onToggle={setter(props.edit, "shadowColorEnabled")}
        >
          <ChatColor form={props} label={t("Border")} field="shadowColor" />
        </ToggleLink>
        <ChatToggle form={props} label={t("Me in name color")} field="meInUsernameColor" />
      </Section>
    </>
  );
}
