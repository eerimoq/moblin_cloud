import { createSignal, flush, For, onSettled, untrack } from "solid-js";
import { dateText, localDay } from "../data/places";
import {
  calendarDays,
  dayAt,
  dayNumber,
  dayWithin,
  edgeLimits,
  monthNumber,
  monthStart,
  type Edge,
  type Period,
} from "../data/timeline";
import { language, t } from "../i18n";
import Icon from "./Icon";
import { buttonClass } from "./PageParts";

const monthFormat = new Intl.DateTimeFormat(language, { month: "short", timeZone: "UTC" });
const yearFormat = new Intl.DateTimeFormat(language, { year: "numeric", timeZone: "UTC" });
const weekdayFormat = new Intl.DateTimeFormat(language, { weekday: "narrow", timeZone: "UTC" });
const fieldNames = new Intl.DisplayNames(language, { type: "dateTimeField" });
const numberFormat = new Intl.NumberFormat(language);

type WeekLocale = Intl.Locale & {
  getWeekInfo?: () => { firstDay: number };
  weekInfo?: { firstDay: number };
};

function firstWeekday() {
  const locale: WeekLocale = new Intl.Locale(navigator.language);
  return (locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay ?? 1;
}

export type PickedEdge = { edge: Edge; x: number; above: boolean; days: Period; range: Period };

export default function DayPicker(props: {
  picked: PickedEdge;
  ref: (element: HTMLDivElement) => void;
  onPick: (edge: Edge, day: number) => void;
  onClose: () => void;
}) {
  let card!: HTMLDivElement;
  const { edge, x, above, days, range } = untrack(() => props.picked);
  const isFrom = edge === "from";
  const today = dayNumber(localDay(new Date()));
  const weekday = firstWeekday();
  const limits = edgeLimits(edge, days, range);
  const min = limits.from;
  const max = limits.to - 1;
  const months = { first: monthNumber(dayAt(min)), last: monthNumber(dayAt(max)) };
  const [day, setDay] = createSignal(dayWithin(limits, isFrom ? days.from : days.to - 1));
  const [month, setMonth] = createSignal(untrack(() => monthNumber(dayAt(day()))));
  const isBetween = (shown: number) =>
    isFrom ? shown > day() && shown < days.to : shown >= days.from && shown < day();

  const focusDay = () =>
    card.querySelector<HTMLElement>("[aria-pressed=true]")?.focus({ preventScroll: true });
  const choose = (wanted: number) => {
    const chosen = dayWithin(limits, wanted);
    setDay(chosen);
    setMonth(monthNumber(dayAt(chosen)));
  };
  const finish = () => {
    props.onClose();
    props.onPick(edge, isFrom ? day() : day() + 1);
  };

  const steps: Record<string, number | undefined> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -7,
    ArrowDown: 7,
  };
  const keyDown = (event: KeyboardEvent) => {
    event.stopPropagation();
    const isOnDay = (event.target as Element).matches("[data-day]");
    const step = steps[event.key];
    if (event.key === "Escape") {
      props.onClose();
    } else if (event.key === "Enter" && isOnDay) {
      finish();
    } else if (step !== undefined) {
      choose(day() + step);
      flush();
      focusDay();
    } else {
      return;
    }
    event.preventDefault();
  };

  onSettled(focusDay);

  const stepper = (name: string, text: () => string, by: number) => {
    const moved = (direction: 1 | -1) =>
      Math.max(months.first, Math.min(months.last, month() + direction * by));
    const button = (direction: 1 | -1) => (
      <button
        type="button"
        aria-label={`${name} ${direction < 0 ? "−" : "+"}1`}
        disabled={moved(direction) === month()}
        class="flex size-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-ghost-hover hover:text-ink disabled:opacity-30"
        onClick={() => setMonth(moved(direction))}
      >
        <Icon name={direction < 0 ? "chevron-left" : "chevron-right"} class="size-4" />
      </button>
    );
    return (
      <div class="flex items-center">
        {button(-1)}
        <span class="min-w-11 text-center text-[15px] font-semibold text-ink tabular-nums">
          {text()}
        </span>
        {button(1)}
      </div>
    );
  };

  return (
    <div
      ref={(element) => {
        card = element;
        props.ref(element);
      }}
      role="dialog"
      aria-label={isFrom ? t("From") : t("To")}
      class={`absolute z-10 w-[17.5rem] rounded-2xl border border-line bg-card p-3 shadow-xl ${above ? "bottom-[calc(100%+6px)]" : "top-[72px]"}`}
      style={{ left: `clamp(8px, ${x}px - 8.75rem, 100% - 17.5rem - 8px)` }}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={keyDown}
    >
      <div class="flex justify-between">
        {stepper(
          fieldNames.of("month") ?? "",
          () => monthFormat.format(monthStart(month()) * 86400000),
          1,
        )}
        {stepper(
          fieldNames.of("year") ?? "",
          () => yearFormat.format(monthStart(month()) * 86400000),
          12,
        )}
      </div>
      <div class="mt-1 grid grid-cols-7 text-center text-[11px] text-muted" aria-hidden="true">
        {Array.from({ length: 7 }, (_, index) => (
          <span class="py-1">{weekdayFormat.format((weekday + 3 + index) * 86400000)}</span>
        ))}
      </div>
      <div class="grid grid-cols-7">
        <For each={calendarDays(month(), weekday)}>
          {(shown) => (
            <button
              type="button"
              data-day={shown}
              aria-label={dateText(dayAt(shown), language)}
              aria-pressed={shown === day() ? "true" : "false"}
              tabindex={shown === day() ? 0 : -1}
              disabled={shown < min || shown > max}
              class={`h-8 text-[14px] tabular-nums transition-colors disabled:opacity-30 ${
                shown === day()
                  ? "rounded-lg bg-moss font-bold text-white"
                  : `hover:bg-ghost-hover ${isBetween(shown) ? "rounded-none bg-moss/15" : "rounded-lg"} ${monthNumber(dayAt(shown)) === month() ? "text-ink" : "text-muted"} ${shown === today ? "font-bold underline underline-offset-3" : ""}`
              }`}
              onClick={(event) => {
                setDay(shown);
                event.currentTarget.focus({ preventScroll: true });
              }}
            >
              {numberFormat.format(Number(dayAt(shown).slice(8)))}
            </button>
          )}
        </For>
      </div>
      <div class="mt-2 flex items-center justify-between gap-2 border-t border-line pt-3">
        <div class="min-w-0 leading-tight">
          <div class="text-[12px] text-muted">{isFrom ? t("From") : t("To")}</div>
          <div class="truncate text-[15px] font-semibold text-ink">
            {dateText(dayAt(day()), language)}
          </div>
        </div>
        <button
          type="button"
          class={`${buttonClass} h-9! shrink-0 px-4! text-[15px]!`}
          onClick={finish}
        >
          {t("Done")}
        </button>
      </div>
    </div>
  );
}
