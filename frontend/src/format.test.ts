import { expect, test } from "vitest";
import { formatAgo } from "./format";

const now = new Date(2026, 11, 30, 12, 2).getTime();
const at = (...date: [number, number, number, number, number]) =>
  new Date(...date).getTime() / 1000;

test("a time less than a minute ago is just now", () => {
  expect(formatAgo(at(2026, 11, 30, 12, 1) + 1, now)).toBe("just now");
});

test("a time after now is just now", () => {
  expect(formatAgo(at(2026, 11, 30, 12, 3), now)).toBe("just now");
});

test("a time less than an hour ago is in minutes", () => {
  expect(formatAgo(at(2026, 11, 30, 12, 1), now)).toBe("1 minute ago");
  expect(formatAgo(at(2026, 11, 30, 11, 3), now)).toBe("59 minutes ago");
});

test("a time less than a day ago is in whole hours", () => {
  expect(formatAgo(at(2026, 11, 30, 11, 2), now)).toBe("1 hour ago");
  expect(formatAgo(at(2026, 11, 29, 12, 3), now)).toBe("23 hours ago");
});

test("a time less than 30 days ago is in whole days", () => {
  expect(formatAgo(at(2026, 11, 29, 12, 2), now)).toBe("1 day ago");
  expect(formatAgo(at(2026, 11, 1, 11, 0), now)).toBe("29 days ago");
});

test("a time less than a year ago is in months of 30 days", () => {
  expect(formatAgo(at(2026, 10, 30, 12, 2), now)).toBe("1 month ago");
  expect(formatAgo(at(2026, 0, 10, 12, 2), now)).toBe("11 months ago");
});

test("an older time is in years of 365 days", () => {
  expect(formatAgo(at(2025, 11, 30, 12, 2), now)).toBe("1 year ago");
  expect(formatAgo(at(2024, 2, 5, 14, 5), now)).toBe("2 years ago");
});
