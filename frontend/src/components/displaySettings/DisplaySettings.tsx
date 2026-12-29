import { onSettled, Show } from "solid-js";
import type { Remote } from "../MoblinParts";
import { Loading } from "../MoblinParts";
import {
  ErrorText,
  FooterLines,
  PageRow,
  PickerRow,
  Section,
  SliderRow,
  ToggleRow,
  setter,
} from "../sceneEditor/Form";
import type { Stack } from "../sceneEditor/Stack";
import { LocalOverlaysStatusSettings } from "./LocalOverlaysStatus";
import { NetworkInterfaceNamesSettings } from "./NetworkInterfaceNames";
import { QuickButtonsSettings } from "./QuickButtons";
import { StreamButtonSettings } from "./StreamButton";
import { ZoomAndSceneControlsSettings } from "./ZoomAndSceneControls";
import { createDisplay, type Display } from "./store";
import {
  externalDisplayContents,
  type ExternalDisplayContent,
  type SettingsDisplay,
} from "../../data/moblinDisplaySettings";
import { SettingsPanel } from "../SettingsPanel";
import { t } from "../../i18n";

export type DisplayFormProps = {
  store: Display;
  remote: Remote;
  stack: Stack;
  display: SettingsDisplay;
  edit: (change: (display: SettingsDisplay) => void) => void;
};

const warning = (message: string) => `⚠️ ${message} ⚠️`;

function DisplayRoot(props: DisplayFormProps) {
  const streamName = () =>
    props.remote.settings?.streams.find(
      (stream) => stream.id === props.remote.settings?.currentStreamId,
    )?.name ?? t("Stream");
  return (
    <>
      <Section header={t("Control bar")} footer={<ErrorText text={props.store.state.error} />}>
        <PageRow
          stack={props.stack}
          label={t("Quick buttons")}
          render={() => <QuickButtonsSettings {...props} />}
        />
        <PageRow
          stack={props.stack}
          label={t("Stream button")}
          render={() => <StreamButtonSettings {...props} />}
        />
      </Section>
      <Section header={t("Local overlays")} footer={t("Local overlays do not appear on stream.")}>
        <PageRow
          stack={props.stack}
          label={t("Status")}
          render={() => <LocalOverlaysStatusSettings {...props} />}
        />
        <PageRow
          stack={props.stack}
          label={t("Zoom and scene controls")}
          render={() => <ZoomAndSceneControlsSettings {...props} />}
        />
      </Section>
      <Section header={t("General")}>
        <PickerRow<ExternalDisplayContent>
          stack={props.stack}
          label={t("External monitor content")}
          items={externalDisplayContents}
          selected={props.display.externalDisplayContent}
          disabled={props.remote.readOnly}
          onPick={setter(props.edit, "externalDisplayContent")}
        />
        <PageRow
          stack={props.stack}
          label={t("Network interface names")}
          render={() => <NetworkInterfaceNamesSettings {...props} />}
        />
        <ToggleRow
          label={t("Low bitrate warning")}
          on={props.display.lowBitrateWarning}
          onToggle={setter(props.edit, "lowBitrateWarning")}
        />
        <ToggleRow
          label={t("Recording confirmations")}
          on={props.display.startStopRecordingConfirmations}
          onToggle={setter(props.edit, "startStopRecordingConfirmations")}
        />
      </Section>
      <Section
        footer={
          <FooterLines
            lines={[
              t("Enable to vibrate the device when the following toasts appear:"),
              "",
              `• ${t("😢 FFFFF 😢")}`,
              `• ${t("😢 Failed to connect to {name} 😢", { name: "Main" })}`,
              `• ${warning(t("Low bitrate"))}`,
              `• ${warning(t("Low battery"))}`,
              `• ${warning(t("🔥 Flame is red 🔥"))}`,
              "",
              t("Make sure silent mode is off for vibrations to work."),
            ]}
          />
        }
      >
        <ToggleRow
          label={t("Vibrate")}
          on={props.display.vibrate}
          onToggle={setter(props.edit, "vibrate")}
        />
      </Section>
      <Section
        footer={t("Rotate the user interface to portrait when the device is held in portrait.")}
      >
        <ToggleRow
          label={t("Auto rotate to portrait")}
          on={props.display.autoRotateToPortrait}
          onToggle={setter(props.edit, "autoRotateToPortrait")}
        />
      </Section>
      <Section
        footer={
          <FooterLines
            lines={[
              t("Useful when using an external camera and a portrait phone holder."),
              "",
              t("To stream in portrait, enable Settings → Streams → {name} → Portrait.", {
                name: streamName(),
              }),
            ]}
          />
        }
      >
        <ToggleRow
          label={t("Portrait")}
          on={props.display.portrait}
          onToggle={setter(props.edit, "portrait")}
        />
        <SliderRow
          label={t("Video position")}
          value={props.display.portraitVideoOffsetFromTop}
          minimum={0}
          maximum={1}
          step={0.01}
          onChange={setter(props.edit, "portraitVideoOffsetFromTop")}
        />
      </Section>
    </>
  );
}

function DisplayPage(props: { store: Display; remote: Remote; stack: Stack }) {
  onSettled(() => void props.store.load());
  const form = (): DisplayFormProps | undefined => {
    const display = props.store.state.value;
    if (!display) {
      return undefined;
    }
    return {
      store: props.store,
      remote: props.remote,
      stack: props.stack,
      get display() {
        return props.store.state.value ?? display;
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
      {(form) => <DisplayRoot {...form()} />}
    </Show>
  );
}

export default function DisplaySettings(props: { remote: Remote; onBack: () => void }) {
  return (
    <SettingsPanel
      title={t("Display")}
      remote={props.remote}
      onBack={props.onBack}
      create={(request) => createDisplay(request, () => props.remote.readOnly)}
      render={(store, stack) => <DisplayPage store={store} remote={props.remote} stack={stack} />}
    />
  );
}
