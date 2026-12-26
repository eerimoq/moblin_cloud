import { Section, ToggleRow, setter } from "../sceneEditor/Form";
import type { StreamFormProps } from "./shared";
import { t } from "../../i18n";

export function EmotesSettings(props: StreamFormProps) {
  return (
    <Section>
      <ToggleRow
        label={t("BTTV")}
        on={props.stream.chat.bttvEmotes}
        onToggle={setter(props.edit, "chat", "bttvEmotes")}
      />
      <ToggleRow
        label={t("FFZ")}
        on={props.stream.chat.ffzEmotes}
        onToggle={setter(props.edit, "chat", "ffzEmotes")}
      />
      <ToggleRow
        label={t("7TV")}
        on={props.stream.chat.seventvEmotes}
        onToggle={setter(props.edit, "chat", "seventvEmotes")}
      />
    </Section>
  );
}
