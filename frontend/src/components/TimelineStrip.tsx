import { createEffect, createMemo, createSignal, flush, For, onSettled, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import {
  clampedSpan,
  heldDay,
  heldFingers,
  releaseSpeed,
  timelineTicks,
  timelineView,
  wheeledAlong,
  type Edge,
  type Period,
  type Tick,
  type Wheeled,
} from "../data/timeline";
import { language, t } from "../i18n";
import DayPicker, { type PickedEdge } from "./DayPicker";
import Icon, { type IconName } from "./Icon";

const tickFormats = {
  day: new Intl.DateTimeFormat(language, { month: "short", day: "numeric", timeZone: "UTC" }),
  month: new Intl.DateTimeFormat(language, { month: "short", timeZone: "UTC" }),
  year: new Intl.DateTimeFormat(language, { year: "numeric", timeZone: "UTC" }),
};

const tickText = (tick: Tick) => tickFormats[tick.kind].format(tick.day * 86400000);

const isMotionReduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function timelineStrip(options: {
  at: () => number;
  range: () => Period;
  edges: () => Period | null;
  startSpan: () => number;
  isCarried?: () => boolean;
  onPress: () => void;
  onWheel?: () => void;
  onTimeStart?: (at: number) => void;
  onTime: (at: number) => void;
  onTimeEnd: (at: number, speed: number) => void;
  onEdge: (edge: Edge, day: number) => void;
  onEdgeEnd: () => void;
  onEdgePicked: () => void;
  onCancel: () => void;
}) {
  let drag: {
    x: number;
    y: number;
    at: number;
    span: number;
    edge: Edge | null;
    day: number;
    along: "time" | "zoom" | "edge" | null;
  } | null = null;
  let pinch: { distance: number; span: number } | null = null;
  const fingers = heldFingers();
  let moves: { x: number; time: number }[] = [];
  let wheeled: Wheeled | null = null;
  const frames = { time: 0, zoom: 0 };
  const carried = timelineView.span;
  const [width, setWidth] = createSignal(timelineView.width);
  const [zoom, setZoom] = createSignal<number | null>(carried);
  const limited = (days: number) => {
    const { from, to } = options.range();
    return clampedSpan(days, to - from, carried);
  };
  const span = createMemo(() => limited(zoom() ?? options.startSpan()));
  const perDay = () => width() / span();
  const scale = () => {
    const middle = width() / 2;
    const at = options.at();
    const pixels = perDay();
    return (day: number) => middle + (day - at) * pixels;
  };
  const x = (day: number) => scale()(day);
  const ticks = createMemo(() =>
    width() > 0
      ? timelineTicks(
          options.at() - span() / 2,
          options.at() + span() / 2,
          (48 / perDay() > 7 ? 48 : 64) / perDay(),
        ).map((tick) => ({ day: tick.day, x: x(tick.day), text: tickText(tick) }))
      : [],
  );
  const zoomTo = (days: number) => setZoom(limited(days));
  const draggedSpan = (from: number, pixels: number) => limited(from * 2 ** (-pixels / 50));

  const stopGlide = () => {
    cancelAnimationFrame(frames.time);
    cancelAnimationFrame(frames.zoom);
  };

  const glide = (
    along: "time" | "zoom",
    released: number,
    lasting: number,
    stopped: () => boolean,
    move: (pixels: number) => void,
  ) => {
    if (Math.abs(released) <= 0.1) {
      return;
    }
    let speed = released;
    let ticked = performance.now();
    const tick = (now: number) => {
      if (stopped() || Math.abs(speed) < 0.02) {
        return;
      }
      const slowed = speed * Math.exp(-Math.max(0, Math.min(50, now - ticked)) / lasting);
      ticked = now;
      move((speed - slowed) * lasting);
      speed = slowed;
      frames[along] = requestAnimationFrame(tick);
    };
    frames[along] = requestAnimationFrame(tick);
  };

  const glideTime = (speed: number, stopped: () => boolean) => {
    let at = options.at();
    glide(
      "time",
      speed,
      325,
      () => stopped() || options.at() !== at,
      (pixels) => {
        at -= pixels / perDay();
        options.onTime(at);
      },
    );
  };

  const glideZoom = (speed: number) => {
    let zoomed = span();
    glide(
      "zoom",
      speed,
      120,
      () => span() !== zoomed,
      (pixels) => {
        zoomed = draggedSpan(zoomed, pixels);
        setZoom(zoomed);
      },
    );
  };

  const ease = (move: (eased: number) => void, done: () => void) => {
    stopGlide();
    if (isMotionReduced()) {
      move(1);
      done();
      return;
    }
    const started = performance.now();
    const tick = (now: number) => {
      const passed = Math.max(0, Math.min(1, (now - started) / 350));
      move(1 - (1 - passed) ** 3);
      if (passed < 1) {
        frames.time = requestAnimationFrame(tick);
      } else {
        done();
      }
    };
    frames.time = requestAnimationFrame(tick);
  };

  const easedZoom = (days: number) => {
    const from = span();
    const to = limited(days);
    return (eased: number) => zoomTo(from * (to / from) ** eased);
  };

  createEffect(
    () => ({ span: span(), day: options.at() }),
    (view) => {
      if (options.isCarried?.() ?? true) {
        Object.assign(timelineView, view);
      }
    },
  );

  const hold = (edge: Edge | null = null) => {
    moves = [];
    const finger = fingers.single();
    const spread = fingers.spread();
    const edges = options.edges();
    drag = finger
      ? {
          ...finger,
          at: options.at(),
          span: span(),
          edge,
          day: edge && edges ? heldDay(edges[edge], options.at(), span() / 2) : options.at(),
          along: null,
        }
      : null;
    pinch = spread === null ? null : { distance: spread, span: span() };
  };

  const press = (event: PointerEvent & { currentTarget: HTMLElement }) => {
    if (event.button !== 0) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    fingers.press(event.pointerId, event.clientX, event.clientY);
    const grip = (event.target as Element).closest<HTMLElement>("[data-edge]");
    cancelAnimationFrame(frames.zoom);
    options.onPress();
    hold((grip?.dataset.edge as Edge | undefined) ?? null);
  };

  const move = (event: PointerEvent) => {
    if (!fingers.move(event.pointerId, event.clientX, event.clientY)) {
      return;
    }
    const spread = fingers.spread();
    if (pinch && spread !== null) {
      stopGlide();
      zoomTo((pinch.span * pinch.distance) / spread);
      return;
    }
    if (!drag) {
      return;
    }
    const right = event.clientX - drag.x;
    const down = event.clientY - drag.y;
    if (drag.along === null && Math.max(Math.abs(right), Math.abs(down)) > 3) {
      stopGlide();
      if (drag.edge) {
        drag.along = "edge";
        setZoom(drag.span);
      } else if (Math.abs(down) > Math.abs(right)) {
        drag.along = "zoom";
        drag.y += Math.sign(down) * 3;
      } else {
        drag.along = "time";
        drag.x += Math.sign(right) * 3;
        options.onTimeStart?.(drag.at);
      }
    }
    if (drag.along === "edge" && drag.edge) {
      options.onEdge(drag.edge, drag.day + right / perDay());
    } else if (drag.along !== null) {
      const zooming = drag.along === "zoom";
      moves = moves.filter(({ time }) => event.timeStamp - time <= 100);
      moves.push({ x: zooming ? event.clientY : event.clientX, time: event.timeStamp });
      if (zooming) {
        setZoom(draggedSpan(drag.span, event.clientY - drag.y));
      } else {
        options.onTime(drag.at - (event.clientX - drag.x) / perDay());
      }
    }
  };

  const release = (event: PointerEvent, keep: boolean): Edge | null => {
    if (!fingers.lift(event.pointerId)) {
      return null;
    }
    const held = drag;
    const speed = isMotionReduced() ? 0 : releaseSpeed(moves, event.timeStamp);
    hold();
    if (fingers.count() > 0) {
      return null;
    }
    if (held?.along === "edge" && keep) {
      options.onEdgeEnd();
    } else if (held?.along === "time" && keep) {
      options.onTimeEnd(held.at - (event.clientX - held.x) / perDay(), speed);
    } else {
      if (held?.along === "zoom" && keep) {
        glideZoom(speed);
      }
      options.onCancel();
    }
    return keep && held?.along === null ? held.edge : null;
  };

  const pickEdge = (edge: Edge, day: number) => {
    stopGlide();
    zoomTo(span());
    options.onEdge(edge, day);
    flush();
    options.onEdgePicked();
  };

  const wheel = (event: WheelEvent) => {
    event.preventDefault();
    stopGlide();
    const pixels = event.deltaMode === 0 ? 1 : 20;
    wheeled = wheeledAlong(wheeled, event.deltaX * pixels, event.deltaY * pixels, event.timeStamp);
    const along = event.ctrlKey ? "zoom" : wheeled.along;
    if (along === "time") {
      options.onTime(options.at() + (event.deltaX * pixels) / perDay());
    } else if (along === "zoom") {
      zoomTo(span() * Math.exp(event.deltaY * pixels * (event.ctrlKey ? 0.01 : 0.002)));
    }
    options.onWheel?.();
  };

  return {
    range: options.range,
    edges: options.edges,
    shaded: () => options.edges() ?? options.range(),
    width,
    setWidth,
    span,
    limited,
    zoomTo,
    perDay,
    scale,
    x,
    ticks,
    stopGlide,
    glideTime,
    ease,
    easedZoom,
    press,
    move,
    release,
    pickEdge,
    wheel,
  };
}

export function TimelineBox(props: {
  columns: string;
  disabled?: boolean;
  menu?: JSX.Element;
  onKeyDown?: (event: KeyboardEvent) => void;
  onClick?: (event: MouseEvent) => void;
  children: JSX.Element;
}) {
  let box!: HTMLDivElement;

  onSettled(() => {
    const keepUnselected = (event: Event) => event.preventDefault();
    box.addEventListener("touchstart", keepUnselected, { passive: false });
    box.addEventListener("selectstart", keepUnselected);
    return () => {
      box.removeEventListener("touchstart", keepUnselected);
      box.removeEventListener("selectstart", keepUnselected);
    };
  });

  return (
    <div
      ref={(element) => (box = element)}
      inert={props.disabled}
      class="relative shrink-0 bg-card select-none"
    >
      <div
        role="group"
        aria-label={t("Timeline")}
        class={`grid ${props.columns} grid-rows-[66px_36px] gap-px border-t border-line bg-line lg:grid-rows-[66px_30px] ${props.disabled ? "opacity-50" : ""}`}
        onKeyDown={(event) => props.onKeyDown?.(event)}
        onClick={(event) => props.onClick?.(event)}
      >
        {props.children}
      </div>
      {props.menu}
    </div>
  );
}

export function TimelineStrip(props: {
  strip: ReturnType<typeof timelineStrip>;
  ref?: (element: HTMLDivElement) => void;
  label: string;
  min: number;
  max: number;
  now: number;
  text: string;
  onKeyDown?: (event: KeyboardEvent) => void;
  children: JSX.Element;
}) {
  let element!: HTMLDivElement;
  let picker: HTMLDivElement | undefined;
  let opened = false;
  const [picking, setPicking] = createSignal<PickedEdge | null>(null);
  const { width, x, ticks, range, edges, shaded, setWidth, stopGlide } = props.strip;
  const { press, move, release, pickEdge, wheel } = props.strip;

  const openPicker = (edge: Edge) => {
    const { top, bottom } = element.getBoundingClientRect();
    opened = true;
    setPicking({
      edge,
      x: Math.max(0, Math.min(width(), x(shaded()[edge]))),
      above: top > window.innerHeight - bottom,
      days: shaded(),
      range: range(),
    });
  };

  const closePicker = () => {
    setPicking(null);
    element.focus({ preventScroll: true });
  };

  createEffect(
    () => picking() !== null,
    (open) => {
      if (!open) {
        return;
      }
      const onPointerDown = (event: PointerEvent) => {
        if (!picker?.contains(event.target as Node)) {
          setPicking(null);
        }
      };
      document.addEventListener("pointerdown", onPointerDown, true);
      return () => document.removeEventListener("pointerdown", onPointerDown, true);
    },
  );

  onSettled(() => {
    const measure = () => {
      timelineView.width = element.clientWidth;
      setWidth(element.clientWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    element.addEventListener("wheel", wheel, { passive: false });
    return () => {
      stopGlide();
      observer.disconnect();
      element.removeEventListener("wheel", wheel);
    };
  });

  return (
    <div class="col-span-full min-w-0 bg-card">
      <div
        ref={(found) => {
          element = found;
          props.ref?.(found);
        }}
        role="slider"
        tabindex="0"
        aria-label={props.label}
        aria-orientation="horizontal"
        aria-valuemin={props.min}
        aria-valuemax={props.max}
        aria-valuenow={props.now}
        aria-valuetext={props.text}
        class="relative size-full cursor-grab touch-none overflow-hidden outline-none focus-visible:bg-ghost active:cursor-grabbing"
        onKeyDown={(event) => props.onKeyDown?.(event)}
        onClick={(event) => {
          if (opened) {
            event.stopPropagation();
          }
        }}
        onPointerDown={(event) => {
          opened = false;
          press(event);
        }}
        onPointerMove={move}
        onPointerUp={(event) => {
          const edge = release(event, true);
          if (edge) {
            openPicker(edge);
          }
        }}
        onPointerCancel={(event) => release(event, false)}
      >
        <svg width={width()} height="66" class="pointer-events-none block" aria-hidden="true">
          <rect width={Math.max(0, x(shaded().from))} height="66" class="fill-muted/15" />
          <rect
            x={Math.min(width(), x(shaded().to))}
            width={Math.max(0, width() - x(shaded().to))}
            height="66"
            class="fill-muted/15"
          />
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
          {props.children}
        </svg>
        <Show when={edges()}>
          {(days) => <TimelineHandles from={x(days().from)} to={x(days().to)} width={width()} />}
        </Show>
        <span class="pointer-events-none absolute top-0.5 left-1/2 -translate-x-1/2 text-[12px] font-semibold whitespace-nowrap text-ink tabular-nums">
          {props.text}
        </span>
      </div>
      <Show when={picking()} keyed>
        {(picked) => (
          <DayPicker
            picked={picked}
            ref={(card) => (picker = card)}
            onPick={pickEdge}
            onClose={closePicker}
          />
        )}
      </Show>
    </div>
  );
}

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

function TimelineHandles(props: { from: number; to: number; width: number }) {
  const handle = (edge: Edge) => {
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
