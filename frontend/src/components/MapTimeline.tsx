import { createMemo, createSignal, For, onSettled } from "solid-js";
import { dateText } from "../data/places";
import {
  clampedSpan,
  dayAfter,
  dayAt,
  dayShares,
  narrowestSpan,
  placeBefore,
  playSpeeds,
  releaseSpeed,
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

const speedFormat = new Intl.NumberFormat(language);

const speedText = (speed: number) => `${speedFormat.format(speed)}×`;

const tickText = (tick: Tick) => tickFormats[tick.kind].format(tick.day * 86400000);

function TimelineButton(props: {
  name: string;
  icon: IconName;
  disabled?: boolean;
  on?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      title={props.name}
      aria-label={props.name}
      aria-pressed={props.on === undefined ? undefined : props.on ? "true" : "false"}
      disabled={props.disabled}
      class="flex min-h-0 min-w-0 flex-1 items-center justify-center text-muted transition-colors hover:bg-ghost-hover hover:text-ink aria-pressed:bg-ghost-hover aria-pressed:text-ink disabled:pointer-events-none disabled:opacity-40"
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
  speed: number;
  onSpeed: (speed: number) => void;
  all: boolean;
  onAll: () => void;
  onPlayPause: () => void;
  onMove: (at: number) => void;
  onSlide: (at: number) => void;
}) {
  let strip!: HTMLDivElement;
  let drag: { x: number; at: number; moved: boolean } | null = null;
  let pinch: { distance: number; span: number } | null = null;
  const touches = new Map<number, number>();
  let moves: { x: number; time: number }[] = [];
  let gliding = 0;
  const [width, setWidth] = createSignal(0);
  const [zoom, setZoom] = createSignal(Infinity);
  const range = () => props.last - props.first;
  const span = createMemo(() => clampedSpan(zoom(), range()));
  const perDay = () => width() / span();
  const x = (day: number) => width() / 2 + (day - props.at) * perDay();
  const before = () => placeBefore(props.days, props.at);
  const after = () =>
    dayAfter(props.days, props.at) ?? (props.at < props.last ? props.last : undefined);
  const ticks = createMemo(() =>
    width() > 0
      ? timelineTicks(props.at - span() / 2, props.at + span() / 2, 64 / perDay()).map((tick) => ({
          day: tick.day,
          x: x(tick.day),
          text: tickText(tick),
        }))
      : [],
  );
  const shares = createMemo(() => dayShares(props.marks));
  const marks = (index: number, passed: boolean) => {
    const at = props.at;
    const reach = span() / 2;
    return (shares()[index] ?? [])
      .filter(({ day }) => day <= at === passed && Math.abs(day - at) <= reach)
      .map(
        ({ day, from, to }) =>
          `M${x(day).toFixed(1)} ${(19 + from * 16).toFixed(1)}V${(19 + to * 16).toFixed(1)}`,
      )
      .join("");
  };
  const scale = (factor: number) => setZoom(clampedSpan(span() * factor, range()));

  const distance = () => {
    const [one, other] = [...touches.values()];
    return Math.max(16, Math.abs(one - other));
  };

  const stopGlide = () => {
    cancelAnimationFrame(gliding);
    gliding = 0;
  };

  const glide = (released: number) => {
    let speed = released;
    let at = props.at;
    let ticked = performance.now();
    const tick = (now: number) => {
      if (props.playing || props.at !== at || Math.abs(speed) < 0.02) {
        gliding = 0;
        return;
      }
      const slowed = speed * Math.exp(-Math.max(0, Math.min(50, now - ticked)) / 325);
      ticked = now;
      at -= ((speed - slowed) * 325) / perDay();
      speed = slowed;
      props.onSlide(at);
      gliding = requestAnimationFrame(tick);
    };
    gliding = requestAnimationFrame(tick);
  };

  const hold = () => {
    moves = [];
    const [x] = touches.values();
    drag = touches.size === 1 ? { x, at: props.at, moved: false } : null;
    pinch = touches.size === 2 ? { distance: distance(), span: span() } : null;
  };

  const release = (event: PointerEvent) => {
    if (touches.delete(event.pointerId)) {
      hold();
    }
  };

  const wheel = (event: WheelEvent) => {
    event.preventDefault();
    const pixels = event.deltaMode === 0 ? 1 : 20;
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY) && !event.ctrlKey) {
      props.onSlide(props.at + (event.deltaX * pixels) / perDay());
    } else {
      scale(Math.exp(event.deltaY * pixels * (event.ctrlKey ? 0.01 : 0.002)));
    }
  };

  const keys: Record<string, (() => number | undefined) | undefined> = {
    ArrowLeft: before,
    ArrowRight: after,
    Home: () => props.first,
    End: () => props.last,
  };

  const keyDown = (event: KeyboardEvent) => {
    if (event.target instanceof HTMLSelectElement) {
      return;
    }
    if (event.key === " " && event.target === strip) {
      event.preventDefault();
      props.onPlayPause();
      return;
    }
    const wanted = keys[event.key]?.();
    if (wanted !== undefined) {
      event.preventDefault();
      strip.focus({ preventScroll: true });
      props.onMove(wanted);
    }
  };

  onSettled(() => {
    const observer = new ResizeObserver(() => setWidth(strip.clientWidth));
    observer.observe(strip);
    strip.addEventListener("wheel", wheel, { passive: false });
    return () => {
      stopGlide();
      observer.disconnect();
      strip.removeEventListener("wheel", wheel);
    };
  });

  return (
    <div
      role="group"
      aria-label={t("Timeline")}
      class="flex h-[55px] shrink-0 divide-x divide-line border-t border-line bg-card lg:absolute lg:right-[54px] lg:bottom-[25.4px] lg:left-[54px] lg:mx-auto lg:h-[58px] lg:max-w-2xl lg:overflow-hidden lg:rounded lg:border-2 lg:border-black/20 lg:bg-clip-padding"
      onKeyDown={keyDown}
      onClick={(event) => {
        if (event.detail > 0 && !(event.target instanceof HTMLSelectElement)) {
          strip.focus({ preventScroll: true });
        }
      }}
    >
      <div class="flex w-20 shrink-0 flex-col divide-y divide-line lg:w-[60px]">
        <div class="flex min-h-0 flex-1 divide-x divide-line">
          <TimelineButton
            name={t("All places")}
            icon="eye"
            on={props.all}
            onPress={() => props.onAll()}
          />
          <TimelineButton
            name={props.playing ? t("Pause") : t("Play")}
            icon={props.playing ? "pause" : "play"}
            onPress={() => props.onPlayPause()}
          />
        </div>
        <div class="flex min-h-0 flex-1 divide-x divide-line">
          <TimelineButton
            name={t("Previous place")}
            icon="chevron-left"
            disabled={before() === undefined}
            onPress={() => props.onMove(before() ?? props.at)}
          />
          <TimelineButton
            name={t("Next place")}
            icon="chevron-right"
            disabled={after() === undefined}
            onPress={() => props.onMove(after() ?? props.at)}
          />
        </div>
      </div>
      <div class="relative min-w-0 flex-1">
        <div
          ref={(element) => (strip = element)}
          role="slider"
          tabindex="0"
          aria-label={t("Timeline")}
          aria-orientation="horizontal"
          aria-valuemin={props.first}
          aria-valuemax={props.last}
          aria-valuenow={Math.floor(props.at)}
          aria-valuetext={dateText(dayAt(props.at), language)}
          class="relative size-full cursor-grab touch-none outline-none select-none focus-visible:bg-ghost active:cursor-grabbing"
          onPointerDown={(event) => {
            if (event.button === 0) {
              event.currentTarget.setPointerCapture(event.pointerId);
              touches.set(event.pointerId, event.clientX);
              hold();
              stopGlide();
            }
          }}
          onPointerMove={(event) => {
            if (!touches.has(event.pointerId)) {
              return;
            }
            touches.set(event.pointerId, event.clientX);
            if (pinch) {
              setZoom(clampedSpan((pinch.span * pinch.distance) / distance(), range()));
            } else if (drag) {
              const moved = event.clientX - drag.x;
              drag.moved ||= Math.abs(moved) > 3;
              if (drag.moved) {
                moves = moves.filter(({ time }) => event.timeStamp - time <= 100);
                moves.push({ x: event.clientX, time: event.timeStamp });
                props.onSlide(drag.at - moved / perDay());
              }
            }
          }}
          onPointerUp={(event) => {
            const speed = drag?.moved ? releaseSpeed(moves, event.timeStamp) : 0;
            release(event);
            if (Math.abs(speed) > 0.1 && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
              glide(speed);
            }
          }}
          onPointerCancel={release}
        >
          <svg width={width()} height="54" class="pointer-events-none block" aria-hidden="true">
            <rect
              x="0"
              y="0"
              width={Math.max(0, x(props.first))}
              height="54"
              class="fill-muted/15"
            />
            <rect
              x={Math.min(width(), x(props.last))}
              y="0"
              width={Math.max(0, width() - x(props.last))}
              height="54"
              class="fill-muted/15"
            />
            <path
              d={ticks()
                .map((tick) => `M${tick.x.toFixed(1)} 37V42`)
                .join("")}
              class="stroke-muted"
            />
            <For each={ticks()} keyed={(tick) => tick.day}>
              {(tick) => (
                <text x={tick().x} y="51" text-anchor="middle" class="fill-muted text-[10px]">
                  {tick().text}
                </text>
              )}
            </For>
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
        <div
          title={t("Playback speed")}
          class="absolute top-0 left-0 flex h-6 w-10 items-start justify-center rounded-br pt-0.5 text-[12px] font-semibold text-muted tabular-nums transition-colors hover:text-ink has-focus-visible:bg-ghost-hover has-focus-visible:text-ink"
        >
          <span aria-hidden="true">{speedText(props.speed)}</span>
          <select
            aria-label={t("Playback speed")}
            class="absolute inset-0 size-full cursor-pointer appearance-none text-base opacity-0"
            onChange={(event) => props.onSpeed(Number(event.currentTarget.value))}
          >
            {playSpeeds.map((speed) => (
              <option value={speed} selected={speed === props.speed}>
                {speedText(speed)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div class="flex w-10 shrink-0 flex-col divide-y divide-line lg:w-[30px]">
        <TimelineButton
          name={t("Zoom the timeline in")}
          icon="zoom-in"
          disabled={span() <= narrowestSpan}
          onPress={() => scale(1 / 1.6)}
        />
        <TimelineButton
          name={t("Zoom the timeline out")}
          icon="zoom-out"
          disabled={span() >= widestSpan(range())}
          onPress={() => scale(1.6)}
        />
      </div>
    </div>
  );
}
