import {
  LinkRow,
  MenuRow,
  Section,
  ToggleRow,
  ValueRow,
  FooterLines,
  TextRow,
} from "../sceneEditor/Form";
import { formatShortDuration } from "../sceneEditor/settings/widgets/shared";
import {
  streamResolutions,
  type StreamCodec,
  type StreamResolution,
} from "../../data/moblinStreamSettings";
import {
  type StreamFormProps,
  parseInt32,
  parseFloat32,
  recordingDisabled,
  liveOrRecordingDisabled,
  CommitSlider,
} from "./shared";
import { formatBytesPerSecond } from "../../data/moblin";
import { t } from "../../i18n";

const codecs: StreamCodec[] = ["H.265/HEVC", "H.264/AVC"];

const audioBitrateOf = (kbps: number) => Math.ceil(kbps * 1000);

function RecordingAudioSettings(props: StreamFormProps) {
  return (
    <Section
      header={t("Bitrate")}
      footer={
        <FooterLines
          lines={[
            t("128 Kbps or higher is recommended. Set to 0 for automatic."),
            "",
            t("320 Kbps typically requires stereo mic."),
          ]}
        />
      }
    >
      <CommitSlider
        value={Math.floor(props.stream.recording.audioBitrate / 1000)}
        minimum={0}
        maximum={320}
        step={32}
        disabled={recordingDisabled(props)}
        format={(value) => formatBytesPerSecond(audioBitrateOf(value))}
        onSubmit={(value) =>
          props.edit((draft) => {
            draft.recording.audioBitrate = audioBitrateOf(value);
          })
        }
      />
    </Section>
  );
}

export function RecordingSettings(props: StreamFormProps) {
  const recording = () => props.stream.recording;
  const videoBitrateString = () =>
    recording().videoBitrate !== 0 ? formatBytesPerSecond(recording().videoBitrate) : t("Auto");
  const maxKeyFrameIntervalString = () =>
    recording().maxKeyFrameInterval !== 0
      ? formatShortDuration(recording().maxKeyFrameInterval)
      : t("Auto");
  const audioBitrateString = () =>
    recording().audioBitrate !== 0 ? formatBytesPerSecond(recording().audioBitrate) : t("Auto");
  return (
    <>
      <Section
        footer={
          <FooterLines
            lines={[
              t("Resolution and FPS are same as for live stream if not overridden."),
              "",
              t(
                "The overall energy consumption will be higher and the live stream image quality will be worse when the override is enabled, regardless of if you are recording or not.",
              ),
            ]}
          />
        }
      >
        <ToggleRow
          label={t("Override")}
          on={recording().overrideStream}
          disabled={liveOrRecordingDisabled(props)}
          onToggle={(on) =>
            props.edit((draft) => {
              draft.recording.overrideStream = on;
            })
          }
        />
        <MenuRow
          label={t("Resolution")}
          items={streamResolutions}
          selected={recording().resolution}
          disabled={liveOrRecordingDisabled(props)}
          onPick={(id) =>
            props.edit((draft) => {
              draft.recording.resolution = id as StreamResolution;
            })
          }
        />
      </Section>
      <Section>
        <MenuRow
          label={t("Video codec")}
          items={codecs.map((codec) => ({ id: codec, name: codec }))}
          selected={recording().videoCodec}
          disabled={recordingDisabled(props)}
          onPick={(id) =>
            props.edit((draft) => {
              draft.recording.videoCodec = id as StreamCodec;
            })
          }
        />
        <TextRow
          stack={props.stack}
          label={t("Video bitrate")}
          display={videoBitrateString()}
          value={String(recording().videoBitrate / 1_000_000)}
          footers={[t("Up to 50 Mbps. Set to 0 for automatic.")]}
          disabled={recordingDisabled(props)}
          onSubmit={(value) => {
            const bitrate = parseFloat32(value);
            if (bitrate === null) {
              return;
            }
            props.edit((draft) => {
              draft.recording.videoBitrate = Math.floor(
                Math.min(50, Math.max(0, bitrate)) * 1_000_000,
              );
            });
          }}
        />
        <TextRow
          stack={props.stack}
          label={t("Key frame interval")}
          display={maxKeyFrameIntervalString()}
          value={String(recording().maxKeyFrameInterval)}
          footers={[t("Maximum key frame interval in seconds. Set to 0 for automatic.")]}
          disabled={recordingDisabled(props)}
          onSubmit={(value) => {
            const interval = parseInt32(value);
            if (interval === null || interval < 0 || interval > 10) {
              return;
            }
            props.edit((draft) => {
              draft.recording.maxKeyFrameInterval = interval;
            });
          }}
        />
        <LinkRow
          label={t("Audio bitrate")}
          value={audioBitrateString()}
          disabled={recordingDisabled(props)}
          onClick={() =>
            props.stack.push({
              title: t("Audio"),
              render: () => <RecordingAudioSettings {...props} />,
            })
          }
        />
      </Section>
      <Section>
        <ValueRow
          label={t("Recording path")}
          value={recording().recordingPath ? t("Set on the phone.") : ""}
        />
      </Section>
      <Section footer={t("Do not show widgets in recordings.")}>
        <ToggleRow
          label={t("Clean recordings")}
          on={recording().cleanRecordings}
          onToggle={(on) =>
            props.edit((draft) => {
              draft.recording.cleanRecordings = on;
            })
          }
        />
      </Section>
      <Section>
        <ToggleRow
          label={t("Auto start recording when going live")}
          on={recording().autoStartRecording}
          onToggle={(on) =>
            props.edit((draft) => {
              draft.recording.autoStartRecording = on;
            })
          }
        />
        <ToggleRow
          label={t("Auto stop recording when ending stream")}
          on={recording().autoStopRecording}
          onToggle={(on) =>
            props.edit((draft) => {
              draft.recording.autoStopRecording = on;
            })
          }
        />
      </Section>
    </>
  );
}
