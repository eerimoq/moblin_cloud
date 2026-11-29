import { describe, expect, test } from "vitest";
import { createMacros } from "./store";
import { BackendError } from "../../data/backend";
import type { Control } from "../../data/account";

const kindOf = (control: Control) => Object.keys(control)[0];

const setUp = () => {
  const moblin = {
    macros: [{ id: "M1", name: "Intro", actions: [{ id: "A1", function: "Delay" }] }] as unknown[],
    refuse: false,
    sent: [] as Control[],
  };
  const request = async <T>(control: Control): Promise<T> => {
    moblin.sent.push(control);
    switch (kindOf(control)) {
      case "getMacros":
        return { macros: structuredClone(moblin.macros) } as T;
      case "getEditorOptions":
        return { options: { showAllSettings: true } } as T;
      case "updateMacros":
        if (moblin.refuse) {
          throw new BackendError(
            409,
            "Moblin refused the change. Reload the macros and try again.",
          );
        }
        moblin.macros = (control as { updateMacros: { macros: unknown[] } }).updateMacros.macros;
        return undefined as T;
      default:
        return undefined as T;
    }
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

  test("an edit is sent as all macros", async () => {
    const { moblin, macros } = setUp();
    await macros.load();
    macros.edit((draft) => {
      draft[0]!.actions[0]!.delay = 10;
      draft.push({ ...draft[0]!, id: "M2", name: "Loop", actions: [] });
    });
    await macros.flush();
    expect(moblin.macros).toMatchObject([
      { id: "M1", actions: [{ id: "A1", delay: 10 }] },
      { id: "M2", name: "Loop", actions: [] },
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
