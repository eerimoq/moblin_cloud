import { ButtonRow, ColorRow, Section, setter } from "../sceneEditor/Form";
import type { DisplayFormProps } from "./DisplaySettings";
import { defaultStreamButtonColor } from "../../data/moblinDisplaySettings";
import { t } from "../../i18n";

export function StreamButtonSettings(props: DisplayFormProps) {
  return (
    <Section header={t("Color")}>
      <ColorRow
        label={t("Background")}
        color={props.display.streamButtonColor}
        onChange={setter(props.edit, "streamButtonColor")}
      />
      <ButtonRow
        label={t("Reset")}
        onClick={() =>
          props.edit((draft) => {
            draft.streamButtonColor = defaultStreamButtonColor();
          })
        }
      />
    </Section>
  );
}
