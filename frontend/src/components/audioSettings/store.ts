import type { Accessor } from "solid-js";
import { createSettingsStore, type SettingsStore } from "../settingsStore";
import { normalizeAudio, type SettingsAudio } from "../../data/moblinAudioSettings";
import type { Control } from "../../data/account";

export type Audio = SettingsStore<SettingsAudio>;

export const createAudio = (
  request: <T>(control: Control) => Promise<T>,
  readOnly: Accessor<boolean> = () => false,
): Audio =>
  createSettingsStore(
    request,
    readOnly,
    async () =>
      normalizeAudio((await request<{ audio: Record<string, unknown> }>({ getAudio: {} })).audio),
    (audio) => [{ control: { updateAudio: { audio } }, synced: audio }],
  );
