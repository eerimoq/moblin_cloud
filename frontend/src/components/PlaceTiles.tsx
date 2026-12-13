import { createSignal, For, onSettled, Show } from "solid-js";
import { accentAttributes } from "../data/remoteControl";
import { t } from "../i18n";
import { readStored, store } from "../storage";
import { Avatar } from "./HeaderPickers";
import Icon from "./Icon";
import { VerifiedBadge } from "./VerifiedBadge";

export type PlacesLayout = "list" | "grid";

const [chosen, setChosen] = createSignal(readStored("mapPlaces"));

const [shapes, setShapes] = createSignal<Record<string, number>>({});

export const placesLayout = (): PlacesLayout => (chosen() === "list" ? "list" : "grid");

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

export type ListedPlace = {
  id: string;
  name: string;
  detail?: string;
  streamer?: ListedStreamer;
  picture: string | null;
  accent?: string | null;
  linked?: boolean;
};

type ListedStreamer = { name: string; avatar: string | null; verified?: boolean };

function Details(props: { streamer?: ListedStreamer; detail?: string }) {
  return (
    <>
      <Show when={props.streamer}>
        {(streamer) => (
          <span class="flex min-w-0 items-center gap-1.5 text-[15px] text-muted">
            <Avatar picked={streamer()} class="size-5 shrink-0 text-[11px]" />
            <span class="truncate">{streamer().name}</span>
            <Show when={streamer().verified}>
              <VerifiedBadge class="size-4" />
            </Show>
          </span>
        )}
      </Show>
      <Show when={props.detail}>
        <span class="truncate text-[15px] text-muted">{props.detail}</span>
      </Show>
    </>
  );
}

function Linked(props: { linked?: boolean; class: string }) {
  return (
    <Show when={props.linked}>
      <span
        role="img"
        aria-label={t("Has links")}
        title={t("Has links")}
        class={`flex shrink-0 items-center ${props.class}`}
      >
        <Icon name="collection" class="size-4" />
      </span>
    </Show>
  );
}

export function PlaceList<T extends ListedPlace>(props: {
  places: T[];
  layout: PlacesLayout;
  onSelect: (place: T) => void;
}) {
  return (
    <Show
      when={props.layout === "list"}
      fallback={
        <ul class="grid auto-rows-[4px] grid-cols-2 gap-x-3 px-5 pb-3 sm:grid-cols-3 sm:px-6 lg:grid-cols-2">
          <For each={props.places} keyed={(place) => place.id}>
            {(place) => (
              <PlaceTile
                name={place().name}
                detail={place().detail}
                streamer={place().streamer}
                picture={place().picture}
                accent={place().accent}
                linked={place().linked}
                onSelect={() => props.onSelect(place())}
              />
            )}
          </For>
        </ul>
      }
    >
      <ul class="flex flex-col px-2 pb-8 sm:px-3">
        <For each={props.places} keyed={(place) => place.id}>
          {(place) => (
            <li {...accentAttributes(place().accent)}>
              <button
                type="button"
                class="flex w-full items-start gap-3 rounded-2xl px-3 py-3 text-left transition-colors hover:bg-ghost"
                onClick={() => props.onSelect(place())}
              >
                <Icon name="location" class="mt-0.5 size-5 shrink-0 text-leaf" />
                <span class="flex min-w-0 flex-1 flex-col">
                  <span class="truncate text-[17px] font-semibold">{place().name}</span>
                  <Details streamer={place().streamer} detail={place().detail} />
                </span>
                <Linked linked={place().linked} class="mt-1 text-muted" />
              </button>
            </li>
          )}
        </For>
      </ul>
    </Show>
  );
}

function PlaceTile(props: {
  name: string;
  detail?: string;
  streamer?: ListedStreamer;
  picture: string | null;
  accent?: string | null;
  linked?: boolean;
  onSelect: () => void;
}) {
  const [broken, setBroken] = createSignal(false);
  const [rows, setRows] = createSignal(60);
  const picture = () => (broken() ? null : props.picture);
  let button: HTMLButtonElement | undefined;

  onSettled(() => {
    if (!button) {
      return;
    }
    const measure = () => setRows(Math.ceil(((button?.offsetHeight ?? 0) + 20) / 4));
    const observer = new ResizeObserver(measure);
    observer.observe(button);
    measure();
    return () => observer.disconnect();
  });

  return (
    <li class="min-w-0" style={{ "grid-row-end": `span ${rows()}` }}>
      <button
        {...accentAttributes(props.accent)}
        ref={(element) => (button = element)}
        type="button"
        class="group flex w-full flex-col gap-2 text-left"
        onClick={() => props.onSelect()}
      >
        <span class="relative flex w-full items-center justify-center overflow-hidden rounded-2xl border-[1.5px] border-line bg-well transition-colors group-hover:border-leaf/50">
          <Show
            when={picture()}
            fallback={<Icon name="location" class="my-[calc(20%-12px)] size-6 text-leaf" />}
          >
            {(link) => (
              <img
                src={link()}
                alt=""
                loading="lazy"
                referrerpolicy="no-referrer"
                class="w-full object-cover"
                style={{
                  "aspect-ratio": Math.max(9 / 16, Math.min(2, shapes()[link()] ?? 4 / 3)),
                }}
                onLoad={(event) => {
                  const shape =
                    event.currentTarget.naturalWidth / event.currentTarget.naturalHeight;
                  setShapes((known) =>
                    known[link()] === shape ? known : { ...known, [link()]: shape },
                  );
                }}
                onError={() => setBroken(true)}
              />
            )}
          </Show>
          <Linked
            linked={props.linked}
            class="absolute right-1.5 bottom-1.5 rounded-full bg-page/80 p-1 text-ink backdrop-blur"
          />
        </span>
        <span class="flex min-w-0 flex-col px-1">
          <span class="truncate text-[17px] font-semibold">{props.name}</span>
          <Details streamer={props.streamer} detail={props.detail} />
        </span>
      </button>
    </li>
  );
}
