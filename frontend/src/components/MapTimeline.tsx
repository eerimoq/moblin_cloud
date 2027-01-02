import { createEffect, createMemo, createSignal, flush, Show } from "solid-js";
import { dateText } from "../data/places";
import {
  dayAfter,
  dayAt,
  dayShares,
  pickedSpan,
  placeBefore,
  playSpeeds,
  samePeriod,
  steppedEnd,
  wholeSpan,
  widestSpan,
  type Period,
} from "../data/timeline";
import { accentAttributes } from "../data/remoteControl";
import { language, t } from "../i18n";
import Timeline, { datedTimeline } from "./Timeline";
import { TimelineButton } from "./TimelineStrip";

const speedFormat = new Intl.NumberFormat(language);

const speedText = (speed: number) => `${speedFormat.format(speed)}×`;

export default function MapTimeline(props: {
  disabled: boolean;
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
  onPickDates: (period: Period) => void;
  all: boolean;
  onAll: () => void;
  onPlayPause: () => void;
  onMove: (at: number) => void;
  onSlide: (at: number) => void;
}) {
  let slider!: HTMLDivElement;
  let speedButton!: HTMLButtonElement;
  let speedMenu: HTMLDivElement | undefined;
  let speedKeyed = false;
  const [pickingSpeed, setPickingSpeed] = createSignal(false);
  const { strip, passing, setPassing } = datedTimeline({
    at: () => props.at,
    range: () => props.range,
    period: () => props.period,
    startSpan: () =>
      props.disabled
        ? wholeSpan(props.today, props.range)
        : widestSpan(props.stops[props.stops.length - 1] - props.stops[0]),
    isCarried: () => !props.disabled,
    onPress: () => {
      strip.stopGlide();
      setPassing(null);
    },
    onTime: (at) => props.onSlide(at),
    onTimeEnd: (_, speed) => strip.glideTime(speed, () => props.playing),
    onPick: (period, fitted) => {
      props.onTrim(period);
      if (fitted) {
        flush();
        fit();
      }
    },
    onFit: () => fit(),
  });
  const { span, x } = strip;
  const glideZoomTo = (days: number) => strip.ease(strip.easedZoom(days), () => {});
  const fit = () => glideZoomTo(pickedSpan(props.at, props.period));
  const filledYears = createMemo(
    () => new Set(props.stops.map((stop) => Number(dayAt(stop).slice(0, 4)))),
  );
  const pickYear = (year: Period) => {
    if (props.isAllTime || !samePeriod(year, props.period)) {
      props.onPickDates(year);
      flush();
    }
    fit();
  };
  const before = () => placeBefore(props.days, props.at);
  const after = () =>
    dayAfter(props.days, props.at) ?? (props.at < props.last ? props.last : undefined);
  const shares = createMemo(() => dayShares(props.marks));
  const marks = (index: number, passed: boolean) => {
    const at = props.at;
    const reach = span() / 2;
    const x = strip.scale();
    return (shares()[index] ?? [])
      .filter(({ day }) => day <= at === passed && Math.abs(day - at) <= reach)
      .map(
        ({ day, from, to }) =>
          `M${x(day).toFixed(1)} ${(20 + from * 29).toFixed(1)}V${(20 + to * 29).toFixed(1)}`,
      )
      .join("");
  };
  const outside = () => {
    const at = props.at;
    const reach = span() / 2;
    const x = strip.scale();
    return props.outside
      .filter((day) => Math.abs(day - at) <= reach)
      .map((day) => `M${x(day).toFixed(1)} 20V49`)
      .join("");
  };
  const text = () => {
    const period = passing();
    return period
      ? dateText(dayAt(period.from), language, dayAt(period.to - 1))
      : dateText(dayAt(props.at), language);
  };
  const keys: Record<string, (() => number | undefined) | undefined> = {
    ArrowLeft: before,
    ArrowRight: after,
    Home: () => props.first,
    End: () => props.last,
  };

  const keyDown = (event: KeyboardEvent) => {
    if (event.key === " " && event.target === slider) {
      event.preventDefault();
      props.onPlayPause();
      return;
    }
    if (event.shiftKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      const period = steppedEnd(props.stops, props.period, event.key === "ArrowLeft" ? -1 : 1);
      if (period) {
        strip.zoomTo(span());
        props.onTrim(period);
      }
      return;
    }
    const wanted = keys[event.key]?.();
    if (wanted !== undefined) {
      event.preventDefault();
      slider.focus({ preventScroll: true });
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

  return (
    <Timeline
      strip={strip}
      ref={(element) => (slider = element)}
      label={t("Timeline")}
      min={props.range.from}
      max={props.range.to - 1}
      now={Math.floor(props.at)}
      text={text()}
      isAllTime={props.isAllTime}
      onAllTime={() => {
        glideZoomTo(wholeSpan(props.today, props.range));
        props.onAllTime();
      }}
      period={props.period}
      filledYears={filledYears()}
      onPickYear={pickYear}
      drawing={
        <>
          <path d={outside()} class="stroke-muted/40" stroke-width="2" />
          {props.marks.map(({ accent }, index) => (
            <g {...accentAttributes(accent)} stroke-width="2">
              <path
                d={marks(index, false)}
                class={
                  props.all
                    ? "stroke-leaf"
                    : props.marks.length > 1
                      ? "stroke-leaf/40"
                      : "stroke-muted"
                }
              />
              <path d={marks(index, true)} class="stroke-leaf" />
            </g>
          ))}
          <path d={`M${x(props.at)} 17V52`} class="stroke-ink" stroke-width="1.5" />
          <path d={`M${x(props.at)} 48l3.5 6h-7Z`} class="fill-ink stroke-card" stroke-width="1" />
        </>
      }
      disabled={props.disabled}
      columns="grid-cols-[26%_repeat(3,minmax(0,1.2fr))_repeat(2,minmax(0,1fr))]"
      onKeyDown={keyDown}
      onClick={(event) => {
        if (event.detail > 0 && !speedButton.contains(event.target as Node)) {
          slider.focus({ preventScroll: true });
        }
      }}
      menu={
        <Show when={pickingSpeed()}>
          <div
            ref={(element) => (speedMenu = element)}
            role="menu"
            aria-label={t("Playback speed")}
            onKeyDown={speedKeyDown}
            class="absolute bottom-[40px] right-[calc(74%*1.5/5.6-2.5rem)] z-10 flex w-20 flex-col overflow-hidden rounded-xl border border-line bg-card py-1 shadow-xl lg:bottom-[36px]"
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
                      slider.focus({ preventScroll: true });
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
      }
    >
      <TimelineButton
        name={t("Previous place")}
        icon="skip-back"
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
        icon="skip-forward"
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
    </Timeline>
  );
}
