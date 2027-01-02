import type { Accessor } from "solid-js";
import { createSettingsStore, type SettingsStep, type SettingsStore } from "../settingsStore";
import { same } from "../sceneEditor/store";
import { encodeMacro, normalizeMacros, type SettingsMacro } from "../../data/moblinMacros";
import type { Control } from "../../data/account";

export type Macros = SettingsStore<SettingsMacro[]>;

function steps(macros: SettingsMacro[], synced: SettingsMacro[]): SettingsStep<SettingsMacro[]>[] {
  const steps: SettingsStep<SettingsMacro[]>[] = [];
  let current = synced;
  const step = (control: Control, next: SettingsMacro[]) => {
    current = next;
    steps.push({ control, synced: next });
  };
  const find = (list: SettingsMacro[], id: string) => list.find((macro) => macro.id === id);
  for (const { id } of synced) {
    if (!find(macros, id)) {
      step(
        { deleteMacro: { id } },
        current.filter((macro) => macro.id !== id),
      );
    }
  }
  for (const macro of macros) {
    if (!find(current, macro.id)) {
      step({ createMacro: { macro: encodeMacro(macro) } }, [...current, macro]);
    }
  }
  for (const macro of macros) {
    if (!same(find(current, macro.id), macro)) {
      step(
        { updateMacro: { macro: encodeMacro(macro) } },
        current.map((other) => (other.id === macro.id ? macro : other)),
      );
    }
  }
  if (current.some((macro, index) => macro.id !== macros[index]?.id)) {
    step({ setMacrosOrder: { ids: macros.map((macro) => macro.id) } }, macros);
  }
  return steps;
}

export const createMacros = (
  request: <T>(control: Control) => Promise<T>,
  readOnly: Accessor<boolean> = () => false,
): Macros =>
  createSettingsStore(
    request,
    readOnly,
    async () => normalizeMacros((await request<{ macros: unknown }>({ getMacros: {} })).macros),
    steps,
  );
