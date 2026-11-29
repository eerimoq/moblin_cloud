import { createRoot, createStore, onCleanup, type Accessor, runWithOwner } from "solid-js";
import { clone, errorText, same } from "./sceneEditor/store";
import { BackendError } from "../data/backend";
import type { EditorOptions } from "../data/moblinSettings";
import type { Control } from "../data/account";
import { t } from "../i18n";

export type SettingsState<T> = {
  options: EditorOptions | null;
  value: T | null;
  loading: boolean;
  error: string | null;
  syncing: boolean;
  dirty: boolean;
};

export type SettingsStore<T> = {
  state: SettingsState<T>;
  load: () => Promise<void>;
  edit: (change: (value: T) => void) => void;
  flush: () => Promise<void>;
  dispose: () => void;
};

const refused = (error: unknown) => error instanceof BackendError && error.status === 409;

export function createSettingsStore<T extends object>(
  request: <Answer>(control: Control) => Promise<Answer>,
  readOnly: Accessor<boolean>,
  fetchValue: () => Promise<T>,
  update: (value: T) => Control,
): SettingsStore<T> {
  return runWithOwner(null, () =>
    createRoot((dispose) => {
      const [state, setState] = createStore<SettingsState<T>>({
        options: null,
        value: null,
        loading: false,
        error: null,
        syncing: false,
        dirty: false,
      });
      let dirty = false;
      const setDirty = (value: boolean) => {
        dirty = value;
        setState((draft) => {
          draft.dirty = value;
        });
      };
      let synced: T | null = null;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let syncing: Promise<void> | null = null;
      let lastSync = 0;
      let refusal: string | null = null;
      let disposed = false;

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
          if (disposed) {
            return;
          }
          const editedMeanwhile = state.value !== null && !same(state.value, before);
          synced = clone(fresh);
          if (editedMeanwhile) {
            markDirty();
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

      const markDirty = () => {
        setDirty(true);
        if (timer !== undefined || syncing || disposed) {
          return;
        }
        const wait = lastSync + 1000 - Date.now();
        if (wait <= 0) {
          void sync();
        } else {
          timer = setTimeout(() => {
            timer = undefined;
            void sync();
          }, wait);
        }
      };

      const sync = async () => {
        if (syncing) {
          return;
        }
        const run = async () => {
          lastSync = Date.now();
          setState((draft) => {
            draft.syncing = true;
          });
          setDirty(false);
          try {
            await Promise.resolve();
            const value = state.value ? clone(state.value) : null;
            if (value && synced && !same(value, synced)) {
              try {
                await request(update(value));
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
            setState((draft) => {
              draft.error = refusal;
            });
          } catch (error) {
            setState((draft) => {
              draft.error = errorText(error);
            });
            setDirty(true);
            if (!disposed) {
              timer = setTimeout(() => {
                timer = undefined;
                void sync();
              }, 5000);
            }
          } finally {
            setState((draft) => {
              draft.syncing = false;
            });
          }
        };
        syncing = run();
        try {
          await syncing;
        } finally {
          syncing = null;
        }
        if (dirty && timer === undefined) {
          markDirty();
        }
      };

      const flush = async () => {
        while (syncing) {
          await syncing;
        }
        if (timer !== undefined) {
          clearTimeout(timer);
          timer = undefined;
        }
        if (dirty) {
          await sync();
        }
      };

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
          markDirty();
        },
        flush,
        dispose: () => {
          disposed = true;
          if (timer !== undefined) {
            clearTimeout(timer);
          }
          dispose();
        },
      };
      onCleanup(() => {
        disposed = true;
      });
      return store;
    }),
  );
}
