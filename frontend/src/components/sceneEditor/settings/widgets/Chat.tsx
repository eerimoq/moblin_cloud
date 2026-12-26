import { Show } from "solid-js";
import {
  ColorRow,
  MenuRow,
  NumberRow,
  Section,
  SliderRow,
  ToggleLink,
  ToggleRow,
  setter,
} from "../../Form";
import { FontRows, pickerItems, type WidgetFormProps, displayStyleItems } from "./shared";
import type {} from "../../../../data/moblinSettings";
import { t } from "../../../../i18n";

export function ChatForm(props: WidgetFormProps) {
  const chat = () => props.widget.chat;
  const showAll = () => props.editor.state.options?.showAllSettings ?? true;
  return (
    <>
      <Section header={t("Font")}>
        <SliderRow
          label={t("Size")}
          value={chat().fontSize}
          minimum={10}
          maximum={50}
          step={1}
          format={(value) => String(Math.round(value))}
          onChange={setter(props.edit, "chat", "fontSize")}
        />
        <Show when={showAll()}>
          <FontRows
            fonts={props.editor.state.options?.fonts ?? []}
            stack={props.stack}
            family={chat().fontFamily}
            style={chat().fontStyle}
            onChange={(family, style) =>
              props.edit((draft) => {
                draft.chat.fontFamily = family;
                draft.chat.fontStyle = style;
              })
            }
          />
          <ToggleRow
            label={t("Bold name")}
            on={chat().boldUsername}
            onToggle={setter(props.edit, "chat", "boldUsername")}
          />
          <ToggleRow
            label={t("Bold message")}
            on={chat().boldMessage}
            onToggle={setter(props.edit, "chat", "boldMessage")}
          />
        </Show>
      </Section>
      <Section header={t("General")}>
        <MenuRow
          label={t("Messages")}
          items={pickerItems([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])}
          selected={String(chat().maximumNumberOfMessages)}
          onPick={(id) =>
            props.edit((draft) => {
              draft.chat.maximumNumberOfMessages = Number(id);
            })
          }
        />
        <ToggleLink
          label={t("Maximum age")}
          on={chat().maximumAgeEnabled}
          onToggle={setter(props.edit, "chat", "maximumAgeEnabled")}
        >
          <NumberRow
            stack={props.stack}
            label={t("Maximum age")}
            value={chat().maximumAge}
            minimum={1}
            integer
            footers={[t("Maximum message age in seconds.")]}
            onSubmit={setter(props.edit, "chat", "maximumAge")}
          />
        </ToggleLink>
        <Show when={showAll()}>
          <MenuRow
            label={t("Display style")}
            items={displayStyleItems()}
            selected={chat().displayStyle}
            onPick={setter(props.edit, "chat", "displayStyle")}
          />
          <ToggleRow
            label={t("Badges")}
            on={chat().badges}
            onToggle={setter(props.edit, "chat", "badges")}
          />
          <ToggleRow
            label={t("Animated emotes")}
            on={chat().animatedEmotes}
            onToggle={setter(props.edit, "chat", "animatedEmotes")}
          />
          <ToggleRow
            label={t("Shared chat icons")}
            on={chat().sharedChatIcons}
            onToggle={setter(props.edit, "chat", "sharedChatIcons")}
          />
        </Show>
      </Section>
      <Section header={t("Colors")}>
        <Show when={showAll()}>
          <ColorRow
            label={t("Name")}
            color={chat().usernameColor}
            onChange={setter(props.edit, "chat", "usernameColor")}
          />
          <ColorRow
            label={t("Message")}
            color={chat().messageColor}
            onChange={setter(props.edit, "chat", "messageColor")}
          />
        </Show>
        <div class="flex items-center">
          <div class="min-w-0 flex-1">
            <ColorRow
              label={t("Background")}
              color={chat().backgroundColor}
              onChange={setter(props.edit, "chat", "backgroundColor")}
            />
          </div>
          <div class="pr-1">
            <ToggleRow
              label=""
              on={chat().backgroundColorEnabled}
              onToggle={setter(props.edit, "chat", "backgroundColorEnabled")}
            />
          </div>
        </div>
        <div class="flex items-center">
          <div class="min-w-0 flex-1">
            <ColorRow
              label={t("Border")}
              color={chat().shadowColor}
              onChange={setter(props.edit, "chat", "shadowColor")}
            />
          </div>
          <div class="pr-1">
            <ToggleRow
              label=""
              on={chat().shadowColorEnabled}
              onToggle={setter(props.edit, "chat", "shadowColorEnabled")}
            />
          </div>
        </div>
      </Section>
    </>
  );
}
