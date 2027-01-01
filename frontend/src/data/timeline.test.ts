import { describe, expect, it } from "vitest";
import {
  clampedSpan,
  dayAfter,
  dayAt,
  dayBefore,
  dayNumber,
  timelineTicks,
  dayShares,
  monthAt,
  monthBars,
  monthDays,
  monthNumber,
  monthsOf,
  periodYears,
  placesIn,
  previousMonths,
  toggledMonths,
  yearMonths,
  placeBefore,
  releaseSpeed,
  storedSpeed,
  widestSpan,
  type Tick,
} from "./timeline";

const named = (ticks: Tick[]) => ticks.map((tick) => `${tick.kind} ${dayAt(tick.day)}`);

describe("dayNumber and dayAt", () => {
  it("count the days since 1970", () => {
    expect(dayNumber("1970-01-01")).toBe(0);
    expect(dayNumber("2024-03-01") - dayNumber("2024-02-28")).toBe(2);
    expect(dayAt(dayNumber("2026-12-21"))).toBe("2026-12-21");
  });

  it("is the day a time is in", () => {
    expect(dayAt(dayNumber("2026-12-21") + 0.99)).toBe("2026-12-21");
  });
});

describe("storedSpeed", () => {
  it("is the stored speed, or normal speed without a known one", () => {
    expect(storedSpeed("0.5")).toBe(0.5);
    expect(storedSpeed(null)).toBe(1);
    expect(storedSpeed("3")).toBe(1);
  });
});

describe("dayShares", () => {
  it("splits a day between the streamers with a place that started on it", () => {
    expect(dayShares([{ days: [1, 2] }, { days: [2, 3] }])).toEqual([
      [
        { day: 1, from: 0, to: 1 },
        { day: 2, from: 0, to: 0.5 },
      ],
      [
        { day: 2, from: 0.5, to: 1 },
        { day: 3, from: 0, to: 1 },
      ],
    ]);
  });
});

describe("timelineTicks", () => {
  it("has a tick a day when there is room", () => {
    expect(named(timelineTicks(dayNumber("2026-02-27"), dayNumber("2026-03-02"), 1))).toEqual([
      "day 2026-02-27",
      "day 2026-02-28",
      "day 2026-03-01",
      "day 2026-03-02",
    ]);
  });

  it("has a tick each Monday when days are too close", () => {
    expect(named(timelineTicks(dayNumber("2026-12-01"), dayNumber("2026-12-22"), 5))).toEqual([
      "day 2026-12-07",
      "day 2026-12-14",
      "day 2026-12-21",
    ]);
  });

  it("has a tick each month, the year at January", () => {
    expect(named(timelineTicks(dayNumber("2025-11-15"), dayNumber("2026-02-15"), 20))).toEqual([
      "month 2025-12-01",
      "year 2026-01-01",
      "month 2026-02-01",
    ]);
  });

  it("has a tick each quarter starting at January", () => {
    expect(named(timelineTicks(dayNumber("2025-02-01"), dayNumber("2026-02-01"), 60))).toEqual([
      "month 2025-04-01",
      "month 2025-07-01",
      "month 2025-10-01",
      "year 2026-01-01",
    ]);
  });

  it("has a tick each year or every few years", () => {
    expect(named(timelineTicks(dayNumber("2023-06-01"), dayNumber("2026-06-01"), 300))).toEqual([
      "year 2024-01-01",
      "year 2025-01-01",
      "year 2026-01-01",
    ]);
    expect(named(timelineTicks(dayNumber("2001-06-01"), dayNumber("2026-06-01"), 1500))).toEqual([
      "year 2005-01-01",
      "year 2010-01-01",
      "year 2015-01-01",
      "year 2020-01-01",
      "year 2025-01-01",
    ]);
  });

  it("includes a tick on the first day", () => {
    expect(named(timelineTicks(dayNumber("2026-01-01"), dayNumber("2026-01-20"), 20))).toEqual([
      "year 2026-01-01",
    ]);
  });
});

describe("dayAfter and dayBefore", () => {
  const days = [10, 20, 30];

  it("find the nearest day on either side", () => {
    expect(dayAfter(days, 20)).toBe(30);
    expect(dayAfter(days, 19.5)).toBe(20);
    expect(dayBefore(days, 20)).toBe(10);
    expect(dayBefore(days, 20.5)).toBe(20);
  });

  it("find nothing past the ends", () => {
    expect(dayAfter(days, 30)).toBeUndefined();
    expect(dayBefore(days, 10)).toBeUndefined();
  });
});

describe("placeBefore", () => {
  it("finds the day before the one that is shown", () => {
    expect(placeBefore([10, 20, 30], 30)).toBe(20);
    expect(placeBefore([10, 20, 30], 25.5)).toBe(10);
    expect(placeBefore([10, 20, 30], 20)).toBe(10);
  });

  it("finds nothing before the first", () => {
    expect(placeBefore([10, 20, 30], 15)).toBeUndefined();
    expect(placeBefore([10, 20, 30], 5)).toBeUndefined();
  });
});

describe("releaseSpeed", () => {
  it("is the speed of the last moves", () => {
    const moves = [
      { x: 500, time: 0 },
      { x: 100, time: 950 },
      { x: 140, time: 990 },
    ];
    expect(releaseSpeed(moves, 1000)).toBeCloseTo(0.8);
  });

  it("is nothing when held still before the release", () => {
    const moves = [
      { x: 100, time: 0 },
      { x: 200, time: 50 },
    ];
    expect(releaseSpeed(moves, 300)).toBe(0);
    expect(releaseSpeed([], 300)).toBe(0);
  });
});

describe("clampedSpan", () => {
  it("stays between two weeks and the widest span", () => {
    expect(clampedSpan(1, 700)).toBe(14);
    expect(clampedSpan(5000, 700)).toBe(widestSpan(700));
    expect(clampedSpan(Infinity, 700)).toBe(widestSpan(700));
    expect(clampedSpan(500, 700)).toBe(500);
  });

  it("shows two weeks of a short range", () => {
    expect(clampedSpan(500, 3)).toBe(14);
  });
});

describe("widestSpan", () => {
  it("has room for the range on both sides of its last day", () => {
    expect(widestSpan(100)).toBeCloseTo(220);
    expect(widestSpan(3)).toBe(14);
  });
});

const span = (first: string, last = first) => ({
  first: monthNumber(first),
  last: monthNumber(last),
});

describe("monthNumber and monthAt", () => {
  it.each(["2026-01", "2026-12", "1999-07"])("count %s and back", (month) => {
    expect(monthAt(monthNumber(month))).toBe(month);
  });
});

describe("monthDays and monthsOf", () => {
  it.each([
    ["2026-01", "2026-12", "2026-01-01", "2026-12-31"],
    ["2026-02", "2026-02", "2026-02-01", "2026-02-28"],
    ["2024-02", "2024-02", "2024-02-01", "2024-02-29"],
    ["2025-11", "2026-04", "2025-11-01", "2026-04-30"],
  ])("are the days from %s to %s and back", (first, last, from, to) => {
    expect(monthDays(span(first, last))).toEqual({ from, to });
    expect(monthsOf(from, to)).toEqual(span(first, last));
  });

  it.each([
    [undefined, undefined],
    ["2026-01-01", undefined],
    [undefined, "2026-12-31"],
    ["2026-01-02", "2026-01-31"],
    ["2024-02-01", "2024-02-28"],
    ["2026-03-01", "2026-01-31"],
  ])("are no whole months from %s to %s", (from, to) => {
    expect(monthsOf(from, to)).toBeNull();
  });
});

describe("previousMonths", () => {
  it.each([
    ["2027-01-01", "2026-12", 2026],
    ["2026-10-31", "2026-09", 2025],
  ])("are the calendar month and year before %s", (day, month, year) => {
    expect(previousMonths(day)).toEqual({ month: span(month), year: yearMonths(year) });
  });
});

describe("toggledMonths", () => {
  it("is the month, or its year when the month is picked already", () => {
    const month = monthNumber("2026-05");
    expect(toggledMonths(null, month)).toEqual(span("2026-05"));
    expect(toggledMonths(span("2026-05", "2026-06"), month)).toEqual(span("2026-05"));
    expect(toggledMonths(span("2026-05"), month)).toEqual(yearMonths(2026));
  });
});

const counts = [
  { first: "2024-12", last: "2025-02", count: 2 },
  { first: "2025-01", last: "2025-01", count: 6 },
];

describe("periodYears", () => {
  const first = (month: string | null) =>
    periodYears("2027-01-01", month === null ? null : [{ first: month, last: month, count: 1 }])[0];

  it("start with the first place, but are at least 3 and at most 10", () => {
    expect(first("2021-05")).toBe(2021);
    expect(first("2027-01")).toBe(2025);
    expect(first("1999-05")).toBe(2018);
    expect(first(null)).toBe(2018);
    expect(periodYears("2027-01-01", [])).toEqual([2025, 2026, 2027]);
  });
});

describe("placesIn and monthBars", () => {
  it("count a place of several months once in a period and in each of its bars", () => {
    expect(placesIn(counts, span("2025-01", "2025-12"))).toBe(8);
    expect(placesIn(counts, span("2025-02"))).toBe(2);
    expect(placesIn(counts, span("2025-03"))).toBe(0);
    expect(monthBars(counts, monthNumber("2025-01"), monthNumber("2025-03"))).toEqual([1, 0.25, 0]);
  });
});
