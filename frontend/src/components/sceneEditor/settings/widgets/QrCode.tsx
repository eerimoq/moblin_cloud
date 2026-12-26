import { Section, TextRow, setter } from "../../Form";
import { EffectsSection } from "./effects";
import { type WidgetFormProps } from "./shared";
import { t } from "../../../../i18n";

export function QrCodeForm(props: WidgetFormProps) {
  return (
    <>
      <Section>
        <TextRow
          stack={props.stack}
          label={t("Message")}
          value={props.widget.qrCode.message}
          onSubmit={setter(props.edit, "qrCode", "message")}
        />
      </Section>
      <EffectsSection {...props} />
    </>
  );
}
