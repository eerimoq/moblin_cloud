import type { Accessor } from "solid-js";
import { createSettingsStore, type SettingsStore } from "../settingsStore";
import { normalizeLocation, type SettingsLocation } from "../../data/moblinLocationSettings";
import type { Control } from "../../data/account";

export type Location = SettingsStore<SettingsLocation>;

export const createLocation = (
  request: <T>(control: Control) => Promise<T>,
  readOnly: Accessor<boolean> = () => false,
): Location =>
  createSettingsStore(
    request,
    readOnly,
    async () =>
      normalizeLocation(
        (await request<{ location: Record<string, unknown> }>({ getLocation: {} })).location,
      ),
    (location) => [{ control: { updateLocation: { location } }, synced: location }],
  );
