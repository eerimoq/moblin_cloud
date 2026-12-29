import {
  ButtonRow,
  ColorRow,
  NumberRow,
  ReorderableList,
  Section,
  SliderRow,
  ToggleLink,
  setter,
} from "../sceneEditor/Form";
import type { CameraFormProps } from "./CameraSettings";
import { editById, newUuid, sameId } from "../../data/moblinSettings";
import {
  defaultZoomBackgroundColor,
  minimumZoomPresetX,
  newZoomPreset,
  zoomPresetName,
  zoomXRange,
  type CameraPosition,
} from "../../data/moblinCameraSettings";
import { moved, removeWhere } from "../../store";
import { t } from "../../i18n";

function Presets(props: CameraFormProps & { position: CameraPosition }) {
  const presets = () => props.camera.zoom[props.position];
  return (
    <Section
      header={props.position === "back" ? t("Back camera presets") : t("Front camera presets")}
    >
      <ReorderableList
        items={presets()}
        render={(preset) => (
          <NumberRow
            stack={props.stack}
            label={preset.name}
            value={preset.x}
            minimum={minimumZoomPresetX}
            maximum={zoomXRange(props.position, props.remote.state)?.maximum}
            onSubmit={(x) =>
              props.edit((draft) =>
                editById(draft.zoom[props.position], preset.id, (item) => {
                  item.x = x;
                  item.name = zoomPresetName(x);
                }),
              )
            }
          />
        )}
        onMove={(from, to) =>
          props.edit((draft) => {
            moved(draft.zoom[props.position], from, to);
          })
        }
        onDelete={(preset) =>
          props.edit((draft) => {
            removeWhere(draft.zoom[props.position], (candidate) => sameId(candidate.id, preset.id));
          })
        }
        deleteDisabled={() => presets().length === 1}
      />
      <ButtonRow
        label={t("Create")}
        onClick={() =>
          props.edit((draft) => {
            draft.zoom[props.position].push(newZoomPreset(newUuid()));
          })
        }
      />
    </Section>
  );
}

function SwitchTo(props: CameraFormProps & { position: CameraPosition }) {
  const key = () => (props.position === "back" ? "switchToBack" : "switchToFront");
  const range = () => zoomXRange(props.position, props.remote.state);
  const label = () => (props.position === "back" ? t("To back camera") : t("To front camera"));
  return (
    <ToggleLink
      label={label()}
      on={props.camera.zoom[key()].enabled}
      onToggle={(enabled) =>
        props.edit((draft) => {
          draft.zoom[key()].enabled = enabled;
        })
      }
    >
      <NumberRow
        stack={props.stack}
        label={label()}
        value={props.camera.zoom[key()].x}
        minimum={range()?.minimum}
        maximum={range()?.maximum}
        onSubmit={(x) =>
          props.edit((draft) => {
            draft.zoom[key()].x = x;
          })
        }
      />
    </ToggleLink>
  );
}

export function ZoomSettings(props: CameraFormProps) {
  return (
    <>
      <Section>
        <SliderRow
          label={t("Speed")}
          value={props.camera.zoom.speed}
          minimum={1}
          maximum={10}
          step={0.1}
          format={(speed) => speed.toFixed(1)}
          onChange={setter(props.edit, "zoom", "speed")}
        />
      </Section>
      <Presets {...props} position="back" />
      <Presets {...props} position="front" />
      <Section
        header={t("Camera switching")}
        footer={t("The zoom (in X) to set when switching to given camera, if enabled.")}
      >
        <SwitchTo {...props} position="back" />
        <SwitchTo {...props} position="front" />
      </Section>
      <Section
        header={t("Color")}
        footer={t("Background color of the zoom preset button when selected.")}
      >
        <ColorRow
          label={t("Background")}
          color={props.camera.zoom.backgroundColor}
          opacity
          onChange={setter(props.edit, "zoom", "backgroundColor")}
        />
        <ButtonRow
          label={t("Reset")}
          onClick={() =>
            props.edit((draft) => {
              draft.zoom.backgroundColor = defaultZoomBackgroundColor();
            })
          }
        />
      </Section>
    </>
  );
}
