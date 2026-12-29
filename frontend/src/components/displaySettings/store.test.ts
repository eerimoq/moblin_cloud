import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createDisplay } from "./store";
import { BackendError } from "../../data/backend";
import type { Control } from "../../data/account";

type Moblin = {
  display: Record<string, unknown>;
  refuse: boolean;
  sent: Control[];
};

const refusal = "Moblin refused the change. Reload the display settings and try again.";

const kindOf = (control: Control) => Object.keys(control)[0];

const setUp = (readOnly = false) => {
  const moblin: Moblin = {
    display: {
      vibrate: true,
      buttons: [
        { id: "A", type: "Torch", page: 1 },
        { id: "B", type: "Mute", page: 2 },
      ],
    },
    refuse: false,
    sent: [],
  };
  const request = async <T>(control: Control): Promise<T> => {
    moblin.sent.push(control);
    switch (kindOf(control)) {
      case "getDisplay":
        return { display: structuredClone(moblin.display) } as T;
      case "getEditorOptions":
        return { options: { showAllSettings: true } } as T;
      case "updateDisplay":
        if (moblin.refuse) {
          throw new BackendError(409, refusal);
        }
        moblin.display = (
          control as { updateDisplay: { display: Record<string, unknown> } }
        ).updateDisplay.display;
        return undefined as T;
      default:
        return undefined as T;
    }
  };
  const display = createDisplay(request, () => readOnly);
  return { moblin, display };
};

const kinds = (moblin: Moblin) => moblin.sent.map(kindOf);

describe("display store", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("the display is fetched and never sent back unchanged", async () => {
    const { moblin, display } = setUp();
    await display.load();
    expect(display.state.value).toMatchObject({
      vibrate: true,
      lowBitrateWarning: true,
      show: { chat: true },
    });
    await display.flush();
    expect(kinds(moblin)).toEqual(["getDisplay", "getEditorOptions"]);
  });

  test("an edit sends the whole display", async () => {
    const { moblin, display } = setUp();
    await display.load();
    display.edit((draft) => {
      draft.show.chat = false;
      draft.buttons[1].page = 3;
    });
    await display.flush();
    expect(kinds(moblin).slice(2)).toEqual(["updateDisplay"]);
    expect(moblin.display).toMatchObject({
      vibrate: true,
      show: { chat: false, viewers: true },
      buttons: [
        { id: "A", type: "Torch", page: 1 },
        { id: "B", type: "Mute", page: 3 },
      ],
    });
  });

  test("a refused update takes Moblin's display and is not retried", async () => {
    const { moblin, display } = setUp();
    await display.load();
    moblin.refuse = true;
    display.edit((draft) => {
      draft.buttons[0].enabled = false;
    });
    await display.flush();
    expect([display.state.value?.buttons[0].enabled, display.state.error]).toEqual([true, refusal]);
    const sent = moblin.sent.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(moblin.sent.length).toBe(sent);
  });

  test("a Moblin without the display requests can't be configured", async () => {
    const display = createDisplay(async () => {
      throw new BackendError(409, refusal);
    });
    await display.load();
    expect([display.state.value, display.state.error]).toEqual([
      null,
      "This Moblin can't be configured remotely.",
    ]);
  });

  test("a read-only viewer reads the display but changes nothing", async () => {
    const { moblin, display } = setUp(true);
    await display.load();
    display.edit((draft) => {
      draft.vibrate = false;
    });
    await display.flush();
    await vi.runAllTimersAsync();
    expect(display.state.value?.vibrate).toBe(true);
    expect(kinds(moblin)).toEqual(["getDisplay", "getEditorOptions"]);
  });
});
