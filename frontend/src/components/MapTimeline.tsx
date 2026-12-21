import { createMemo } from "solid-js";
import { dateText } from "../data/places";
import { language, t } from "../i18n";
import Icon from "./Icon";

export default function MapTimeline(props: {
  steps: number;
  at: number;
  day: string;
  playing: boolean;
  onPlay: () => void;
  onPause: () => void;
  onMove: (at: number) => void;
}) {
  const name = () => (props.playing ? t("Pause") : t("Play"));
  const shown = () => dateText(props.day, language);
  const year = createMemo(() => props.day.slice(0, 4));
  const widest = createMemo(() =>
    Array.from({ length: 12 }, (_, month) =>
      dateText(`${year()}-${String(month + 1).padStart(2, "0")}-28`, language),
    ),
  );

  return (
    <div
      role="group"
      aria-label={t("Timeline")}
      class="absolute right-[54px] bottom-[25.4px] left-[54px] mx-auto hidden h-[34px] max-w-md items-center gap-2 rounded border-2 border-black/20 bg-clip-padding bg-card pr-2.5 lg:flex"
    >
      <button
        type="button"
        title={name()}
        aria-label={name()}
        class="flex size-[30px] shrink-0 items-center justify-center rounded-l-sm text-muted transition-colors hover:bg-ghost-hover hover:text-ink"
        onClick={() => (props.playing ? props.onPause() : props.onPlay())}
      >
        <Icon name={props.playing ? "pause" : "play"} class="size-4" />
      </button>
      <input
        type="range"
        aria-label={t("Timeline")}
        aria-valuetext={shown()}
        class="min-w-0 flex-1 accent-leaf"
        min={0}
        max={props.steps}
        step={1}
        value={props.at}
        onInput={(event) => props.onMove(Number(event.currentTarget.value))}
      />
      <span class="grid shrink-0 justify-items-end text-[13px] font-semibold whitespace-nowrap text-ink tabular-nums">
        {widest().map((sample) => (
          <span aria-hidden="true" class="invisible col-start-1 row-start-1">
            {sample}
          </span>
        ))}
        <span class="col-start-1 row-start-1">{shown()}</span>
      </span>
    </div>
  );
}
