import { createEffect, createMemo, createSignal, For, onSettled, Show } from "solid-js";
import { asset } from "../asset";
import Icon from "../components/Icon";
import MapSplit from "../components/MapSplit";
import { ghostButtonClass, Spinner } from "../components/PageParts";
import PlaceCard from "../components/PlaceCard";
import PlaceMap, { type MapControls } from "../components/PlaceMap";
import { spotName } from "../components/PlaceSpotsField";
import type { Pin } from "../components/placePins";
import { sharedPlaces } from "../components/sharedPlaces";
import TravelsSearch from "../components/TravelsSearch";
import TravelsCountries from "../components/TravelsCountries";
import TravelsStreamers from "../components/TravelsStreamers";
import { PlaceDayFields, PlaceDaysPicker } from "../components/PlaceDays";
import { LayoutSwitch, PlaceList, placesLayout } from "../components/PlaceTiles";
import { VerifiedBadge } from "../components/VerifiedBadge";
import { Avatar, ChannelLinks, pathsOf } from "../components/StreamerParts";
import { cloudName, pages } from "../data/links";
import {
  byDays,
  countriesIn,
  dateText,
  daysOf,
  filterSearch,
  listedPlace,
  markedPlace,
  recentlyUpdated,
  pickedUpdated,
  updatedLately,
  pickedView,
  pickedWhen,
  placeMark,
  viewSearch,
  planned,
  latestIn,
  loadedPlace,
  placePicture,
  placesIn,
  streamerPlaces,
  pickedTags,
  pickedVerified,
  pickedTagsLimit,
  shownTagsLimit,
  spotId,
  spotPicture,
  spotIndex,
  tagsOf as usedTags,
  today,
  type MapView,
  type Place,
  type SharedPlace,
  type Spot,
  type Traveler,
  type View,
  type When,
} from "../data/places";
import {
  accentAttributes,
  shownStreamer,
  idOfAddress,
  loadFonts,
  pageImageUrl,
  streamerProfile,
  type Platform,
  type Profile,
} from "../data/remoteControl";
import { language, t } from "../i18n";
import { sameData } from "../same";

type Opened = { page: string; id: string };

type StreamerMap = { places: Place[]; profile: Profile | null; banner: string | null };

const whereOf = () =>
  location.pathname
    .slice(import.meta.env.BASE_URL.length)
    .match(/^((twitch|kick)\/[^/]+|[A-Za-z0-9_]{3,25})\/travels\/?$/)?.[1] ?? null;

const tagsOf = () => pickedTags(location.search);

const whenOf = () => pickedWhen(location.search);

const verifiedOf = () => pickedVerified(location.search);

const updatedOf = () => pickedUpdated(location.search);

const markedOf = () => markedPlace(whereOf() !== null, location.hash.slice(1));

const pinOf = (place: Place): Pin => ({
  ...place,
  picture: placePicture(place) ?? undefined,
  recent: updatedLately(place.updatedAt),
});

const linkClass =
  "absolute top-3 left-3 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-full border-[1.5px] border-line bg-card px-3 py-1.5 text-[15px] font-semibold text-ink shadow-md transition-colors hover:bg-ghost-hover";

export default function Travels() {
  const [where, setWhere] = createSignal(whereOf());
  const [mark, setMark] = createSignal(location.hash.slice(1));
  const linked = pickedView(location.search);
  const [landing, setLanding] = createSignal(linked === null);
  const [centred, setCentred] = createSignal<MapView | null>(linked);
  const [ids, setIds] = createSignal<Record<string, string | null>>({});
  const [maps, setMaps] = createSignal<Record<string, StreamerMap | null>>({});
  const [latest, setLatest] = createSignal<SharedPlace[] | null>(null);
  const [travelers, setTravelers] = createSignal<Traveler[]>([]);
  const [failed, setFailed] = createSignal(false);
  const [pins, setPins] = createSignal<Pin[]>([]);
  const [bounds, setBounds] = createSignal<View | null>(null);
  const [zoomedOut, setZoomedOut] = createSignal(true);
  const [picked, setPicked] = createSignal<string[]>(tagsOf(), { equals: sameData });
  const [when, setWhen] = createSignal<When>(whenOf(), { equals: sameData });
  const [verified, setVerified] = createSignal(verifiedOf());
  const [updated, setUpdated] = createSignal(updatedOf());
  const [used, setUsed] = createSignal<string[]>([]);
  const [listing, setListing] = createSignal<"places" | "streamers" | "countries">("places");
  const linkedSpot = markedOf()?.spot ?? null;
  const [focused, setFocused] = createSignal<{ spot: number; scroll: boolean } | null>(
    linkedSpot === null ? null : { spot: linkedSpot, scroll: true },
  );
  const day = today();
  const shared = sharedPlaces({
    onDraw: ({ pins, latest, travelers, tags }) => {
      setFailed(false);
      setUsed(tags.slice(0, shownTagsLimit));
      setLatest(latest);
      setTravelers(travelers);
      setPins(pins);
    },
    onWait: () => {
      setLatest(null);
      setTravelers([]);
      setPins([]);
    },
    onFail: () => setFailed(true),
  });
  const { owners, streamers } = shared;
  const resolved = new Set<string>();
  const loaded = new Set<string>();
  let rest: { view: View; zoom: number; centre: Spot } | null = null;
  let controls: MapControls | undefined;

  const route = createMemo(() => {
    const at = where();
    if (at === null) {
      return null;
    }
    const [platform, login] = at.split("/");
    if (login === undefined) {
      return { platform: null, login: platform };
    }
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
    const found = markedPlace(where() !== null, mark());
    const page = where() !== null ? only() : found?.page;
    return found && page ? { page, id: found.id } : null;
  });
  const marked = () => {
    const place = opened();
    return place && { ...place, spot: focused()?.spot ?? null };
  };
  const own = () => {
    const page = only();
    return page ? maps()[page] : undefined;
  };
  const shownMap = () => (route() ? own() : openedMap());
  const openedMap = () => {
    const wanted = opened();
    return wanted ? maps()[wanted.page] : undefined;
  };
  const current = createMemo(
    () => openedMap()?.places.find((place) => place.id === opened()?.id) ?? null,
  );
  const streamer = () => {
    const profile = shownMap()?.profile;
    return profile ? shownStreamer(profile, route()?.platform ?? null) : null;
  };
  const name = () => streamer()?.name ?? route()?.login ?? "";
  const paths = () => pathsOf(shownMap()?.profile ?? null, route()?.platform ?? null);
  const overview = () => paths()?.overview;
  const home = () => {
    const found = streamer();
    const known = paths();
    return found && known && { name: found.name, path: known.travels };
  };
  const dated = createMemo(() => byDays(own()?.places ?? [], daysOf(when(), day)));
  const tagged = createMemo(() => {
    const wanted = picked();
    return dated().filter((place) => wanted.every((tag) => place.tags.includes(tag)));
  });
  const sorted = createMemo(() => (updated() ? recentlyUpdated(tagged()) : tagged()));
  const every = createMemo(() => usedTags(dated()));
  const plans = createMemo(() => (own()?.places ?? []).some((place) => planned(place, day)));
  const loadedIn = (id: string, page: string | undefined) =>
    page === undefined
      ? undefined
      : loadedPlace(id, maps()[page]?.places, picked(), daysOf(when(), day));
  const sharedPins = createMemo(() =>
    pins().flatMap((pin): Pin[] => {
      if (pin.count !== undefined) {
        return [pin];
      }
      const found = loadedIn(pin.id, owners.get(pin.id));
      if (found === undefined) {
        return [pin];
      }
      return found
        ? [
            {
              ...pin,
              latitude: found.latitude,
              longitude: found.longitude,
              name: found.name,
              picture: placePicture(found) ?? undefined,
              recent: updatedLately(found.updatedAt),
            },
          ]
        : [];
    }),
  );
  const sharedLatest = createMemo(() => {
    const places = latest();
    if (!places) {
      return null;
    }
    const kept = places.flatMap((place): SharedPlace[] => {
      const found = loadedIn(place.id, place.page);
      if (found === undefined) {
        return [place];
      }
      return found
        ? [
            {
              ...place,
              latitude: found.latitude,
              longitude: found.longitude,
              name: found.name,
              date: found.date,
              endDate: found.endDate,
              picture: placePicture(found) ?? undefined,
              updatedAt: found.updatedAt,
            },
          ]
        : [];
    });
    return latestIn(
      { west: -180, south: -90, east: 180, north: 90 },
      kept,
      daysOf(when(), day),
      updated(),
    );
  });
  const showable = createMemo(() => {
    const place = current();
    if (place) {
      return { places: [place, ...place.spots], title: t("Show the place"), close: true };
    }
    return route()
      ? { places: tagged(), title: t("Show all places"), close: false }
      : { places: sharedLatest() ?? [], title: t("Show the listed places"), close: false };
  });
  const seen = createMemo(() => {
    const places = sorted();
    const view = bounds();
    return view ? placesIn(view, places) : places;
  });
  const listed = createMemo(() => seen().map((place) => listedPlace(place, language)));
  const countries = createMemo(() => countriesIn(seen(), daysOf(when(), day), updated()));
  const shown = createMemo((): Pin[] => {
    const place = current();
    const accent = route() ? undefined : (openedMap()?.profile?.accent ?? undefined);
    const spots = (place?.spots ?? []).map((spot, index): Pin => ({
      id: spotId(index),
      latitude: spot.latitude,
      longitude: spot.longitude,
      name: spotName(spot, index),
      picture: spotPicture(spot) ?? undefined,
      spot: true,
      marked: focused()?.spot === index,
      accent,
    }));
    const face = { owner: streamer()?.name, avatar: streamer()?.avatar ?? undefined };
    if (route()) {
      return [...tagged().map((place) => ({ ...pinOf(place), ...face })), ...spots];
    }
    return place && !sharedPins().some((pin) => pin.id === place.id)
      ? [...sharedPins(), { ...pinOf(place), ...face, accent }, ...spots]
      : [...sharedPins(), ...spots];
  });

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
    setLanding(false);
    setFocused(null);
    const own = whereOf() !== null;
    const before = markedOf();
    const hash = placeMark(own, wanted && { ...wanted, spot: null });
    setMark(hash.slice(1));
    const url = location.pathname + location.search + hash;
    if (hash === placeMark(own, before && { ...before, spot: null })) {
      history.replaceState(null, "", url);
    } else {
      history.pushState(null, "", url);
    }
  };

  const focus = (spot: number, scroll: boolean) => {
    setFocused({ spot, scroll });
    const place = markedOf();
    if (place) {
      const hash = placeMark(whereOf() !== null, { ...place, spot });
      setMark(hash.slice(1));
      history.replaceState(null, "", location.pathname + location.search + hash);
    }
  };

  const address = (search = filterSearch(tagsOf(), whenOf(), verifiedOf(), updatedOf())) =>
    location.pathname +
    viewSearch(search, rest ? { zoom: rest.zoom, ...rest.centre } : linked) +
    location.hash;

  const rewrite = (wanted: string) => {
    if (wanted !== location.pathname + location.search + location.hash) {
      try {
        history.replaceState(null, "", wanted);
      } catch {}
    }
  };

  const follow = () => {
    const at = whereOf();
    setWhere(at);
    setMark(location.hash.slice(1));
    setPicked(tagsOf());
    setWhen(whenOf());
    setVerified(verifiedOf());
    setUpdated(updatedOf());
    const spot = markedOf()?.spot ?? null;
    if (spot !== (focused()?.spot ?? null)) {
      setFocused(spot === null ? null : { spot, scroll: true });
    }
    const wanted = pickedView(location.search);
    if (
      wanted &&
      rest &&
      viewSearch("", wanted) !== viewSearch("", { zoom: rest.zoom, ...rest.centre })
    ) {
      controls?.moveTo(wanted);
    }
    rewrite(address());
    if (at === null) {
      ask();
    }
  };

  const filter = (
    wanted: string[],
    days: When = whenOf(),
    only = verifiedOf(),
    newest = updatedOf(),
  ) => {
    setPicked(wanted);
    setWhen(days);
    setVerified(only);
    setUpdated(newest);
    history.replaceState(null, "", address(filterSearch(wanted, days, only, newest)));
    if (whereOf() === null) {
      ask();
    }
  };

  const toggle = (tag: string) => {
    const now = tagsOf();
    filter(
      now.includes(tag)
        ? now.filter((other) => other !== tag)
        : [...now, tag].slice(-pickedTagsLimit),
    );
  };

  const search = (shared: boolean) => (
    <TravelsSearch
      shared={shared}
      known={shared ? used() : every()}
      picked={picked()}
      when={when()}
      verified={verified()}
      updated={updated()}
      onTag={toggle}
      onVisit={visit}
    />
  );

  const placesTitle = () =>
    when().kind === "visited"
      ? t("Visited places")
      : when().kind === "planned"
        ? t("Planned places")
        : t("Places");

  const shownListing = () => {
    const other = route() ? "countries" : "streamers";
    return listing() === other ? other : "places";
  };

  const listingCountries = () => shownListing() === "countries";

  const listSwitch = () => (
    <div class="min-w-0 flex-1">
      <div class="flex w-fit rounded-full border-[1.5px] border-line p-0.5">
        <For
          each={[
            { kind: "places" as const, name: placesTitle(), icon: "location" as const },
            route()
              ? { kind: "countries" as const, name: t("Countries"), icon: "flag" as const }
              : { kind: "streamers" as const, name: t("Streamers"), icon: "users" as const },
          ]}
          keyed={(entry) => entry.kind}
        >
          {(entry) => (
            <button
              type="button"
              title={entry().name}
              aria-label={entry().name}
              aria-pressed={shownListing() === entry().kind ? "true" : "false"}
              class="flex size-8 items-center justify-center rounded-full text-muted transition-colors hover:text-ink aria-pressed:bg-ghost aria-pressed:text-ink"
              onClick={() => setListing(entry().kind)}
            >
              <Icon name={entry().icon} class="size-4" />
            </button>
          )}
        </For>
      </div>
    </div>
  );

  const listHead = () => (
    <div class="@container flex flex-col gap-2 px-5 sm:px-6">
      <div class="flex items-center gap-1.5 @min-[25rem]:gap-2">
        {listSwitch()}
        <Show when={route() === null}>
          <button
            type="button"
            aria-pressed={verified() ? "true" : "false"}
            title={t("Only show verified streamers")}
            aria-label={t("Verified")}
            class="flex size-[39px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-line transition-colors aria-pressed:border-leaf aria-pressed:bg-ghost"
            onClick={() => filter(tagsOf(), whenOf(), !verifiedOf())}
          >
            <VerifiedBadge class="size-4" decorative />
          </button>
        </Show>
        <PlaceDaysPicker
          when={when()}
          planned={route() === null || plans()}
          onPick={(days) => filter(tagsOf(), days)}
        />
        <Show when={shownListing() === "places"}>
          <div
            title={t("Order")}
            data-changed={updated() ? "" : undefined}
            class="relative size-[39px] shrink-0 rounded-full border-[1.5px] border-line text-muted transition-colors hover:text-ink has-focus-visible:border-leaf data-changed:border-leaf data-changed:bg-ghost data-changed:text-ink"
          >
            <Icon name="sort" class="pointer-events-none absolute inset-0 m-auto size-4" />
            <select
              aria-label={t("Order")}
              value={updated() ? "updated" : "date"}
              class="absolute inset-0 size-full cursor-pointer appearance-none rounded-full text-base opacity-0"
              onChange={(event) =>
                filter(tagsOf(), whenOf(), verifiedOf(), event.currentTarget.value === "updated")
              }
            >
              <option value="date">{t("By date")}</option>
              <option value="updated">{t("Recently updated")}</option>
            </select>
          </div>
        </Show>
        <Show when={shownListing() === "places"}>
          <LayoutSwitch layout={placesLayout()} />
        </Show>
        <Show when={shownListing() === "places" && showable().places.length > 0}>
          <button
            type="button"
            title={showable().title}
            aria-label={showable().title}
            class="flex size-[39px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-line text-muted transition-colors hover:text-ink @max-[25rem]:hidden"
            onClick={() => controls?.fit()}
          >
            <Icon name="maximize" class="size-4" />
          </button>
        </Show>
        <button
          type="button"
          title={t("Zoom out fully")}
          aria-label={t("Zoom out fully")}
          disabled={zoomedOut() || (route() !== null && seen().length >= tagged().length)}
          class="flex size-[39px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-line text-muted transition-colors enabled:hover:text-ink disabled:opacity-40 @max-[25rem]:hidden"
          onClick={() => controls?.zoomOutFully()}
        >
          <Icon name="globe" class="size-4" />
        </button>
      </div>
      <PlaceDayFields when={when()} onPick={(days) => filter(tagsOf(), days)} />
    </div>
  );

  const filtered = () => picked().length > 0 || when().kind !== "visited" || verified();

  const action = (name: string, icon: "maximize" | "globe" | "close", onClick: () => void) => (
    <button type="button" class={[ghostButtonClass, "h-10! px-4! text-[15px]!"]} onClick={onClick}>
      <Icon name={icon} class="size-4 text-leaf" />
      {name}
    </button>
  );

  const sharedEmpty = (message: string) => (
    <div class="flex flex-col items-start gap-3 px-5 pt-2 sm:px-6">
      <p class="text-ink-2">{message}</p>
      <Show when={filtered() || !zoomedOut()}>
        <div class="flex flex-wrap gap-2">
          <Show when={!zoomedOut()}>
            {action(t("Zoom out"), "globe", () => controls?.zoomOutFully())}
          </Show>
          <Show when={filtered()}>
            {action(t("Clear filters"), "close", () => filter([], { kind: "visited" }, false))}
          </Show>
        </div>
      </Show>
    </div>
  );

  const ownEmpty = () => (
    <div class="flex flex-col items-start gap-3 px-5 pt-2 sm:px-6">
      <Show
        when={tagged().length > 0}
        fallback={
          <>
            <p class="text-ink-2">{t("No places match the filters.")}</p>
            {action(t("Clear filters"), "close", () =>
              filter(
                [],
                byDays(own()?.places ?? [], daysOf({ kind: "visited" }, day)).length > 0
                  ? { kind: "visited" }
                  : { kind: "all" },
              ),
            )}
          </>
        }
      >
        <p class="text-ink-2">{t("No places in this part of the map.")}</p>
        {action(
          tagged().length === 1
            ? t("Show the place")
            : t("Show all {count} places", { count: tagged().length }),
          "maximize",
          () => controls?.fit(),
        )}
      </Show>
    </div>
  );

  const noneHere = () => (
    <section class="flex flex-col gap-1">
      {listHead()}
      <Show when={route()} fallback={sharedEmpty(t("No places here."))}>
        {ownEmpty()}
      </Show>
    </section>
  );

  const visit = (event: MouseEvent & { currentTarget: HTMLAnchorElement }, page?: string) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return false;
    }
    event.preventDefault();
    history.pushState(null, "", event.currentTarget.href);
    const at = whereOf();
    if (at !== null && page) {
      resolved.add(at);
      setIds((known) => ({ ...known, [at]: page }));
    }
    follow();
    return true;
  };

  const go = (event: MouseEvent & { currentTarget: HTMLAnchorElement }) =>
    void visit(event, opened()?.page);

  const pickCountry = (tag: string) => {
    const wanted = [...tagsOf().filter((other) => other !== tag), tag].slice(-pickedTagsLimit);
    filter(wanted);
    setListing("places");
  };

  const ask = () => {
    if (rest) {
      shared.ask(rest.view, rest.zoom, tagsOf(), daysOf(whenOf(), day), verifiedOf(), updatedOf());
    }
  };

  const view = (seenNow: View, zoom: number, out: boolean, centre: Spot) => {
    rest = { view: seenNow, zoom, centre };
    setCentred({ zoom, ...centre });
    rewrite(address());
    setBounds(seenNow);
    setZoomedOut(out);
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
      idOfAddress(found.platform, found.login)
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

  const links = () => (
    <Show when={shownMap()?.profile}>
      {(profile) => <ChannelLinks profile={profile()} platform={route()?.platform ?? null} />}
    </Show>
  );

  const head = (titled: boolean) => (
    <header class="flex flex-col gap-3 px-5 pt-4 sm:px-6 lg:gap-4 lg:pt-5">
      <Show
        when={shownMap()?.banner}
        fallback={
          <div class="flex items-center gap-4">
            <Show when={streamer()}>
              {(found) => (
                <Avatar streamer={found()} class="m-1.5 size-14 text-2xl" href={overview()} />
              )}
            </Show>
            <div class="flex min-w-0 flex-col gap-1">{links()}</div>
          </div>
        }
      >
        {(src) => (
          <div class="relative flex flex-col">
            <img src={src()} alt="" class="aspect-[3/1] w-full rounded-xl bg-ghost object-cover" />
            <div class="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 lg:static lg:items-start lg:px-6">
              <Show when={streamer()}>
                {(found) => (
                  <>
                    <div class="absolute bottom-0 left-0 size-7 bg-page lg:hidden" />
                    <Avatar
                      streamer={found()}
                      cutout
                      href={overview()}
                      class="relative size-14 shrink-0 text-2xl lg:-mt-12 lg:size-24 lg:text-4xl"
                    />
                  </>
                )}
              </Show>
              <div class="flex min-w-0 flex-col rounded-lg bg-page px-1.5 empty:hidden lg:mt-3 lg:items-end lg:gap-1 lg:rounded-none lg:bg-transparent lg:p-0">
                {links()}
              </div>
            </div>
          </div>
        )}
      </Show>
      <Show when={titled}>
        <h1 class="font-title text-2xl leading-tight font-bold text-balance lg:text-[28px]">
          {unknown() ? t("Page not found.") : t("{name}'s travels", { name: name() })}
        </h1>
        {search(false)}
      </Show>
    </header>
  );

  const ownSide = () => (
    <>
      {head(true)}
      {places()}
    </>
  );

  const placeSide = () => (
    <div
      {...accentAttributes(shownMap()?.profile?.accent)}
      data-font={shownMap()?.profile?.font ?? undefined}
      class="contents"
    >
      {head(false)}
      <Show when={current()} fallback={missing()}>
        {(place) => (
          <PlaceCard
            place={place()}
            onBack={() => select(null)}
            focused={focused()}
            onSpot={(index, spot) => {
              focus(index, false);
              controls?.panTo([spot]);
            }}
            onTag={(tag) => {
              select(null);
              filter([tag]);
            }}
          />
        )}
      </Show>
    </div>
  );

  const places = () => (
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
            when={seen().length > 0}
            fallback={
              <Show
                when={found().places.length > 0}
                fallback={<p class="px-5 text-ink-2 sm:px-6">{t("No places yet.")}</p>}
              >
                {noneHere()}
              </Show>
            }
          >
            <section class="flex flex-col gap-1">
              {listHead()}
              <Show
                when={listingCountries()}
                fallback={
                  <div class={{ "pt-2": placesLayout() === "grid" }}>
                    <PlaceList
                      places={listed()}
                      layout={placesLayout()}
                      onSelect={(place) => select({ page: only() ?? "", id: place.id })}
                    />
                  </div>
                }
              >
                <Show
                  when={countries().length > 0}
                  fallback={<p class="px-5 pt-2 text-ink-2 sm:px-6">{t("No countries here.")}</p>}
                >
                  <TravelsCountries
                    countries={countries()}
                    updated={updated()}
                    onPick={pickCountry}
                  />
                </Show>
              </Show>
            </section>
          </Show>
        )}
      </Show>
    </Show>
  );

  const missing = () => (
    <Show when={openedMap() !== undefined} fallback={<Spinner />}>
      <div class="flex flex-col gap-4 px-5 sm:px-6">
        <button
          type="button"
          class="inline-flex w-fit items-center gap-1.5 text-[15px] font-semibold text-ink-2 transition-colors hover:text-ink"
          onClick={() => select(null)}
        >
          <Icon name="arrow-left" class="size-4" />
          {t("All places")}
        </button>
        <p class="text-ink-2">
          {openedMap() === null
            ? t("The places are unavailable right now. Try again later.")
            : t("This place is no longer on the map.")}
        </p>
      </div>
    </Show>
  );

  const latestSide = () => (
    <>
      <header class="flex flex-col gap-2 px-5 pt-5 sm:px-6">
        <div class="flex items-center gap-4">
          <a
            href={asset(pages.dashboard)}
            class="shrink-0 transition-opacity hover:opacity-80"
            aria-label={cloudName()}
          >
            <img src={asset("logos/logo-cloud.png")} alt="" class="h-14 w-auto" />
          </a>
          <h1 class="min-w-0 font-title text-[28px] leading-tight font-bold text-balance">
            {t("All streamers' travels")}
          </h1>
        </div>
        {search(true)}
      </header>
      <Show
        when={sharedLatest()}
        fallback={
          <Show
            when={failed()}
            fallback={
              <section class="flex flex-col gap-1">
                {listHead()}
                <Spinner />
              </section>
            }
          >
            <p class="px-5 text-ink-2 sm:px-6">
              {t("The places are unavailable right now. Try again later.")}
            </p>
          </Show>
        }
      >
        {(found) => (
          <Show
            when={shownListing() === "places"}
            fallback={
              <section class="flex flex-col gap-1">
                {listHead()}
                <Show when={travelers().length > 0} fallback={sharedEmpty(t("No streamers here."))}>
                  <TravelsStreamers
                    travelers={travelers()}
                    streamers={streamers}
                    updated={updated()}
                    search={filterSearch(picked(), when(), verified(), updated())}
                    onVisit={visit}
                  />
                </Show>
              </section>
            }
          >
            <Show when={found().length > 0} fallback={noneHere()}>
              <section class="flex flex-col gap-1">
                {listHead()}
                <div class={{ "pt-2": placesLayout() === "grid" }}>
                  <PlaceList
                    places={found().map((place) => ({
                      ...place,
                      detail: place.date
                        ? dateText(place.date, language, place.endDate)
                        : undefined,
                      streamer:
                        (streamers[place.page] && shownStreamer(streamers[place.page], null)) ??
                        undefined,
                      picture: place.picture ?? null,
                      accent: streamers[place.page]?.accent,
                    }))}
                    layout={placesLayout()}
                    onSelect={(place) => select({ page: place.page, id: place.id })}
                  />
                </div>
              </section>
            </Show>
          </Show>
        )}
      </Show>
    </>
  );

  return (
    <MapSplit
      accent={route() ? own()?.profile?.accent : undefined}
      font={route() ? own()?.profile?.font : undefined}
      covered={(route() ? current() : opened()) !== null}
      over={placeSide()}
      map={
        <div class="relative size-full">
          <PlaceMap
            places={shown()}
            selected={current()?.id ?? null}
            onSelect={(id) => {
              const spot = spotIndex(id);
              if (spot !== null) {
                focus(spot, true);
                return;
              }
              const page = where() !== null ? only() : owners.get(id);
              if (page) {
                select({ page, id });
              }
            }}
            onPick={() => select(null)}
            onView={view}
            onAim={(seen, zoom) => {
              if (whereOf() === null) {
                shared.prefetch(
                  seen,
                  zoom,
                  tagsOf(),
                  daysOf(whenOf(), day),
                  verifiedOf(),
                  updatedOf(),
                );
              }
            }}
            view={linked ?? undefined}
            onControls={(given) => (controls = given)}
            showable={showable()}
            fit={route() !== null}
            follow={landing()}
            label={t("Map")}
            class="size-full"
          />
          <Show
            when={route()}
            fallback={
              <Show when={current() && home()}>
                {(found) => (
                  <a
                    href={`${found().path}${viewSearch(filterSearch(picked(), when(), verified(), updated()), centred())}${placeMark(true, marked())}`}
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
              href={`${asset(pages.travels)}${viewSearch(filterSearch(picked(), when(), verified(), updated()), centred())}${placeMark(false, current() && marked())}`}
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
      <Show when={route()} fallback={latestSide()}>
        {ownSide()}
      </Show>
    </MapSplit>
  );
}
