import { createSignal, Show } from "solid-js";
import type { LiveLayer } from "../data/places";
import { storedSpeed } from "../data/timeline";
import { t } from "../i18n";
import { readStored, store } from "../storage";
import Icon, { type IconName } from "./Icon";

const [fogShown, setFogShown] = createSignal(readStored("placeFog") === "1");

const [timelineShown, setTimelineShown] = createSignal(readStored("placeTimeline") === "1");

const [periodsShown, setPeriodsShown] = createSignal(readStored("placePeriods") !== "0");

const [allPlacesShown, setAllPlacesShown] = createSignal(readStored("placeTimelineAll") === "1");

const [playSpeed, setPlaySpeed] = createSignal(storedSpeed(readStored("placeTimelineSpeed")));

export { allPlacesShown, fogShown, periodsShown, playSpeed, timelineShown };

export function pickPlaySpeed(speed: number) {
  setPlaySpeed(speed);
  store("placeTimelineSpeed", speed === 1 ? null : String(speed));
}

export function flipAllPlaces() {
  const shown = !allPlacesShown();
  setAllPlacesShown(shown);
  store("placeTimelineAll", shown ? "1" : null);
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
  periods?: boolean;
  timeline?: boolean;
  onTimeline?: () => void;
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
      <MapToggle
        name={t("Fog of war")}
        icon="cloud"
        on={fogShown()}
        onFlip={() => {
          const shown = !fogShown();
          setFogShown(shown);
          store("placeFog", shown ? "1" : null);
        }}
      />
      <Show when={props.periods}>
        <MapToggle
          name={t("Timeline")}
          icon="clock"
          on={periodsShown()}
          onFlip={() => {
            const shown = !periodsShown();
            setPeriodsShown(shown);
            store("placePeriods", shown ? null : "0");
          }}
        />
      </Show>
      <Show when={props.timeline}>
        <MapToggle
          name={t("Timeline")}
          icon="clock"
          on={timelineShown()}
          onFlip={() => {
            const shown = !timelineShown();
            setTimelineShown(shown);
            store("placeTimeline", shown ? "1" : null);
            props.onTimeline?.();
          }}
        />
      </Show>
    </div>
  );
}
