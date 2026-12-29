import { onSettled, Show } from "solid-js";
import type { Remote } from "../MoblinParts";
import { Loading } from "../MoblinParts";
import { ErrorText, PageRow, PickerRow, Section, ToggleRow, setter } from "../sceneEditor/Form";
import type { Stack } from "../sceneEditor/Stack";
import { AppleLogLutSettings, LutsSettings } from "./Luts";
import { ZoomSettings } from "./Zoom";
import { createCamera, type Camera } from "./store";
import {
  colorSpaces,
  isColorSpaceLocked,
  mirrorFrontCameras,
  videoStabilizationModes,
  type ColorSpace,
  type MirrorFrontCamera,
  type SettingsCamera,
  type VideoStabilizationMode,
} from "../../data/moblinCameraSettings";
import { SettingsPanel } from "../SettingsPanel";
import { t } from "../../i18n";

export type CameraFormProps = {
  store: Camera;
  remote: Remote;
  stack: Stack;
  camera: SettingsCamera;
  edit: (change: (camera: SettingsCamera) => void) => void;
};

function CameraRoot(props: CameraFormProps) {
  return (
    <>
      <Section footer={<ErrorText text={props.store.state.error} />}>
        <PageRow stack={props.stack} label={t("Zoom")} render={() => <ZoomSettings {...props} />} />
        <PickerRow<VideoStabilizationMode>
          stack={props.stack}
          label={t("Video stabilization")}
          items={videoStabilizationModes}
          selected={props.camera.videoStabilizationMode}
          disabled={props.remote.readOnly}
          onPick={setter(props.edit, "videoStabilizationMode")}
        />
        <ToggleRow
          label={t("Fixed horizon")}
          on={props.camera.fixedHorizon}
          onToggle={setter(props.edit, "fixedHorizon")}
        />
        <PickerRow<MirrorFrontCamera>
          stack={props.stack}
          label={t("Mirror front camera")}
          items={mirrorFrontCameras}
          selected={props.camera.mirrorFrontCamera}
          disabled={props.remote.readOnly}
          onPick={setter(props.edit, "mirrorFrontCamera")}
        />
      </Section>
      <Section footer={t("⚠️ Does not work well when interactive chat is enabled.")}>
        <ToggleRow
          label={t("Tap screen to focus")}
          on={props.camera.tapToFocus}
          onToggle={setter(props.edit, "tapToFocus")}
        />
      </Section>
      <Section
        footer={t(
          "⚠️ Hijacks volume buttons. You can only change volume in Control Center when enabled.",
        )}
      >
        <ToggleRow
          label={t("Camera controls")}
          on={props.camera.controlsEnabled}
          onToggle={setter(props.edit, "controlsEnabled")}
        />
      </Section>
      <Section
        footer={t(
          "The Camera preview quick button shows and hides the camera preview instantly, without the scene switch transition. Uses slightly more system resources.",
        )}
      >
        <ToggleRow
          label={t("Instant camera preview")}
          on={props.camera.alwaysAttachCameraPreview}
          onToggle={setter(props.edit, "alwaysAttachCameraPreview")}
        />
      </Section>
      <Section
        footer={t(
          "The Photo shoot quick button starts and stops the photo shoot instantly, without the scene switch transition. Uses slightly more system resources.",
        )}
      >
        <ToggleRow
          label={t("Instant photo shoot")}
          on={props.camera.alwaysAttachPhotoShoot}
          onToggle={setter(props.edit, "alwaysAttachPhotoShoot")}
        />
      </Section>
      <Section
        footer={t("The Apple Log LUT is only applied when the Apple Log color space is selected.")}
      >
        <PickerRow<ColorSpace>
          stack={props.stack}
          label={t("Color space")}
          items={colorSpaces}
          selected={props.camera.color.space}
          disabled={props.remote.readOnly || isColorSpaceLocked(props.remote.state)}
          onPick={setter(props.edit, "color", "space")}
        />
        <PageRow
          stack={props.stack}
          label={t("Apple Log LUT")}
          render={() => <AppleLogLutSettings {...props} />}
        />
      </Section>
      <Section footer={t("LUTs modifies image colors when applied.")}>
        <PageRow stack={props.stack} label={t("LUTs")} render={() => <LutsSettings {...props} />} />
      </Section>
    </>
  );
}

function CameraPage(props: { store: Camera; remote: Remote; stack: Stack }) {
  onSettled(() => void props.store.load());
  const form = (): CameraFormProps | undefined => {
    const camera = props.store.state.value;
    if (!camera) {
      return undefined;
    }
    return {
      store: props.store,
      remote: props.remote,
      stack: props.stack,
      get camera() {
        return props.store.state.value ?? camera;
      },
      edit: props.store.edit,
    };
  };
  return (
    <Show
      when={form()}
      fallback={
        <Show when={props.store.state.error} fallback={<Loading />}>
          <ErrorText text={props.store.state.error} />
        </Show>
      }
    >
      {(form) => <CameraRoot {...form()} />}
    </Show>
  );
}

export default function CameraSettings(props: { remote: Remote; onBack: () => void }) {
  return (
    <SettingsPanel
      title={t("Camera")}
      remote={props.remote}
      onBack={props.onBack}
      create={(request) => createCamera(request, () => props.remote.readOnly)}
      render={(store, stack) => <CameraPage store={store} remote={props.remote} stack={stack} />}
    />
  );
}
