import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createChat } from "./store";
import { BackendError } from "../../data/backend";
import type { Control } from "../../data/account";

type Moblin = {
  chat: Record<string, unknown>;
  refuse: boolean;
  unreachable: boolean;
  sent: Control[];
};

const aliasId = "6A1B2C3D-4E5F-4A6B-8C7D-9E0F1A2B3C4D";

const kindOf = (control: Control) => Object.keys(control)[0];

const setUp = (readOnly = false) => {
  const moblin: Moblin = {
    chat: {
      fontSize: 19,
      aliases: [{ id: aliasId, alias: "!brb", replacement: "!moblin scene BRB" }],
    },
    refuse: false,
    unreachable: false,
    sent: [],
  };
  const request = async <T>(control: Control): Promise<T> => {
    moblin.sent.push(control);
    if (moblin.unreachable) {
      throw new BackendError(504, "Moblin did not answer. Try again.");
    }
    switch (kindOf(control)) {
      case "getChat":
        return { chat: structuredClone(moblin.chat) } as T;
      case "getEditorOptions":
        return { options: { showAllSettings: true } } as T;
      case "updateChat":
        if (moblin.refuse) {
          throw new BackendError(
            409,
            "Moblin refused the change. Reload the chat settings and try again.",
          );
        }
        moblin.chat = (
          control as { updateChat: { chat: Record<string, unknown> } }
        ).updateChat.chat;
        return undefined as T;
      default:
        return undefined as T;
    }
  };
  const chat = createChat(request, () => readOnly);
  return { moblin, chat };
};

const kinds = (moblin: Moblin) => moblin.sent.map(kindOf);

describe("chat store", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("the chat is fetched with Moblin's defaults filled in and never sent back unchanged", async () => {
    const { moblin, chat } = setUp();
    await chat.load();
    expect([chat.state.value?.fontSize, chat.state.value?.height]).toEqual([19, 0.7]);
    expect(chat.state.options?.showAllSettings).toBe(true);
    await chat.flush();
    expect(kinds(moblin)).toEqual(["getChat", "getEditorOptions"]);
  });

  test("an edit is sent as the whole chat", async () => {
    const { moblin, chat } = setUp();
    await chat.load();
    chat.edit((draft) => {
      draft.fontSize = 24;
    });
    await chat.flush();
    expect(kinds(moblin)).toEqual(["getChat", "getEditorOptions", "updateChat"]);
    expect([moblin.chat.fontSize, moblin.chat.height, moblin.chat.aliases]).toEqual([
      24,
      0.7,
      [{ id: aliasId, alias: "!brb", replacement: "!moblin scene BRB" }],
    ]);
  });

  test("edits within a second of a sync are sent together", async () => {
    const { moblin, chat } = setUp();
    await chat.load();
    chat.edit((draft) => {
      draft.fontSize = 20;
    });
    await vi.advanceTimersByTimeAsync(0);
    chat.edit((draft) => {
      draft.fontSize = 21;
    });
    chat.edit((draft) => {
      draft.fontSize = 22;
    });
    await vi.advanceTimersByTimeAsync(1000);
    expect(kinds(moblin).filter((kind) => kind === "updateChat").length).toBe(2);
    expect(moblin.chat.fontSize).toBe(22);
  });

  test("a refused update takes Moblin's chat and is not retried", async () => {
    const { moblin, chat } = setUp();
    await chat.load();
    moblin.refuse = true;
    chat.edit((draft) => {
      draft.fontSize = 31;
    });
    await chat.flush();
    expect(chat.state.value?.fontSize).toBe(19);
    expect(chat.state.error).toBe(
      "Moblin refused the change. Reload the chat settings and try again.",
    );
    const sent = moblin.sent.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(moblin.sent.length).toBe(sent);
  });

  test("Moblin not answering retries the sync after 5 s", async () => {
    const { moblin, chat } = setUp();
    await chat.load();
    moblin.unreachable = true;
    chat.edit((draft) => {
      draft.fontSize = 24;
    });
    await chat.flush();
    expect(chat.state.error).toBe("Moblin did not answer. Try again.");
    moblin.unreachable = false;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(moblin.chat.fontSize).toBe(24);
    expect(chat.state.error).toBe(null);
  });

  test("a chat that can't be fetched shows the error and no form", async () => {
    const { moblin, chat } = setUp();
    moblin.unreachable = true;
    await chat.load();
    expect([chat.state.value, chat.state.error, chat.state.loading]).toEqual([
      null,
      "Moblin did not answer. Try again.",
      false,
    ]);
  });

  test("a Moblin without the chat requests can't be configured", async () => {
    const chat = createChat(async () => {
      throw new BackendError(
        409,
        "Moblin refused the change. Reload the chat settings and try again.",
      );
    });
    await chat.load();
    expect([chat.state.value, chat.state.error]).toEqual([
      null,
      "This Moblin can't be configured remotely.",
    ]);
  });

  test("a read-only viewer reads the chat but changes nothing", async () => {
    const { moblin, chat } = setUp(true);
    await chat.load();
    chat.edit((draft) => {
      draft.fontSize = 24;
    });
    await chat.flush();
    await vi.runAllTimersAsync();
    expect(chat.state.value?.fontSize).toBe(19);
    expect(kinds(moblin)).toEqual(["getChat", "getEditorOptions"]);
  });

  test("an edit made while the chat is being fetched is kept and sent", async () => {
    const { moblin, chat } = setUp();
    await chat.load();
    moblin.chat = { ...moblin.chat, enabled: false };
    const loading = chat.load();
    chat.edit((draft) => {
      draft.fontSize = 24;
    });
    await loading;
    await chat.flush();
    expect(chat.state.value?.fontSize).toBe(24);
    expect(moblin.chat.fontSize).toBe(24);
  });
});
