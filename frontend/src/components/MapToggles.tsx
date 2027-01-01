import { createSignal, Show } from "solid-js";
import type { LiveLayer } from "../data/places";
import { storedSpeed } from "../data/timeline";
import { t } from "../i18n";
import { readStored, store } from "../storage";
import Icon, { type IconName } from "./Icon";

function storedSwitch(key: string, usual: boolean) {
  const other = usual ? "0" : "1";
  const [on, setOn] = createSignal((readStored(key) === other) !== usual);
  const flip = () => {
    const wanted = !on();
    setOn(wanted);
    store(key, wanted === usual ? null : other);
    return wanted;
  };
  return [on, flip] as const;
}

const [fogShown, flipFog] = storedSwitch("placeFog", false);

const [timelineShown, flipTimeline] = storedSwitch("placeTimeline", true);

const [allPlacesShown, flipAllPlaces] = storedSwitch("placeTimelineAll", false);

const [playSpeed, setPlaySpeed] = createSignal(storedSpeed(readStored("placeTimelineSpeed")));

export { allPlacesShown, flipAllPlaces, fogShown, playSpeed, timelineShown };

export function pickPlaySpeed(speed: number) {
  setPlaySpeed(speed);
  store("placeTimelineSpeed", speed === 1 ? null : String(speed));
}

function MapToggle(props: {
  name: string;
  icon: IconName;
  on: boolean;
  onFlip: () => void;
  red?: boolean;
}) {
  return (
    <button
      type="button"
      title={props.name}
      aria-label={props.name}
      aria-pressed={props.on ? "true" : "false"}
      class={[
        "flex size-[30px] items-center justify-center text-muted transition-colors hover:bg-ghost-hover aria-pressed:bg-ghost-hover aria-pressed:text-ink",
        { "aria-pressed:text-live!": props.red === true },
      ]}
      onClick={() => props.onFlip()}
    >
      <Icon name={props.icon} class="size-4" />
    </button>
  );
}

export default function MapToggles(props: {
  live: LiveLayer;
  onPick: (live: LiveLayer) => void;
  timeline?: boolean;
  onTimeline?: (shown: boolean) => void;
}) {
  const live = () => props.live === "all" || props.live === "only";
  const others = () => props.live === "all" || props.live === "hidden";
  const pick = (live: boolean, others: boolean) =>
    props.onPick(live ? (others ? "all" : "only") : others ? "hidden" : "none");

  return (
    <div
      role="group"
      class="absolute bottom-[19.4px] left-1 flex flex-col divide-y divide-line overflow-hidden rounded border-2 border-black/20 bg-clip-padding bg-card lg:bottom-[25.4px] lg:left-2.5"
    >
      <MapToggle
        name={t("Live places")}
        icon="play"
        on={live()}
        onFlip={() => pick(!live(), others())}
        red
      />
      <MapToggle
        name={t("Other places")}
        icon="location"
        on={others()}
        onFlip={() => pick(live(), !others())}
      />
      <MapToggle name={t("Fog of war")} icon="cloud" on={fogShown()} onFlip={flipFog} />
      <Show when={props.timeline}>
        <MapToggle
          name={t("Timeline")}
          icon="clock"
          on={timelineShown()}
          onFlip={() => props.onTimeline?.(flipTimeline())}
        />
      </Show>
    </div>
  );
}
