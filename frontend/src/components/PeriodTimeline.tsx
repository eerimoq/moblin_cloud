import { createEffect, createMemo, createSignal, onSettled } from "solid-js";
import { dateText, localDay, type When } from "../data/places";
import {
  carriedPeriod,
  dayAt,
  dayNumber,
  dayWithin,
  heldPeriod,
  middleOf,
  monthBars,
  monthNumber,
  monthsOf,
  monthStart,
  movable,
  movedPeriod,
  nextPeriod,
  periodMonths,
  periodWhen,
  pickedSpan,
  previousMonth,
  samePeriod,
  timelineView,
  whenPeriod,
  wholeSpan,
  type HeldPeriod,
  type MonthCount,
  type Months,
  type Period,
} from "../data/timeline";
import { language, t } from "../i18n";
import Timeline, { datedTimeline } from "./Timeline";
import { TimelineButton } from "./TimelineStrip";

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
  const carried = { ...timelineView };
  const [at, setAt] = createSignal(carried.day);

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
  const filledYears = createMemo(
    () =>
      props.counts &&
      new Set(
        bars().flatMap((bar, index) => (bar > 0 ? Math.floor((bounds().first + index) / 12) : [])),
      ),
  );
  const shown = () => {
    const period = passing();
    return period ? periodMonths(period) : picked();
  };
  const chosen = () => whenPeriod(props.when, props.range);
  const marked = () => passing() ?? chosen();
  const ended = () => {
    const period = marked();
    return period ? dayAt(period.to - 1) : today;
  };
  const whole = () => {
    const day = dayNumber(today);
    return { day, span: wholeSpan(day, props.range) };
  };
  const { strip, passing, setPassing } = datedTimeline({
    at,
    range: () => props.range,
    period: chosen,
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
    onPick: (period, fitted) => {
      if (fitted) {
        fitting = true;
      } else {
        landed = at();
      }
      props.onPick(periodWhen(props.range, period));
    },
    onFit: () => fit(),
    onCancel: () => {
      const day = carrying?.held?.rest ?? at();
      carrying = null;
      rest(day);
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
    const from = at();
    const zoom = strip.easedZoom(days);
    const move = (eased: number) => {
      setAt(from + (day - from) * eased);
      zoom(eased);
    };
    const done = () => {
      heading = null;
    };
    heading = day;
    strip.ease(move, done);
  };

  const place = () => {
    const days = marked();
    const usual = days
      ? { day: middleOf(days), span: Math.max((days.to - days.from) * 3, 456) }
      : whole();
    strip.stopGlide();
    heading = null;
    setAt(carried.span === null ? usual.day : carried.day);
    strip.zoomTo(carried.span ?? usual.span);
  };

  const rest = (day?: number) => {
    const days = marked();
    glideTo(dayWithin(props.range, day ?? (days ? middleOf(days) : at())), span());
  };

  const fit = () => {
    const days = marked();
    if (days) {
      glideTo(middleOf(days), pickedSpan(middleOf(days), days));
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

  const pickAllTime = () => {
    if (props.when.kind === "all") {
      touched = true;
      fit();
    } else {
      fitting = true;
      props.onPick({ kind: "all" });
    }
  };

  const pickYear = (year: Period) => {
    if (samePeriod(year, chosen())) {
      touched = true;
      fit();
    } else {
      fitting = true;
      pickPeriod(year);
    }
  };

  const settle = (period: Period, day: number) => {
    setPassing(null);
    if (samePeriod(period, chosen() ?? props.range)) {
      rest(day);
    } else {
      landed = day;
      props.onPick(periodWhen(props.range, period));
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
    const day = dayWithin(props.range, wanted);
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
    const from = at();
    strip.ease((eased) => pass(from + (day - from) * eased), land);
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
      pickPeriod(previousMonth(today));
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

  return (
    <Timeline
      strip={strip}
      label={t("Dates")}
      min={bounds().first}
      max={bounds().last}
      now={monthNumber(ended())}
      text={text()}
      onStripKeyDown={keyDown}
      isAllTime={props.when.kind === "all"}
      onAllTime={pickAllTime}
      period={chosen() ?? props.range}
      filledYears={filledYears()}
      onPickYear={pickYear}
      drawing={
        <>
          <path d={path(false)} class="fill-muted/50" />
          <path d={path(true)} class="fill-leaf" />
        </>
      }
      columns="grid-cols-[26%_repeat(2,minmax(0,1fr))]"
    >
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
    </Timeline>
  );
}
