import { expect, test } from "vitest";
import { changeLines } from "./backups";

const nothing = {
  added: { count: 0, names: [] },
  removed: { count: 0, names: [] },
  changedCount: 0,
  changed: [],
  settings: [],
};

test("a backup that changes nothing has no lines", () => {
  expect(changeLines(nothing)).toEqual([]);
});

test("the changes of a restore are listed with what is left out counted", () => {
  expect(
    changeLines({
      added: { count: 1, names: ["Oslo"] },
      removed: { count: 22, names: ["Bergen", "Turku"] },
      changedCount: 2,
      changed: [
        { name: "Stockholm", fields: ["position", "public"] },
        { name: "Visby", fields: ["unknown"] },
      ],
      settings: ["tips", "sub_spins", "unknown"],
    }),
  ).toEqual([
    "1 place is added: Oslo",
    "22 places are removed: Bergen, Turku and 20 more",
    "2 places are changed: Stockholm (position, published), Visby (unknown)",
    "Tip page settings that change: Tips, Subscriber spins, unknown",
  ]);
});
