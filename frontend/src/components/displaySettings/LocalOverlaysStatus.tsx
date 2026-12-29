import { For } from "solid-js";
import { Section, ToggleRow, setter } from "../sceneEditor/Form";
import type { IconName } from "../Icon";
import type { DisplayFormProps } from "./DisplaySettings";
import type { SettingsShow } from "../../data/moblinDisplaySettings";
import { t } from "../../i18n";

type Status = { field: keyof SettingsShow; label: string; icon?: IconName };

const topLeft: Status[] = [
  { field: "stream", label: t("Stream"), icon: "broadcast" },
  { field: "cameras", label: t("Camera"), icon: "camera" },
  { field: "microphone", label: t("Mic"), icon: "music-mic" },
  { field: "zoom", label: t("Zoom"), icon: "search" },
  { field: "obsStatus", label: t("OBS remote control"), icon: "obs" },
  { field: "events", label: t("Events (alerts)"), icon: "megaphone" },
  { field: "chat", label: t("Chat"), icon: "chat" },
  { field: "viewers", label: t("Viewers"), icon: "eye" },
];

const beforeBigAudioLevelMeter: Status[] = [
  { field: "audioLevel", label: t("Audio level"), icon: "waveform" },
];

const afterBigAudioLevelMeter: Status[] = [
  { field: "cpu", label: t("System monitor"), icon: "cpu" },
  { field: "location", label: t("Location"), icon: "location" },
  { field: "rtmpSpeed", label: t("Ingests"), icon: "server" },
  { field: "moblink", label: t("Moblink"), icon: "moblink" },
  { field: "remoteControl", label: t("Remote control"), icon: "remote" },
  { field: "moblinCloud", label: t("Moblin Cloud"), icon: "cloud" },
  { field: "djiDevices", label: t("DJI devices"), icon: "gimbal" },
  { field: "gameController", label: t("Game controllers"), icon: "gamepad" },
  { field: "speed", label: t("Bitrate"), icon: "speedometer" },
  { field: "uptime", label: t("Uptime"), icon: "clock" },
  { field: "bonding", label: t("Bonding"), icon: "phone-connection" },
  { field: "bondingRtts", label: t("Bonding RTTs"), icon: "phone-connection" },
  { field: "catPrinter", label: t("Cat printers") },
  { field: "heartRateDevice", label: t("Workout devices"), icon: "heart" },
];

function Statuses(props: DisplayFormProps & { statuses: Status[] }) {
  return (
    <For each={props.statuses}>
      {(status) => (
        <ToggleRow
          label={status.label}
          icon={status.icon}
          on={props.display.show[status.field]}
          onToggle={setter(props.edit, "show", status.field)}
        />
      )}
    </For>
  );
}

export function LocalOverlaysStatusSettings(props: DisplayFormProps) {
  return (
    <>
      <Section header={t("Top left")}>
        <Statuses {...props} statuses={topLeft} />
      </Section>
      <Section header={t("Top right")}>
        <Statuses {...props} statuses={beforeBigAudioLevelMeter} />
        <ToggleRow
          label={t("Big audio level meter")}
          icon="waveform"
          on={props.display.bigAudioLevelMeter}
          onToggle={setter(props.edit, "bigAudioLevelMeter")}
        />
        <Statuses {...props} statuses={afterBigAudioLevelMeter} />
      </Section>
    </>
  );
}
