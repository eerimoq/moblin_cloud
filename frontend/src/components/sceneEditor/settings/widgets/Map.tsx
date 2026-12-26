import { Section, SliderRow, ToggleRow, setter } from "../../Form";
import { EffectsSection } from "./effects";
import { type WidgetFormProps } from "./shared";
import { t } from "../../../../i18n";

export function MapForm(props: WidgetFormProps) {
  const map = () => props.widget.map;
  return (
    <>
      <Section footer={t("The map will rotate based of movement direction if disabled.")}>
        <ToggleRow
          label={t("North up")}
          on={map().northUp}
          onToggle={setter(props.edit, "map", "northUp")}
        />
      </Section>
      <Section header={t("Size")}>
        <SliderRow
          value={map().scale}
          minimum={500}
          maximum={10000}
          step={100}
          onChange={setter(props.edit, "map", "scale")}
        />
      </Section>
      <Section
        header={t("Delay")}
        footer={t("To show the widget in sync with high latency cameras.")}
      >
        <SliderRow
          value={map().delay}
          minimum={0}
          maximum={10}
          step={0.5}
          format={(value) => value.toFixed(1)}
          onChange={setter(props.edit, "map", "delay")}
        />
      </Section>
      <EffectsSection {...props} />
    </>
  );
}
