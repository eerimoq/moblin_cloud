import { createMemo, createSignal, onSettled, Show } from "solid-js";
import Icon from "../components/Icon";
import MapSplit from "../components/MapSplit";
import { Spinner } from "../components/PageParts";
import PlaceCard from "../components/PlaceCard";
import PlaceMap from "../components/PlaceMap";
import type { Pin } from "../components/placePins";
import { LayoutSwitch, PlaceList, placesLayout } from "../components/PlaceTiles";
import { Avatar, ChannelLink, type Streamer } from "../components/StreamerParts";
import { travelsPath } from "../data/links";
import {
  dateText,
  latestIn,
  placeTile,
  streamerPlaces,
  tilesIn,
  type Place,
  type SharedPlace,
  type Streamers,
  type TileEntry,
  type View,
} from "../data/places";
import {
  accentAttributes,
  identityOf,
  loadFonts,
  pageImageUrl,
  streamerProfile,
} from "../data/remoteControl";
import { language, t } from "../i18n";

type Opened = { page: string; id: string };

type StreamerMap = {
  places: Place[];
  streamer: Streamer | null;
  banner: string | null;
  accent: string | null;
  font: string | null;
};

function openedOf(hash: string): Opened | null {
  const [page, id] = hash.slice(1).split("/");
  try {
    return page && id ? { page: decodeURIComponent(page), id: decodeURIComponent(id) } : null;
  } catch {
    return null;
  }
}

export default function SharedTravels() {
  const [latest, setLatest] = createSignal<SharedPlace[] | null>(null);
  const [failed, setFailed] = createSignal(false);
  const [opened, setOpened] = createSignal<Opened | null>(openedOf(location.hash));
  const [maps, setMaps] = createSignal<Record<string, StreamerMap | null>>({});
  const [pins, setPins] = createSignal<Pin[]>([]);
  const tiles = new Map<string, { places: TileEntry[]; latest: SharedPlace[] }>();
  const asked = new Set<string>();
  const owners = new Map<string, string>();
  const streamers: Streamers = {};
  let needed: string[] = [];
  let seen: View = { west: -180, south: -90, east: 180, north: 90 };

  const openedMap = () => {
    const wanted = opened();
    return wanted ? maps()[wanted.page] : undefined;
  };
  const current = createMemo(
    () => openedMap()?.places.find((place) => place.id === opened()?.id) ?? null,
  );
  const shown = createMemo(() => {
    const place = current();
    return place && !pins().some((pin) => pin.id === place.id)
      ? [...pins(), { ...place, accent: openedMap()?.accent ?? undefined }]
      : pins();
  });

  const load = (page: string) => {
    if (page in maps()) {
      return;
    }
    Promise.all([streamerPlaces(page), streamerProfile(page).catch(() => null)])
      .then(([places, profile]) => {
        loadFonts(profile?.font ? [profile.font] : []);
        setMaps((known) => ({
          ...known,
          [page]: {
            places,
            streamer: profile && identityOf(profile, null),
            banner: profile?.image ? pageImageUrl(page, profile.image) : null,
            accent: profile?.accent ?? null,
            font: profile?.font ?? null,
          },
        }));
      })
      .catch(() => setMaps((known) => ({ ...known, [page]: null })));
  };

  const open = (wanted: Opened | null) => {
    setOpened(wanted);
    if (wanted) {
      load(wanted.page);
    }
  };

  const select = (wanted: Opened | null) => {
    open(wanted);
    history.replaceState(
      null,
      "",
      wanted
        ? `#${encodeURIComponent(wanted.page)}/${encodeURIComponent(wanted.id)}`
        : location.pathname + location.search,
    );
  };

  const draw = () => {
    if (!needed.every((key) => tiles.has(key))) {
      return;
    }
    owners.clear();
    setFailed(false);
    setLatest(
      latestIn(
        seen,
        needed.flatMap((key) => tiles.get(key)?.latest ?? []),
      ),
    );
    setPins(
      needed.flatMap((key) =>
        (tiles.get(key)?.places ?? []).map((entry, index): Pin => {
          if ("count" in entry) {
            return {
              id: `${key}/${index}`,
              latitude: entry.latitude,
              longitude: entry.longitude,
              name: t("{count} places", { count: entry.count }),
              count: entry.count,
            };
          }
          owners.set(entry.id, entry.page);
          const streamer = streamers[entry.page];
          return {
            ...entry,
            detail: streamer && identityOf(streamer, null)?.name,
            accent: streamer?.accent ?? undefined,
          };
        }),
      ),
    );
  };

  const view = (bounds: View, zoom: number) => {
    const wanted = tilesIn(bounds, zoom);
    seen = bounds;
    needed = wanted.map(({ z, x, y }) => `${z}/${x}/${y}`);
    for (const [index, tile] of wanted.entries()) {
      const key = needed[index];
      if (tiles.has(key) || asked.has(key)) {
        continue;
      }
      asked.add(key);
      placeTile(tile)
        .then((answer) => {
          Object.assign(streamers, answer.streamers);
          tiles.set(key, { places: answer.places, latest: answer.latest ?? [] });
          draw();
        })
        .catch(() => {
          if (needed.includes(key)) {
            setFailed(true);
          }
        })
        .finally(() => asked.delete(key));
    }
    draw();
  };

  onSettled(() => {
    document.documentElement.style.scrollbarGutter = "auto";
    const followHash = () => open(openedOf(location.hash));
    addEventListener("hashchange", followHash);
    const start = opened();
    if (start) {
      load(start.page);
    }
    return () => {
      document.documentElement.style.scrollbarGutter = "";
      removeEventListener("hashchange", followHash);
    };
  });

  const layout = () =>
    placesLayout(latest()?.some((place) => place.picture !== undefined) ?? false);
  const detailOf = (place: SharedPlace) =>
    [streamerOf(place.page)?.name, place.date && dateText(place.date, language)]
      .filter(Boolean)
      .join(" · ");

  const streamerOf = (page: string) => {
    const found = streamers[page];
    return found ? identityOf(found, null) : null;
  };

  return (
    <MapSplit
      map={
        <div class="relative size-full">
          <PlaceMap
            places={shown()}
            selected={current()?.id ?? null}
            onSelect={(id) => {
              const page = owners.get(id);
              if (page) {
                select({ page, id });
              }
            }}
            onPick={() => select(null)}
            onView={view}
            fit={false}
            label={t("Map")}
            class="size-full"
          />
          <Show when={current() && openedMap()?.streamer}>
            {(streamer) => (
              <a
                href={`${travelsPath(streamer().platform, streamer().login)}#${opened()?.id ?? ""}`}
                class="absolute top-3 left-3 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-full border-[1.5px] border-line bg-card px-3 py-1.5 text-[15px] font-semibold text-ink shadow-md transition-colors hover:bg-ghost-hover"
              >
                <Icon name="map" class="size-4 shrink-0 text-leaf" />
                <span class="truncate">{t("Show only {name}", { name: streamer().name })}</span>
              </a>
            )}
          </Show>
        </div>
      }
    >
      <Show
        when={opened()}
        fallback={
          <>
            <header class="flex flex-col gap-2 px-5 pt-5 sm:px-6">
              <h1 class="font-title text-[28px] leading-tight font-bold text-balance">
                {t("Streamers' travels")}
              </h1>
              <p class="text-ink-2">
                {t(
                  "The places streamers have travelled to, with their videos and images. Find your next trip.",
                )}
              </p>
            </header>
            <Show
              when={latest()}
              fallback={
                <Show when={failed()} fallback={<Spinner />}>
                  <p class="px-5 text-ink-2 sm:px-6">
                    {t("The places are unavailable right now. Try again later.")}
                  </p>
                </Show>
              }
            >
              {(found) => (
                <Show
                  when={found().length > 0}
                  fallback={<p class="px-5 text-ink-2 sm:px-6">{t("No places here.")}</p>}
                >
                  <section class="flex flex-col gap-1">
                    <div class="flex items-center justify-between gap-3 px-5 sm:px-6">
                      <h2 class="text-[15px] font-semibold text-muted">{t("Latest places")}</h2>
                      <Show when={found().some((place) => place.picture !== undefined)}>
                        <LayoutSwitch layout={layout()} />
                      </Show>
                    </div>
                    <div class={{ "pt-2": layout() === "grid" }}>
                      <PlaceList
                        places={found().map((place) => ({
                          ...place,
                          detail: detailOf(place),
                          picture: place.picture ?? null,
                          accent: streamers[place.page]?.accent,
                        }))}
                        layout={layout()}
                        onSelect={(place) => select({ page: place.page, id: place.id })}
                      />
                    </div>
                  </section>
                </Show>
              )}
            </Show>
          </>
        }
      >
        <div
          {...accentAttributes(openedMap()?.accent)}
          data-font={openedMap()?.font ?? undefined}
          class="pt-5"
        >
          <Show when={openedMap() !== undefined} fallback={<Spinner />}>
            <Show
              when={current()}
              fallback={
                <div class="flex flex-col gap-4 px-5 sm:px-6">
                  <button
                    type="button"
                    class="inline-flex w-fit items-center gap-1.5 text-[15px] font-semibold text-ink-2 transition-colors hover:text-ink"
                    onClick={() => select(null)}
                  >
                    <Icon name="arrow-left" class="size-4" />
                    {t("All places")}
                  </button>
                  <p class="text-ink-2">{t("This place is no longer on the map.")}</p>
                </div>
              }
            >
              {(place) => (
                <PlaceCard place={place()} onBack={() => select(null)}>
                  <Show when={openedMap()?.streamer}>
                    {(streamer) => (
                      <div class="flex flex-col">
                        <Show when={openedMap()?.banner}>
                          {(src) => (
                            <img
                              src={src()}
                              alt=""
                              class="aspect-[3/1] w-full rounded-xl bg-ghost object-cover"
                            />
                          )}
                        </Show>
                        <div
                          class={
                            openedMap()?.banner
                              ? "flex items-start justify-between gap-4 px-4 sm:px-6"
                              : "flex items-center gap-4"
                          }
                        >
                          <Avatar
                            streamer={streamer()}
                            cutout={!!openedMap()?.banner}
                            class={
                              openedMap()?.banner
                                ? "relative -mt-10 size-20 text-3xl sm:-mt-12 sm:size-24 sm:text-4xl"
                                : "m-1.5 size-14 text-2xl"
                            }
                          />
                          <div class={`flex min-w-0 ${openedMap()?.banner ? "mt-3" : ""}`}>
                            <ChannelLink streamer={streamer()} />
                          </div>
                        </div>
                      </div>
                    )}
                  </Show>
                </PlaceCard>
              )}
            </Show>
          </Show>
        </div>
      </Show>
    </MapSplit>
  );
}
