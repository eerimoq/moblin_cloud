import { expect, test } from "vitest";
import { formatDay } from "./format";

const now = new Date(2026, 11, 30, 12, 2);
const at = (...date: [number, number, number, number, number]) =>
  new Date(...date).getTime() / 1000;

test("a time earlier the same day is today", () => {
  expect(formatDay(at(2026, 11, 30, 0, 1), now)).toBe("today");
});

test("a time late the day before is yesterday", () => {
  expect(formatDay(at(2026, 11, 29, 23, 59), now)).toBe("yesterday");
});

test("an older day the same year has no year", () => {
  expect(formatDay(at(2026, 11, 28, 12, 0), now)).toBe("Dec 28");
});

test("a day of another year has its year", () => {
  expect(formatDay(at(2025, 2, 5, 12, 0), now)).toBe("Mar 5, 2025");
});
