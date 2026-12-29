import type { Accessor } from "solid-js";
import { createSettingsStore, type SettingsStore } from "../settingsStore";
import { normalizeCamera, type SettingsCamera } from "../../data/moblinCameraSettings";
import type { Control } from "../../data/account";

export type Camera = SettingsStore<SettingsCamera>;

export const createCamera = (
  request: <T>(control: Control) => Promise<T>,
  readOnly: Accessor<boolean> = () => false,
): Camera =>
  createSettingsStore(
    request,
    readOnly,
    async () =>
      normalizeCamera(
        (await request<{ camera: Record<string, unknown> }>({ getCamera: {} })).camera,
      ),
    (camera) => [{ control: { updateCamera: { camera } }, synced: camera }],
  );
