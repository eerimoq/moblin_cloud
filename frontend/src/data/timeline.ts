import type { When } from "./places";

export const dayNumber = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / 86400000);

export const dayAt = (number: number) =>
  new Date(Math.floor(number) * 86400000).toISOString().slice(0, 10);

export type Months = { first: number; last: number };

export type MonthCount = { first: string; last: string; count: number };

export const monthNumber = (day: string) =>
  Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;

export const monthAt = (number: number) =>
  `${Math.floor(number / 12)}-${String((number % 12) + 1).padStart(2, "0")}`;

export const monthDays = ({ first, last }: Months) => ({
  from: `${monthAt(first)}-01`,
  to: new Date(Date.UTC(Math.floor(last / 12), (last % 12) + 1, 0)).toISOString().slice(0, 10),
});

export function monthsOf(from?: string, to?: string): Months | null {
  if (from === undefined || to === undefined || from > to) {
    return null;
  }
  const months = { first: monthNumber(from), last: monthNumber(to) };
  const days = monthDays(months);
  return days.from === from && days.to === to ? months : null;
}

export const yearMonths = (year: number): Months => ({ first: year * 12, last: year * 12 + 11 });

export function previousMonths(day: string) {
  const month = monthNumber(day) - 1;
  return {
    month: { first: month, last: month },
    year: yearMonths(Number(day.slice(0, 4)) - 1),
  };
}

export const monthStart = (month: number) =>
  Date.UTC(Math.floor(month / 12), month % 12, 1) / 86400000;

export function monthEdge(day: number) {
  const month = monthNumber(dayAt(day));
  const start = monthStart(month);
  return day - start > (monthStart(month + 1) - start) / 2 ? month + 1 : month;
}

export const shiftedMonths = ({ first, last }: Months, by: number): Months => {
  const size = last - first + 1;
  return { first: first + by * size, last: last + by * size };
};

export function monthsAround(month: number, size: number): Months {
  if (size === 12) {
    return yearMonths(Math.floor(month / 12));
  }
  const first = month - Math.floor((size - 1) / 2);
  return { first, last: first + size - 1 };
}

export function monthBounds(
  day: string,
  counts: MonthCount[] | null,
  picked: Months | null,
): Months {
  const now = monthNumber(day);
  const firsts = (counts ?? []).map(({ first }) => monthNumber(first));
  const lasts = (counts ?? []).map(({ last }) => monthNumber(last));
  const most = now + 120;
  return {
    first: Math.min(now - 12, picked?.first ?? now, ...firsts),
    last: Math.min(most, Math.max(now, picked?.last ?? now, ...lasts)),
  };
}

export const placesIn = (counts: MonthCount[], months: Months) =>
  counts
    .filter(
      ({ first, last }) => monthNumber(first) <= months.last && monthNumber(last) >= months.first,
    )
    .reduce((sum, { count }) => sum + count, 0);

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
  const start = new Date(Math.floor(from) * 86400000);
  const months = step.kind === "month" ? step.count : step.count * 12;
  const firstMonth = start.getUTCFullYear() * 12 + start.getUTCMonth();
  for (let month = Math.floor(firstMonth / months) * months; ; month += months) {
    const day = Date.UTC(Math.floor(month / 12), month % 12, 1) / 86400000;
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

export type Period = { from: number; to: number };

export const samePeriod = (one: Period | null, other: Period | null) =>
  one?.from === other?.from && one?.to === other?.to;

export const monthsPeriod = ({ first, last }: Months): Period => ({
  from: monthStart(first),
  to: monthStart(last + 1),
});

const periodMonths = ({ from, to }: Period) => monthsOf(dayAt(from), dayAt(to - 1));

const isYear = (months: Months | null) =>
  months !== null && months.first % 12 === 0 && months.last === months.first + 11;

export function movable(period: Period, range: Period, by: number) {
  const { from, to } = isYear(periodMonths(period))
    ? monthsPeriod({
        first: yearMonths(Number(dayAt(range.from).slice(0, 4))).first,
        last: yearMonths(Number(dayAt(range.to - 1).slice(0, 4))).last,
      })
    : range;
  return Math.max(Math.min(0, from - period.from), Math.min(Math.max(0, to - period.to), by));
}

export function movedPeriod(period: Period, by: number): Period {
  const months = periodMonths(period);
  if (!months) {
    const days = Math.round(by);
    return { from: period.from + days, to: period.to + days };
  }
  const size = months.last - months.first + 1;
  const month = monthEdge(period.from + by);
  const first = isYear(months) ? Math.round(month / 12) * 12 : month;
  return monthsPeriod({ first, last: first + size - 1 });
}

export function nextPeriod(period: Period, by: 1 | -1): Period {
  const months = periodMonths(period);
  return months
    ? monthsPeriod(shiftedMonths(months, by))
    : movedPeriod(period, by * (period.to - period.from));
}

export function trimmedPeriod(
  { from, to }: Period,
  edge: "from" | "to",
  at: number,
  first: number,
  last: number,
): Period {
  const day = Math.max(first, Math.min(last, Math.round(at)));
  return edge === "from"
    ? { from: Math.min(to - 1, day), to }
    : { from, to: Math.max(from + 1, day) };
}

export function steppedEnd(stops: number[], { from, to }: Period, by: 1 | -1): Period | null {
  const last = dayBefore(stops, to);
  const next = by > 0 ? dayAfter(stops, to - 1) : last && dayBefore(stops, last);
  return next === undefined || next < from ? null : { from, to: next + 1 };
}

export const periodWhen = (range: Period, { from, to }: Period): When =>
  from <= range.from && to >= range.to
    ? { kind: "visited" }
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

export const narrowestSpan = 14;

export const timelineView: { span: number | null; day: number; width: number } = {
  span: null,
  day: 0,
  width: 0,
};

export const widestSpan = (range: number, carried: number | null = null) =>
  Math.max(narrowestSpan, range * 2.2, carried ?? 0);

export const clampedSpan = (span: number, range: number, carried: number | null = null) =>
  Math.max(narrowestSpan, Math.min(widestSpan(range, carried), span));
