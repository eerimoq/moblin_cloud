import { Show } from "solid-js";
import { Section } from "../sceneEditor/Form";
import { ChatSlider, ChatToggle, showAllSettings, type ChatFormProps } from "./ChatSettings";
import { t } from "../../i18n";

const percent = (value: number) => `${Math.floor(100 * value)}%`;

export function LayoutSettings(props: ChatFormProps) {
  return (
    <Section>
      <ChatSlider
        form={props}
        label={t("Height")}
        field="height"
        minimum={0.2}
        maximum={1}
        step={0.01}
        format={percent}
      />
      <ChatSlider
        form={props}
        label={t("Width")}
        field="width"
        minimum={0.2}
        maximum={1}
        step={0.01}
        format={percent}
      />
      <ChatSlider
        form={props}
        label={t("Bottom")}
        field="bottomPoints"
        minimum={0}
        maximum={200}
        step={5}
        format={(value) => t("{points} pts", { points: Math.round(value) })}
      />
      <Show when={showAllSettings(props)}>
        <ChatToggle form={props} label={t("New messages at top")} field="newMessagesAtTop" />
        <ChatToggle form={props} label={t("Mirrored")} field="mirrored" />
      </Show>
    </Section>
  );
}
