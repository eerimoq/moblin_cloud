import { createMemo, createSignal, onCleanup, onSettled } from "solid-js";
import { dateText } from "../data/places";
import {
  clampedSpan,
  dayAfter,
  dayAt,
  dayBefore,
  dayShares,
  narrowestSpan,
  timelineTicks,
  widestSpan,
  type Tick,
} from "../data/timeline";
import { accentAttributes } from "../data/remoteControl";
import { language, t } from "../i18n";
import Icon, { type IconName } from "./Icon";

const tickFormats = {
  day: new Intl.DateTimeFormat(language, { month: "short", day: "numeric", timeZone: "UTC" }),
  month: new Intl.DateTimeFormat(language, { month: "short", timeZone: "UTC" }),
  year: new Intl.DateTimeFormat(language, { year: "numeric", timeZone: "UTC" }),
};

const tickText = (tick: Tick) => tickFormats[tick.kind].format(tick.day * 86400000);

function TimelineButton(props: {
  name: string;
  icon: IconName;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      title={props.name}
      aria-label={props.name}
      disabled={props.disabled}
      class="flex h-full w-[30px] shrink-0 items-center justify-center text-muted transition-colors hover:bg-ghost-hover hover:text-ink disabled:pointer-events-none disabled:opacity-40"
      onClick={() => props.onPress()}
    >
      <Icon name={props.icon} class="size-4" />
    </button>
  );
}

export default function MapTimeline(props: {
  days: number[];
  marks: { accent?: string; days: number[] }[];
  first: number;
  last: number;
  at: number;
  playing: boolean;
  onPlay: () => void;
  onPause: () => void;
  onMove: (at: number) => void;
}) {
  let strip!: HTMLDivElement;
  let drag: { x: number; at: number; moved: boolean } | null = null;
  const [width, setWidth] = createSignal(0);
  const [zoom, setZoom] = createSignal<number | null>(null);
  const first = () => props.first;
  const last = () => props.last;
  const range = () => last() - first();
  const span = createMemo(() => clampedSpan(zoom() ?? Infinity, range()));
  const perDay = () => width() / span();
  const x = (day: number) => width() / 2 + (day - props.at) * perDay();
  const before = () => dayBefore(props.days, props.at);
  const after = () => dayAfter(props.days, props.at) ?? (props.at < last() ? last() : undefined);
  const ticks = createMemo(() =>
    width() > 0
      ? timelineTicks(props.at - span() / 2, props.at + span() / 2, 64 / perDay()).map((tick) => ({
          x: x(tick.day),
          text: tickText(tick),
        }))
      : [],
  );
  const shares = createMemo(() => dayShares(props.marks));
  const marks = (index: number, passed: boolean) =>
    (shares()[index] ?? [])
      .filter(({ day }) => day <= props.at === passed && Math.abs(day - props.at) <= span() / 2)
      .map(
        ({ day, from, to }) =>
          `M${x(day).toFixed(1)} ${(19 + from * 16).toFixed(1)}V${(19 + to * 16).toFixed(1)}`,
      )
      .join("");
  const scale = (factor: number) => setZoom(clampedSpan(span() * factor, range()));

  const wheel = (event: WheelEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const pixels = event.deltaMode === 0 ? 1 : 20;
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY) && !event.ctrlKey) {
      props.onMove(props.at + (event.deltaX * pixels) / perDay());
    } else {
      scale(Math.exp(event.deltaY * pixels * (event.ctrlKey ? 0.01 : 0.002)));
    }
  };

  const keyDown = (event: KeyboardEvent) => {
    if (event.key === " " && event.target === strip) {
      event.preventDefault();
      if (props.playing) {
        props.onPause();
      } else {
        props.onPlay();
      }
      return;
    }
    const wanted =
      event.key === "ArrowLeft"
        ? before()
        : event.key === "ArrowRight"
          ? after()
          : event.key === "Home"
            ? first()
            : event.key === "End"
              ? last()
              : undefined;
    if (wanted !== undefined) {
      event.preventDefault();
      strip.focus();
      props.onMove(wanted);
    }
  };

  onSettled(() => {
    const observer = new ResizeObserver(() => setWidth(strip.clientWidth));
    observer.observe(strip);
    strip.addEventListener("wheel", wheel, { passive: false });
    return () => observer.disconnect();
  });

  onCleanup(() => strip?.removeEventListener("wheel", wheel));

  return (
    <div
      role="group"
      aria-label={t("Timeline")}
      class="absolute right-[54px] bottom-[25.4px] left-[54px] mx-auto hidden h-[58px] max-w-2xl divide-x divide-line overflow-hidden rounded border-2 border-black/20 bg-clip-padding bg-card lg:flex"
      onKeyDown={keyDown}
      onClick={(event) => {
        if (event.detail > 0) {
          strip.focus();
        }
      }}
    >
      <TimelineButton
        name={t("Previous place")}
        icon="chevron-left"
        disabled={before() === undefined}
        onPress={() => props.onMove(before() ?? props.at)}
      />
      <TimelineButton
        name={props.playing ? t("Pause") : t("Play")}
        icon={props.playing ? "pause" : "play"}
        onPress={() => (props.playing ? props.onPause() : props.onPlay())}
      />
      <TimelineButton
        name={t("Next place")}
        icon="chevron-right"
        disabled={after() === undefined}
        onPress={() => props.onMove(after() ?? props.at)}
      />
      <div
        ref={(element) => (strip = element)}
        role="slider"
        tabindex="0"
        aria-label={t("Timeline")}
        aria-orientation="horizontal"
        aria-valuemin={first()}
        aria-valuemax={last()}
        aria-valuenow={Math.floor(props.at)}
        aria-valuetext={dateText(dayAt(props.at), language)}
        class="relative min-w-0 flex-1 cursor-grab touch-none outline-none select-none focus-visible:bg-ghost active:cursor-grabbing"
        onPointerDown={(event) => {
          if (event.button === 0) {
            event.currentTarget.setPointerCapture(event.pointerId);
            drag = { x: event.clientX, at: props.at, moved: false };
          }
        }}
        onPointerMove={(event) => {
          if (drag) {
            const moved = event.clientX - drag.x;
            drag.moved ||= Math.abs(moved) > 3;
            if (drag.moved) {
              props.onMove(drag.at - moved / perDay());
            }
          }
        }}
        onPointerUp={() => (drag = null)}
        onPointerCancel={() => (drag = null)}
      >
        <svg width={width()} height="54" class="block" aria-hidden="true">
          <rect x="0" y="0" width={Math.max(0, x(first()))} height="54" class="fill-muted/15" />
          <rect
            x={Math.min(width(), x(last()))}
            y="0"
            width={Math.max(0, width() - x(last()))}
            height="54"
            class="fill-muted/15"
          />
          <path
            d={ticks()
              .map((tick) => `M${tick.x.toFixed(1)} 37V42`)
              .join("")}
            class="stroke-muted"
          />
          {ticks().map((tick) => (
            <text x={tick.x} y="51" text-anchor="middle" class="fill-muted text-[10px]">
              {tick.text}
            </text>
          ))}
          {props.marks.map(({ accent }, index) => (
            <g {...accentAttributes(accent)} stroke-width="2">
              <path
                d={marks(index, false)}
                class={props.marks.length > 1 ? "stroke-leaf/40" : "stroke-muted"}
              />
              <path d={marks(index, true)} class="stroke-leaf" />
            </g>
          ))}
          <path d={`M${width() / 2} 17V37`} class="stroke-ink" stroke-width="1.5" />
        </svg>
        <span class="pointer-events-none absolute top-0.5 left-1/2 -translate-x-1/2 text-[12px] font-semibold whitespace-nowrap text-ink tabular-nums">
          {dateText(dayAt(props.at), language)}
        </span>
      </div>
      <TimelineButton
        name={t("Zoom the timeline out")}
        icon="zoom-out"
        disabled={span() >= widestSpan(range())}
        onPress={() => scale(1.6)}
      />
      <TimelineButton
        name={t("Zoom the timeline in")}
        icon="zoom-in"
        disabled={span() <= narrowestSpan}
        onPress={() => scale(1 / 1.6)}
      />
    </div>
  );
}
