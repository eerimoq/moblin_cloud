import type { Accessor } from "solid-js";
import { createSettingsStore, type SettingsStore } from "../settingsStore";
import { normalizeDisplay, type SettingsDisplay } from "../../data/moblinDisplaySettings";
import type { Control } from "../../data/account";

export type Display = SettingsStore<SettingsDisplay>;

export const createDisplay = (
  request: <T>(control: Control) => Promise<T>,
  readOnly: Accessor<boolean> = () => false,
): Display =>
  createSettingsStore(
    request,
    readOnly,
    async () =>
      normalizeDisplay(
        (await request<{ display: Record<string, unknown> }>({ getDisplay: {} })).display,
      ),
    (display) => [{ control: { updateDisplay: { display } }, synced: display }],
  );
