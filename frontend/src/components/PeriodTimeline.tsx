import { createEffect, createMemo, createSignal, onSettled } from "solid-js";
import { dateText, localDay, type When } from "../data/places";
import {
  carriedPeriod,
  dayAt,
  dayNumber,
  heldPeriod,
  isWithin,
  middleOf,
  monthBars,
  monthNumber,
  monthEdge,
  monthsOf,
  monthStart,
  previousMonths,
  monthsPeriod,
  movable,
  movedPeriod,
  nextPeriod,
  samePeriod,
  timelineView,
  wholeSpan,
  type HeldPeriod,
  type MonthCount,
  type Months,
  type Period,
} from "../data/timeline";
import { language, t } from "../i18n";
import {
  isMotionReduced,
  TimelineBox,
  TimelineButton,
  TimelineShortcut,
  TimelineStrip,
  timelineStrip,
  type Edge,
} from "./TimelineStrip";

const longMonth = new Intl.DateTimeFormat(language, {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const shortMonth = new Intl.DateTimeFormat(language, {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const monthTime = (month: number) => monthStart(month) * 86400000;

const sameMonths = (one: Months | null, other: Months | null) =>
  one?.first === other?.first && one?.last === other?.last;

function monthsText(months: Months) {
  const { first, last } = months;
  if (first === last) {
    return longMonth.format(monthTime(first));
  }
  return first % 12 === 0 && last === first + 11
    ? String(first / 12)
    : shortMonth.formatRange(monthTime(first), monthTime(last));
}

function whenText(when: When) {
  if (when.kind !== "dates") {
    return t("All time");
  }
  if (when.from && when.to) {
    return dateText(when.from, language, when.to);
  }
  return when.from
    ? `${t("From")} ${dateText(when.from, language)}`
    : when.to
      ? `${t("To")} ${dateText(when.to, language)}`
      : t("Dates");
}

export default function PeriodTimeline(props: {
  when: When;
  counts: MonthCount[] | null;
  range: Period;
  known: boolean;
  onPick: (when: When) => void;
}) {
  let touched = false;
  let fitting = false;
  let landed: number | undefined;
  let heading: number | null = null;
  let carrying: {
    held: HeldPeriod | null;
    carried: { period: Period; rest: number } | null;
  } | null = null;
  let wheeling: number | undefined;
  const today = localDay(new Date());
  const previous = previousMonths(today);
  const carried = { ...timelineView };
  const [at, setAt] = createSignal(carried.day);
  const [passing, setPassing] = createSignal<Period | null>(null);

  const picked = createMemo(
    () => (props.when.kind === "dates" ? monthsOf(props.when.from, props.when.to) : null),
    { equals: sameMonths },
  );
  const first = () => props.range.from;
  const last = () => props.range.to;
  const bounds = createMemo(
    () => ({ first: monthNumber(dayAt(first())), last: monthNumber(dayAt(last() - 1)) }),
    { equals: sameMonths },
  );
  const bars = createMemo(() => monthBars(props.counts ?? [], bounds().first, bounds().last));
  const shown = () => {
    const period = passing();
    return period ? monthsOf(dayAt(period.from), dayAt(period.to - 1)) : picked();
  };
  const clamped = (day: number) => Math.max(first(), Math.min(last() - 1, day));
  const chosen = (): Period | null => {
    if (props.when.kind !== "dates") {
      return null;
    }
    const { from, to } = props.when;
    return from || to
      ? { from: from ? dayNumber(from) : first(), to: to ? dayNumber(to) + 1 : last() }
      : null;
  };
  const marked = () => passing() ?? chosen();
  const edges = () => marked() ?? (props.when.kind === "all" ? props.range : null);
  const whole = () => {
    const day = dayNumber(today);
    return { day, span: wholeSpan(day, props.range) };
  };
  const strip = timelineStrip({
    at,
    range: () => props.range,
    edges,
    startSpan: () => whole().span,
    onPress: () => {
      touched = true;
      if (carrying) {
        strip.stopGlide();
        clearTimeout(wheeling);
        land();
      }
    },
    onWheel: () => {
      touched = true;
      if (carrying) {
        clearTimeout(wheeling);
        wheeling = window.setTimeout(land, 250);
      }
    },
    onTimeStart: (day) => begin(day),
    onTime: (day) => pass(day),
    onTimeEnd: (day, speed) => coast(day - (speed * 200) / strip.perDay()),
    onEdge: (edge, day) => setPassing(trimmed(edge, day)),
    onEdgeEnd: () => trim(),
    onCancel: () => {
      if (passing()) {
        const day = carrying?.held?.rest ?? at();
        carrying = null;
        setPassing(null);
        rest(day);
      }
    },
  });
  const { width, span, x } = strip;

  const path = (wanted: boolean) => {
    const { from, to } = strip.shaded();
    const [start, end] = [x(from), x(to)];
    return bars()
      .flatMap((height, index) => {
        const month = bounds().first + index;
        const left = x(monthStart(month));
        const right = x(monthStart(month + 1));
        if (height === 0 || right < 0 || left > width()) {
          return [];
        }
        const edge = Math.max(left + 1, right - (right - left > 4 ? 1 : 0));
        const top = (49 - height * 29).toFixed(1);
        const parts = wanted
          ? [[Math.max(left, start), Math.min(edge, end)]]
          : [
              [left, Math.min(edge, start)],
              [Math.max(left, end), edge],
            ];
        return parts
          .filter(([from, to]) => to > from)
          .map(([from, to]) => `M${from.toFixed(1)} 49V${top}H${to.toFixed(1)}V49Z`);
      })
      .join("");
  };
  const text = () => {
    const months = shown();
    const period = passing();
    return months
      ? monthsText(months)
      : period
        ? dateText(dayAt(period.from), language, dayAt(period.to - 1))
        : whenText(props.when);
  };

  const glideTo = (day: number, days: number) => {
    const from = { at: at(), span: span() };
    const move = (eased: number) => {
      setAt(from.at + (day - from.at) * eased);
      strip.zoomTo(from.span * (days / from.span) ** eased);
    };
    const done = () => {
      heading = null;
    };
    heading = day;
    if (isMotionReduced()) {
      strip.stopGlide();
      move(1);
      done();
    } else {
      strip.ease(move, done);
    }
  };

  const place = () => {
    const days = marked();
    const length = days ? days.to - days.from : 0;
    strip.stopGlide();
    heading = null;
    const wanted = carried.span ?? (days ? Math.max(length * 3, 456) : whole().span);
    setAt(carried.span !== null ? carried.day : days ? middleOf(days) : whole().day);
    strip.zoomTo(wanted);
  };

  const rest = (day?: number) => {
    const days = marked();
    glideTo(clamped(day ?? (days ? middleOf(days) : at())), span());
  };

  const fit = () => {
    const days = marked();
    if (days) {
      const length = days.to - days.from;
      const widest = Math.max(length * 8, 456);
      glideTo(middleOf(days), strip.limited(Math.max(length * 3, Math.min(widest, span()))));
    } else {
      glideTo(whole().day, strip.limited(whole().span));
    }
  };

  createEffect(
    () => ({ when: props.when, bounds: bounds(), known: props.known }),
    (now, before) => {
      if (before === undefined || (!touched && now.when === before.when)) {
        place();
        touched = now.known;
      } else if (now.when !== before.when) {
        touched = true;
        if (fitting) {
          fit();
        } else {
          rest(landed);
        }
        fitting = false;
        landed = undefined;
      }
    },
  );

  const pickPeriod = ({ from, to }: Period) =>
    props.onPick({ kind: "dates", from: dayAt(from), to: dayAt(to - 1) });

  const pick = (months: Months | null) =>
    months ? pickPeriod(monthsPeriod(months)) : props.onPick({ kind: "all" });

  const isPicked = (months: Months | null) =>
    months ? sameMonths(months, picked()) : props.when.kind === "all";

  const pickFitted = (months: Months | null) => {
    if (isPicked(months)) {
      touched = true;
      fit();
    } else {
      fitting = true;
      pick(months);
    }
  };

  const settle = (period: Period, day: number) => {
    setPassing(null);
    if (samePeriod(period, chosen() ?? props.range)) {
      rest(day);
    } else {
      landed = day;
      pickPeriod(period);
    }
  };

  const begin = (from: number) => {
    const period = chosen();
    const held = period && heldPeriod(period, props.range, from, heading ?? from);
    heading = null;
    carrying = { held, carried: null };
    return carrying;
  };

  const pass = (wanted: number) => {
    const current = carrying ?? begin(at());
    const day = clamped(wanted);
    setAt(day);
    if (current.held) {
      current.carried = carriedPeriod(current.held, props.range, day);
      setPassing(current.carried.period);
    }
  };

  const land = () => {
    const carried = carrying?.carried;
    carrying = null;
    if (carried) {
      settle(carried.period, carried.rest);
    }
  };

  const coast = (day: number) => {
    if (isMotionReduced()) {
      land();
      return;
    }
    const from = at();
    strip.ease((eased) => pass(from + (day - from) * eased), land);
  };

  const trimmed = (edge: Edge, day: number): Period | null => {
    const days = edges();
    if (!days) {
      return null;
    }
    const { from, to } = days;
    const at = monthStart(monthEdge(Math.max(first(), Math.min(last(), day))));
    return edge === "from"
      ? { from: at < to ? at : monthStart(monthNumber(dayAt(to - 1))), to }
      : { from, to: at > from ? at : monthStart(monthNumber(dayAt(from)) + 1) };
  };

  const trim = () => {
    const period = passing();
    if (period) {
      settle(period, isWithin(period, at(), span() / 2) ? middleOf(period) : at());
    }
  };

  const beside = (by: 1 | -1) => {
    const period = chosen();
    if (!period) {
      return null;
    }
    const next = nextPeriod(period, by);
    const moved = next.from - period.from;
    const allowed = movable(period, props.range, moved);
    const kept = allowed === moved ? next : movedPeriod(period, allowed);
    return samePeriod(kept, period) ? null : kept;
  };
  const pickBeside = (by: 1 | -1) => {
    const next = beside(by);
    if (next) {
      pickPeriod(next);
    }
  };

  const keyDown = (event: KeyboardEvent) => {
    const by = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    if (by === 0 || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    event.preventDefault();
    const now = chosen();
    if (!now) {
      pick(previous.month);
    } else if (event.shiftKey) {
      const month = monthNumber(dayAt(now.to));
      const to = monthStart(by > 0 || monthStart(month) === now.to ? month + by : month);
      if (to > now.from && to <= last()) {
        pickPeriod({ from: now.from, to });
      }
    } else {
      pickBeside(by);
    }
  };

  onSettled(() => () => clearTimeout(wheeling));

  const shortcut = (name: string, months: Months | null) => (
    <TimelineShortcut name={name} on={isPicked(months)} onPress={() => pickFitted(months)} />
  );

  return (
    <TimelineBox columns="grid-cols-[repeat(3,minmax(0,1fr))_repeat(2,2.625rem)] lg:grid-cols-[repeat(3,minmax(0,1fr))_repeat(2,4rem)]">
      <TimelineStrip
        strip={strip}
        label={t("Dates")}
        min={bounds().first}
        max={bounds().last}
        now={shown()?.last ?? monthNumber(today)}
        text={text()}
        onKeyDown={keyDown}
      >
        <path d={path(false)} class="fill-muted/50" />
        <path d={path(true)} class="fill-leaf" />
      </TimelineStrip>
      {shortcut(t("All time"), null)}
      {shortcut(t("Last year"), previous.year)}
      {shortcut(t("Last month"), previous.month)}
      <TimelineButton
        name={t("Previous")}
        icon="chevron-left"
        disabled={beside(-1) === null}
        onPress={() => pickBeside(-1)}
      />
      <TimelineButton
        name={t("Next")}
        icon="chevron-right"
        disabled={beside(1) === null}
        onPress={() => pickBeside(1)}
      />
    </TimelineBox>
  );
}
