import { createEffect, createMemo, createSignal, For, onSettled, Show } from "solid-js";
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
  class: string;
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
      class={[
        "group bg-card text-muted hover:text-ink aria-pressed:text-ink disabled:pointer-events-none",
        props.class,
      ]}
      onClick={() => props.onPress()}
    >
      <span class="flex size-full items-center justify-center transition-colors group-hover:bg-ghost-hover group-aria-pressed:bg-ghost-hover group-disabled:opacity-40">
        <Icon name={props.icon} class="size-4" />
      </span>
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
  let speedButton!: HTMLButtonElement;
  let speedMenu: HTMLDivElement | undefined;
  let speedKeyed = false;
  const [pickingSpeed, setPickingSpeed] = createSignal(false);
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

  const speedItems = () => [...(speedMenu?.querySelectorAll<HTMLElement>("button") ?? [])];
  const focusSpeed = (index: number) =>
    speedItems()
      .at(index % playSpeeds.length)
      ?.focus({ preventScroll: true });
  const closeSpeeds = () => {
    setPickingSpeed(false);
    speedButton.focus({ preventScroll: true });
  };

  createEffect(pickingSpeed, (picking) => {
    if (!picking) {
      return;
    }
    speedMenu?.querySelector<HTMLElement>("[aria-checked=true]")?.focus({ preventScroll: true });
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!speedMenu?.contains(target) && !speedButton.contains(target)) {
        setPickingSpeed(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  });

  const speedKeyDown = (event: KeyboardEvent) => {
    speedKeyed = event.key === "Enter" || event.key === " ";
    const index = speedItems().indexOf(document.activeElement as HTMLElement);
    if (event.key === "Escape") {
      closeSpeeds();
    } else if (event.key === "ArrowDown") {
      focusSpeed(index + 1);
    } else if (event.key === "ArrowUp") {
      focusSpeed(index - 1);
    } else if (event.key === "Home") {
      focusSpeed(0);
    } else if (event.key === "End") {
      focusSpeed(-1);
    } else if (event.key === "Tab") {
      closeSpeeds();
      return;
    } else {
      return;
    }
    event.preventDefault();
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
    <div class="relative shrink-0 lg:absolute lg:right-[54px] lg:bottom-[25.4px] lg:left-[54px] lg:mx-auto lg:max-w-2xl">
      <div
        role="group"
        aria-label={t("Timeline")}
        class="grid grid-cols-7 grid-rows-[54px_30px] gap-px border-t border-line bg-line lg:overflow-hidden lg:rounded lg:border-2 lg:border-black/20 lg:bg-clip-padding lg:pointer-fine:grid-cols-[30px_30px_minmax(0,1fr)_30px] lg:pointer-fine:grid-rows-[30px_30px]"
        onKeyDown={keyDown}
        onClick={(event) => {
          if (event.detail > 0 && !speedButton.contains(event.target)) {
            strip.focus({ preventScroll: true });
          }
        }}
      >
        <TimelineButton
          name={t("All places")}
          icon="eye"
          class="order-1 lg:pointer-fine:col-start-1 lg:pointer-fine:row-start-1"
          on={props.all}
          onPress={() => props.onAll()}
        />
        <TimelineButton
          name={props.playing ? t("Pause") : t("Play")}
          icon={props.playing ? "pause" : "play"}
          class="order-4 lg:pointer-fine:col-start-2 lg:pointer-fine:row-start-1"
          onPress={() => props.onPlayPause()}
        />
        <TimelineButton
          name={t("Previous place")}
          icon="chevron-left"
          class="order-3 lg:pointer-fine:col-start-1 lg:pointer-fine:row-start-2"
          disabled={before() === undefined}
          onPress={() => props.onMove(before() ?? props.at)}
        />
        <TimelineButton
          name={t("Next place")}
          icon="chevron-right"
          class="order-5 lg:pointer-fine:col-start-2 lg:pointer-fine:row-start-2"
          disabled={after() === undefined}
          onPress={() => props.onMove(after() ?? props.at)}
        />
        <div class="order-first col-span-full min-w-0 bg-card lg:pointer-fine:col-span-1 lg:pointer-fine:col-start-3 lg:pointer-fine:row-span-2 lg:pointer-fine:row-start-1">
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
              if (
                Math.abs(speed) > 0.1 &&
                !matchMedia("(prefers-reduced-motion: reduce)").matches
              ) {
                glide(speed);
              }
            }}
            onPointerCancel={release}
          >
            <svg
              width={width()}
              height="61"
              class="pointer-events-none block h-full"
              aria-hidden="true"
            >
              <rect
                x="0"
                y="0"
                width={Math.max(0, x(props.first))}
                height="61"
                class="fill-muted/15"
              />
              <rect
                x={Math.min(width(), x(props.last))}
                y="0"
                width={Math.max(0, width() - x(props.last))}
                height="61"
                class="fill-muted/15"
              />
              <g class="lg:pointer-fine:translate-y-[3px]">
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
              </g>
            </svg>
            <span class="pointer-events-none absolute top-0.5 left-1/2 lg:pointer-fine:top-[5px] -translate-x-1/2 text-[12px] font-semibold whitespace-nowrap text-ink tabular-nums">
              {dateText(dayAt(props.at), language)}
            </span>
          </div>
        </div>
        <button
          ref={(element) => (speedButton = element)}
          type="button"
          title={t("Playback speed")}
          aria-label={`${t("Playback speed")} ${speedText(props.speed)}`}
          aria-haspopup="menu"
          aria-expanded={pickingSpeed() ? "true" : "false"}
          class="group relative order-2 bg-card text-[14px] font-semibold text-muted tabular-nums hover:text-ink aria-expanded:text-ink lg:pointer-fine:col-start-3 lg:pointer-fine:row-start-1 lg:pointer-fine:w-10 lg:pointer-fine:bg-transparent lg:pointer-fine:text-[12px]"
          onClick={() => setPickingSpeed(!pickingSpeed())}
        >
          <span class="flex size-full items-center justify-center transition-colors group-focus-visible:bg-ghost-hover group-aria-expanded:bg-ghost-hover lg:pointer-fine:items-start lg:pointer-fine:pt-[5px]">
            {speedText(props.speed)}
          </span>
        </button>
        <TimelineButton
          name={t("Zoom the timeline in")}
          icon="map-zoom-in"
          class="order-7 lg:pointer-fine:col-start-4 lg:pointer-fine:row-start-1"
          disabled={span() <= narrowestSpan}
          onPress={() => scale(1 / 1.6)}
        />
        <TimelineButton
          name={t("Zoom the timeline out")}
          icon="map-zoom-out"
          class="order-6 lg:pointer-fine:col-start-4 lg:pointer-fine:row-start-2"
          disabled={span() >= widestSpan(range())}
          onPress={() => scale(1.6)}
        />
      </div>
      <Show when={pickingSpeed()}>
        <div
          ref={(element) => (speedMenu = element)}
          role="menu"
          aria-label={t("Playback speed")}
          onKeyDown={speedKeyDown}
          class="absolute bottom-[34px] left-[calc(100%/7)] z-10 flex w-20 flex-col overflow-hidden rounded-xl border border-line bg-card py-1 shadow-xl lg:pointer-fine:bottom-[69px] lg:pointer-fine:left-[62px]"
        >
          {playSpeeds.map((speed) => (
            <button
              type="button"
              role="menuitemradio"
              aria-checked={speed === props.speed ? "true" : "false"}
              class="flex h-10 items-center justify-center text-[15px] font-semibold text-muted tabular-nums outline-none hover:bg-ghost-hover focus-visible:bg-ghost-hover aria-checked:bg-ghost-hover aria-checked:text-ink lg:pointer-fine:h-[30px] lg:pointer-fine:text-[13px]"
              onClick={(event) => {
                if (speedKeyed) {
                  closeSpeeds();
                } else {
                  setPickingSpeed(false);
                  if (event.detail > 0) {
                    strip.focus({ preventScroll: true });
                  }
                }
                speedKeyed = false;
                props.onSpeed(speed);
              }}
            >
              {speedText(speed)}
            </button>
          ))}
        </div>
      </Show>
    </div>
  );
}
