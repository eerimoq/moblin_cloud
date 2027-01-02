import { createSignal, flush } from "solid-js";
import type { JSX } from "@solidjs/web";
import { samePeriod, trimmedPeriod, type Period } from "../data/timeline";
import { timelineYears } from "./TimelineYears";
import { TimelineBox, TimelineStrip, timelineStrip } from "./TimelineStrip";

type StripOptions = Parameters<typeof timelineStrip>[0];

export function datedTimeline(
  options: Omit<StripOptions, "edges" | "onEdge" | "onEdgeEnd" | "onEdgePicked" | "onCancel"> & {
    period: () => Period | null;
    onPick: (period: Period, fitted: boolean) => void;
    onFit: () => void;
    onCancel?: () => void;
  },
) {
  const [passing, setPassing] = createSignal<Period | null>(null);
  const settled = () => options.period() ?? options.range();

  const change = (period: Period | null, fitted: boolean) => {
    const changed = period !== null && !samePeriod(period, settled());
    if (changed) {
      options.onPick(period, fitted);
    }
    return changed;
  };

  const strip = timelineStrip({
    ...options,
    edges: () => passing() ?? settled(),
    onEdge: (edge, day) => setPassing(trimmedPeriod(settled(), edge, day, options.range())),
    onEdgeEnd: () => {
      const period = passing();
      setPassing(null);
      change(period, false);
    },
    onEdgePicked: () => {
      const period = passing();
      setPassing(null);
      flush();
      if (!change(period, true)) {
        options.onFit();
      }
    },
    onCancel: () => {
      if (passing()) {
        setPassing(null);
        options.onCancel?.();
      }
    },
  });

  return { strip, passing, setPassing };
}

export default function Timeline(props: {
  strip: ReturnType<typeof timelineStrip>;
  ref?: (element: HTMLDivElement) => void;
  label: string;
  min: number;
  max: number;
  now: number;
  text: string;
  columns: string;
  disabled?: boolean;
  drawing: JSX.Element;
  menu?: JSX.Element;
  isAllTime: boolean;
  onAllTime: () => void;
  period: Period;
  filledYears: Set<number> | null;
  onPickYear: (period: Period) => void;
  onStripKeyDown?: (event: KeyboardEvent) => void;
  onKeyDown?: (event: KeyboardEvent) => void;
  onClick?: (event: MouseEvent) => void;
  children: JSX.Element;
}) {
  let slider!: HTMLDivElement;
  const years = timelineYears({
    range: () => props.strip.range(),
    period: () => (props.isAllTime ? null : props.period),
    filled: () => props.filledYears,
    onPick: (period) => props.onPickYear(period),
    onAllTime: () => props.onAllTime(),
    onPicked: () => slider.focus({ preventScroll: true }),
  });

  return (
    <TimelineBox
      columns={props.columns}
      disabled={props.disabled}
      menu={
        <>
          {years.menu()}
          {props.menu}
        </>
      }
      onKeyDown={(event) => props.onKeyDown?.(event)}
      onClick={(event) => props.onClick?.(event)}
    >
      <TimelineStrip
        strip={props.strip}
        ref={(element) => {
          slider = element;
          props.ref?.(element);
        }}
        label={props.label}
        min={props.min}
        max={props.max}
        now={props.now}
        text={props.text}
        onKeyDown={(event) => props.onStripKeyDown?.(event)}
      >
        {props.drawing}
      </TimelineStrip>
      {years.button()}
      {props.children}
    </TimelineBox>
  );
}
