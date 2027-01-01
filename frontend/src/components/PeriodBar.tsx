import { createMemo, createSignal, For, onSettled, Show } from "solid-js";
import { dateText, localDay, type When } from "../data/places";
import {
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
  type MonthCount,
  type Months,
} from "../data/timeline";
import { language, t } from "../i18n";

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

const monthTime = (month: number) => Date.parse(`${monthAt(month)}-01T00:00:00Z`);

const sameMonths = (one: Months, other: Months | null) =>
  one.first === other?.first && one.last === other.last;

function monthsText(months: Months) {
  const { first, last } = months;
  if (first === last) {
    return longMonth.format(monthTime(first));
  }
  return first % 12 === 0 && last === first + 11
    ? monthAt(first).slice(0, 4)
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

export default function PeriodBar(props: {
  when: When;
  counts: MonthCount[] | null;
  onPick: (when: When) => void;
}) {
  let bars!: HTMLDivElement;
  let drag: { id: number; x: number; y: number; from: number; to: number } | null = null;
  const today = localDay(new Date());
  const previous = previousMonths(today);
  const [dragged, setDragged] = createSignal<Months | null>(null);
  const picked = createMemo(() =>
    props.when.kind === "dates" ? monthsOf(props.when.from, props.when.to) : null,
  );
  const shown = () => dragged() ?? picked();
  const years = createMemo(() => periodYears(today, props.counts));
  const first = () => years()[0] * 12;
  const size = () => years().length * 12;
  const last = () => first() + size() - 1;
  const heights = createMemo(() => monthBars(props.counts ?? [], first(), last()));
  const inside = (month: number) => {
    const months = shown();
    return months ? month >= months.first && month <= months.last : props.when.kind === "visited";
  };
  const path = (wanted: boolean) =>
    heights()
      .map((height, index) =>
        height > 0 && inside(first() + index) === wanted
          ? `M${index + 0.1} 48V${(48 - height * 46).toFixed(1)}H${index + 0.9}V48Z`
          : "",
      )
      .join("");
  const band = () => {
    const months = shown();
    if (!months) {
      return null;
    }
    const from = Math.max(months.first, first());
    const to = Math.min(months.last, last());
    return from <= to ? { x: from - first(), width: to - from + 1 } : null;
  };
  const text = () => {
    const months = shown();
    return months ? monthsText(months) : whenText(props.when);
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

  const pick = (months: Months | null) =>
    props.onPick(months ? { kind: "dates", ...monthDays(months) } : { kind: "visited" });

  const monthUnder = (event: PointerEvent) => {
    const box = bars.getBoundingClientRect();
    const index = Math.floor(((event.clientX - box.left) / box.width) * size());
    return first() + Math.max(0, Math.min(size() - 1, index));
  };

  const span = (from: number, to: number): Months => ({
    first: Math.min(from, to),
    last: Math.max(from, to),
  });

  const release = (event: PointerEvent, keep: boolean) => {
    if (drag?.id !== event.pointerId) {
      return;
    }
    const { from, to, x, y } = drag;
    drag = null;
    setDragged(null);
    const across = Math.abs(event.clientX - x);
    const along = Math.abs(event.clientY - y);
    if (keep && (across >= along || along < 10)) {
      pick(from === to ? toggledMonths(picked(), from) : span(from, to));
    }
  };

  const keyDown = (event: KeyboardEvent) => {
    const step = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    if (step === 0 || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    event.preventDefault();
    const months = picked();
    const inBar = (month: number) => Math.max(first(), Math.min(last(), month));
    if (!months) {
      const month = monthNumber(today);
      pick({ first: month, last: month });
    } else if (event.shiftKey) {
      pick({ first: months.first, last: Math.max(months.first, inBar(months.last + step)) });
    } else {
      const month = inBar((step < 0 ? months.first : months.last) + step);
      pick({ first: month, last: month });
    }
  };

  onSettled(() => {
    const cancel = (event: Event) => event.preventDefault();
    bars.addEventListener("touchstart", cancel, { passive: false });
    bars.addEventListener("selectstart", cancel);
    return () => {
      bars.removeEventListener("touchstart", cancel);
      bars.removeEventListener("selectstart", cancel);
    };
  });

  const shortcut = (name: string, months: Months | null) => (
    <button
      type="button"
      aria-pressed={
        (months ? sameMonths(months, picked()) : props.when.kind === "visited") ? "true" : "false"
      }
      class="h-8 shrink-0 rounded-full border border-transparent px-2 lg:px-2.5 text-[13px] font-semibold whitespace-nowrap text-muted transition-colors hover:text-ink aria-pressed:border-leaf aria-pressed:bg-ghost aria-pressed:text-ink lg:h-7"
      onClick={() => pick(months)}
    >
      {name}
    </button>
  );

  return (
    <div
      role="group"
      aria-label={t("Timeline")}
      class="shrink-0 border-t border-line bg-card px-3 pt-1.5 select-none lg:absolute lg:right-[54px] lg:bottom-[25.4px] lg:left-[54px] lg:mx-auto lg:max-w-2xl lg:rounded lg:border-2 lg:border-black/20 lg:bg-clip-padding"
    >
      <div class="flex flex-wrap items-center gap-x-1">
        <div class="flex h-9 min-w-0 flex-[1_1_7.5rem] flex-col justify-center leading-tight lg:flex-row lg:items-baseline lg:justify-start lg:gap-2 lg:leading-9">
          <span class="truncate text-[14px] font-semibold text-ink lg:text-[15px]">{text()}</span>
          <Show when={count()}>
            {(places) => (
              <span class="truncate text-[12px] text-muted tabular-nums lg:text-[13px]">
                {places()}
              </span>
            )}
          </Show>
        </div>
        <div class="flex items-center">
          {shortcut(t("All time"), null)}
          {shortcut(t("Last month"), previous.month)}
          {shortcut(t("Last year"), previous.year)}
        </div>
      </div>
      <div
        ref={(element) => (bars = element)}
        role="slider"
        tabindex="0"
        aria-label={t("Dates")}
        aria-orientation="horizontal"
        aria-valuemin={first()}
        aria-valuemax={last()}
        aria-valuenow={Math.max(first(), Math.min(last(), shown()?.last ?? monthNumber(today)))}
        aria-valuetext={text()}
        class="mt-1 h-12 cursor-ew-resize touch-none border-b border-line focus-visible:outline-2 focus-visible:outline-leaf"
        onKeyDown={keyDown}
        onPointerDown={(event) => {
          if (event.button !== 0 || drag) {
            return;
          }
          const month = monthUnder(event);
          drag = {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            from: month,
            to: month,
          };
          bars.setPointerCapture(event.pointerId);
          setDragged({ first: month, last: month });
        }}
        onPointerMove={(event) => {
          if (drag?.id === event.pointerId) {
            drag.to = monthUnder(event);
            setDragged(span(drag.from, drag.to));
          }
        }}
        onPointerUp={(event) => release(event, true)}
        onPointerCancel={(event) => release(event, false)}
      >
        <svg
          viewBox={`0 0 ${size()} 48`}
          preserveAspectRatio="none"
          class="pointer-events-none block size-full"
          aria-hidden="true"
        >
          <Show when={band()}>
            {(at) => <rect x={at().x} y="0" width={at().width} height="48" class="fill-leaf/20" />}
          </Show>
          <path d={path(false)} class="fill-muted/50" />
          <path d={path(true)} class="fill-leaf" />
        </svg>
      </div>
      <div class="flex">
        <For each={years()}>
          {(year) => (
            <button
              type="button"
              aria-pressed={sameMonths(yearMonths(year), picked()) ? "true" : "false"}
              class="h-9 min-w-0 flex-1 text-[12px] font-semibold text-muted tabular-nums transition-colors hover:text-ink aria-pressed:text-ink lg:h-7"
              onClick={() => pick(sameMonths(yearMonths(year), picked()) ? null : yearMonths(year))}
            >
              {year}
            </button>
          )}
        </For>
      </div>
    </div>
  );
}
