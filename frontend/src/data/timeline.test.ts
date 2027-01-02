import { describe, expect, it } from "vitest";
import {
  calendarDays,
  edgeLimits,
  carriedPeriod,
  clampedSpan,
  dayAfter,
  dayAt,
  dayBefore,
  dayNumber,
  heldDay,
  heldFingers,
  heldPeriod,
  timelineTicks,
  dayShares,
  monthBars,
  monthBounds,
  monthsPeriod,
  monthNumber,
  monthsOf,
  monthStart,
  movable,
  movedPeriod,
  nextPeriod,
  previousMonth,
  shiftedMonths,
  yearOf,
  yearPeriod,
  yearsOf,
  placeBefore,
  releaseSpeed,
  storedSpeed,
  periodWhen,
  steppedEnd,
  trimmedPeriod,
  wheeledAlong,
  widestSpan,
  type Tick,
  type Wheeled,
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

  it("stretches to a zoom carried over", () => {
    expect(clampedSpan(5000, 700, 4000)).toBe(4000);
    expect(clampedSpan(1000, 700, 400)).toBe(1000);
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

describe("monthsOf", () => {
  it.each([
    ["2026-01", "2026-12", "2026-01-01", "2026-12-31"],
    ["2026-02", "2026-02", "2026-02-01", "2026-02-28"],
    ["2024-02", "2024-02", "2024-02-01", "2024-02-29"],
    ["2025-11", "2026-04", "2025-11-01", "2026-04-30"],
  ])("are the months from %s to %s", (first, last, from, to) => {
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

describe("previousMonth", () => {
  it.each([
    ["2027-01-01", "2026-12"],
    ["2026-10-31", "2026-09"],
  ])("is the calendar month before %s", (day, month) => {
    expect(previousMonth(day)).toEqual(monthsPeriod(span(month)));
  });
});

describe("shiftedMonths", () => {
  it("are as many months before or after", () => {
    expect(shiftedMonths(span("2026-01"), -1)).toEqual(span("2025-12"));
    expect(shiftedMonths(span("2026-01", "2026-12"), 1)).toEqual(span("2027-01", "2027-12"));
    expect(shiftedMonths(span("2026-01", "2026-03"), -1)).toEqual(span("2025-10", "2025-12"));
  });
});

describe("a moved period", () => {
  const dates = (from: string, to: string) => ({ from: dayNumber(from), to: dayNumber(to) + 1 });

  it("keeps its length in days", () => {
    expect(movedPeriod(dates("2026-03-10", "2026-06-20"), 5.2)).toEqual(
      dates("2026-03-15", "2026-06-25"),
    );
    expect(movedPeriod(dates("2026-01-01", "2026-12-31"), -31)).toEqual(
      dates("2025-12-01", "2026-11-30"),
    );
    expect(movedPeriod(dates("2026-01-01", "2026-12-31"), 0.4)).toEqual(
      dates("2026-01-01", "2026-12-31"),
    );
  });

  it("stays in the range", () => {
    const range = dates("2008-12-01", "2027-05-31");
    const days = dates("2027-01-10", "2027-05-20");
    expect(movable(days, range, 400)).toBe(11);
    expect(movable(days, range, 5)).toBe(5);
    expect(movable(dates("2027-04-01", "2027-06-30"), range, 10)).toBe(0);
    expect(movable(dates("2026-01-01", "2026-12-31"), range, 900)).toBe(151);
  });

  it("is followed by one just as long", () => {
    expect(nextPeriod(dates("2026-03-10", "2026-03-19"), 1)).toEqual(
      dates("2026-03-20", "2026-03-29"),
    );
    expect(nextPeriod(dates("2026-01-01", "2026-01-31"), 1)).toEqual(
      dates("2026-02-01", "2026-02-28"),
    );
  });
});

describe("a carried period", () => {
  const range = { from: 0, to: 1000 };
  const days = { from: 400, to: 600 };

  it("moves with the strip, at its place beside the middle", () => {
    const held = heldPeriod(days, range, 450, 450);
    expect(carriedPeriod(held, range, 550)).toEqual({ period: { from: 500, to: 700 }, rest: 550 });
    expect(carriedPeriod(held, range, 450.4)).toEqual({ period: days, rest: 450 });
  });

  it("stops at the ends of the range while the strip goes on to them", () => {
    const held = heldPeriod(days, range, 500, 500);
    expect(carriedPeriod(held, range, 999)).toEqual({ period: { from: 800, to: 1000 }, rest: 999 });
    expect(carriedPeriod(held, range, 0)).toEqual({ period: { from: 0, to: 200 }, rest: 0 });
  });

  it("waits at an end for the strip to come back to its middle", () => {
    const last = heldPeriod({ from: 800, to: 1000 }, range, 999, 999);
    expect(carriedPeriod(last, range, 950)).toEqual({
      period: { from: 800, to: 1000 },
      rest: 950,
    });
    expect(carriedPeriod(last, range, 850)).toEqual({ period: { from: 750, to: 950 }, rest: 850 });
    const first = heldPeriod({ from: 0, to: 200 }, range, 0, 0);
    expect(carriedPeriod(first, range, 60)).toEqual({ period: { from: 0, to: 200 }, rest: 60 });
    expect(carriedPeriod(first, range, 150)).toEqual({ period: { from: 50, to: 250 }, rest: 150 });
  });

  it("goes on to where the strip was going when it was taken hold of", () => {
    const held = heldPeriod(days, range, 450, 500);
    expect(carriedPeriod(held, range, 460)).toEqual({ period: { from: 410, to: 610 }, rest: 510 });
  });

  it("never moves when it is the whole range", () => {
    const held = heldPeriod(range, range, 300, 300);
    expect(carriedPeriod(held, range, 20)).toEqual({ period: range, rest: 20 });
    expect(carriedPeriod(held, range, 980)).toEqual({ period: range, rest: 980 });
  });
});

describe("heldDay", () => {
  it("is the day itself in view and the side of the view beyond it", () => {
    expect(heldDay(95, 100, 10)).toBe(95);
    expect(heldDay(20, 100, 10)).toBe(90);
    expect(heldDay(300, 100, 10)).toBe(110);
  });
});

describe("edgeLimits", () => {
  const range = { from: 100, to: 200 };

  it("end at the other edge, and never outside the range", () => {
    expect(edgeLimits("from", { from: 120, to: 150 }, range)).toEqual({ from: 100, to: 150 });
    expect(edgeLimits("to", { from: 120, to: 150 }, range)).toEqual({ from: 120, to: 200 });
    expect(edgeLimits("from", { from: 120, to: 900 }, range)).toEqual(range);
  });

  it("are the whole range when the other edge leaves nothing", () => {
    expect(edgeLimits("from", { from: 20, to: 50 }, range)).toEqual(range);
    expect(edgeLimits("to", { from: 900, to: 950 }, range)).toEqual(range);
  });
});

describe("calendarDays", () => {
  it.each([
    ["2026-12", 1, "2026-11-30"],
    ["2026-12", 7, "2026-11-29"],
    ["2026-06", 1, "2026-06-01"],
    ["1969-12", 1, "1969-12-01"],
  ])("are the weeks of %s starting on weekday %i", (month, weekday, first) => {
    const days = calendarDays(monthNumber(month), weekday);
    expect(dayAt(days[0])).toBe(first);
    expect(days).toHaveLength(42);
  });
});

describe("monthStart", () => {
  it("is the day a month starts", () => {
    expect(dayAt(monthStart(monthNumber("2026-12")))).toBe("2026-12-01");
  });
});

const counts = [
  { first: "2024-12", last: "2025-02", count: 2 },
  { first: "2025-01", last: "2025-01", count: 6 },
];

describe("years", () => {
  it("are all years of a period", () => {
    expect(yearsOf(monthsPeriod(span("2025-06", "2026-12")))).toEqual([2025, 2026]);
    expect(yearsOf(monthsPeriod(span("2025-06", "2027-01")))).toEqual([2025, 2026, 2027]);
  });

  it("are picked only when the period is exactly one", () => {
    expect(yearOf(yearPeriod(2026))).toBe(2026);
    expect(yearOf(monthsPeriod(span("2026-01", "2026-11")))).toBeNull();
    expect(yearOf(monthsPeriod(span("2026-02", "2027-01")))).toBeNull();
    expect(yearOf(null)).toBeNull();
  });
});

describe("monthBounds", () => {
  const places = (...months: string[]) =>
    months.map((month) => ({ first: month, last: month, count: 1 }));

  it("have every place, and at least the last year", () => {
    expect(monthBounds("2027-01-01", [], null)).toEqual(span("2026-01", "2027-01"));
    expect(monthBounds("2027-01-01", places("2008-12", "2027-05"), null)).toEqual(
      span("2008-12", "2027-05"),
    );
  });

  it("have the picked months, and at most 10 years ahead", () => {
    expect(monthBounds("2027-01-01", [], span("1999-01", "1999-12")).first).toBe(
      monthNumber("1999-01"),
    );
    expect(monthBounds("2027-01-01", places("9999-12"), null).last).toBe(monthNumber("2037-01"));
  });
});

describe("monthBars", () => {
  it("counts a place of several months in each of its bars", () => {
    expect(monthBars(counts, monthNumber("2025-01"), monthNumber("2025-03"))).toEqual([1, 0.25, 0]);
  });
});

describe("a streamer's period", () => {
  const stops = [100, 110, 120];
  const all = { from: 100, to: 121 };

  it("is trimmed to whole days, within the places and never to nothing", () => {
    expect(trimmedPeriod(all, "from", 104.6, all)).toEqual({ from: 105, to: 121 });
    expect(trimmedPeriod(all, "from", 500, all)).toEqual({ from: 120, to: 121 });
    expect(trimmedPeriod(all, "to", 20, all)).toEqual({ from: 100, to: 101 });
    expect(trimmedPeriod(all, "to", 500, all)).toEqual(all);
  });

  it("steps its end a place at a time", () => {
    expect(steppedEnd(stops, all, -1)).toEqual({ from: 100, to: 111 });
    expect(steppedEnd(stops, { from: 100, to: 105 }, 1)).toEqual({ from: 100, to: 111 });
    expect(steppedEnd(stops, all, 1)).toBeNull();
    expect(steppedEnd(stops, { from: 115, to: 121 }, -1)).toBeNull();
  });

  it("is no dates when it is the whole range", () => {
    expect(periodWhen(all, all)).toEqual({ kind: "all" });
    expect(periodWhen(all, { from: 105, to: 121 })).toEqual({
      kind: "dates",
      from: dayAt(105),
      to: dayAt(120),
    });
  });
});

describe("wheeledAlong", () => {
  const along = (moves: [number, number][], from: Wheeled | null = null) => {
    let wheeled = from;
    return moves.map(([x, y]) => {
      wheeled = wheeledAlong(wheeled, x, y, (wheeled?.time ?? 0) + 16);
      return wheeled.along;
    });
  };
  const sideways: [number, number][] = [
    [-8, 3],
    [-14, -4],
    [-3, 6],
    [-20, 5],
    [-4, -9],
    [-10, 3],
    [-2, 2],
    [-1, 1],
    [0, 1],
    [0, 1],
  ];

  it("keeps to the way a crooked scroll started", () => {
    expect(new Set(along(sideways))).toEqual(new Set(["time"]));
    expect(new Set(along(sideways.map(([x, y]) => [y, x])))).toEqual(new Set(["zoom"]));
  });

  it("waits for a few pixels", () => {
    expect(along([[1, 1]])).toEqual([null]);
  });

  it("turns without a pause when the scroll clearly does", () => {
    const down: [number, number][] = Array.from({ length: 12 }, () => [1, 9]);
    expect(along([...sideways, ...down]).at(-1)).toBe("zoom");
    const right: [number, number][] = Array.from({ length: 12 }, () => [9, 1]);
    expect(along([...down, ...right]).at(-1)).toBe("time");
  });
});

describe("heldFingers", () => {
  it("has a single finger while one is down", () => {
    const fingers = heldFingers();
    fingers.press(1, 100, 30);
    expect(fingers.move(1, 120, 35)).toBe(true);
    expect(fingers.single()).toEqual({ x: 120, y: 35 });
    expect(fingers.spread()).toBe(null);
  });

  it("has the sideways spread of two fingers, whatever their heights", () => {
    const fingers = heldFingers();
    fingers.press(1, 100, 30);
    fingers.press(2, 260, 5);
    expect(fingers.single()).toBe(null);
    expect(fingers.spread()).toBe(160);
    fingers.move(2, 105, 60);
    expect(fingers.spread()).toBe(16);
  });

  it("has neither with three fingers", () => {
    const fingers = heldFingers();
    fingers.press(1, 100, 30);
    fingers.press(2, 260, 30);
    fingers.press(3, 300, 30);
    expect(fingers.single()).toBe(null);
    expect(fingers.spread()).toBe(null);
  });

  it("goes back to the finger that stays when the other is lifted", () => {
    const fingers = heldFingers();
    fingers.press(1, 100, 30);
    fingers.press(2, 260, 30);
    expect(fingers.lift(1)).toBe(true);
    expect(fingers.lift(1)).toBe(false);
    expect(fingers.single()).toEqual({ x: 260, y: 30 });
    expect(fingers.count()).toBe(1);
  });

  it("ignores a move of a finger that was never pressed", () => {
    const fingers = heldFingers();
    expect(fingers.move(7, 10, 10)).toBe(false);
    expect(fingers.count()).toBe(0);
  });

  it("takes the next finger for a pinch when a lift never arrives", () => {
    const fingers = heldFingers();
    fingers.press(1, 4, 30);
    fingers.press(2, 200, 30);
    expect(fingers.single()).toBe(null);
    expect(fingers.spread()).toBe(196);
    fingers.move(2, 300, 30);
    expect(fingers.spread()).toBe(296);
    fingers.move(2, 300, 60);
    expect(fingers.spread()).toBe(296);
  });
});
