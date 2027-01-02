import type { When } from "./places";

export const dayNumber = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / 86400000);

export const dayAt = (number: number) =>
  new Date(Math.floor(number) * 86400000).toISOString().slice(0, 10);

export type Months = { first: number; last: number };

export type MonthCount = { first: string; last: string; count: number };

export const monthNumber = (day: string) =>
  Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;

export function monthsOf(from?: string, to?: string): Months | null {
  if (from === undefined || to === undefined || from > to) {
    return null;
  }
  const months = { first: monthNumber(from), last: monthNumber(to) };
  const whole = monthsPeriod(months);
  return whole.from === dayNumber(from) && whole.to === dayNumber(to) + 1 ? months : null;
}

export function previousMonth(day: string): Period {
  const month = monthNumber(day) - 1;
  return monthsPeriod({ first: month, last: month });
}

export const monthStart = (month: number) =>
  Date.UTC(Math.floor(month / 12), month % 12, 1) / 86400000;

export function calendarDays(month: number, firstWeekday: number) {
  const start = monthStart(month);
  const before = (((start + 4 - firstWeekday) % 7) + 7) % 7;
  return Array.from({ length: 42 }, (_, index) => start - before + index);
}

export const shiftedMonths = ({ first, last }: Months, by: number): Months => {
  const size = last - first + 1;
  return { first: first + by * size, last: last + by * size };
};

export function monthBounds(
  day: string,
  spans: { first: string; last: string }[],
  picked: Months | null,
): Months {
  const now = monthNumber(day);
  const firsts = spans.map(({ first }) => monthNumber(first));
  const lasts = spans.map(({ last }) => monthNumber(last));
  const most = now + 120;
  return {
    first: Math.min(now - 12, picked?.first ?? now, ...firsts),
    last: Math.min(most, Math.max(now, picked?.last ?? now, ...lasts)),
  };
}

export function monthBars(counts: MonthCount[], first: number, last: number) {
  const bars = Array.from({ length: last - first + 1 }, () => 0);
  for (const entry of counts) {
    const to = Math.min(last, monthNumber(entry.last));
    for (let month = Math.max(first, monthNumber(entry.first)); month <= to; month++) {
      bars[month - first] += entry.count;
    }
  }
  const most = Math.max(1, ...bars);
  return bars.map((count) => (count === 0 ? 0 : Math.max(0.05, count / most)));
}

export type Tick = { day: number; kind: "day" | "month" | "year" };

const tickSteps: { kind: Tick["kind"]; count: number; days: number }[] = [
  { kind: "day", count: 1, days: 1 },
  { kind: "day", count: 2, days: 2 },
  { kind: "day", count: 7, days: 7 },
  { kind: "month", count: 1, days: 28 },
  { kind: "month", count: 3, days: 89 },
  { kind: "month", count: 6, days: 181 },
  { kind: "year", count: 1, days: 365 },
  { kind: "year", count: 2, days: 730 },
  { kind: "year", count: 5, days: 1826 },
  { kind: "year", count: 10, days: 3652 },
  { kind: "year", count: 25, days: 9131 },
  { kind: "year", count: 100, days: 36524 },
];

export function dayShares(marks: { days: number[] }[]) {
  const owners = new Map<number, number[]>();
  for (const [index, { days }] of marks.entries()) {
    for (const day of days) {
      owners.set(day, [...(owners.get(day) ?? []), index]);
    }
  }
  return marks.map(({ days }, index) =>
    days.map((day) => {
      const sharing = owners.get(day) ?? [index];
      const from = sharing.indexOf(index);
      return { day, from: from / sharing.length, to: (from + 1) / sharing.length };
    }),
  );
}

export function timelineTicks(from: number, to: number, room: number): Tick[] {
  const step = tickSteps.find((step) => step.days >= room) ?? tickSteps[tickSteps.length - 1];
  const ticks: Tick[] = [];
  if (step.kind === "day") {
    const first = Math.ceil((from - 4) / step.count) * step.count + 4;
    for (let day = first; day <= to; day += step.count) {
      ticks.push({ day, kind: "day" });
    }
    return ticks;
  }
  const months = step.kind === "month" ? step.count : step.count * 12;
  const firstMonth = monthNumber(dayAt(from));
  for (let month = Math.floor(firstMonth / months) * months; ; month += months) {
    const day = monthStart(month);
    if (day > to) {
      return ticks;
    }
    if (day >= from) {
      ticks.push({ day, kind: month % 12 === 0 ? "year" : "month" });
    }
  }
}

export const dayAfter = (days: number[], at: number) => days.find((day) => day > at);

export const dayBefore = (days: number[], at: number) => days.filter((day) => day < at).pop();

export const placeBefore = (days: number[], at: number) => {
  const shown = dayBefore(days, Math.floor(at) + 1);
  return shown === undefined ? undefined : dayBefore(days, shown);
};

export function releaseSpeed(moves: { x: number; time: number }[], now: number) {
  const recent = moves.filter(({ time }) => now - time <= 100);
  return recent.length > 1
    ? (recent[recent.length - 1].x - recent[0].x) / Math.max(16, now - recent[0].time)
    : 0;
}

type Finger = { x: number; y: number };

export function heldFingers() {
  const fingers = new Map<number, Finger>();
  return {
    press: (id: number, x: number, y: number) => {
      fingers.set(id, { x, y });
    },
    move: (id: number, x: number, y: number) => {
      if (!fingers.has(id)) {
        return false;
      }
      fingers.set(id, { x, y });
      return true;
    },
    lift: (id: number) => fingers.delete(id),
    count: () => fingers.size,
    single: (): Finger | null => (fingers.size === 1 ? [...fingers.values()][0] : null),
    spread: (): number | null => {
      if (fingers.size !== 2) {
        return null;
      }
      const [one, other] = [...fingers.values()];
      return Math.max(16, Math.abs(one.x - other.x));
    },
  };
}

export type Period = { from: number; to: number };

export type Edge = "from" | "to";

export const dayWithin = ({ from, to }: Period, day: number) =>
  Math.max(from, Math.min(to - 1, day));

export const heldDay = (day: number, at: number, reach: number) =>
  Math.max(at - reach, Math.min(at + reach, day));

export const samePeriod = (one: Period | null, other: Period | null) =>
  one?.from === other?.from && one?.to === other?.to;

export const monthsPeriod = ({ first, last }: Months): Period => ({
  from: monthStart(first),
  to: monthStart(last + 1),
});

export const periodMonths = ({ from, to }: Period) => monthsOf(dayAt(from), dayAt(to - 1));

export function movable(period: Period, { from, to }: Period, by: number) {
  return Math.max(Math.min(0, from - period.from), Math.min(Math.max(0, to - period.to), by));
}

export function movedPeriod({ from, to }: Period, by: number): Period {
  const days = Math.round(by);
  return { from: from + days, to: to + days };
}

export const middleOf = ({ from, to }: Period) => (from + to) / 2;

export type HeldPeriod = { period: Period; anchor: number; rest: number };

export function heldPeriod(period: Period, range: Period, at: number, rest: number): HeldPeriod {
  const middle = middleOf(period);
  const waits = at > middle ? period.to >= range.to : period.from <= range.from;
  return waits ? { period, anchor: middle, rest: middle } : { period, anchor: at, rest };
}

export function carriedPeriod({ period, anchor, rest }: HeldPeriod, range: Period, day: number) {
  const wanted = day - anchor;
  const by = movable(period, range, wanted);
  const moved = movedPeriod(period, by);
  return { period: moved, rest: by === wanted ? rest + moved.from - period.from : day };
}

export const yearPeriod = (year: number) =>
  monthsPeriod({ first: year * 12, last: year * 12 + 11 });

export function yearOf(period: Period | null) {
  const year = period && Number(dayAt(period.from).slice(0, 4));
  return year !== null && samePeriod(period, yearPeriod(year)) ? year : null;
}

export function yearsOf({ from, to }: Period) {
  const first = Number(dayAt(from).slice(0, 4));
  const last = Number(dayAt(to - 1).slice(0, 4));
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

export function nextPeriod(period: Period, by: 1 | -1): Period {
  const months = periodMonths(period);
  return months
    ? monthsPeriod(shiftedMonths(months, by))
    : movedPeriod(period, by * (period.to - period.from));
}

export const edgeLimits = (edge: Edge, days: Period, range: Period): Period =>
  edge === "from"
    ? { from: range.from, to: days.to > range.from ? Math.min(days.to, range.to) : range.to }
    : { from: days.from < range.to ? Math.max(days.from, range.from) : range.from, to: range.to };

export function trimmedPeriod({ from, to }: Period, edge: Edge, at: number, range: Period): Period {
  const day = Math.max(range.from, Math.min(range.to, Math.round(at)));
  return edge === "from"
    ? { from: Math.min(to - 1, day), to }
    : { from, to: Math.max(from + 1, day) };
}

export function steppedEnd(stops: number[], { from, to }: Period, by: 1 | -1): Period | null {
  const last = dayBefore(stops, to);
  const next = by > 0 ? dayAfter(stops, to - 1) : last && dayBefore(stops, last);
  return next === undefined || next < from ? null : { from, to: next + 1 };
}

export const whenPeriod = (when: When, range: Period): Period | null =>
  when.kind === "dates" && (when.from || when.to)
    ? {
        from: when.from ? dayNumber(when.from) : range.from,
        to: when.to ? dayNumber(when.to) + 1 : range.to,
      }
    : null;

export const periodWhen = (range: Period, { from, to }: Period): When =>
  from <= range.from && to >= range.to
    ? { kind: "all" }
    : { kind: "dates", from: dayAt(from), to: dayAt(to - 1) };

export type Wheeled = { x: number; y: number; time: number; along: "time" | "zoom" | null };

export function wheeledAlong(before: Wheeled | null, x: number, y: number, time: number): Wheeled {
  const passed = before ? time - before.time : Infinity;
  const kept = Math.exp(-passed / 80);
  const across = (before?.x ?? 0) * kept + x;
  const down = (before?.y ?? 0) * kept + y;
  const held = passed > 250 ? null : (before?.along ?? null);
  const [most, least] = [
    Math.max(Math.abs(across), Math.abs(down)),
    Math.min(Math.abs(across), Math.abs(down)),
  ];
  const clear = held === null ? most > 3 : most > 8 && most > least * 3;
  const along = Math.abs(across) > Math.abs(down) ? "time" : "zoom";
  return { x: across, y: down, time, along: clear ? along : held };
}

export const playSpeeds = [0.25, 0.5, 1, 2, 4];

export const storedSpeed = (stored: string | null) =>
  playSpeeds.find((speed) => String(speed) === stored) ?? 1;

const narrowestSpan = 14;

export const timelineView: { span: number | null; day: number; width: number } = {
  span: null,
  day: 0,
  width: 0,
};

export const widestSpan = (range: number, carried: number | null = null) =>
  Math.max(narrowestSpan, range * 2.2, carried ?? 0);

export const wholeSpan = (day: number, { from, to }: Period) =>
  Math.max(day - from, to - day) * 2.1;

export const pickedSpan = (day: number, period: Period) => wholeSpan(day, period) * 2;

export const clampedSpan = (span: number, range: number, carried: number | null = null) =>
  Math.max(narrowestSpan, Math.min(widestSpan(range, carried), span));
