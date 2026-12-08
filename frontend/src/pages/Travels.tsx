import { createEffect, createMemo, createSignal, onSettled, Show } from "solid-js";
import { asset } from "../asset";
import Icon from "../components/Icon";
import MapSplit from "../components/MapSplit";
import { Spinner } from "../components/PageParts";
import PlaceCard from "../components/PlaceCard";
import PlaceMap from "../components/PlaceMap";
import type { Pin } from "../components/placePins";
import { LayoutSwitch, PlaceList, placesLayout } from "../components/PlaceTiles";
import { Avatar, ChannelLink } from "../components/StreamerParts";
import { pages, travelsPath } from "../data/links";
import {
  dateText,
  latestIn,
  placePicture,
  placesIn,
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
  idOfLogin,
  loadFonts,
  pageImageUrl,
  streamerProfile,
  type Platform,
  type Profile,
} from "../data/remoteControl";
import { language, t } from "../i18n";

type Opened = { page: string; id: string };

type StreamerMap = { places: Place[]; profile: Profile | null; banner: string | null };

const whereOf = () =>
  location.pathname
    .slice(import.meta.env.BASE_URL.length)
    .match(/^((twitch|kick)\/[^/]+)\/travels\/?$/)?.[1] ?? null;

const markOf = (own: boolean, place: Opened | null) =>
  !place
    ? ""
    : own
      ? `#${place.id}`
      : `#${encodeURIComponent(place.page)}/${encodeURIComponent(place.id)}`;

const linkClass =
  "absolute top-3 left-3 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-full border-[1.5px] border-line bg-card px-3 py-1.5 text-[15px] font-semibold text-ink shadow-md transition-colors hover:bg-ghost-hover";

export default function Travels() {
  const [where, setWhere] = createSignal(whereOf());
  const [mark, setMark] = createSignal(location.hash.slice(1));
  const [ids, setIds] = createSignal<Record<string, string | null>>({});
  const [maps, setMaps] = createSignal<Record<string, StreamerMap | null>>({});
  const [latest, setLatest] = createSignal<SharedPlace[] | null>(null);
  const [failed, setFailed] = createSignal(false);
  const [pins, setPins] = createSignal<Pin[]>([]);
  const [bounds, setBounds] = createSignal<View | null>(null);
  const tiles = new Map<string, { places: TileEntry[]; latest: SharedPlace[] }>();
  const asked = new Set<string>();
  const owners = new Map<string, string>();
  const streamers: Streamers = {};
  const resolved = new Set<string>();
  const loaded = new Set<string>();
  let needed: string[] = [];
  let rest: { view: View; zoom: number } | null = null;

  const route = createMemo(() => {
    const at = where();
    if (at === null) {
      return null;
    }
    const [platform, login] = at.split("/");
    try {
      return { platform: platform as Platform, login: decodeURIComponent(login) };
    } catch {
      return { platform: platform as Platform, login };
    }
  });
  const only = createMemo(() => {
    const at = where();
    return at === null ? undefined : ids()[at];
  });
  const unknown = () => only() === null;
  const opened = createMemo((): Opened | null => {
    const hash = mark();
    if (where() !== null) {
      const page = only();
      return page && hash ? { page, id: hash } : null;
    }
    const [page, id] = hash.split("/");
    try {
      return page && id ? { page: decodeURIComponent(page), id: decodeURIComponent(id) } : null;
    } catch {
      return null;
    }
  });
  const own = () => {
    const page = only();
    return page ? maps()[page] : undefined;
  };
  const openedMap = () => {
    const wanted = opened();
    return wanted ? maps()[wanted.page] : undefined;
  };
  const current = createMemo(
    () => openedMap()?.places.find((place) => place.id === opened()?.id) ?? null,
  );
  const streamer = () => {
    const profile = (route() ? own() : openedMap())?.profile;
    return profile ? identityOf(profile, route()?.platform ?? null) : null;
  };
  const name = () => streamer()?.name ?? route()?.login ?? "";
  const pictured = createMemo(
    () => own()?.places.some((place) => placePicture(place) !== null) ?? false,
  );
  const seen = createMemo(() => {
    const places = own()?.places ?? [];
    const view = bounds();
    return view ? placesIn(view, places) : places;
  });
  const listed = createMemo(() =>
    seen().map((place) => ({
      id: place.id,
      name: place.name,
      detail: place.date && dateText(place.date, language),
      picture: placePicture(place),
    })),
  );
  const shown = createMemo((): Pin[] => {
    if (route()) {
      return (own()?.places ?? []).map((place) => ({
        ...place,
        picture: placePicture(place) ?? undefined,
      }));
    }
    const place = current();
    return place && !pins().some((pin) => pin.id === place.id)
      ? [...pins(), { ...place, accent: openedMap()?.profile?.accent ?? undefined }]
      : pins();
  });
  const layout = () =>
    placesLayout(
      route() ? pictured() : (latest()?.some((place) => place.picture !== undefined) ?? false),
    );

  const load = (page: string) => {
    if (loaded.has(page)) {
      return;
    }
    loaded.add(page);
    Promise.all([streamerPlaces(page), streamerProfile(page).catch(() => null)])
      .then(([places, profile]) => {
        loadFonts(profile?.font ? [profile.font] : []);
        setMaps((known) => ({
          ...known,
          [page]: {
            places,
            profile,
            banner: profile?.image ? pageImageUrl(page, profile.image) : null,
          },
        }));
      })
      .catch(() => setMaps((known) => ({ ...known, [page]: null })));
  };

  const select = (wanted: Opened | null) => {
    const hash = markOf(where() !== null, wanted);
    setMark(hash.slice(1));
    history.replaceState(null, "", hash || location.pathname + location.search);
  };

  const follow = () => {
    const at = whereOf();
    setWhere(at);
    setMark(location.hash.slice(1));
    if (at === null) {
      ask();
    }
  };

  const go = (event: MouseEvent & { currentTarget: HTMLAnchorElement }) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    const place = opened();
    history.pushState(null, "", event.currentTarget.href);
    const at = whereOf();
    if (at !== null && place) {
      resolved.add(at);
      setIds((known) => ({ ...known, [at]: place.page }));
    }
    follow();
  };

  const draw = () => {
    if (!rest || !needed.every((key) => tiles.has(key))) {
      return;
    }
    owners.clear();
    setFailed(false);
    setLatest(
      latestIn(
        rest.view,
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
          const found = streamers[entry.page];
          return {
            ...entry,
            detail: found && identityOf(found, null)?.name,
            accent: found?.accent ?? undefined,
          };
        }),
      ),
    );
  };

  const ask = () => {
    if (!rest) {
      return;
    }
    const wanted = tilesIn(rest.view, rest.zoom);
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

  const view = (seenNow: View, zoom: number) => {
    rest = { view: seenNow, zoom };
    setBounds(seenNow);
    if (whereOf() === null) {
      ask();
    }
  };

  createEffect(
    () => ({ at: where(), found: route() }),
    ({ at, found }) => {
      if (at === null || !found || resolved.has(at)) {
        return;
      }
      resolved.add(at);
      idOfLogin(found.platform, found.login)
        .then((id) => setIds((known) => ({ ...known, [at]: id })))
        .catch(() => setIds((known) => ({ ...known, [at]: null })));
    },
  );

  createEffect(
    () => [only(), opened()?.page],
    (wanted) => {
      for (const page of wanted) {
        if (page) {
          load(page);
        }
      }
    },
  );

  createEffect(
    () =>
      !route()
        ? t("All streamers' travels – Moblin")
        : own()?.profile
          ? `${t("{name}'s travels", { name: name() })} – Moblin`
          : "Moblin",
    (title) => {
      document.title = title;
    },
  );

  onSettled(() => {
    document.documentElement.style.scrollbarGutter = "auto";
    addEventListener("hashchange", follow);
    addEventListener("popstate", follow);
    return () => {
      document.documentElement.style.scrollbarGutter = "";
      removeEventListener("hashchange", follow);
      removeEventListener("popstate", follow);
    };
  });

  const detailOf = (place: SharedPlace) =>
    [streamerOf(place.page)?.name, place.date && dateText(place.date, language)]
      .filter(Boolean)
      .join(" · ");

  const streamerOf = (page: string) => {
    const found = streamers[page];
    return found ? identityOf(found, null) : null;
  };

  const links = () => (
    <Show when={streamer()}>{(found) => <ChannelLink streamer={found()} />}</Show>
  );

  const ownSide = () => (
    <>
      <header class="flex flex-col gap-4 px-5 pt-5 sm:px-6">
        <Show
          when={own()?.banner}
          fallback={
            <div class="flex items-center gap-4">
              <Show when={streamer()}>
                {(found) => <Avatar streamer={found()} class="m-1.5 size-14 text-2xl" />}
              </Show>
              <div class="flex min-w-0">{links()}</div>
            </div>
          }
        >
          {(src) => (
            <div class="flex flex-col">
              <img
                src={src()}
                alt=""
                class="aspect-[3/1] w-full rounded-xl bg-ghost object-cover"
              />
              <div class="flex items-start justify-between gap-4 px-4 sm:px-6">
                <Show when={streamer()}>
                  {(found) => (
                    <Avatar
                      streamer={found()}
                      cutout
                      class="relative -mt-10 size-20 shrink-0 text-3xl sm:-mt-12 sm:size-24 sm:text-4xl"
                    />
                  )}
                </Show>
                <div class="mt-3 flex min-w-0 justify-end">{links()}</div>
              </div>
            </div>
          )}
        </Show>
        <Show when={!current()}>
          <div class="flex items-start justify-between gap-3">
            <h1 class="font-title text-[28px] leading-tight font-bold text-balance">
              {unknown() ? t("Page not found.") : t("{name}'s travels", { name: name() })}
            </h1>
            <Show when={pictured()}>
              <LayoutSwitch layout={layout()} />
            </Show>
          </div>
        </Show>
      </header>
      <Show
        when={!unknown()}
        fallback={<p class="px-5 text-ink-2 sm:px-6">{t("There is no page with this name.")}</p>}
      >
        <Show
          when={own()}
          fallback={
            <Show when={own() === null} fallback={<Spinner />}>
              <p class="px-5 text-ink-2 sm:px-6">
                {t("The places are unavailable right now. Try again later.")}
              </p>
            </Show>
          }
        >
          {(found) => (
            <Show
              when={current()}
              fallback={
                <Show
                  when={seen().length > 0}
                  fallback={
                    <p class="px-5 text-ink-2 sm:px-6">
                      {found().places.length > 0 ? t("No places here.") : t("No places yet.")}
                    </p>
                  }
                >
                  <PlaceList
                    places={listed()}
                    layout={layout()}
                    onSelect={(place) => select({ page: only() ?? "", id: place.id })}
                  />
                </Show>
              }
            >
              {(place) => <PlaceCard place={place()} onBack={() => select(null)} />}
            </Show>
          )}
        </Show>
      </Show>
    </>
  );

  const sharedSide = () => (
    <Show
      when={opened()}
      fallback={
        <>
          <header class="flex flex-col gap-2 px-5 pt-5 sm:px-6">
            <h1 class="font-title text-[28px] leading-tight font-bold text-balance">
              {t("All streamers' travels")}
            </h1>
            <p class="text-ink-2">
              {t("The places streamers have travelled to, with their videos and images.")}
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
        {...accentAttributes(openedMap()?.profile?.accent)}
        data-font={openedMap()?.profile?.font ?? undefined}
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
                <Show when={streamer()}>
                  {(found) => (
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
                          streamer={found()}
                          cutout={!!openedMap()?.banner}
                          class={
                            openedMap()?.banner
                              ? "relative -mt-10 size-20 text-3xl sm:-mt-12 sm:size-24 sm:text-4xl"
                              : "m-1.5 size-14 text-2xl"
                          }
                        />
                        <div class={`flex min-w-0 ${openedMap()?.banner ? "mt-3" : ""}`}>
                          <ChannelLink streamer={found()} />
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
  );

  return (
    <MapSplit
      accent={route() ? own()?.profile?.accent : undefined}
      font={route() ? own()?.profile?.font : undefined}
      map={
        <div class="relative size-full">
          <PlaceMap
            places={shown()}
            selected={current()?.id ?? null}
            onSelect={(id) => {
              const page = where() !== null ? only() : owners.get(id);
              if (page) {
                select({ page, id });
              }
            }}
            onPick={() => select(null)}
            onView={view}
            fit={route() !== null}
            label={t("Map")}
            class="size-full"
          />
          <Show
            when={route()}
            fallback={
              <Show when={current() && streamer()}>
                {(found) => (
                  <a
                    href={`${travelsPath(found().platform, found().login)}${markOf(true, opened())}`}
                    class={linkClass}
                    onClick={go}
                  >
                    <Icon name="map" class="size-4 shrink-0 text-leaf" />
                    <span class="truncate">{t("Show only {name}", { name: found().name })}</span>
                  </a>
                )}
              </Show>
            }
          >
            <a
              href={`${asset(pages.travels)}${markOf(false, current() && opened())}`}
              class={linkClass}
              onClick={go}
            >
              <Icon name="globe" class="size-4 shrink-0 text-leaf" />
              {t("Show all streamers")}
            </a>
          </Show>
        </div>
      }
    >
      <Show when={route()} fallback={sharedSide()}>
        {ownSide()}
      </Show>
    </MapSplit>
  );
}
