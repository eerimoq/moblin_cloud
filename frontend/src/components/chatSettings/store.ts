import { createRoot, createStore, onCleanup, type Accessor, runWithOwner } from "solid-js";
import { clone, errorText, same } from "../sceneEditor/store";
import { BackendError } from "../../data/backend";
import type { EditorOptions } from "../../data/moblinSettings";
import { encodeChat, normalizeChat, type SettingsChat } from "../../data/moblinChatSettings";
import type { Control } from "../../data/account";
import { t } from "../../i18n";

export type ChatState = {
  options: EditorOptions | null;
  chat: SettingsChat | null;
  loading: boolean;
  error: string | null;
  syncing: boolean;
  dirty: boolean;
};

export type Chat = {
  state: ChatState;
  load: () => Promise<void>;
  edit: (change: (chat: SettingsChat) => void) => void;
  flush: () => Promise<void>;
  dispose: () => void;
};

const refused = (error: unknown) => error instanceof BackendError && error.status === 409;

export function createChat(
  request: <T>(control: Control) => Promise<T>,
  readOnly: Accessor<boolean> = () => false,
): Chat {
  return runWithOwner(null, () =>
    createRoot((dispose) => {
      const [state, setState] = createStore<ChatState>({
        options: null,
        chat: null,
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
      let synced: SettingsChat | null = null;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let syncing: Promise<void> | null = null;
      let lastSync = 0;
      let refusal: string | null = null;
      let disposed = false;

      const setChat = (chat: SettingsChat) => {
        setState((draft) => {
          draft.chat = chat;
        });
      };

      const fetchChat = async () => {
        const answer = await request<{ chat: Record<string, unknown> }>({ getChat: {} });
        return normalizeChat(answer.chat);
      };

      const load = async () => {
        if (state.chat && synced && !same(state.chat, synced)) {
          return;
        }
        const before = state.chat ? clone(state.chat) : null;
        setState((draft) => {
          draft.loading = true;
        });
        try {
          const [fresh, options] = await Promise.all([
            fetchChat(),
            state.options
              ? Promise.resolve({ options: state.options })
              : request<{ options: EditorOptions }>({ getEditorOptions: {} }),
          ]);
          if (disposed) {
            return;
          }
          const editedMeanwhile = state.chat !== null && !same(state.chat, before);
          synced = clone(fresh);
          if (editedMeanwhile) {
            markDirty();
          } else {
            setChat(fresh);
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
            const chat = state.chat ? clone(state.chat) : null;
            if (chat && synced && !same(chat, synced)) {
              try {
                await request({ updateChat: { chat: encodeChat(chat) } });
                synced = chat;
              } catch (error) {
                if (!refused(error)) {
                  throw error;
                }
                refusal = errorText(error);
                const fresh = await fetchChat();
                synced = clone(fresh);
                setChat(fresh);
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

      const chat: Chat = {
        state,
        load,
        edit: (change) => {
          if (readOnly() || !state.chat) {
            return;
          }
          refusal = null;
          setState((draft) => {
            if (draft.chat) {
              change(draft.chat);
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
      return chat;
    }),
  );
}
