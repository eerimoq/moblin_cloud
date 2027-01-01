import { For, Show } from "solid-js";
import {
  InlinePicker,
  PlainRow,
  ReorderableList,
  Section,
  TextRow,
  ToggleRow,
  setter,
} from "../sceneEditor/Form";
import type { CameraFormProps } from "./CameraSettings";
import { editById, sameId } from "../../data/moblinSettings";
import { allLuts } from "../../data/moblinCameraSettings";
import { removeWhere } from "../../store";
import { isValidNonEmpty } from "../../data/streamUrls";
import { t } from "../../i18n";

function DiskLuts(props: CameraFormProps & { kind: "diskLutsCube" | "diskLutsPng" }) {
  return (
    <Section header={props.kind === "diskLutsCube" ? t("My .cube LUTs") : t("My .png LUTs")}>
      <Show
        when={props.camera.color[props.kind].length > 0}
        fallback={<PlainRow>{t("Add LUTs in Moblin.")}</PlainRow>}
      >
        <ReorderableList
          items={props.camera.color[props.kind]}
          render={(lut) => (
            <TextRow
              stack={props.stack}
              label={t("Name")}
              value={lut.name}
              validate={isValidNonEmpty}
              onSubmit={(name) =>
                props.edit((draft) =>
                  editById(draft.color[props.kind], lut.id, (item) => {
                    item.name = name;
                  }),
                )
              }
            />
          )}
          onDelete={(lut) =>
            props.edit((draft) => {
              removeWhere(draft.color[props.kind], (candidate) => sameId(candidate.id, lut.id));
            })
          }
        />
      </Show>
    </Section>
  );
}

export function LutsSettings(props: CameraFormProps) {
  return (
    <>
      <Section header={t("Bundled")}>
        <For each={props.camera.color.bundledLuts}>{(lut) => <PlainRow>{lut.name}</PlainRow>}</For>
      </Section>
      <DiskLuts {...props} kind="diskLutsCube" />
      <DiskLuts {...props} kind="diskLutsPng" />
    </>
  );
}

export function AppleLogLutSettings(props: CameraFormProps) {
  return (
    <>
      <Section
        footer={t("If enabled, selected LUT is applied when the Apple Log color space is used.")}
      >
        <ToggleRow
          label={t("Enabled")}
          on={props.camera.color.lutEnabled}
          onToggle={setter(props.edit, "color", "lutEnabled")}
        />
      </Section>
      <Section>
        <InlinePicker
          items={allLuts(props.camera.color).map((lut) => ({ id: lut.id, name: lut.name }))}
          selected={
            allLuts(props.camera.color).find((lut) => sameId(lut.id, props.camera.color.lut))?.id
          }
          onPick={setter(props.edit, "color", "lut")}
        />
      </Section>
    </>
  );
}
