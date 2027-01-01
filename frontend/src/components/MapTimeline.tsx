import { createEffect, createMemo, createSignal, For, onSettled, Show } from "solid-js";
import { dateText } from "../data/places";
import {
  clampedSpan,
  dayAfter,
  dayAt,
  dayShares,
  heldDay,
  placeBefore,
  playSpeeds,
  releaseSpeed,
  steppedEnd,
  timelineTicks,
  timelineView,
  trimmedPeriod,
  wheeledAlong,
  wholeSpan,
  widestSpan,
  type Period,
  type Tick,
  type Wheeled,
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

export const tickText = (tick: Tick) => tickFormats[tick.kind].format(tick.day * 86400000);

export function TimelineButton(props: {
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
      class="group bg-card text-muted hover:text-ink aria-pressed:text-ink disabled:pointer-events-none"
      onClick={() => props.onPress()}
    >
      <span class="flex size-full items-center justify-center transition-colors group-hover:bg-ghost-hover group-aria-pressed:bg-ghost-hover group-disabled:opacity-40">
        <Icon name={props.icon} class="size-4" />
      </span>
    </button>
  );
}

export function TimelineShortcut(props: { name: string; on: boolean; onPress: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={props.on ? "true" : "false"}
      class="group min-w-0 bg-card text-[12px] leading-tight lg:text-[13px] font-semibold text-muted hover:text-ink aria-pressed:text-ink"
      onClick={() => props.onPress()}
    >
      <span class="flex size-full items-center justify-center px-0.5 transition-colors group-hover:bg-ghost-hover group-aria-pressed:bg-ghost-hover">
        {props.name}
      </span>
    </button>
  );
}

export function TimelineHandles(props: { from: number; to: number; width: number }) {
  const handle = (edge: "from" | "to") => {
    const at = () => Math.max(5, Math.min(props.width - 5, props[edge]));
    const held = () => at() !== props[edge];
    const leftward = () => (held() ? at() > 5 : edge === "from");
    const covered = () => (edge === "from" ? props.to < 5 : props.from > props.width - 5);
    return (
      <span
        data-edge={edge}
        class={`absolute inset-y-0 w-8 cursor-ew-resize items-start pt-5 lg:w-5 ${covered() ? "hidden" : "flex"} ${leftward() ? "justify-end" : ""}`}
        style={
          leftward()
            ? { right: `${props.width - at() - 4}px`, left: "auto" }
            : { left: `${at() - 4}px`, right: "auto" }
        }
      >
        <span
          class={`box-content h-6.5 w-1.5 rounded-full border border-card bg-ink ${held() ? "opacity-60" : ""}`}
        />
      </span>
    );
  };
  return (
    <>
      {handle("from")}
      {handle("to")}
    </>
  );
}

export default function MapTimeline(props: {
  days: number[];
  stops: number[];
  outside: number[];
  range: Period;
  period: Period;
  onTrim: (period: Period) => void;
  marks: { accent?: string; days: number[] }[];
  first: number;
  last: number;
  at: number;
  playing: boolean;
  speed: number;
  onSpeed: (speed: number) => void;
  today: number;
  isAllTime: boolean;
  onAllTime: () => void;
  all: boolean;
  onAll: () => void;
  onPlayPause: () => void;
  onMove: (at: number) => void;
  onSlide: (at: number) => void;
}) {
  let box!: HTMLDivElement;
  let strip!: HTMLDivElement;
  let speedButton!: HTMLButtonElement;
  let speedMenu: HTMLDivElement | undefined;
  let speedKeyed = false;
  const [pickingSpeed, setPickingSpeed] = createSignal(false);
  let drag: {
    x: number;
    y: number;
    at: number;
    span: number;
    edge: "from" | "to" | null;
    period: Period;
    along: "time" | "zoom" | "edge" | null;
  } | null = null;
  let pinch: { distance: number; span: number } | null = null;
  const touches = new Map<number, { x: number; y: number }>();
  let moves: { x: number; time: number }[] = [];
  let gliding = 0;
  let wheeled: Wheeled | null = null;
  const carried = timelineView.span;
  const [width, setWidth] = createSignal(timelineView.width);
  const [zoom, setZoom] = createSignal<number | null>(carried);
  const [trimming, setTrimming] = createSignal<Period | null>(null);
  const range = () => props.range.to - props.range.from;
  const history = () => props.stops[props.stops.length - 1] - props.stops[0];
  const limited = (days: number) => clampedSpan(days, range(), carried);
  const edges = () => trimming() ?? props.period;
  const span = createMemo(() => limited(zoom() ?? widestSpan(history())));
  const perDay = () => width() / span();
  const x = (day: number) => width() / 2 + (day - props.at) * perDay();
  const before = () => placeBefore(props.days, props.at);
  const after = () =>
    dayAfter(props.days, props.at) ?? (props.at < props.last ? props.last : undefined);
  const ticks = createMemo(() =>
    width() > 0
      ? timelineTicks(
          props.at - span() / 2,
          props.at + span() / 2,
          (48 / perDay() > 7 ? 48 : 64) / perDay(),
        ).map((tick) => ({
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
      .filter(({ day }) => day <= at === passed && Math.abs(day - props.at) <= reach)
      .map(
        ({ day, from, to }) =>
          `M${x(day).toFixed(1)} ${(20 + from * 29).toFixed(1)}V${(20 + to * 29).toFixed(1)}`,
      )
      .join("");
  };
  const outside = () =>
    props.outside
      .filter((day) => Math.abs(day - props.at) <= span() / 2)
      .map((day) => `M${x(day).toFixed(1)} 20V49`)
      .join("");
  const text = () => {
    const period = trimming();
    return period
      ? dateText(dayAt(period.from), language, dayAt(period.to - 1))
      : dateText(dayAt(props.at), language);
  };
  const scale = (factor: number) => setZoom(limited(span() * factor));

  const draggedSpan = (from: number, pixels: number) => limited(from * 2 ** (pixels / 50));

  const distance = () => {
    const [one, other] = [...touches.values()];
    return Math.max(16, Math.abs(one.x - other.x));
  };

  const stopGlide = () => {
    cancelAnimationFrame(gliding);
    gliding = 0;
  };

  const glide = (
    released: number,
    lasting: number,
    stopped: () => boolean,
    move: (pixels: number) => void,
  ) => {
    let speed = released;
    let ticked = performance.now();
    const tick = (now: number) => {
      if (stopped() || Math.abs(speed) < 0.02) {
        gliding = 0;
        return;
      }
      const slowed = speed * Math.exp(-Math.max(0, Math.min(50, now - ticked)) / lasting);
      ticked = now;
      move((speed - slowed) * lasting);
      speed = slowed;
      gliding = requestAnimationFrame(tick);
    };
    gliding = requestAnimationFrame(tick);
  };

  const glideTime = (speed: number) => {
    let at = props.at;
    glide(
      speed,
      325,
      () => props.playing || props.at !== at,
      (pixels) => {
        at -= pixels / perDay();
        props.onSlide(at);
      },
    );
  };

  const glideZoom = (speed: number) => {
    let zoomed = span();
    glide(
      speed,
      120,
      () => span() !== zoomed,
      (pixels) => {
        zoomed = draggedSpan(zoomed, pixels);
        setZoom(zoomed);
      },
    );
  };

  createEffect(
    () => ({ span: span(), day: props.at }),
    (view) => {
      Object.assign(timelineView, view);
    },
  );

  const trim = (period: Period) => {
    if (period.from !== props.period.from || period.to !== props.period.to) {
      props.onTrim(period);
    }
  };

  const hold = (edge: "from" | "to" | null = null) => {
    moves = [];
    const [touch] = touches.values();
    drag =
      touches.size === 1
        ? {
            ...touch,
            at: props.at,
            span: span(),
            edge,
            period: props.period,
            along: null,
          }
        : null;
    pinch = touches.size === 2 ? { distance: distance(), span: span() } : null;
  };

  const release = (event: PointerEvent) => {
    if (touches.delete(event.pointerId)) {
      setTrimming(null);
      hold();
    }
  };

  const wheel = (event: WheelEvent) => {
    event.preventDefault();
    const pixels = event.deltaMode === 0 ? 1 : 20;
    wheeled = wheeledAlong(wheeled, event.deltaX * pixels, event.deltaY * pixels, event.timeStamp);
    const along = event.ctrlKey ? "zoom" : wheeled.along;
    if (along === "time") {
      props.onSlide(props.at + (event.deltaX * pixels) / perDay());
    } else if (along === "zoom") {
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
    if (event.shiftKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      const period = steppedEnd(props.stops, props.period, event.key === "ArrowLeft" ? -1 : 1);
      if (period) {
        setZoom(span());
        trim(period);
      }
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
      observer.disconnect();
      strip.removeEventListener("wheel", wheel);
      box.removeEventListener("touchstart", keepUnselected);
      box.removeEventListener("selectstart", keepUnselected);
    };
  });

  return (
    <div
      ref={(element) => (box = element)}
      class="relative shrink-0 select-none lg:absolute lg:right-[54px] lg:bottom-[25.4px] lg:left-[54px] lg:mx-auto lg:max-w-2xl"
    >
      <div
        role="group"
        aria-label={t("Timeline")}
        class="grid grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1.3fr))_repeat(2,minmax(0,1fr))] grid-rows-[66px_36px] gap-px border-t border-line bg-line lg:grid-rows-[66px_30px] lg:overflow-hidden lg:rounded lg:border-2 lg:border-black/20 lg:bg-clip-padding"
        onKeyDown={keyDown}
        onClick={(event) => {
          if (event.detail > 0 && !speedButton.contains(event.target)) {
            strip.focus({ preventScroll: true });
          }
        }}
      >
        <div class="col-span-full min-w-0 bg-card">
          <div
            ref={(element) => (strip = element)}
            role="slider"
            tabindex="0"
            aria-label={t("Timeline")}
            aria-orientation="horizontal"
            aria-valuemin={props.range.from}
            aria-valuemax={props.range.to - 1}
            aria-valuenow={Math.floor(props.at)}
            aria-valuetext={text()}
            class="relative size-full cursor-grab touch-none overflow-hidden outline-none focus-visible:bg-ghost active:cursor-grabbing"
            onPointerDown={(event) => {
              if (event.button === 0) {
                event.currentTarget.setPointerCapture(event.pointerId);
                touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
                const grip = (event.target as Element).closest<HTMLElement>("[data-edge]");
                stopGlide();
                setTrimming(null);
                hold((grip?.dataset.edge as "from" | "to" | undefined) ?? null);
              }
            }}
            onPointerMove={(event) => {
              if (!touches.has(event.pointerId)) {
                return;
              }
              touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
              if (pinch) {
                setZoom(limited((pinch.span * pinch.distance) / distance()));
              } else if (drag) {
                const right = event.clientX - drag.x;
                const down = event.clientY - drag.y;
                if (drag.along === null && Math.max(Math.abs(right), Math.abs(down)) > 3) {
                  if (drag.edge) {
                    drag.along = "edge";
                    setZoom(span());
                  } else if (Math.abs(down) > Math.abs(right)) {
                    drag.along = "zoom";
                    drag.y += Math.sign(down) * 3;
                  } else {
                    drag.along = "time";
                    drag.x += Math.sign(right) * 3;
                  }
                }
                if (drag.along === "edge" && drag.edge) {
                  setTrimming(
                    trimmedPeriod(
                      drag.period,
                      drag.edge,
                      heldDay(drag.period[drag.edge], drag.at, drag.span / 2) + right / perDay(),
                      props.range.from,
                      props.range.to,
                    ),
                  );
                } else if (drag.along !== null) {
                  const zooming = drag.along === "zoom";
                  moves = moves.filter(({ time }) => event.timeStamp - time <= 100);
                  moves.push({ x: zooming ? event.clientY : event.clientX, time: event.timeStamp });
                  if (zooming) {
                    setZoom(draggedSpan(drag.span, event.clientY - drag.y));
                  } else {
                    props.onSlide(drag.at - (event.clientX - drag.x) / perDay());
                  }
                }
              }
            }}
            onPointerUp={(event) => {
              const along = drag?.along;
              const speed = along ? releaseSpeed(moves, event.timeStamp) : 0;
              const period = along === "edge" ? trimming() : null;
              release(event);
              if (period) {
                trim(period);
                return;
              }
              if (
                Math.abs(speed) > 0.1 &&
                !matchMedia("(prefers-reduced-motion: reduce)").matches
              ) {
                (along === "zoom" ? glideZoom : glideTime)(speed);
              }
            }}
            onPointerCancel={release}
          >
            <svg width={width()} height="66" class="pointer-events-none block" aria-hidden="true">
              <rect
                x="0"
                y="0"
                width={Math.max(0, x(edges().from))}
                height="66"
                class="fill-muted/15"
              />
              <rect
                x={Math.min(width(), x(edges().to))}
                y="0"
                width={Math.max(0, width() - x(edges().to))}
                height="66"
                class="fill-muted/15"
              />
              <path d={outside()} class="stroke-muted/40" stroke-width="2" />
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
              {props.marks.map(({ accent }, index) => (
                <g {...accentAttributes(accent)} stroke-width="2">
                  <path
                    d={marks(index, false)}
                    class={props.marks.length > 1 ? "stroke-leaf/40" : "stroke-muted"}
                  />
                  <path d={marks(index, true)} class="stroke-leaf" />
                </g>
              ))}
              <path d={`M${x(props.at)} 17V52`} class="stroke-ink" stroke-width="1.5" />
              <path
                d={`M${x(props.at)} 48l3.5 6h-7Z`}
                class="fill-ink stroke-card"
                stroke-width="1"
              />
            </svg>
            <TimelineHandles from={x(edges().from)} to={x(edges().to)} width={width()} />
            <span class="pointer-events-none absolute top-0.5 left-1/2 -translate-x-1/2 text-[12px] font-semibold whitespace-nowrap text-ink tabular-nums">
              {text()}
            </span>
          </div>
        </div>
        <TimelineShortcut
          name={t("All time")}
          on={props.isAllTime}
          onPress={() => {
            stopGlide();
            setZoom(limited(wholeSpan(props.today, props.range)));
            props.onAllTime();
          }}
        />
        <TimelineButton
          name={t("Previous place")}
          icon="chevron-left"
          disabled={before() === undefined}
          onPress={() => props.onMove(before() ?? props.at)}
        />
        <TimelineButton
          name={props.playing ? t("Pause") : t("Play")}
          icon={props.playing ? "pause" : "play"}
          onPress={() => props.onPlayPause()}
        />
        <TimelineButton
          name={t("Next place")}
          icon="chevron-right"
          disabled={after() === undefined}
          onPress={() => props.onMove(after() ?? props.at)}
        />
        <button
          ref={(element) => (speedButton = element)}
          type="button"
          title={t("Playback speed")}
          aria-label={`${t("Playback speed")} ${speedText(props.speed)}`}
          aria-haspopup="menu"
          aria-expanded={pickingSpeed() ? "true" : "false"}
          class="group bg-card text-[14px] font-semibold text-muted tabular-nums hover:text-ink aria-expanded:text-ink"
          onClick={() => setPickingSpeed(!pickingSpeed())}
        >
          <span class="flex size-full items-center justify-center transition-colors group-focus-visible:bg-ghost-hover group-aria-expanded:bg-ghost-hover">
            {speedText(props.speed)}
          </span>
        </button>
        <TimelineButton
          name={t("All places")}
          icon="eye"
          on={props.all}
          onPress={() => props.onAll()}
        />
      </div>
      <Show when={pickingSpeed()}>
        <div
          ref={(element) => (speedMenu = element)}
          role="menu"
          aria-label={t("Playback speed")}
          onKeyDown={speedKeyDown}
          class="absolute bottom-[40px] right-[calc(100%*1.5/7.9-2.5rem)] z-10 flex w-20 flex-col overflow-hidden rounded-xl border border-line bg-card py-1 shadow-xl lg:bottom-[36px]"
        >
          {playSpeeds.map((speed) => (
            <button
              type="button"
              role="menuitemradio"
              aria-checked={speed === props.speed ? "true" : "false"}
              class="flex h-10 items-center justify-center text-[15px] font-semibold text-muted tabular-nums outline-none hover:bg-ghost-hover focus-visible:bg-ghost-hover aria-checked:bg-ghost-hover aria-checked:text-ink lg:h-[30px] lg:text-[13px]"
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
