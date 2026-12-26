import { createRoot, createStore, type Accessor, runWithOwner } from "solid-js";
import { clone, errorText, same } from "./sceneEditor/store";
import { createSyncLoop, refused } from "./syncLoop";
import type { EditorOptions } from "../data/moblinSettings";
import type { Control } from "../data/account";
import { t } from "../i18n";

export type SettingsState<T> = {
  options: EditorOptions | null;
  value: T | null;
  loading: boolean;
  error: string | null;
};

export type SettingsStore<T> = {
  state: SettingsState<T>;
  load: () => Promise<void>;
  edit: (change: (value: T) => void) => void;
  flush: () => Promise<void>;
  dispose: () => void;
};

export type SettingsStep<T> = { control: Control; synced: T };

export function createSettingsStore<T extends object>(
  request: <Answer>(control: Control) => Promise<Answer>,
  readOnly: Accessor<boolean>,
  fetchValue: () => Promise<T>,
  steps: (value: T, synced: T) => SettingsStep<T>[],
): SettingsStore<T> {
  return runWithOwner(null, () =>
    createRoot((dispose) => {
      const [state, setState] = createStore<SettingsState<T>>({
        options: null,
        value: null,
        loading: false,
        error: null,
      });
      let synced: T | null = null;
      let refusal: string | null = null;

      const setValue = (value: T) => {
        setState((draft) => {
          draft.value = value;
        });
      };

      const load = async () => {
        if (state.value && synced && !same(state.value, synced)) {
          return;
        }
        const before = state.value ? clone(state.value) : null;
        setState((draft) => {
          draft.loading = true;
        });
        try {
          const [fresh, options] = await Promise.all([
            fetchValue(),
            state.options
              ? Promise.resolve({ options: state.options })
              : request<{ options: EditorOptions }>({ getEditorOptions: {} }),
          ]);
          if (loop.disposed()) {
            return;
          }
          const editedMeanwhile = state.value !== null && !same(state.value, before);
          synced = clone(fresh);
          if (editedMeanwhile) {
            loop.markDirty();
          } else {
            setValue(fresh);
          }
          setState((draft) => {
            draft.options = options.options;
            draft.error = null;
          });
        } catch (error) {
          setState((draft) => {
            draft.error = refused(error)
              ? t("This Moblin can't be configured remotely.")
              : errorText(error);
          });
        } finally {
          setState((draft) => {
            draft.loading = false;
          });
        }
      };

      const setError = (error: string | null) =>
        setState((draft) => {
          draft.error = error;
        });

      const push = async () => {
        const value = state.value ? clone(state.value) : null;
        if (value && synced && !same(value, synced)) {
          try {
            for (const step of steps(value, synced)) {
              await request(step.control);
              synced = step.synced;
            }
            synced = value;
          } catch (error) {
            if (!refused(error)) {
              throw error;
            }
            refusal = errorText(error);
            const fresh = await fetchValue();
            synced = clone(fresh);
            setValue(fresh);
          }
        }
        setError(refusal);
      };

      const loop = createSyncLoop(push, setError);

      const store: SettingsStore<T> = {
        state,
        load,
        edit: (change) => {
          if (readOnly() || !state.value) {
            return;
          }
          refusal = null;
          setState((draft) => {
            if (draft.value) {
              change(draft.value);
            }
          });
          loop.markDirty();
        },
        flush: loop.flush,
        dispose: () => {
          loop.dispose();
          dispose();
        },
      };
      return store;
    }),
  );
}
