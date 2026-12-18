import { createSignal, createStore, For, Show } from "solid-js";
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
        <ul class="grid grid-cols-2 gap-x-1 gap-y-2.5 px-1 pb-3">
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
  const picture = () => (props.picture === broken() ? null : props.picture);
  const shape = () => {
    const link = picture();
    return Math.max(1, Math.min(16 / 9, (link && shapes[link]) || 16 / 9));
  };

  return (
    <li class="min-w-0">
      <button
        {...accentAttributes(props.accent)}
        type="button"
        title={[props.name, props.streamer?.name, props.detail].filter(Boolean).join(" · ")}
        class="group flex w-full flex-col gap-0.5 text-left"
        onClick={() => props.onSelect()}
      >
        <span class="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-2xl border border-line bg-well transition-colors group-hover:border-leaf/50">
          <Show when={picture()} fallback={<Icon name="location" class="size-6 text-leaf" />}>
            {(link) => (
              <>
                <Show when={shape() < 16 / 9}>
                  <img
                    src={link()}
                    alt=""
                    referrerpolicy="no-referrer"
                    class="absolute inset-0 size-full scale-110 object-cover opacity-70 blur-xl"
                  />
                </Show>
                <span class="relative h-full" style={{ "aspect-ratio": shape() }}>
                  <img
                    src={link()}
                    alt=""
                    loading="lazy"
                    referrerpolicy="no-referrer"
                    class="absolute inset-0 size-full object-cover"
                    onLoad={(event) => {
                      const loaded =
                        event.currentTarget.naturalWidth / event.currentTarget.naturalHeight;
                      setShapes((known) => {
                        known[link()] = loaded;
                      });
                    }}
                    onError={() => setBroken(link())}
                  />
                </span>
              </>
            )}
          </Show>
          <Show when={props.live}>
            <span class="absolute top-2 left-2 flex">
              <LiveBadge />
            </span>
          </Show>
          <Show when={props.streamer}>
            {(streamer) => (
              <Avatar
                picked={streamer()}
                class="absolute bottom-2 left-2 size-7 text-[12px] shadow-md ring-2 ring-white"
              />
            )}
          </Show>
          <Show when={props.detail}>
            <span class="absolute right-2 bottom-2 max-w-[calc(100%-3.5rem)] truncate rounded-full bg-black/55 px-2.5 py-1 text-[12px] leading-none font-bold text-white opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
              {props.detail}
            </span>
          </Show>
        </span>
        <span class="truncate px-1 text-[16px] leading-tight font-semibold">{props.name}</span>
      </button>
    </li>
  );
}
