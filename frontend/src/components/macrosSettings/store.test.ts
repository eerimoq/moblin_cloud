import { describe, expect, test, vi } from "vitest";
import { createMacros } from "./store";
import { defaultMacro, defaultMacroAction } from "../../data/moblinMacros";
import { BackendError } from "../../data/backend";
import type { Control } from "../../data/account";

const kindOf = (control: Control) => Object.keys(control)[0];

const setUp = () => {
  const moblin = {
    macros: [{ id: "M1", name: "Intro", actions: [{ id: "A1", function: "Delay" }] }] as unknown[],
    refuse: false,
    unreachable: null as string | null,
    sent: [] as Control[],
  };
  const idOf = (macro: unknown) => (macro as { id: string }).id;
  const request = async <T>(control: Control): Promise<T> => {
    moblin.sent.push(control);
    const kind = kindOf(control);
    const body = Object.values(control)[0] as { macro: unknown; id: string; ids: string[] };
    if (kind === "getMacros") {
      return { macros: structuredClone(moblin.macros) } as T;
    }
    if (kind === "getEditorOptions") {
      return { options: { showAllSettings: true } } as T;
    }
    if (kind === moblin.unreachable) {
      moblin.unreachable = null;
      throw new BackendError(502, "Moblin is not connected.");
    }
    if (moblin.refuse) {
      throw new BackendError(409, "Moblin refused the change. Reload the macros and try again.");
    }
    switch (kind) {
      case "createMacro":
        moblin.macros.push(body.macro);
        break;
      case "updateMacro":
        moblin.macros = moblin.macros.map((macro) =>
          idOf(macro) === idOf(body.macro) ? body.macro : macro,
        );
        break;
      case "deleteMacro":
        moblin.macros = moblin.macros.filter((macro) => idOf(macro) !== body.id);
        break;
      case "setMacrosOrder":
        moblin.macros = body.ids.map((id) => moblin.macros.find((macro) => idOf(macro) === id));
        break;
    }
    return undefined as T;
  };
  return { moblin, macros: createMacros(request) };
};

describe("macros store", () => {
  test("the macros are fetched with Moblin's defaults filled in and never sent back unchanged", async () => {
    const { moblin, macros } = setUp();
    await macros.load();
    expect(macros.state.value?.[0]?.actions[0]?.delay).toBe(3);
    await macros.flush();
    expect(moblin.sent.map(kindOf)).toEqual(["getMacros", "getEditorOptions"]);
  });

  test("each changed, created and deleted macro is sent on its own and the order last", async () => {
    const { moblin, macros } = setUp();
    moblin.macros.push({ id: "M2", name: "Loop", actions: [] }, { id: "M3", name: "Old" });
    await macros.load();
    moblin.sent = [];
    macros.edit((draft) => {
      draft[0]!.actions[0]!.delay = 10;
      draft.pop();
      draft.unshift({ ...draft[0]!, id: "M4", name: "New", actions: [] });
    });
    await macros.flush();
    expect(moblin.sent).toMatchObject([
      { deleteMacro: { id: "M3" } },
      { createMacro: { macro: { id: "M4", name: "New" } } },
      { updateMacro: { macro: { id: "M1", actions: [{ id: "A1", delay: 10 }] } } },
      { setMacrosOrder: { ids: ["M4", "M1", "M2"] } },
    ]);
    expect(moblin.macros).toMatchObject([{ id: "M4" }, { id: "M1" }, { id: "M2" }]);
  });

  test("an action is only sent with the fields its function uses", async () => {
    const { moblin, macros } = setUp();
    await macros.load();
    moblin.sent = [];
    macros.edit((draft) => {
      draft[0]!.actions[0]!.function = "Mute";
      draft[0]!.actions.push(defaultMacroAction("A2"));
      draft.push({
        ...defaultMacro("M2"),
        actions: [{ ...defaultMacroAction("A3"), function: "Scene" }],
      });
    });
    await macros.flush();
    expect(moblin.sent).toEqual([
      {
        createMacro: {
          macro: {
            ...defaultMacro("M2"),
            actions: [{ id: "A3", function: "Scene", sceneId: null }],
          },
        },
      },
      {
        updateMacro: {
          macro: {
            ...defaultMacro("M1"),
            name: "Intro",
            actions: [
              { id: "A1", function: "Mute", mute: true },
              { id: "A2", function: null },
            ],
          },
        },
      },
    ]);
  });

  test("what Moblin took before it could not be reached is not sent again", async () => {
    vi.useFakeTimers();
    const { moblin, macros } = setUp();
    await macros.load();
    moblin.sent = [];
    moblin.unreachable = "updateMacro";
    macros.edit((draft) => {
      draft[0]!.name = "Outro";
      draft.push({ ...draft[0]!, id: "M2", name: "Loop", actions: [] });
    });
    await macros.flush();
    await vi.advanceTimersByTimeAsync(5000);
    await macros.flush();
    vi.useRealTimers();
    expect(moblin.sent.map(kindOf)).toEqual(["createMacro", "updateMacro", "updateMacro"]);
    expect(moblin.macros).toMatchObject([
      { id: "M1", name: "Outro" },
      { id: "M2", name: "Loop" },
    ]);
  });

  test("a refused update takes Moblin's macros", async () => {
    const { moblin, macros } = setUp();
    await macros.load();
    moblin.refuse = true;
    macros.edit((draft) => {
      draft[0]!.actions[0]!.delay = 61;
    });
    await macros.flush();
    expect(macros.state.value?.[0]?.actions[0]?.delay).toBe(3);
    expect(macros.state.error).toBe("Moblin refused the change. Reload the macros and try again.");
  });
});
