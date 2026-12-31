import { expect, test } from "vitest";
import { failureRows, kindRows, toolRows, type ToolCount } from "./toolCalls";

const tools: ToolCount[] = [
  { name: "get_settings", kind: "chat", done: 3, failed: { offline: 1 } },
  { name: "list_pages", done: 4, failed: {} },
  { name: "get_settings", done: 0, failed: { "invalid-arguments": 2, offline: 1 } },
  { name: "get_settings", kind: "audio", done: 1, failed: {} },
  { name: "select", kind: "scene", done: 4, failed: { "moblin-timeout": 4 } },
];

test("a tool's kinds are one row, most called first", () => {
  expect(toolRows(tools)).toEqual([
    {
      name: "get_settings",
      calls: 8,
      failed: 4,
      share: 0.4,
      failures: [
        ["invalid-arguments", 2],
        ["offline", 2],
      ],
    },
    { name: "select", calls: 8, failed: 4, share: 0.4, failures: [["moblin-timeout", 4]] },
    { name: "list_pages", calls: 4, failed: 0, share: 0.2, failures: [] },
  ]);
});

test("only the calls with a kind are split by kind", () => {
  expect(
    kindRows([
      { name: "get_settings", kind: "chat", done: 3, failed: { offline: 1 } },
      { name: "get_settings", done: 0, failed: { "invalid-arguments": 2 } },
      { name: "get_settings", kind: "audio", done: 4, failed: {} },
      { name: "select", kind: "scene", done: 4, failed: { "moblin-timeout": 4 } },
    ]),
  ).toEqual([
    {
      name: "select · scene",
      calls: 8,
      failed: 4,
      share: 0.5,
      failures: [["moblin-timeout", 4]],
    },
    { name: "get_settings · audio", calls: 4, failed: 0, share: 0.25, failures: [] },
    { name: "get_settings · chat", calls: 4, failed: 1, share: 0.25, failures: [["offline", 1]] },
  ]);
});

test("no calls are no rows", () => {
  expect(toolRows([])).toEqual([]);
  expect(kindRows([])).toEqual([]);
  expect(failureRows({}, 0)).toEqual([]);
});

test("the failure reasons have their share of all calls", () => {
  expect(failureRows({ offline: 1, "moblin-timeout": 3 }, 4)).toEqual([
    { reason: "moblin-timeout", count: 3, share: 0.375 },
    { reason: "offline", count: 1, share: 0.125 },
  ]);
});
