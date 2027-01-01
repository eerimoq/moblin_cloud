import { createEffect, createMemo, createSignal, For, onSettled, Show } from "solid-js";
import { dateText, localDay, type When } from "../data/places";
import {
  dayAt,
  dayNumber,
  monthBars,
  monthBounds,
  monthNumber,
  monthEdge,
  monthsOf,
  monthStart,
  placesIn,
  previousMonths,
  releaseSpeed,
  monthsPeriod,
  movable,
  movedPeriod,
  nextPeriod,
  samePeriod,
  timelineTicks,
  timelineView,
  wheeledAlong,
  type MonthCount,
  type Months,
  type Period,
  type Wheeled,
} from "../data/timeline";
import { language, t } from "../i18n";
import { TimelineButton, tickText } from "./MapTimeline";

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
    return when.kind === "visited" ? t("All time") : when.kind === "all" ? t("All") : t("Planned");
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
  every: MonthCount[] | null;
  onPick: (when: When) => void;
}) {
  let box!: HTMLDivElement;
  let strip!: HTMLDivElement;
  let drag: {
    x: number;
    y: number;
    at: number;
    span: number;
    edge: "from" | "to" | null;
    along: "time" | "zoom" | "edge" | null;
  } | null = null;
  let pinch: { distance: number; span: number } | null = null;
  const touches = new Map<number, { x: number; y: number }>();
  let moves: { x: number; time: number }[] = [];
  let gliding = 0;
  let touched = false;
  let fitting = false;
  let landed = 0;
  let heading: number | null = null;
  let origin: { at: number; period: Period | null; beside: number } | null = null;
  let wheeling: number | undefined;
  let wheeled: Wheeled | null = null;
  const today = localDay(new Date());
  const previous = previousMonths(today);
  const [width, setWidth] = createSignal(timelineView.width);
  const carried = { ...timelineView };
  const [at, setAt] = createSignal(carried.day);
  const [zoom, setZoom] = createSignal(carried.span ?? 365);
  const [passing, setPassing] = createSignal<Period | null>(null);

  const picked = createMemo(
    () => (props.when.kind === "dates" ? monthsOf(props.when.from, props.when.to) : null),
    { equals: sameMonths },
  );
  const bounds = createMemo(() => monthBounds(today, props.every, picked()), {
    equals: sameMonths,
  });
  const first = () => monthStart(bounds().first);
  const last = () => monthStart(bounds().last + 1);
  const bars = createMemo(() => monthBars(props.counts ?? [], bounds().first, bounds().last));
  const shown = () => {
    const period = passing();
    return period ? monthsOf(dayAt(period.from), dayAt(period.to - 1)) : picked();
  };
  const perDay = () => width() / zoom();
  const x = (day: number) => width() / 2 + (day - at()) * perDay();

  const clamped = (day: number) => Math.max(first(), Math.min(last() - 1, day));
  const clampedZoom = (days: number) =>
    Math.max(
      Math.min(90, carried.span ?? 90),
      Math.min(Math.max(365, (last() - first()) * 2.2, carried.span ?? 0), days),
    );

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
  const edges = () =>
    marked() ??
    (props.when.kind === "visited" || props.when.kind === "all"
      ? { from: first(), to: last() }
      : null);
  const clear = () => edges() ?? { from: first(), to: last() };
  const path = (wanted: boolean) => {
    const { from, to } = clear();
    const [start, end] = props.when.kind === "planned" ? [0, 0] : [x(from), x(to)];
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
  const ticks = createMemo(() =>
    width() > 0
      ? timelineTicks(at() - zoom() / 2, at() + zoom() / 2, Math.max(28, 48 / perDay())).map(
          (tick) => ({ day: tick.day, x: x(tick.day), text: tickText(tick) }),
        )
      : [],
  );

  const text = () => {
    const months = shown();
    const period = passing();
    return months
      ? monthsText(months)
      : period
        ? dateText(dayAt(period.from), language, dayAt(period.to - 1))
        : whenText(props.when);
  };
  const count = () => {
    const months = shown();
    if (!months || !props.counts) {
      return null;
    }
    const places = placesIn(props.counts, months);
    return places === 1
      ? t("1 place")
      : t("{count} places", { count: places.toLocaleString(language) });
  };

  const stopGlide = () => {
    cancelAnimationFrame(gliding);
    gliding = 0;
  };

  const glideTo = (day: number, days: number) => {
    stopGlide();
    heading = day;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setAt(day);
      setZoom(days);
      heading = null;
      return;
    }
    const from = { at: at(), zoom: zoom() };
    const started = performance.now();
    const tick = (now: number) => {
      const passed = Math.max(0, Math.min(1, (now - started) / 350));
      const eased = 1 - (1 - passed) ** 3;
      setAt(from.at + (day - from.at) * eased);
      setZoom(from.zoom * (days / from.zoom) ** eased);
      if (passed < 1) {
        gliding = requestAnimationFrame(tick);
      } else {
        gliding = 0;
        heading = null;
      }
    };
    gliding = requestAnimationFrame(tick);
  };

  const whole = () => {
    const day = dayNumber(today);
    return { day, span: Math.max(day - first(), last() - day) * 2.1 };
  };

  const place = () => {
    const days = marked();
    const length = days ? days.to - days.from : 0;
    stopGlide();
    heading = null;
    const span = carried.span ?? (days ? Math.max(length * 3, 456) : whole().span);
    setAt(carried.span !== null ? carried.day : days ? (days.from + days.to) / 2 : whole().day);
    setZoom(clampedZoom(span));
  };

  const rest = (beside = 0) => {
    const days = marked();
    glideTo(days ? clamped((days.from + days.to) / 2) - beside : clamped(at()), zoom());
  };

  const fit = () => {
    const days = marked();
    if (days) {
      const length = days.to - days.from;
      const widest = Math.max(length * 8, 456);
      glideTo(
        (days.from + days.to) / 2,
        clampedZoom(Math.max(length * 3, Math.min(widest, zoom()))),
      );
    } else {
      glideTo(whole().day, clampedZoom(whole().span));
    }
  };

  createEffect(
    () => ({ when: props.when, bounds: bounds(), known: props.every !== null }),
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
        landed = 0;
      }
    },
  );

  createEffect(
    () => ({ span: zoom(), day: at() }),
    (view) => {
      Object.assign(timelineView, view);
    },
  );

  const pickPeriod = ({ from, to }: Period) =>
    props.onPick({ kind: "dates", from: dayAt(from), to: dayAt(to - 1) });

  const pick = (months: Months | null) =>
    months ? pickPeriod(monthsPeriod(months)) : props.onPick({ kind: "visited" });

  const isPicked = (months: Months | null) =>
    months ? sameMonths(months, picked()) : props.when.kind === "visited";

  const pickFitted = (months: Months | null) => {
    if (isPicked(months)) {
      touched = true;
      fit();
    } else {
      fitting = true;
      pick(months);
    }
  };

  const middleOf = ({ from, to }: Period) => (from + to) / 2;

  const begin = (from: number) => {
    const period = chosen();
    origin = { at: from, period, beside: period ? middleOf(period) - (heading ?? from) : 0 };
    heading = null;
    return origin;
  };

  const pass = (day: number) => {
    const { at: start, period } = origin ?? begin(at());
    if (!period) {
      setAt(clamped(day));
      return;
    }
    const by = movable(period, { from: first(), to: last() }, day - start);
    setAt(start + by);
    setPassing(movedPeriod(period, by));
  };

  const land = () => {
    const period = passing();
    const beside = origin?.beside ?? 0;
    origin = null;
    setPassing(null);
    if (period && !samePeriod(period, chosen())) {
      landed = beside;
      pickPeriod(period);
    } else if (period) {
      rest(beside);
    }
  };

  const coast = (day: number) => {
    stopGlide();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      land();
      return;
    }
    const from = at();
    const started = performance.now();
    const tick = (now: number) => {
      const passed = Math.max(0, Math.min(1, (now - started) / 350));
      pass(from + (day - from) * (1 - (1 - passed) ** 3));
      gliding = requestAnimationFrame(passed < 1 ? tick : land);
    };
    gliding = requestAnimationFrame(tick);
  };

  const trimmed = (edge: "from" | "to", day: number): Period | null => {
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
    setPassing(null);
    if (period && !samePeriod(period, chosen() ?? { from: first(), to: last() })) {
      pickPeriod(period);
    } else {
      rest();
    }
  };

  const beside = (by: 1 | -1) => {
    const period = chosen();
    if (!period) {
      return null;
    }
    const next = nextPeriod(period, by);
    const moved = next.from - period.from;
    const allowed = movable(period, { from: first(), to: last() }, moved);
    const kept = allowed === moved ? next : movedPeriod(period, allowed);
    return samePeriod(kept, period) ? null : kept;
  };
  const pickBeside = (by: 1 | -1) => {
    const next = beside(by);
    if (next) {
      pickPeriod(next);
    }
  };

  const distance = () => {
    const [one, other] = [...touches.values()];
    return Math.max(16, Math.abs(one.x - other.x));
  };

  const hold = (edge: "from" | "to" | null = null) => {
    moves = [];
    const [touch] = touches.values();
    drag =
      touches.size === 1
        ? {
            ...touch,
            at: (edge && edges()?.[edge]) ?? at(),
            span: zoom(),
            edge,
            along: null,
          }
        : null;
    pinch = touches.size === 2 ? { distance: distance(), span: zoom() } : null;
  };

  const release = (event: PointerEvent, keep: boolean) => {
    if (!touches.delete(event.pointerId)) {
      return;
    }
    const held = drag;
    const speed = releaseSpeed(moves, event.timeStamp);
    hold();
    if (touches.size > 0) {
      return;
    }
    if (held?.along === "edge" && held.edge && keep) {
      trim();
    } else if (held?.along === "time" && keep) {
      coast(held.at - (event.clientX - held.x + speed * 200) / perDay());
    } else if (passing()) {
      origin = null;
      setPassing(null);
      rest();
    }
  };

  const wheel = (event: WheelEvent) => {
    event.preventDefault();
    touched = true;
    stopGlide();
    const pixels = event.deltaMode === 0 ? 1 : 20;
    wheeled = wheeledAlong(wheeled, event.deltaX * pixels, event.deltaY * pixels, event.timeStamp);
    const along = event.ctrlKey ? "zoom" : wheeled.along;
    if (along === "time") {
      pass(at() + (event.deltaX * pixels) / perDay());
    } else if (along === "zoom") {
      setZoom(
        clampedZoom(zoom() * Math.exp(event.deltaY * pixels * (event.ctrlKey ? 0.01 : 0.002))),
      );
    }
    if (origin) {
      clearTimeout(wheeling);
      wheeling = window.setTimeout(land, 250);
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

  const scale = (factor: number) => {
    touched = true;
    glideTo(heading ?? at(), clampedZoom(zoom() * factor));
  };

  onSettled(() => {
    const measure = () => {
      timelineView.width = strip.clientWidth;
      setWidth(strip.clientWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(strip);
    strip.addEventListener("wheel", wheel, { passive: false });
    const keepUnselected = (event: Event) => event.preventDefault();
    box.addEventListener("touchstart", keepUnselected, { passive: false });
    box.addEventListener("selectstart", keepUnselected);
    return () => {
      stopGlide();
      clearTimeout(wheeling);
      observer.disconnect();
      strip.removeEventListener("wheel", wheel);
      box.removeEventListener("touchstart", keepUnselected);
      box.removeEventListener("selectstart", keepUnselected);
    };
  });

  const shortcut = (name: string, months: Months | null) => (
    <button
      type="button"
      aria-pressed={isPicked(months) ? "true" : "false"}
      class="group min-w-0 bg-card text-[12px] leading-tight lg:text-[13px] font-semibold text-muted hover:text-ink aria-pressed:text-ink"
      onClick={() => pickFitted(months)}
    >
      <span class="flex size-full items-center justify-center px-0.5 transition-colors group-hover:bg-ghost-hover group-aria-pressed:bg-ghost-hover">
        {name}
      </span>
    </button>
  );

  return (
    <div
      ref={(element) => (box = element)}
      class="relative shrink-0 select-none lg:absolute lg:right-[54px] lg:bottom-[25.4px] lg:left-[54px] lg:mx-auto lg:max-w-2xl"
    >
      <div
        role="group"
        aria-label={t("Timeline")}
        class="grid grid-cols-[repeat(3,minmax(0,1fr))_repeat(4,2.625rem)] grid-rows-[66px_36px] gap-px border-t border-line bg-line lg:grid-cols-[repeat(3,minmax(0,1fr))_repeat(4,4rem)] lg:grid-rows-[66px_30px] lg:overflow-hidden lg:rounded lg:border-2 lg:border-black/20 lg:bg-clip-padding"
      >
        <div class="col-span-full min-w-0 bg-card">
          <div
            ref={(element) => (strip = element)}
            role="slider"
            tabindex="0"
            aria-label={t("Dates")}
            aria-orientation="horizontal"
            aria-valuemin={bounds().first}
            aria-valuemax={bounds().last}
            aria-valuenow={shown()?.last ?? monthNumber(today)}
            aria-valuetext={text()}
            class="relative size-full cursor-grab touch-none overflow-hidden outline-none focus-visible:bg-ghost active:cursor-grabbing"
            onKeyDown={keyDown}
            onPointerDown={(event) => {
              if (event.button === 0) {
                event.currentTarget.setPointerCapture(event.pointerId);
                touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
                const grip = (event.target as Element).closest<HTMLElement>("[data-edge]");
                touched = true;
                if (origin) {
                  stopGlide();
                  clearTimeout(wheeling);
                  land();
                }
                hold((grip?.dataset.edge as "from" | "to" | undefined) ?? null);
              }
            }}
            onPointerMove={(event) => {
              if (!touches.has(event.pointerId)) {
                return;
              }
              touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
              if (pinch) {
                stopGlide();
                setZoom(clampedZoom((pinch.span * pinch.distance) / distance()));
              } else if (drag) {
                const right = event.clientX - drag.x;
                const down = event.clientY - drag.y;
                if (drag.along === null && Math.max(Math.abs(right), Math.abs(down)) > 3) {
                  stopGlide();
                  drag.along = drag.edge
                    ? "edge"
                    : Math.abs(down) > Math.abs(right)
                      ? "zoom"
                      : "time";
                  if (drag.along === "time") {
                    begin(drag.at);
                  }
                }
                if (drag.along === "edge" && drag.edge) {
                  setPassing(trimmed(drag.edge, drag.at + right / perDay()));
                } else if (drag.along === "zoom") {
                  setZoom(clampedZoom(drag.span * 2 ** (down / 50)));
                } else if (drag.along === "time") {
                  moves = moves.filter(({ time }) => event.timeStamp - time <= 100);
                  moves.push({ x: event.clientX, time: event.timeStamp });
                  pass(drag.at - right / perDay());
                }
              }
            }}
            onPointerUp={(event) => release(event, true)}
            onPointerCancel={(event) => release(event, false)}
          >
            <svg width={width()} height="66" class="pointer-events-none block" aria-hidden="true">
              <rect width={Math.max(0, x(clear().from))} height="66" class="fill-muted/15" />
              <rect
                x={Math.min(width(), x(clear().to))}
                width={Math.max(0, width() - x(clear().to))}
                height="66"
                class="fill-muted/15"
              />
              <path d={path(false)} class="fill-muted/50" />
              <path d={path(true)} class="fill-leaf" />
              <path
                d={ticks()
                  .map((tick) => `M${tick.x.toFixed(1)} 49V54`)
                  .join("")}
                class="stroke-muted"
              />
              <For each={ticks()} keyed={(tick) => tick.day}>
                {(tick) => (
                  <text x={tick().x} y="63" text-anchor="middle" class="fill-muted text-[10px]">
                    {tick().text}
                  </text>
                )}
              </For>
            </svg>
            <Show when={edges()}>
              {(days) => (
                <>
                  <span
                    data-edge="from"
                    class="absolute inset-y-0 flex w-8 cursor-ew-resize items-start justify-end pt-5 lg:w-5"
                    style={{ right: `${width() - x(days().from) - 4}px` }}
                  >
                    <span class="box-content h-6.5 w-1.5 rounded-full border border-card bg-ink" />
                  </span>
                  <span
                    data-edge="to"
                    class="absolute inset-y-0 flex w-8 cursor-ew-resize items-start pt-5 lg:w-5"
                    style={{ left: `${x(days().to) - 4}px` }}
                  >
                    <span class="box-content h-6.5 w-1.5 rounded-full border border-card bg-ink" />
                  </span>
                </>
              )}
            </Show>
            <span class="pointer-events-none absolute top-0.5 left-1/2 -translate-x-1/2 text-[12px] font-semibold whitespace-nowrap text-ink tabular-nums">
              {text()}
              <Show when={count()}>
                {(places) => <span class="ml-1.5 font-normal text-muted">{places()}</span>}
              </Show>
            </span>
          </div>
        </div>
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
        <TimelineButton
          name={t("Zoom the timeline out")}
          icon="zoom-out"
          disabled={zoom() >= clampedZoom(Infinity)}
          onPress={() => scale(1.6)}
        />
        <TimelineButton
          name={t("Zoom the timeline in")}
          icon="zoom-in"
          disabled={zoom() <= clampedZoom(0)}
          onPress={() => scale(1 / 1.6)}
        />
      </div>
    </div>
  );
}
