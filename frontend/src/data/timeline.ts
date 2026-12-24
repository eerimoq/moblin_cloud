export const dayNumber = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / 86400000);

export const dayAt = (number: number) =>
  new Date(Math.floor(number) * 86400000).toISOString().slice(0, 10);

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
