import type { Accessor } from "solid-js";
import { createSettingsStore, type SettingsStore } from "../settingsStore";
import { normalizeChat, type SettingsChat } from "../../data/moblinChatSettings";
import type { Control } from "../../data/account";

export type Chat = SettingsStore<SettingsChat>;

export const createChat = (
  request: <T>(control: Control) => Promise<T>,
  readOnly: Accessor<boolean> = () => false,
): Chat =>
  createSettingsStore(
    request,
    readOnly,
    async () =>
      normalizeChat((await request<{ chat: Record<string, unknown> }>({ getChat: {} })).chat),
    (chat) => [{ control: { updateChat: { chat } }, synced: chat }],
  );
