import { Section, ToggleRow, setter } from "../sceneEditor/Form";
import { type StreamFormProps, liveDisabled } from "./shared";
import { t } from "../../i18n";

export function RistSettings(props: StreamFormProps) {
  return (
    <Section>
      <ToggleRow
        label={t("Adaptive bitrate")}
        on={props.stream.rist.adaptiveBitrateEnabled}
        disabled={liveDisabled(props)}
        onToggle={setter(props.edit, "rist", "adaptiveBitrateEnabled")}
      />
      <ToggleRow
        label={t("Bonding")}
        on={props.stream.rist.bonding}
        disabled={liveDisabled(props)}
        onToggle={setter(props.edit, "rist", "bonding")}
      />
    </Section>
  );
}
