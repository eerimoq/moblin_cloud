import { createEffect, createSignal, Show } from "solid-js";
import { yearOf, yearPeriod, yearsOf, type Period } from "../data/timeline";
import { t } from "../i18n";
import Icon from "./Icon";

const columns = 4;

export function timelineYears(options: {
  range: () => Period;
  period: () => Period | null;
  filled: () => Set<number> | null;
  onPick: (period: Period) => void;
  onAllTime: () => void;
  onPicked: () => void;
}) {
  let button!: HTMLButtonElement;
  let menu: HTMLDivElement | undefined;
  let years: HTMLDivElement | undefined;
  let keyed = false;
  const [opened, setOpened] = createSignal(false);
  const picked = () => yearOf(options.period());
  const isAllTime = () => options.period() === null;
  const text = () => (isAllTime() ? t("All time") : String(picked() ?? t("Dates")));

  const close = () => {
    setOpened(false);
    button.focus({ preventScroll: true });
  };

  createEffect(opened, (open) => {
    if (!open) {
      return;
    }
    const shown = years?.querySelector<HTMLElement>(
      `[data-year="${picked() ?? new Date().getFullYear()}"]`,
    );
    if (years && shown) {
      years.scrollTop = shown.offsetTop - (years.clientHeight - shown.offsetHeight) / 2;
    }
    (menu?.querySelector<HTMLElement>("[aria-checked=true]") ?? shown)?.focus({
      preventScroll: true,
    });
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menu?.contains(target) && !button.contains(target)) {
        setOpened(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  });

  const steps: Record<string, number | undefined> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -columns,
    ArrowDown: columns,
    Home: -Infinity,
    End: Infinity,
  };
  const keyDown = (event: KeyboardEvent) => {
    keyed = event.key === "Enter" || event.key === " ";
    const step = steps[event.key];
    if (event.key === "Tab") {
      close();
      return;
    }
    if (event.key === "Escape") {
      close();
    } else if (step !== undefined) {
      const items = [...(menu?.querySelectorAll<HTMLElement>("button") ?? [])];
      const index = items.indexOf(document.activeElement as HTMLElement) + step;
      items[Math.max(0, Math.min(items.length - 1, index))].focus();
    } else {
      return;
    }
    event.preventDefault();
  };

  const choose = (event: MouseEvent, pick: () => void) => {
    if (keyed) {
      close();
    } else {
      setOpened(false);
      if (event.detail > 0) {
        options.onPicked();
      }
    }
    keyed = false;
    pick();
  };

  const itemClass =
    "h-9 rounded-lg text-[14px] font-semibold text-ink tabular-nums outline-none hover:bg-ghost-hover focus-visible:bg-ghost-hover data-empty:text-muted/50 aria-checked:bg-moss aria-checked:text-white";

  return {
    button: () => (
      <button
        ref={(element) => (button = element)}
        type="button"
        title={t("Dates")}
        aria-label={`${t("Dates")}: ${text()}`}
        aria-haspopup="menu"
        aria-expanded={opened() ? "true" : "false"}
        data-picked={isAllTime() ? undefined : ""}
        class="group min-w-0 bg-card text-[12px] leading-tight font-semibold text-muted tabular-nums hover:text-ink aria-expanded:text-ink data-picked:text-ink lg:text-[13px]"
        onClick={(event) => {
          event.stopPropagation();
          setOpened(!opened());
        }}
      >
        <span class="flex size-full items-center justify-center gap-1 px-1 transition-colors group-hover:bg-ghost-hover group-focus-visible:bg-ghost-hover group-aria-expanded:bg-ghost-hover">
          <span class="min-w-0">{text()}</span>
          <Icon name="chevron-down" class="size-3 shrink-0" />
        </span>
      </button>
    ),
    menu: () => (
      <Show when={opened()}>
        <div
          ref={(element) => (menu = element)}
          role="menu"
          aria-label={t("Dates")}
          onKeyDown={keyDown}
          class="absolute bottom-[40px] left-2 z-10 flex max-h-[min(22rem,50svh)] w-60 flex-col gap-1 rounded-xl border border-line bg-card p-1.5 shadow-xl lg:bottom-[36px]"
        >
          <div
            ref={(element) => (years = element)}
            data-scrolls
            class="relative grid min-h-0 grid-cols-4 gap-0.5 overflow-y-auto overscroll-contain"
          >
            {yearsOf(options.range()).map((year) => (
              <button
                type="button"
                role="menuitemradio"
                data-year={year}
                data-empty={
                  year !== picked() && options.filled()?.has(year) === false ? "" : undefined
                }
                aria-checked={year === picked() ? "true" : "false"}
                class={itemClass}
                onClick={(event) => choose(event, () => options.onPick(yearPeriod(year)))}
              >
                {year}
              </button>
            ))}
          </div>
          <button
            type="button"
            role="menuitemradio"
            aria-checked={isAllTime() ? "true" : "false"}
            class={`${itemClass} shrink-0`}
            onClick={(event) => choose(event, () => options.onAllTime())}
          >
            {t("All time")}
          </button>
        </div>
      </Show>
    ),
  };
}
