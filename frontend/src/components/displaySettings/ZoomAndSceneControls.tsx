import { PickerRow, Section, ToggleRow, setter } from "../sceneEditor/Form";
import type { DisplayFormProps } from "./DisplaySettings";
import {
  zoomAndSceneButtonsLayouts,
  type ZoomAndSceneButtonsLayout,
} from "../../data/moblinDisplaySettings";
import { t } from "../../i18n";

export function ZoomAndSceneControlsSettings(props: DisplayFormProps) {
  return (
    <>
      <Section header={t("General")} footer={t("The layout is only used in landscape.")}>
        <PickerRow<ZoomAndSceneButtonsLayout>
          stack={props.stack}
          label={t("Layout")}
          items={zoomAndSceneButtonsLayouts}
          selected={props.display.zoomAndSceneButtonsLayout}
          disabled={props.remote.readOnly}
          onPick={setter(props.edit, "zoomAndSceneButtonsLayout")}
        />
        <ToggleRow
          label={t("Big buttons")}
          on={props.display.zoomAndSceneBigButtons}
          onToggle={setter(props.edit, "zoomAndSceneBigButtons")}
        />
      </Section>
      <Section header={t("Zoom")}>
        <ToggleRow
          label={t("Buttons")}
          on={props.display.show.zoomPresets}
          onToggle={setter(props.edit, "show", "zoomPresets")}
        />
        <ToggleRow
          label={t("Slider")}
          on={props.display.show.zoomSlider}
          onToggle={setter(props.edit, "show", "zoomSlider")}
        />
      </Section>
    </>
  );
}
