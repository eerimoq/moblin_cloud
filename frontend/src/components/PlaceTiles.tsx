import { createSignal, For, Show } from "solid-js";
import { t } from "../i18n";
import { readStored, store } from "../storage";
import Icon from "./Icon";

export type PlacesLayout = "list" | "grid";

const [chosen, setChosen] = createSignal(readStored("mapPlaces"));

export const placesLayout = (pictured: boolean): PlacesLayout =>
  pictured && chosen() !== "list" ? "grid" : "list";

export function LayoutSwitch(props: { layout: PlacesLayout }) {
  return (
    <div class="flex shrink-0 rounded-full border-[1.5px] border-line p-0.5">
      <For each={["grid", "list"] as const}>
        {(wanted) => (
          <button
            type="button"
            aria-label={wanted === "grid" ? t("Pictures") : t("List")}
            aria-pressed={props.layout === wanted ? "true" : "false"}
            class="flex size-8 items-center justify-center rounded-full text-muted transition-colors hover:text-ink aria-pressed:bg-ghost aria-pressed:text-ink"
            onClick={() => {
              setChosen(wanted);
              store("mapPlaces", wanted);
            }}
          >
            <Icon name={wanted} class="size-4" />
          </button>
        )}
      </For>
    </div>
  );
}

export const tilesClass =
  "grid grid-cols-2 gap-x-3 gap-y-5 px-5 pb-8 sm:grid-cols-3 sm:px-6 lg:grid-cols-2";

export function PlaceTile(props: {
  name: string;
  detail?: string;
  picture: string | null;
  onSelect: () => void;
}) {
  const [broken, setBroken] = createSignal(false);
  const picture = () => (broken() ? null : props.picture);

  return (
    <button
      type="button"
      class="group flex w-full flex-col gap-2 text-left"
      onClick={() => props.onSelect()}
    >
      <span class="flex aspect-[4/3] w-full justify-center">
        <span
          class={[
            "flex max-w-full items-center justify-center overflow-hidden rounded-2xl border-[1.5px] border-line bg-well transition-colors group-hover:border-leaf/50",
            { "w-full": !picture() },
          ]}
        >
          <Show when={picture()} fallback={<Icon name="location" class="size-8 text-leaf" />}>
            {(link) => (
              <img
                src={link()}
                alt=""
                loading="lazy"
                referrerpolicy="no-referrer"
                class="h-full w-auto max-w-full object-cover"
                onError={() => setBroken(true)}
              />
            )}
          </Show>
        </span>
      </span>
      <span class="flex min-w-0 flex-col px-1">
        <span class="truncate text-[17px] font-semibold">{props.name}</span>
        <Show when={props.detail}>
          <span class="truncate text-[15px] text-muted">{props.detail}</span>
        </Show>
      </span>
    </button>
  );
}
