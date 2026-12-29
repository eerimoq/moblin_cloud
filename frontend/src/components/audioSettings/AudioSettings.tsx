import { onSettled, Show } from "solid-js";
import type { Remote } from "../MoblinParts";
import { Loading } from "../MoblinParts";
import {
  ErrorText,
  FooterLines,
  NumberRow,
  Section,
  SliderRow,
  ToggleRow,
  setter,
} from "../sceneEditor/Form";
import type { Stack } from "../sceneEditor/Stack";
import { createAudio, type Audio } from "./store";
import {
  shownOutputChannel,
  storedOutputChannel,
  type SettingsAudio,
} from "../../data/moblinAudioSettings";
import { SettingsPanel } from "../SettingsPanel";
import { t } from "../../i18n";

type AudioFormProps = {
  store: Audio;
  remote: Remote;
  stack: Stack;
  audio: SettingsAudio;
  edit: (change: (audio: SettingsAudio) => void) => void;
};

const decibels = (value: number) => t("{gain} dB", { gain: value.toFixed(1) });

function AudioRoot(props: AudioFormProps) {
  const liveOrRecording = () =>
    (props.remote.state.streaming ?? false) || (props.remote.state.recording ?? false);
  return (
    <>
      <Section
        header={t("Output gain")}
        footer={
          <>
            {t("0.0 dB by default, leaving the input level unchanged.")}
            <ErrorText text={props.store.state.error} />
          </>
        }
      >
        <SliderRow
          value={props.audio.gainDb}
          minimum={0}
          maximum={24}
          step={1}
          format={decibels}
          wide
          onChange={setter(props.edit, "gainDb")}
        />
      </Section>
      <Section footer={t("Makes most Bluetooth speakers work better.")}>
        <ToggleRow
          label={t("Bluetooth output only")}
          on={props.audio.bluetoothOutputOnly}
          onToggle={setter(props.edit, "bluetoothOutputOnly")}
        />
      </Section>
      <Section
        footer={
          <FooterLines
            lines={[
              t("Only works when front or back mic is selected."),
              "",
              t("Switching between mono and stereo mics may not work."),
            ]}
          />
        }
      >
        <ToggleRow
          label={t("Prefer stereo mic")}
          on={props.audio.preferStereoMic}
          onToggle={setter(props.edit, "preferStereoMic")}
        />
      </Section>
      <Section
        header={t("Input to output channel mapping")}
        footer={t("Mono audio only uses output channel 1. Stereo audio uses both output channels.")}
      >
        <NumberRow
          stack={props.stack}
          label={t("Output channel 1")}
          value={shownOutputChannel(props.audio.audioOutputToInputChannelsMap.channel1)}
          minimum={0}
          integer
          disabled={liveOrRecording()}
          onSubmit={(value) =>
            props.edit((draft) => {
              draft.audioOutputToInputChannelsMap.channel1 = storedOutputChannel(value);
            })
          }
        />
        <NumberRow
          stack={props.stack}
          label={t("Output channel 2")}
          value={shownOutputChannel(props.audio.audioOutputToInputChannelsMap.channel2)}
          minimum={0}
          integer
          disabled={liveOrRecording()}
          onSubmit={(value) =>
            props.edit((draft) => {
              draft.audioOutputToInputChannelsMap.channel2 = storedOutputChannel(value);
            })
          }
        />
      </Section>
    </>
  );
}

function AudioPage(props: { store: Audio; remote: Remote; stack: Stack }) {
  onSettled(() => void props.store.load());
  const form = (): AudioFormProps | undefined => {
    const audio = props.store.state.value;
    if (!audio) {
      return undefined;
    }
    return {
      store: props.store,
      remote: props.remote,
      stack: props.stack,
      get audio() {
        return props.store.state.value ?? audio;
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
      {(form) => <AudioRoot {...form()} />}
    </Show>
  );
}

export default function AudioSettings(props: { remote: Remote; onBack: () => void }) {
  return (
    <SettingsPanel
      title={t("Audio")}
      remote={props.remote}
      onBack={props.onBack}
      create={(request) => createAudio(request, () => props.remote.readOnly)}
      render={(store, stack) => <AudioPage store={store} remote={props.remote} stack={stack} />}
    />
  );
}
