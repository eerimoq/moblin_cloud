import { expect, test } from "vitest";
import { formatDayAndHour } from "./format";

const now = new Date(2026, 11, 30, 12, 2);
const at = (...date: [number, number, number, number, number]) =>
  new Date(...date).getTime() / 1000;

test("a time earlier the same day is today", () => {
  expect(formatDayAndHour(at(2026, 11, 30, 0, 1), now)).toBe("today at 12 AM");
});

test("a time late the day before is yesterday", () => {
  expect(formatDayAndHour(at(2026, 11, 29, 23, 59), now)).toBe("yesterday at 11 PM");
});

test("an older day the same year has no year", () => {
  expect(formatDayAndHour(at(2026, 11, 28, 12, 0), now)).toBe("Dec 28 at 12 PM");
});

test("a day of another year has its year", () => {
  expect(formatDayAndHour(at(2025, 2, 5, 14, 5), now)).toBe("Mar 5, 2025 at 2 PM");
});
