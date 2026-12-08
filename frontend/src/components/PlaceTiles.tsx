import { createSignal, For, onSettled, Show } from "solid-js";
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
  "grid auto-rows-[4px] grid-cols-2 gap-x-3 px-5 pb-3 sm:grid-cols-3 sm:px-6 lg:grid-cols-2";

export function PlaceTile(props: {
  name: string;
  detail?: string;
  picture: string | null;
  onSelect: () => void;
}) {
  const [broken, setBroken] = createSignal(false);
  const [shape, setShape] = createSignal(4 / 3);
  const [rows, setRows] = createSignal(60);
  const picture = () => (broken() ? null : props.picture);
  let button: HTMLButtonElement | undefined;

  onSettled(() => {
    if (!button) {
      return;
    }
    const observer = new ResizeObserver(() =>
      setRows(Math.ceil(((button?.offsetHeight ?? 0) + 20) / 4)),
    );
    observer.observe(button);
    return () => observer.disconnect();
  });

  return (
    <li class="min-w-0" style={{ "grid-row-end": `span ${rows()}` }}>
      <button
        ref={(element) => (button = element)}
        type="button"
        class="group flex w-full flex-col gap-2 text-left"
        onClick={() => props.onSelect()}
      >
        <span class="flex w-full items-center justify-center overflow-hidden rounded-2xl border-[1.5px] border-line bg-well transition-colors group-hover:border-leaf/50">
          <Show
            when={picture()}
            fallback={<Icon name="location" class="my-[calc(37.5%-16px)] size-8 text-leaf" />}
          >
            {(link) => (
              <img
                src={link()}
                alt=""
                loading="lazy"
                referrerpolicy="no-referrer"
                class="w-full object-cover"
                style={{ "aspect-ratio": Math.max(9 / 16, Math.min(2, shape())) }}
                onLoad={(event) =>
                  setShape(event.currentTarget.naturalWidth / event.currentTarget.naturalHeight)
                }
                onError={() => setBroken(true)}
              />
            )}
          </Show>
        </span>
        <span class="flex min-w-0 flex-col px-1">
          <span class="truncate text-[17px] font-semibold">{props.name}</span>
          <Show when={props.detail}>
            <span class="truncate text-[15px] text-muted">{props.detail}</span>
          </Show>
        </span>
      </button>
    </li>
  );
}
