import { describe, expect, test } from "vitest";
import {
  defaultMacroAction,
  macroActionIfBars,
  macroNameError,
  newMacro,
  normalizeMacros,
  type SettingsMacroAction,
} from "./moblinMacros";

const action = (): SettingsMacroAction => ({ ...defaultMacroAction("A"), function: "Snapshot" });

const ifAction = (runCount: number): SettingsMacroAction => ({
  ...defaultMacroAction("I"),
  function: "If",
  ifRunCount: runCount,
});

const levels = (actions: SettingsMacroAction[]) =>
  macroActionIfBars(actions).map((bars) => bars.map((bar) => bar.level));

const firsts = (actions: SettingsMacroAction[]) =>
  macroActionIfBars(actions).map((bars) => bars.map((bar) => bar.isFirst));

const lasts = (actions: SettingsMacroAction[]) =>
  macroActionIfBars(actions).map((bars) => bars.map((bar) => bar.isLast));

describe("macro if bars", () => {
  test("actions run by an if share its level", () => {
    const actions = [action(), ifAction(2), action(), action(), action()];
    expect(levels(actions)).toEqual([[], [0], [0], [0], []]);
    expect(firsts(actions)).toEqual([[], [true], [false], [false], []]);
    expect(lasts(actions)).toEqual([[], [false], [false], [true], []]);
  });

  test("nested ifs are one level apart", () => {
    const actions = [ifAction(3), ifAction(1), action(), action()];
    expect(levels(actions)).toEqual([[0], [0, 1], [0, 1], [0]]);
    expect(lasts(actions)).toEqual([[false], [false, false], [false, true], [true]]);
  });

  test("ifs running actions outside the outer if keep their own level", () => {
    expect(levels([ifAction(1), ifAction(2), action(), action()])).toEqual([[0], [0, 1], [1], [1]]);
  });

  test("ifs after each other are separate blocks on the same level", () => {
    const actions = [ifAction(1), action(), ifAction(1), action()];
    expect(levels(actions)).toEqual([[0], [0], [0], [0]]);
    expect(firsts(actions)).toEqual([[true], [false], [true], [false]]);
    expect(lasts(actions)).toEqual([[false], [true], [false], [true]]);
  });

  test("an if without actions to run has no bar", () => {
    expect(levels([ifAction(0), action()])).toEqual([[], []]);
  });

  test("an if running more actions than exist ends at the last action", () => {
    const actions = [action(), ifAction(10), action()];
    expect(levels(actions)).toEqual([[], [0], [0]]);
    expect(lasts(actions)).toEqual([[], [false], [true]]);
  });
});

describe("macros", () => {
  test("missing keys get Moblin's decode defaults and unknown keys are kept", () => {
    const [macro] = normalizeMacros([
      { id: "M1", name: "Intro", future: 1, actions: [{ id: "A1", function: "Delay", later: 2 }] },
    ]);
    expect([
      macro?.repeatCount,
      macro?.repeatMode,
      (macro as Record<string, unknown>).future,
    ]).toEqual([5, "off", 1]);
    expect(macro?.actions[0]).toEqual({
      ...defaultMacroAction("A1"),
      function: "Delay",
      later: 2,
    });
  });

  test("a reaction keeps Moblin's case", () => {
    const [macro] = normalizeMacros([
      { id: "M1", actions: [{ id: "A1", reaction: { poop: {} } }] },
    ]);
    expect(macro?.actions[0]?.reaction).toEqual({ poop: {} });
  });

  test("a new macro gets a unique name", () => {
    const first = newMacro([]);
    const second = newMacro([first]);
    expect([first.name, second.name, newMacro([first, second]).name]).toEqual([
      "My macro",
      "My macro 1",
      "My macro 2",
    ]);
  });

  test("names must be set and unique", () => {
    const macros = normalizeMacros([
      { id: "M1", name: "Intro" },
      { id: "M2", name: "Loop" },
    ]);
    expect([
      macroNameError("", macros[0]!, macros),
      macroNameError("Loop", macros[0]!, macros),
      macroNameError("Intro", macros[0]!, macros),
      macroNameError("Outro", macros[0]!, macros),
    ]).toEqual(["Empty names are not allowed.", "The name 'Loop' is already in use.", null, null]);
  });
});
