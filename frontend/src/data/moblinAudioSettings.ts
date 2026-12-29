import { merged } from "./moblinSettings";

export type SettingsAudio = {
  audioOutputToInputChannelsMap: { channel1: number; channel2: number };
  gainDb: number;
  preferStereoMic: boolean;
  bluetoothOutputOnly: boolean;
  mixerSampleRate: number;
  mixerChannels: "Mono" | "Stereo";
};

export const defaultAudio = (): SettingsAudio => ({
  audioOutputToInputChannelsMap: { channel1: 0, channel2: 1 },
  gainDb: 0,
  preferStereoMic: false,
  bluetoothOutputOnly: true,
  mixerSampleRate: 48000,
  mixerChannels: "Mono",
});

export const normalizeAudio = (raw: Record<string, unknown>): SettingsAudio =>
  merged(defaultAudio(), raw);

export const shownOutputChannel = (channel: number) => channel + 1;

export const storedOutputChannel = (shown: number) => Math.max(shown - 1, -1);
