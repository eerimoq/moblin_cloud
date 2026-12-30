import type { Accessor } from "solid-js";
import { createSettingsStore, type SettingsStore } from "../settingsStore";
import { normalizeIngests, type SettingsIngests } from "../../data/moblinIngests";
import type { Control } from "../../data/account";

export type Ingests = SettingsStore<SettingsIngests>;

export const createIngests = (
  request: <T>(control: Control) => Promise<T>,
  readOnly: Accessor<boolean> = () => false,
): Ingests =>
  createSettingsStore(
    request,
    readOnly,
    async () =>
      normalizeIngests(
        (await request<{ ingests: Record<string, unknown> }>({ getIngests: {} })).ingests,
      ),
    (ingests) => [{ control: { updateIngests: { ingests } }, synced: ingests }],
  );
