import { createSignal, createStore, For, onSettled, Show } from "solid-js";
import { accentAttributes } from "../data/remoteControl";
import { t } from "../i18n";
import { readStored, store } from "../storage";
import { Avatar } from "./HeaderPickers";
import Icon, { type IconName } from "./Icon";
import { VerifiedBadge } from "./VerifiedBadge";

export type PlacesLayout = "list" | "grid";

const [chosen, setChosen] = createSignal(readStored("mapPlaces"));

const [shapes, setShapes] = createStore<Record<string, number>>({});

export const placesLayout = (): PlacesLayout => (chosen() === "list" ? "list" : "grid");

export function IconSwitch<T extends string>(props: {
  options: { kind: T; name: string; icon: IconName }[];
  picked: T;
  titled?: boolean;
  onPick: (kind: T) => void;
}) {
  return (
    <div class="flex w-fit shrink-0 rounded-full border border-line p-0.5">
      <For each={props.options} keyed={(option) => option.kind}>
        {(option) => (
          <button
            type="button"
            title={props.titled ? option().name : undefined}
            aria-label={option().name}
            aria-pressed={props.picked === option().kind ? "true" : "false"}
            class="flex size-8 items-center justify-center rounded-full text-muted transition-colors hover:text-ink aria-pressed:bg-ghost aria-pressed:text-ink"
            onClick={() => props.onPick(option().kind)}
          >
            <Icon name={option().icon} class="size-4" />
          </button>
        )}
      </For>
    </div>
  );
}

export function LayoutSwitch() {
  return (
    <IconSwitch
      options={[
        { kind: "grid", name: t("Pictures"), icon: "grid" },
        { kind: "list", name: t("List"), icon: "list" },
      ]}
      picked={placesLayout()}
      onPick={(wanted) => {
        setChosen(wanted);
        store("mapPlaces", wanted);
      }}
    />
  );
}

export type ListedPlace = {
  id: string;
  name: string;
  detail?: string;
  streamer?: ListedStreamer;
  picture: string | null;
  accent?: string | null;
  live?: boolean;
};

export function LiveBadge() {
  return (
    <span class="shrink-0 rounded-md bg-live px-1.5 py-0.5 text-[11px] leading-none font-bold tracking-[0.06em] text-white uppercase">
      {t("Live")}
    </span>
  );
}

type ListedStreamer = { name: string; avatar: string | null; verified?: boolean };

function Details(props: { streamer?: ListedStreamer; detail?: string; live?: boolean }) {
  return (
    <>
      <Show when={props.live}>
        <span class="flex min-w-0 items-center gap-1.5 text-[15px] text-muted">
          <LiveBadge />
          <span class="truncate">{t("Streaming here now")}</span>
        </span>
      </Show>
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
                live={place().live}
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
                <span class="flex min-w-0 flex-col">
                  <span class="truncate text-[17px] font-semibold">{place().name}</span>
                  <Details
                    streamer={place().streamer}
                    detail={place().detail}
                    live={place().live}
                  />
                </span>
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
  live?: boolean;
  onSelect: () => void;
}) {
  const [broken, setBroken] = createSignal<string | null>(null);
  const [rows, setRows] = createSignal(60);
  const picture = () => (props.picture === broken() ? null : props.picture);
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
        <span class="flex w-full items-center justify-center overflow-hidden rounded-2xl border border-line bg-well transition-colors group-hover:border-leaf/50">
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
                  "aspect-ratio": Math.max(9 / 16, Math.min(2, shapes[link()] ?? 4 / 3)),
                }}
                onLoad={(event) => {
                  const shape =
                    event.currentTarget.naturalWidth / event.currentTarget.naturalHeight;
                  setShapes((known) => {
                    known[link()] = shape;
                  });
                }}
                onError={() => setBroken(link())}
              />
            )}
          </Show>
        </span>
        <span class="flex min-w-0 flex-col px-1">
          <span class="truncate text-[17px] font-semibold">{props.name}</span>
          <Details streamer={props.streamer} detail={props.detail} live={props.live} />
        </span>
      </button>
    </li>
  );
}
