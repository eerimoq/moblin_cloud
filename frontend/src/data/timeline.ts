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

export const toggledMonths = (picked: Months | null, month: number): Months =>
  picked?.first === month && picked.last === month
    ? yearMonths(Math.floor(month / 12))
    : { first: month, last: month };

export function periodYears(day: string, counts: MonthCount[] | null) {
  const latest = Number(day.slice(0, 4));
  const earliest = counts
    ? Math.min(latest - 2, ...counts.map(({ last }) => Number(last.slice(0, 4))))
    : 0;
  const first = Math.max(latest - 9, earliest);
  return Array.from({ length: latest - first + 1 }, (_, index) => first + index);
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

export const playSpeeds = [0.25, 0.5, 1, 2, 4];

export const storedSpeed = (stored: string | null) =>
  playSpeeds.find((speed) => String(speed) === stored) ?? 1;

export const narrowestSpan = 14;

export const widestSpan = (range: number) => Math.max(narrowestSpan, range * 2.2);

export const clampedSpan = (span: number, range: number) =>
  Math.max(narrowestSpan, Math.min(widestSpan(range), span));
