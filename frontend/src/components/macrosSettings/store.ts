import type { Accessor } from "solid-js";
import { createSettingsStore, type SettingsStore } from "../settingsStore";
import { normalizeMacros, type SettingsMacro } from "../../data/moblinMacros";
import type { Control } from "../../data/account";

export type Macros = SettingsStore<SettingsMacro[]>;

export const createMacros = (
  request: <T>(control: Control) => Promise<T>,
  readOnly: Accessor<boolean> = () => false,
): Macros =>
  createSettingsStore(
    request,
    readOnly,
    async () => normalizeMacros((await request<{ macros: unknown }>({ getMacros: {} })).macros),
    (macros) => ({ updateMacros: { macros } }),
  );
