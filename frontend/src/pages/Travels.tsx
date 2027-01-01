import {
  createEffect,
  createMemo,
  createSignal,
  For,
  lazy,
  Loading,
  Match,
  onCleanup,
  onSettled,
  Show,
  Switch,
  untrack,
} from "solid-js";
import type { JSX } from "@solidjs/web";
import { asset } from "../asset";
import Icon from "../components/Icon";
import MapSplit from "../components/MapSplit";
import { ghostButtonClass, Spinner } from "../components/PageParts";
import PlaceCard from "../components/PlaceCard";
import type { PlaceEditorControls } from "../components/PlaceEditor";
import PlaceMap, { type MapControls } from "../components/PlaceMap";
import ShareButton from "../components/ShareButton";
import { spotName } from "../components/PlaceSpotsField";
import type { Pin } from "../data/places";
import { followLive, withLive } from "../components/liveStreams";
import { sharedCountries } from "../components/sharedCountries";
import { sharedMonths } from "../components/sharedMonths";
import { sharedPlaces } from "../components/sharedPlaces";
import TravelsSearch from "../components/TravelsSearch";
import TravelsCountries from "../components/TravelsCountries";
import TravelsStreamers, { travelsDetail } from "../components/TravelsStreamers";
import { PlaceDayFields, PlaceDaysPicker } from "../components/PlaceDays";
import { IconSwitch, PlaceList, PlaceStrip, readyPictures } from "../components/PlaceTiles";
import MapToggles, {
  allPlacesShown,
  flipAllPlaces,
  fogShown,
  pickPlaySpeed,
  playSpeed,
  timelineShown,
} from "../components/MapToggles";
import MapTimeline from "../components/MapTimeline";
import PeriodTimeline from "../components/PeriodTimeline";
import { VerifiedBadge } from "../components/VerifiedBadge";
import { Avatar as StreamerAvatar } from "../components/HeaderPickers";
import { Avatar, pathsOf } from "../components/StreamerParts";
import { fetchAccount, readSession, type Account } from "../data/account";
import { backendUrl, isSignedOut } from "../data/backend";
import { cloudName, pages } from "../data/links";
import { sharedLink } from "../data/share";
import {
  dayAfter,
  dayAt,
  dayNumber,
  monthBounds,
  monthsOf,
  monthStart,
  periodWhen,
  timelineView,
  type Period,
} from "../data/timeline";
import { stacked } from "../viewport";
import {
  byDays,
  countriesIn,
  countryCode,
  pickedCountries,
  visitedCountries,
  latestStarted,
  layerShows,
  tileSearch,
  dateText,
  daysOf,
  filterSearch,
  hasTags,
  inDays,
  listedPlace,
  liveFirst,
  markedPlace,
  ownPlaces,
  recentlyUpdated,
  pickedFilters,
  updatedLately,
  withoutApart,
  pickedView,
  placeMark,
  viewSearch,
  planned,
  loadedPlace,
  placePicture,
  placesIn,
  pickedStreamers,
  streamerPlaces,
  toggledStreamer,
  travelerOf,
  shownTagsLimit,
  spotId,
  spotPicture,
  spotIndex,
  sharedFields,
  shownOrder,
  tagKey,
  tagsOf,
  localDay,
  timelineDays,
  currentPlaces,
  today,
  untilDay,
  toggledTag,
  withLoaded,
  withTag,
  type Filters,
  type ListedCountry,
  type LiveLayer,
  type LiveStream,
  type MapView,
  type Place,
  type SharedPlace,
  type Spot,
  streamerPin,
  type Streamers,
  type Traveler,
  type View,
  type When,
} from "../data/places";
import {
  accentAttributes,
  channelText,
  channelUrl,
  identitiesOf,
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

const PlaceEditor = lazy(() => import("../components/PlaceEditor"));

type Opened = { page: string; id: string };

type StreamerMap = { places: Place[]; profile: Profile | null };

const whereOf = () =>
  location.pathname
    .slice(import.meta.env.BASE_URL.length)
    .match(/^((twitch|kick)\/[^/]+|[A-Za-z0-9_]{3,25})\/travels\/?$/)?.[1] ?? null;

const filtersOf = () => pickedFilters(location.search);

const markedOf = () => markedPlace(whereOf() !== null, location.hash.slice(1));

const pinOf = (place: Place): Pin => ({
  id: place.id,
  latitude: place.latitude,
  longitude: place.longitude,
  name: place.name,
  picture: placePicture(place) ?? undefined,
  recent: updatedLately(place.updatedAt),
});

const note = (text: string) => <p class="px-5 text-ink-2 sm:px-6">{text}</p>;

const linkClass =
  "absolute top-1 left-1 inline-flex max-w-[calc(100%-0.5rem)] items-center gap-1.5 rounded-lg border border-line bg-card px-2 py-1 text-[13px] lg:top-3 lg:left-3 lg:max-w-[calc(100%-1.5rem)] lg:px-3 lg:py-1.5 lg:text-[15px] font-semibold text-ink shadow-md transition-colors hover:bg-ghost-hover";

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
  const [viewCountries, setViewCountries] = createSignal<ListedCountry[]>([]);
  const [failed, setFailed] = createSignal(false);
  const [pins, setPins] = createSignal<Pin[]>([]);
  const [level, setLevel] = createSignal<number | null>(null);
  const [bounds, setBounds] = createSignal<View | null>(null);
  const [zoomedOut, setZoomedOut] = createSignal(true);
  const [filters, setFilters] = createSignal<Filters>(filtersOf(), { equals: sameData });
  const picked = createMemo(() => filters().tags, { equals: sameData });
  const when = createMemo(() => filters().when, { equals: sameData });
  const group = createMemo(() => (where() === null ? filters().streamers : []), {
    equals: sameData,
  });
  const grouped = () => group().length > 0;
  const everyone = () => where() === null && !grouped();
  const several = () => group().length > 1;
  const verified = createMemo(() => filters().verified && !grouped());
  const updated = createMemo(() => filters().updated);
  const [used, setUsed] = createSignal<string[]>([]);
  const [live, setLive] = createSignal<LiveStream[]>([], { equals: sameData });
  const [liveStreamers, setLiveStreamers] = createSignal<Streamers>({}, { equals: sameData });
  const [liveKnown, setLiveKnown] = createSignal(false);
  const livePlaces = createMemo(() => new Map(live().map((stream) => [stream.place, stream])));
  const livePages = createMemo(() => new Set(live().map((stream) => stream.page)));
  const isLive = (place: { id: string }) => livePlaces().has(place.id);
  const thumbnail = (place: { id: string }) => livePlaces().get(place.id)?.thumbnail;
  const [listing, setListing] = createSignal<"places" | "streamers" | "countries">("places");
  const linkedSpot = markedOf()?.spot ?? null;
  const [focused, setFocused] = createSignal<{ spot: number; scroll: boolean } | null>(
    linkedSpot === null ? null : { spot: linkedSpot, scroll: true },
  );
  const day = today();
  const days = createMemo(() => daysOf(when(), day));
  const query = () => filterSearch({ ...filters(), streamers: [] });
  const shared = sharedPlaces({
    onDraw: ({ pins, level, tags, latest, travelers, countries }) => {
      setFailed(false);
      setUsed(tags.slice(0, shownTagsLimit));
      setPins(pins);
      setLevel(level);
      setLatest(latest);
      setTravelers(travelers);
      setViewCountries(countries);
    },
    onWait: (part) => {
      if (part === "pins") {
        setPins([]);
      } else {
        setLatest(null);
        setTravelers([]);
        setViewCountries([]);
      }
    },
    onFail: () => setFailed(true),
    listed: true,
  });
  const { owners, streamers } = shared;
  const resolved = new Set<string>();
  const loaded = new Set<string>();
  const [signedIn, setSignedIn] = createSignal<{ session: string; account: Account } | null>(null);
  const [ownList, setOwnList] = createSignal<Place[] | null>(null, { equals: sameData });
  const [assisted, setAssisted] = createSignal<Record<string, Account>>({});
  const [edited, setEdited] = createSignal<Account | null>(null);
  const asked = new Set<string>();
  const [opening, setOpening] = createSignal(false);
  let gotEditor: (editor: PlaceEditorControls) => void = () => {};
  const editorReady = new Promise<PlaceEditorControls>((resolve) => (gotEditor = resolve));
  let rest: { view: View; at: MapView } | null = null;
  let controls: MapControls | undefined;
  let fitting = false;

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
  const liveLayer = (): LiveLayer => filters().live;
  const liveOnly = () => liveLayer() === "only";
  const liveHidden = () => liveLayer() === "hidden";
  const liveNone = () => liveLayer() === "none";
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
  const own = () => {
    const page = only();
    return page ? maps()[page] : undefined;
  };
  const shownMap = () => (route() ? own() : openedMap());
  const openedMap = () => {
    const wanted = opened();
    return wanted ? maps()[wanted.page] : undefined;
  };
  const current = createMemo((): Place | null => {
    const wanted = opened();
    if (!wanted) {
      return null;
    }
    const isWanted = (place: { id: string }) => place.id === wanted.id;
    const map = openedMap();
    if (map !== undefined) {
      return map?.places.find(isWanted) ?? null;
    }
    const known = latest()?.find(isWanted) ?? livePlaces().get(wanted.id) ?? pins().find(isWanted);
    return known ? { updatedAt: 0, ...known, id: wanted.id, links: [], spots: [], tags: [] } : null;
  });
  const shownOwner = () => {
    const page = route() ? undefined : opened()?.page;
    return (
      shownMap()?.profile ??
      (page === undefined ? undefined : (streamers[page] ?? liveStreamers()[page]))
    );
  };
  const streamer = () => {
    const owner = shownOwner();
    return owner ? shownStreamer(owner, route()?.platform ?? null) : null;
  };
  const name = () => streamer()?.name ?? route()?.login ?? "";
  const paths = () => pathsOf(shownOwner() ?? null);
  const overview = () => paths()?.overview;
  const home = () => {
    const found = streamer();
    const known = paths();
    return found && known && { name: found.name, path: known.travels };
  };
  const groupMaps = createMemo(() => group().map((page) => ({ page, map: maps()[page] })));
  const groupLoaded = () => groupMaps().every(({ map }) => map !== undefined);
  const localMaps = () => (route() ? [own()] : groupMaps().map(({ map }) => map));
  const localPlaces = createMemo((): Place[] =>
    route()
      ? (own()?.places ?? [])
      : groupLoaded()
        ? groupMaps().flatMap(({ map }) => map?.places ?? [])
        : [],
  );
  const pageOf = createMemo(
    () =>
      new Map(
        groupMaps().flatMap(({ page, map }) =>
          (map?.places ?? []).map((place): [string, string] => [place.id, page]),
        ),
      ),
  );
  const profileOf = (page: string | undefined) =>
    page === undefined ? null : (maps()[page]?.profile ?? null);
  const faceOf = (page: string | undefined) => {
    const profile = profileOf(page);
    return {
      ...streamerPin(profile && shownStreamer(profile, null)),
      accent: profile?.accent ?? "blue",
    };
  };
  const wanted = (place: Place) =>
    hasTags(place, picked()) && layerShows(liveLayer(), isLive(place));
  const dated = createMemo(() => byDays(localPlaces(), days()));
  const timed = createMemo(() => dated().filter(wanted));
  const timeline = createMemo(() => timelineDays(timed()), { equals: sameData });
  const [until, setUntil] = createSignal<number | null>(null);
  const [playing, setPlaying] = createSignal(false);
  const [sliding, setSliding] = createSignal(false);
  const rested = <T,>(current: () => T) =>
    createMemo((before?: T): T => (sliding() && before !== undefined ? before : current()));
  const stops = createMemo(() => timeline().map(dayNumber));
  const untimed = createMemo(() => {
    const picked = when();
    return picked.kind === "dates"
      ? localPlaces().filter((place) => wanted(place) && !inDays(place, days()))
      : [];
  });
  const everyStop = createMemo(
    () => {
      const limit = dayNumber(day) + 3653;
      const places =
        when().kind === "dates"
          ? localPlaces()
          : localPlaces().filter((place) => inDays(place, days()));
      return timelineDays(places)
        .map(dayNumber)
        .filter((stop) => stop <= limit);
    },
    { equals: sameData },
  );
  const everyMonth = sharedMonths(() =>
    timelineShown() ? tileSearch({ tags: [], verified: false, days: {} }) : null,
  );
  const narrowed = () => picked().length > 0 || verified();
  const narrowedMonths = sharedMonths(() =>
    everyone() && timelineShown() && narrowed()
      ? tileSearch({ tags: picked(), verified: verified(), days: {} })
      : null,
  );
  const months = () => (narrowed() ? narrowedMonths() : null) ?? everyMonth();
  const range = createMemo(
    (): Period => {
      const stops = everyStop();
      const picked = when();
      const reach = monthBounds(
        localDay(new Date()),
        stops.length > 0
          ? [
              ...(everyMonth() ?? []),
              { first: dayAt(stops[0]), last: dayAt(stops[stops.length - 1]), count: 0 },
            ]
          : everyMonth(),
        picked.kind === "dates" ? monthsOf(picked.from, picked.to) : null,
      );
      return { from: monthStart(reach.first), to: monthStart(reach.last + 1) };
    },
    { equals: sameData },
  );
  const period = createMemo(
    (): Period => {
      const { from, to } = range();
      const picked = when();
      const within = (day: number) => Math.max(from, Math.min(to, day));
      if (picked.kind === "planned") {
        return { from: within(dayNumber(day) + 1), to };
      }
      return picked.kind === "dates"
        ? {
            from: picked.from ? within(dayNumber(picked.from)) : from,
            to: picked.to ? within(dayNumber(picked.to) + 1) : to,
          }
        : { from, to };
    },
    { equals: sameData },
  );
  const emptyStop = () => Math.max(period().from, Math.min(period().to - 1, dayNumber(day)));
  const firstStop = () => stops()[0] ?? emptyStop();
  const lastStop = () => stops()[stops().length - 1] ?? emptyStop();
  const timedSeen = createMemo(() => {
    const view = bounds();
    return view ? placesIn(view, timed()) : timed();
  });
  const outsideStops = createMemo(
    () => {
      const view = bounds();
      return timelineDays(view ? placesIn(view, untimed()) : untimed()).map(dayNumber);
    },
    { equals: sameData },
  );
  const seenStops = createMemo(() => timelineDays(timedSeen()).map(dayNumber), {
    equals: sameData,
  });
  const stopMarks = createMemo(
    () => {
      if (!grouped()) {
        return [{ days: seenStops() }];
      }
      const owners = pageOf();
      const places = timedSeen();
      return group().map((page) => ({
        accent: profileOf(page)?.accent ?? undefined,
        days: timelineDays(places.filter((place) => owners.get(place.id) === page)).map(dayNumber),
      }));
    },
    { equals: sameData },
  );
  const within = ({ from, to }: Period, day: number) => Math.max(from, Math.min(to - 1, day));
  const at = () => within(period(), until() ?? lastStop());
  const reached = createMemo(() => {
    return until() !== null && at() < lastStop() ? dayAt(at()) : null;
  });
  const tagged = createMemo(() => {
    const day = reached();
    return day === null ? timed() : untilDay(timed(), day);
  });
  const mapped = () => (allPlacesShown() ? timed() : tagged());
  const timelined = () => everyStop().length > 1;
  const sorted = createMemo(() => (updated() ? recentlyUpdated(tagged()) : tagged()));
  const every = createMemo(() => tagsOf(dated()));
  const plans = createMemo(() => localPlaces().some((place) => planned(place, day)));
  const loadedIn = (id: string, page: string | undefined) =>
    page === undefined ? undefined : loadedPlace(id, maps()[page]?.places, picked(), days());
  const sharedPins = createMemo(() =>
    withLoaded(
      pins(),
      (pin) => (pin.count === undefined ? loadedIn(pin.id, owners.get(pin.id)) : undefined),
      pinOf,
    ),
  );
  const sharedLatest = createMemo(() => {
    const places = latest();
    return (
      places &&
      withLoaded(places, (place) => loadedIn(place.id, place.page), sharedFields).sort(
        shownOrder(days(), updated()),
      )
    );
  });
  const shownLive = createMemo(() => {
    const tags = picked().map(tagKey);
    return live().filter(
      (stream) =>
        (!verified() || liveStreamers()[stream.page]?.verified) &&
        hasTags(stream, tags) &&
        inDays(stream, days()),
    );
  });
  const liveSeen = createMemo(() => {
    const view = bounds();
    return (view ? placesIn(view, shownLive()) : [...shownLive()]).sort(
      (first, second) => second.viewers - first.viewers,
    );
  });
  const liveLatest = createMemo(() =>
    liveSeen().map((stream): SharedPlace => ({
      id: stream.place,
      page: stream.page,
      latitude: stream.latitude,
      longitude: stream.longitude,
      name: stream.name,
      date: stream.date,
      endDate: stream.endDate,
      picture: stream.picture,
      updatedAt: 0,
    })),
  );
  const liveTravelers = createMemo(() => {
    const known = new Map(travelers().map((traveler) => [traveler.page, traveler]));
    const listed = new Map<string, Traveler>();
    for (const stream of liveSeen()) {
      if (!listed.has(stream.page) && liveStreamers()[stream.page]) {
        listed.set(
          stream.page,
          known.get(stream.page) ?? {
            page: stream.page,
            count: 1,
            more: true,
            updatedAt: 0,
            date: stream.date,
            south: stream.latitude,
            west: stream.longitude,
            north: stream.latitude,
            east: stream.longitude,
          },
        );
      }
    }
    return [...listed.values()];
  });
  const shownLatest = () =>
    liveOnly()
      ? liveKnown()
        ? liveLatest()
        : null
      : liveHidden()
        ? (sharedLatest()?.filter((place) => !isLive(place)) ?? null)
        : sharedLatest();
  const liveCountries = createMemo(() => {
    const known = new Map(viewCountries().map((country) => [country.tag, country]));
    const listed = new Map<string, { country: ListedCountry; pages: Set<string> }>();
    for (const stream of liveSeen()) {
      for (const tag of stream.tags) {
        const code = countryCode(tag);
        const seen = listed.get(tag);
        if (code === null || seen?.pages.has(stream.page)) {
          continue;
        }
        if (seen) {
          seen.pages.add(stream.page);
          if (!known.has(tag)) {
            seen.country.count += 1;
            seen.country.streamers += 1;
          }
          continue;
        }
        listed.set(tag, {
          pages: new Set([stream.page]),
          country: known.get(tag) ?? {
            tag,
            code,
            streamers: 1,
            count: 1,
            more: true,
            updatedAt: 0,
            date: stream.date,
            south: stream.latitude,
            west: stream.longitude,
            north: stream.latitude,
            east: stream.longitude,
          },
        });
      }
    }
    return [...listed.values()].map(({ country }) => country);
  });
  const shownTravelers = () => (liveOnly() ? liveTravelers() : travelers());
  const shownCountries = () => (liveOnly() ? liveCountries() : viewCountries());
  const showable = createMemo(() => {
    const place = current();
    if (place) {
      return { places: [place, ...place.spots], title: t("Show the place"), close: true };
    }
    return route() || grouped()
      ? { places: timelined() ? timed() : tagged(), title: t("Show all places"), close: false }
      : { places: shownLatest() ?? [], title: t("Show the listed places"), close: false };
  });
  const seen = createMemo(() => {
    const places = sorted();
    const view = bounds();
    return view ? placesIn(view, places) : places;
  });
  const rows = createMemo(
    () => new Map(localPlaces().map((place) => [place, listedPlace(place, language)])),
  );
  const reachedLast = createMemo(() =>
    timelined() && timelineShown() ? latestStarted(seen()) : [],
  );
  const restedTagged = rested(tagged);
  const restedSeen = rested(seen);
  const restedLast = rested(reachedLast);
  const listed = createMemo(() => {
    const owners = pageOf();
    const last = restedLast();
    return liveFirst(
      (last.length > 0 ? last : restedSeen()).flatMap((place) => rows().get(place) ?? []),
      isLive,
    ).map((place) => {
      const profile = profileOf(owners.get(place.id));
      return {
        ...place,
        streamer: (profile && shownStreamer(profile, null)) ?? undefined,
        accent: profile?.accent ?? undefined,
        picture: thumbnail(place) ?? place.picture,
        live: isLive(place),
      };
    });
  });
  const listKey = () =>
    timelined() && timelineShown() ? `${where()} ${filterSearch(filters())}` : null;
  const stripped = () => timelined() && timelineShown() && stacked();
  const covered = () => (route() ? current() : opened()) !== null;
  const selectListed = (place: { id: string }) =>
    select({ page: (route() ? only() : pageOf().get(place.id)) ?? "", id: place.id });
  const wantedList = createMemo(() => ({
    key: listKey(),
    places: listed(),
    wide: restedLast().length === 1,
  }));
  const [readyList, setReadyList] = createSignal<ReturnType<typeof wantedList> | null>(null);
  const shownList = () => {
    const ready = readyList();
    return ready !== null && ready.key === listKey() ? ready : wantedList();
  };
  let listAsked = 0;
  let listReady = 0;
  createEffect(wantedList, (wanted) => {
    const asked = ++listAsked;
    const show = () => {
      if (asked > listReady) {
        listReady = asked;
        setReadyList(wanted);
      }
    };
    if (wanted.key === null || untrack(readyList)?.key !== wanted.key) {
      show();
    } else {
      void readyPictures(wanted.places).then(show);
    }
  });
  const groupStreamers = createMemo((): Streamers =>
    Object.fromEntries(
      groupMaps().flatMap(({ page, map }) => (map?.profile ? [[page, map.profile]] : [])),
    ),
  );
  const groupTravelers = createMemo(() => {
    const owners = pageOf();
    return group()
      .flatMap((page) => {
        const traveler = travelerOf(
          page,
          restedSeen().filter((place) => owners.get(place.id) === page),
          days(),
        );
        return traveler ? [traveler] : [];
      })
      .sort(shownOrder(days(), updated()));
  });
  const countries = createMemo(() => countriesIn(restedSeen(), days(), updated()));
  const sharedVisited = sharedCountries(() => {
    if (!fogShown() || route() !== null || grouped()) {
      return null;
    }
    const { when, ...others } = filters();
    return tileSearch({ ...others, days: daysOf(when, day) });
  });
  const visited = createMemo(() => {
    if (route() || grouped()) {
      return visitedCountries(mapped());
    }
    const others = layerShows(liveLayer(), false) ? sharedVisited() : [];
    return others === null
      ? []
      : pickedCountries([
          ...others,
          ...(layerShows(liveLayer(), true) ? shownLive().flatMap((stream) => stream.tags) : []),
        ]);
  });
  const face = () => ({
    ...streamerPin(streamer()),
    accent: shownMap()?.profile?.accent ?? "blue",
  });
  const ownPins = createMemo(() => {
    const owners = pageOf();
    const now = currentPlaces(tagged(), (place) => owners.get(place.id), Date.now(), several());
    const worn = face();
    return mapped().map((place): Pin => ({
      ...pinOf(place),
      ...(grouped() ? faceOf(owners.get(place.id)) : worn),
      small: !now.has(place.id),
    }));
  });
  const notLivePins = createMemo(() => {
    const pins = sharedPins();
    const drawn = new Set(pins.map((pin) => pin.id));
    const hidden = shownLive().filter((stream) => stream.place !== opened()?.id);
    const ids = new Set(hidden.map((stream) => stream.place));
    return withoutApart(
      pins.filter((pin) => !ids.has(pin.id)),
      hidden.filter((stream) => !drawn.has(stream.place)),
    );
  });
  const pinned = createMemo((): Pin[] => {
    const place = current();
    const accent = route() ? undefined : shownOwner()?.accent;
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
    if (route() || grouped()) {
      const owners = pageOf();
      const last = new Set(reachedLast().map((place) => place.id));
      const at = timelined() && timelineShown() ? (reached() ?? dayAt(lastStop())) : null;
      const past = new Set(
        at === null
          ? []
          : mapped()
              .filter((place) => !last.has(place.id) && !inDays(place, { from: at, to: at }))
              .map((place) => place.id),
      );
      return [
        ...ownPins().map((own) => {
          const pin = !own.small && past.has(own.id) ? { ...own, dim: true } : own;
          return last.has(pin.id) || (several() && !pin.small)
            ? {
                ...pin,
                latest: last.has(pin.id),
                track: owners.get(pin.id) ?? only() ?? "",
              }
            : pin;
        }),
        ...spots,
      ];
    }
    const others = liveOnly() || liveNone() ? [] : liveHidden() ? notLivePins() : sharedPins();
    if (!place || others.some((pin) => pin.id === place.id)) {
      return [...others, ...spots];
    }
    return [...others, { ...pinOf(place), ...face(), accent }, ...spots];
  });
  const shown = createMemo((): Pin[] =>
    route() || grouped()
      ? withLive(pinned(), shownLive(), {})
      : withLive(pinned(), liveHidden() || liveNone() ? [] : shownLive(), liveStreamers(), {
          level: level(),
          opened: opened()?.id ?? null,
        }),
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
          },
        }));
      })
      .catch(() => setMaps((known) => ({ ...known, [page]: null })));
  };

  const reload = (page: string) =>
    streamerPlaces(page)
      .then((places) =>
        setMaps((known) => {
          const map = known[page];
          return map ? { ...known, [page]: { ...map, places } } : known;
        }),
      )
      .catch(() => {});

  const loadOwn = (session: string, page: string) =>
    ownPlaces(session, page)
      .then(({ places }) => {
        setOwnList(places);
        return places;
      })
      .catch((error) => {
        if (isSignedOut(error)) {
          signOut();
        }
        return null;
      });

  const signOut = () => {
    setSignedIn(null);
    setEdited(null);
  };

  const accountOf = (page: string | undefined) => {
    const found = signedIn();
    if (!found || page === undefined) {
      return null;
    }
    return page === found.account.settings.id ? found.account : (assisted()[page] ?? null);
  };

  const editable = () => accountOf(opened()?.page)?.editSettings === true;

  createEffect(
    () => {
      const found = signedIn();
      const page = opened()?.page;
      return found && page && found.account.assisting.some((streamer) => streamer.id === page)
        ? `${page} ${found.session}`
        : null;
    },
    (wanted) => {
      if (wanted === null || asked.has(wanted)) {
        return;
      }
      asked.add(wanted);
      const [page, session] = wanted.split(" ");
      fetchAccount(session, page)
        .then((account) => setAssisted((known) => ({ ...known, [page]: account })))
        .catch(() => {});
    },
  );

  const edit = async (id: string) => {
    const found = signedIn();
    const account = accountOf(opened()?.page);
    if (!found || !account || opening()) {
      return;
    }
    setOpening(true);
    setEdited(account);
    const [places, editor] = await Promise.all([
      loadOwn(found.session, account.settings.id),
      editorReady,
    ]);
    setOpening(false);
    const place = places?.find((place) => place.id === id);
    if (place) {
      editor.edit(place);
    }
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

  const address = (search = filterSearch(filtersOf())) =>
    location.pathname + viewSearch(search, rest?.at ?? linked) + location.hash;

  const rewrite = (wanted: string) => {
    if (wanted !== location.pathname + location.search + location.hash) {
      try {
        history.replaceState(null, "", wanted);
      } catch {}
    }
  };

  const follow = () => {
    setWhere(whereOf());
    setMark(location.hash.slice(1));
    setFilters(filtersOf());
    const spot = markedOf()?.spot ?? null;
    if (spot !== (focused()?.spot ?? null)) {
      setFocused(spot === null ? null : { spot, scroll: true });
    }
    const wanted = pickedView(location.search);
    if (wanted && rest && viewSearch("", wanted) !== viewSearch("", rest.at)) {
      controls?.moveTo(wanted);
    }
    rewrite(address());
    ask();
  };

  const filter = (change: Partial<Filters>) => {
    const wanted = { ...filtersOf(), ...change };
    setFilters(wanted);
    history.replaceState(null, "", address(filterSearch(wanted)));
    ask();
  };

  const toggle = (tag: string) => filter({ tags: toggledTag(filtersOf().tags, tag) });

  let ticking = 0;
  let keptAt: number | null | undefined;
  let resting: number | undefined;

  const pause = () => {
    cancelAnimationFrame(ticking);
    setPlaying(false);
  };

  const settle = () => {
    clearTimeout(resting);
    resting = undefined;
    setSliding(false);
  };

  const reach = (at: number) => {
    pause();
    const day = within(period(), at);
    setUntil(at === Infinity || day === lastStop() ? null : day);
  };

  const move = (at: number) => {
    settle();
    reach(at);
  };

  const slide = (at: number) => {
    resting ??= window.setTimeout(settle, 200);
    setSliding(true);
    reach(at);
  };

  const play = () => {
    pause();
    settle();
    const days = seenStops();
    if (days.length === 0) {
      setUntil(null);
      return;
    }
    const last = days[days.length - 1];
    const leg = Math.min(1400, 60000 / (days.length - 1));
    let from = at();
    from = from < last ? from : days[0];
    let to = dayAfter(days, from) ?? last;
    let passed = 0;
    let ticked = performance.now();
    const readyNext = () => {
      const next = dayAt(to);
      void readyPictures(
        timedSeen()
          .filter((place) => place.date === next)
          .flatMap((place) => rows().get(place) ?? []),
      );
    };
    readyNext();
    setUntil(from);
    setPlaying(true);
    const tick = (now: number) => {
      passed += (Math.max(0, Math.min(50, now - ticked)) * playSpeed()) / leg;
      ticked = now;
      const heading = to;
      while (passed >= 1 && to < last) {
        from = to;
        to = dayAfter(days, from) ?? last;
        passed -= 1;
      }
      if (to !== heading) {
        readyNext();
      }
      if (passed < 1) {
        setUntil(from + (to - from) * passed);
      } else {
        pause();
        setUntil(null);
        return;
      }
      ticking = requestAnimationFrame(tick);
    };
    ticking = requestAnimationFrame(tick);
  };

  onCleanup(() => {
    pause();
    clearTimeout(resting);
  });

  createEffect(
    () => ({
      when: when(),
      filters: `${where()} ${filterSearch(filters())}`,
    }),
    (now, before) => {
      pause();
      settle();
      if (keptAt !== undefined) {
        setUntil(keptAt);
      } else if (before !== undefined && now.when === before.when && timelineShown()) {
        setUntil(timelineView.span === null ? null : timelineView.day);
      } else {
        setUntil(null);
      }
      keptAt = undefined;
    },
  );

  const currentStreamer = () => {
    const page = only();
    return page ? { page, name: name() } : undefined;
  };

  const search = () => (
    <TravelsSearch
      local={route() !== null || grouped()}
      current={currentStreamer()}
      known={route() || grouped() ? every() : used()}
      picked={picked()}
      search={query()}
      streamers={group()}
      onPick={pick}
      onTag={toggle}
      onVisit={visitFound}
    />
  );

  const [datesBy, setDatesBy] = createSignal<"timeline" | "fields" | null>(null);
  const byTimeline = () => {
    const picked = when();
    if (picked.kind !== "dates") {
      return false;
    }
    return everyone()
      ? timelineShown() &&
          (datesBy() === "timeline" ||
            (datesBy() === null && monthsOf(picked.from, picked.to) !== null))
      : timelined() && timelineShown() && datesBy() === "timeline";
  };
  const pickWhen = (when: When, by: "timeline" | "fields" | null) => {
    setDatesBy(by);
    filter({ when });
  };
  const trimTo = (trimmed: Period) => {
    const now = at();
    keptAt = now >= lastStop() && now < trimmed.to - 1 ? null : within(trimmed, now);
    pickWhen(periodWhen(range(), trimmed), "timeline");
  };

  const allTimeDay = () =>
    Math.max(
      dayNumber(localDay(new Date())),
      ...everyStop().filter((stop) => stop <= dayNumber(day)),
    );
  const pickAllTime = () => {
    const today = allTimeDay();
    if (when().kind === "visited") {
      move(today);
    } else {
      keptAt = today;
      pickWhen({ kind: "visited" }, "timeline");
    }
  };

  const placesTitle = () =>
    when().kind === "visited"
      ? t("Visited places")
      : when().kind === "planned"
        ? t("Planned places")
        : t("Places");

  const shownListing = () =>
    listing() === "countries" || (listing() === "streamers" && !route()) ? listing() : "places";

  const listSwitch = () => (
    <div class="min-w-0 flex-1">
      <IconSwitch
        options={[
          { kind: "places", name: placesTitle(), icon: "location" },
          ...(route()
            ? []
            : [{ kind: "streamers" as const, name: t("Streamers"), icon: "users" as const }]),
          { kind: "countries", name: t("Countries"), icon: "flag" },
        ]}
        picked={shownListing()}
        titled
        onPick={setListing}
      />
    </div>
  );

  const listHead = () => (
    <div class="@container flex flex-col gap-2 px-5 sm:px-6">
      <div class="flex items-center gap-1.5 @min-[25rem]:gap-2">
        {listSwitch()}
        <Show when={route() === null && !grouped()}>
          <button
            type="button"
            aria-pressed={verified() ? "true" : "false"}
            title={t("Only show verified streamers")}
            aria-label={t("Verified")}
            class="flex size-[39px] shrink-0 items-center justify-center rounded-full border border-line transition-colors aria-pressed:border-leaf aria-pressed:bg-ghost"
            onClick={() => filter({ verified: !filtersOf().verified })}
          >
            <VerifiedBadge class="size-4" decorative />
          </button>
        </Show>
        <PlaceDaysPicker
          when={when()}
          planned={(route() === null && !grouped()) || plans()}
          onPick={(when) => pickWhen(when, when.kind === "dates" ? "fields" : null)}
        />
        <Show when={shownListing() === "places"}>
          <div
            title={t("Order")}
            data-changed={updated() ? "" : undefined}
            class="relative size-[39px] shrink-0 overflow-hidden rounded-full border border-line text-muted transition-colors hover:text-ink has-focus-visible:border-leaf data-changed:border-leaf data-changed:bg-ghost data-changed:text-ink"
          >
            <Icon name="sort" class="pointer-events-none absolute inset-0 m-auto size-4" />
            <select
              aria-label={t("Order")}
              value={updated() ? "updated" : "date"}
              class="absolute top-0 left-0 h-full min-w-full cursor-pointer appearance-none px-4 text-base opacity-0"
              onChange={(event) => filter({ updated: event.currentTarget.value === "updated" })}
            >
              <option value="date">{t("By date")}</option>
              <option value="updated">{t("Recently updated")}</option>
            </select>
          </div>
          <button
            type="button"
            title={showable().title}
            aria-label={showable().title}
            disabled={showable().places.length === 0}
            class="flex size-[39px] shrink-0 items-center justify-center rounded-full border border-line text-muted transition-colors enabled:hover:text-ink disabled:opacity-40 @max-[25rem]:hidden"
            onClick={() => controls?.fit()}
          >
            <Icon name="maximize" class="size-4" />
          </button>
        </Show>
        <button
          type="button"
          title={t("Zoom out fully")}
          aria-label={t("Zoom out fully")}
          disabled={
            zoomedOut() ||
            ((route() !== null || grouped()) && restedSeen().length >= restedTagged().length)
          }
          class="flex size-[39px] shrink-0 items-center justify-center rounded-full border border-line text-muted transition-colors enabled:hover:text-ink disabled:opacity-40 @max-[25rem]:hidden"
          onClick={() => controls?.zoomOutFully()}
        >
          <Icon name="globe" class="size-4" />
        </button>
      </div>
      <Show when={!byTimeline()}>
        <PlaceDayFields when={when()} onPick={(when) => pickWhen(when, "fields")} />
      </Show>
    </div>
  );

  const filtered = () => picked().length > 0 || when().kind !== "visited" || verified();

  const action = (
    name: string,
    icon: "maximize" | "globe" | "close" | "location",
    onClick: () => void,
  ) => (
    <button type="button" class={[ghostButtonClass, "h-10! px-4! text-[15px]!"]} onClick={onClick}>
      <Icon name={icon} class="size-4 text-leaf" />
      {name}
    </button>
  );

  const sharedListed = () =>
    !liveNone() &&
    (shownListing() === "places"
      ? (shownLatest()?.length ?? 0) > 0
      : shownListing() === "streamers"
        ? shownTravelers().length > 0
        : shownCountries().length > 0);

  const zoomOut = () =>
    action(
      shownListing() === "streamers"
        ? t("Show all streamers")
        : shownListing() === "countries"
          ? t("Show all countries")
          : t("Show all places"),
      "globe",
      () => controls?.zoomOutFully(),
    );

  const below = (button: JSX.Element) => (
    <div class={["px-5 pb-5 sm:px-6", { "-mt-8": shownListing() !== "places" }]}>{button}</div>
  );

  const sharedEmpty = (message: string) => (
    <div class="flex flex-col items-start gap-3 px-5 pt-2 sm:px-6">
      <p class="text-ink-2">{message}</p>
      <Show when={filtered() || !zoomedOut()}>
        <div class="flex flex-wrap gap-2">
          <Show when={!zoomedOut()}>{zoomOut()}</Show>
          <Show when={filtered()}>
            {action(t("Clear filters"), "close", () =>
              filter({ tags: [], when: { kind: "visited" }, verified: false }),
            )}
          </Show>
        </div>
      </Show>
    </div>
  );

  const countryDetail = (country: ListedCountry) => {
    const count = `${country.streamers}${country.more ? "+" : ""}`;
    return [
      country.streamers === 1 && !country.more
        ? t("1 streamer")
        : t("{count} streamers", { count }),
      travelsDetail(country, updated()),
    ].join(" · ");
  };

  const noneShown = () => (
    <div class="flex flex-col items-start gap-3 px-5 pt-2 sm:px-6">
      <p class="text-ink-2">{t("Live places and other places are both turned off.")}</p>
      {action(t("Turn both on"), "location", () => filter({ live: "all" }))}
    </div>
  );

  const showAll = () =>
    action(
      restedTagged().length === 1
        ? t("Show the place")
        : t("Show all {count} places", { count: restedTagged().length }),
      "maximize",
      () => controls?.fit(),
    );

  const ownEmpty = () => (
    <Switch fallback={placesEmpty()}>
      <Match when={liveNone()}>{noneShown()}</Match>
      <Match when={liveOnly() && restedTagged().length === 0}>
        <div class="flex flex-col items-start gap-3 px-5 pt-2 sm:px-6">
          <p class="text-ink-2">{t("No one is live here.")}</p>
          {action(t("Turn both on"), "location", () => filter({ live: "all" }))}
        </div>
      </Match>
    </Switch>
  );

  const placesEmpty = () => (
    <div class="flex flex-col items-start gap-3 px-5 pt-2 sm:px-6">
      <Show
        when={restedTagged().length > 0}
        fallback={
          <>
            <p class="text-ink-2">{t("No places match the filters.")}</p>
            {action(t("Clear filters"), "close", () =>
              filter({
                tags: [],
                when: {
                  kind:
                    byDays(localPlaces(), daysOf({ kind: "visited" }, day)).length > 0
                      ? "visited"
                      : "all",
                },
              }),
            )}
          </>
        }
      >
        <p class="text-ink-2">{t("No places in this part of the map.")}</p>
        {showAll()}
      </Show>
    </div>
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
    filter({ tags: withTag(filtersOf().tags, tag) });
    setListing("places");
  };

  const tileFilters = () => {
    const { when, ...others } = filtersOf();
    return { ...others, days: daysOf(when, day) };
  };

  const tiled = () => whereOf() === null && pickedStreamers(location.search).length === 0;

  const visitFound = (event: MouseEvent & { currentTarget: HTMLAnchorElement }, page: string) => {
    const between = whereOf() !== null;
    const visited = visit(event, page);
    fitting ||= visited && between;
    return visited;
  };

  const pick = (page: string) => {
    if (whereOf() !== null) {
      const streamers = [only(), page].filter((shown) => typeof shown === "string");
      history.pushState(
        null,
        "",
        `${asset(pages.travels)}${filterSearch({ ...filtersOf(), streamers })}`,
      );
      fitting = true;
      follow();
      return;
    }
    const before = filtersOf().streamers;
    const streamers = toggledStreamer(before, page);
    fitting = streamers.length > before.length;
    filter({ streamers });
  };

  const ask = () => {
    if (rest && tiled()) {
      shared.ask(rest.view, rest.at.zoom, tileFilters());
    }
  };

  const view = (seenNow: View, zoom: number, out: boolean, centre: Spot) => {
    const at = { zoom, ...centre };
    rest = { view: seenNow, at };
    setCentred(at);
    rewrite(address());
    setBounds(seenNow);
    setZoomedOut(out);
    ask();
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
    () => [only(), opened()?.page, ...group()],
    (wanted) => {
      for (const page of wanted) {
        if (page) {
          load(page);
        }
      }
    },
  );

  createEffect(
    (): Place[] => (groupLoaded() ? tagged() : []),
    (places) => {
      if (fitting && places.length > 0) {
        fitting = false;
        controls?.show(places);
      }
    },
  );

  createEffect(
    () =>
      !route()
        ? grouped()
          ? t("Picked streamers' travels – Moblin")
          : t("All streamers' travels – Moblin")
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
    const session = readSession();
    if (session) {
      fetchAccount(session)
        .then((account) => setSignedIn({ session, account }))
        .catch(() => {});
    }
    const stopLive = followLive((answer) => {
      setLive(answer.streams);
      setLiveStreamers(answer.streamers);
      setLiveKnown(true);
    });
    return () => {
      stopLive();
      document.documentElement.style.scrollbarGutter = "";
      removeEventListener("hashchange", follow);
      removeEventListener("popstate", follow);
    };
  });

  const shareText = () => {
    const travels = name()
      ? t("{name}'s travels", { name: name() })
      : grouped()
        ? t("Picked streamers' travels")
        : t("All streamers' travels");
    const place = current();
    return place ? `${place.name} – ${travels}` : travels;
  };

  const sharePosition = () => {
    const place = current();
    return place && (place.spots[focused()?.spot ?? -1] ?? place);
  };

  const banner = () => {
    const page = route() ? only() : opened()?.page;
    const image = shownMap()?.profile?.image;
    return page && image ? pageImageUrl(page, image) : null;
  };

  const bar = (children: JSX.Element) => (
    <div class="relative z-1 flex h-16 shrink-0 items-center gap-2 border-b border-line bg-page lg:sticky lg:top-0 pr-5 pl-3 sm:pr-6 sm:pl-4">
      <Show when={banner()}>
        {(src) => (
          <img
            src={src()}
            alt=""
            class="absolute inset-y-0 right-0 -z-1 h-full w-3/5 mask-l-from-30% object-cover"
          />
        )}
      </Show>
      {children}
      <ShareButton
        text={shareText()}
        link={() => sharedLink(location.href, import.meta.env.BASE_URL, backendUrl)}
        position={sharePosition()}
      />
    </div>
  );

  const ownBar = () =>
    bar(
      <>
        <div class="flex min-w-0 flex-1 items-center gap-2 pl-2">
          <Show when={streamer()}>
            {(found) => (
              <a href={overview() ?? undefined} aria-label={found().name} class="shrink-0">
                <StreamerAvatar picked={found()} class="size-9 text-base" />
              </a>
            )}
          </Show>
          <h1 class="truncate font-title text-base font-bold sm:text-xl">
            {unknown() ? t("Page not found.") : t("{name}'s travels", { name: name() })}
          </h1>
          <Show when={streamer()?.verified}>
            <VerifiedBadge class="size-4" />
          </Show>
        </div>
        <Show when={own()?.profile}>
          {(profile) => (
            <div class="flex shrink-0 gap-1.5 sm:gap-2">
              <For each={identitiesOf(profile(), route()?.platform ?? null)} keyed={false}>
                {(channel) => (
                  <a
                    href={channelUrl(channel().platform, channel().login)}
                    target="_blank"
                    rel="noopener"
                    title={channelText(channel().platform, channel().login)}
                    aria-label={channelText(channel().platform, channel().login)}
                    class="flex size-8 items-center justify-center rounded-full bg-page transition-colors hover:bg-card sm:size-[39px]"
                  >
                    <Icon
                      name={channel().platform}
                      class={`size-5 ${channel().platform === "twitch" ? "text-twitch" : "scale-85 text-kick"}`}
                    />
                  </a>
                )}
              </For>
            </div>
          )}
        </Show>
      </>,
    );

  const ownSide = () => (
    <>
      {ownBar()}
      <div class="flex flex-col gap-2 px-5 sm:px-6">{search()}</div>
      {places()}
    </>
  );

  const placeBar = () =>
    bar(
      <>
        <button
          type="button"
          title={t("All places")}
          aria-label={t("All places")}
          class="flex size-[39px] shrink-0 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-ghost hover:text-ink"
          onClick={() => select(null)}
        >
          <Icon name="arrow-left" class="size-5" />
        </button>
        <div class="flex min-w-0 flex-1">
          <Show when={streamer()}>
            {(found) => (
              <a
                href={overview() ?? undefined}
                class="flex min-w-0 items-center gap-2 font-semibold text-ink"
              >
                <StreamerAvatar picked={found()} class="size-8 shrink-0 text-sm" />
                <span class="truncate">{found().name}</span>
                <Show when={found().verified}>
                  <VerifiedBadge class="size-4 shrink-0" />
                </Show>
              </a>
            )}
          </Show>
        </div>
        <Show when={current() && editable()}>
          <button
            type="button"
            title={t("Edit")}
            aria-label={t("Edit")}
            class="flex size-[39px] shrink-0 items-center justify-center rounded-full border border-line bg-page text-muted transition-colors hover:bg-ghost hover:text-ink disabled:opacity-60"
            disabled={opening()}
            onClick={() => {
              const place = current();
              if (place) {
                void edit(place.id);
              }
            }}
          >
            <Icon name="pencil" class="size-4" />
          </button>
        </Show>
      </>,
    );

  const placeSide = () => (
    <div {...accentAttributes(shownOwner()?.accent)} class="contents">
      {placeBar()}
      <Show when={current()} fallback={missing()}>
        {(place) => (
          <PlaceCard
            place={place()}
            focused={openedMap() ? focused() : null}
            live={livePlaces().get(place().id)}
            onSpot={(index, spot) => {
              focus(index, false);
              controls?.panTo([spot]);
            }}
            onTag={(tag) => {
              select(null);
              filter({ tags: [tag] });
            }}
          />
        )}
      </Show>
      <Show when={current() && openedMap() === undefined}>
        <Spinner late />
      </Show>
    </div>
  );

  const places = () => (
    <Switch
      fallback={
        <section class="flex flex-col gap-1">
          {listHead()}
          <Switch
            fallback={
              <div class="pt-2">
                <PlaceList
                  places={shownList().places}
                  wide={shownList().wide}
                  readied={shownList().key !== null}
                  onSelect={selectListed}
                />
              </div>
            }
          >
            <Match when={restedSeen().length === 0 && restedLast().length === 0}>
              {ownEmpty()}
            </Match>
            <Match when={stripped() && shownListing() === "places"}>{null}</Match>
            <Match when={shownListing() === "countries"}>
              <Show
                when={countries().length > 0}
                fallback={<p class="px-5 pt-2 text-ink-2 sm:px-6">{t("No countries here.")}</p>}
              >
                <TravelsCountries
                  countries={countries()}
                  detail={(country) => travelsDetail(country, updated())}
                  onPick={pickCountry}
                />
              </Show>
            </Match>
            <Match when={shownListing() === "streamers"}>
              <TravelsStreamers
                travelers={groupTravelers()}
                streamers={groupStreamers()}
                updated={updated()}
                search={query()}
                live={livePages()}
                onVisit={visit}
              />
            </Match>
          </Switch>
          <Show when={restedSeen().length > 0 && restedSeen().length < restedTagged().length}>
            {below(showAll())}
          </Show>
        </section>
      }
    >
      <Match when={unknown()}>{note(t("There is no page with this name."))}</Match>
      <Match when={localMaps().every((map) => map === null)}>
        {note(t("The places are unavailable right now. Try again later."))}
      </Match>
      <Match when={localMaps().some((map) => map === undefined)}>
        <Spinner late />
      </Match>
      <Match when={localPlaces().length === 0}>{note(t("No places yet."))}</Match>
    </Switch>
  );

  const missing = () => (
    <Show when={openedMap() !== undefined} fallback={<Spinner late />}>
      <p class="px-5 text-ink-2 sm:px-6">
        {openedMap() === null
          ? t("The places are unavailable right now. Try again later.")
          : t("This place is no longer on the map.")}
      </p>
    </Show>
  );

  const latestSide = () => (
    <>
      {bar(
        <div class="flex min-w-0 flex-1 items-center gap-2 pl-2">
          <a
            href={asset(pages.dashboard)}
            class="shrink-0 transition-opacity hover:opacity-80"
            aria-label={cloudName()}
          >
            <img src={asset("logos/logo-cloud.png")} alt="" class="h-9 w-auto" />
          </a>
          <h1 class="truncate font-title text-base font-bold sm:text-xl">
            {grouped() ? t("Picked streamers' travels") : t("All streamers' travels")}
          </h1>
        </div>,
      )}
      <header class="flex flex-col gap-2 px-5 sm:px-6">
        <Show when={grouped()}>{chips()}</Show>
        {search()}
      </header>
      <Show when={!grouped()} fallback={places()}>
        <Show
          when={shownLatest() !== null || !failed()}
          fallback={note(t("The places are unavailable right now. Try again later."))}
        >
          <section class="flex flex-col gap-1">
            {listHead()}
            <Show when={!liveNone()} fallback={noneShown()}>
              <Show when={shownLatest()} fallback={<Spinner late />}>
                {(found) => (
                  <Show
                    when={shownListing() === "places"}
                    fallback={
                      <Show
                        when={shownListing() === "countries"}
                        fallback={
                          <Show
                            when={shownTravelers().length > 0}
                            fallback={sharedEmpty(
                              liveOnly() ? t("No one is live here.") : t("No streamers here."),
                            )}
                          >
                            <TravelsStreamers
                              travelers={shownTravelers()}
                              streamers={streamers}
                              updated={updated()}
                              search={query()}
                              live={liveHidden() ? new Set() : livePages()}
                              onVisit={visit}
                            />
                          </Show>
                        }
                      >
                        <Show
                          when={shownCountries().length > 0}
                          fallback={sharedEmpty(
                            liveOnly() ? t("No one is live here.") : t("No countries here."),
                          )}
                        >
                          <TravelsCountries
                            countries={shownCountries()}
                            detail={countryDetail}
                            onPick={pickCountry}
                          />
                        </Show>
                      </Show>
                    }
                  >
                    <Show
                      when={found().length > 0}
                      fallback={sharedEmpty(
                        liveOnly() ? t("No one is live here.") : t("No places here."),
                      )}
                    >
                      <div class="pt-2">
                        <PlaceList
                          places={liveFirst(found(), isLive).map((place) => ({
                            ...place,
                            detail: place.date
                              ? dateText(place.date, language, place.endDate)
                              : undefined,
                            streamer:
                              (streamers[place.page] &&
                                shownStreamer(streamers[place.page], null)) ??
                              undefined,
                            picture: thumbnail(place) ?? place.picture ?? null,
                            accent: streamers[place.page]?.accent,
                            live: isLive(place),
                          }))}
                          onSelect={(place) => select({ page: place.page, id: place.id })}
                        />
                      </div>
                    </Show>
                  </Show>
                )}
              </Show>
            </Show>
            <Show when={!zoomedOut() && sharedListed()}>{below(zoomOut())}</Show>
          </section>
        </Show>
      </Show>
    </>
  );

  const chips = () => (
    <div class="flex flex-wrap items-center gap-2">
      <For each={groupMaps()} keyed={({ page }) => page}>
        {(entry) => {
          const streamer = () => {
            const profile = entry().map?.profile;
            return profile ? shownStreamer(profile, null) : null;
          };
          const path = () => pathsOf(entry().map?.profile ?? null)?.travels;
          const name = () =>
            streamer()?.name ?? (entry().map === null ? t("Unknown streamer") : "…");
          return (
            <span
              {...accentAttributes(entry().map?.profile?.accent)}
              class="flex h-10 max-w-full items-center gap-1 rounded-full border border-line bg-card px-1"
            >
              <Show
                when={streamer()}
                fallback={<span class="truncate px-2 text-[15px] text-muted">{name()}</span>}
              >
                {(found) => (
                  <a
                    href={`${path() ?? ""}${query()}`}
                    class="flex min-w-0 items-center gap-1.5 rounded-full pr-1 transition-colors hover:bg-ghost-hover"
                    onClick={(event) => void visit(event, entry().page)}
                  >
                    <Avatar streamer={{ ...found(), verified: false }} class="m-1 size-6 text-xs" />
                    <span class="truncate text-[15px] font-semibold">{found().name}</span>
                  </a>
                )}
              </Show>
              <button
                type="button"
                title={t("Remove {name}", { name: name() })}
                aria-label={t("Remove {name}", { name: name() })}
                class="flex size-7 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-ghost-hover hover:text-ink"
                onClick={() => pick(entry().page)}
              >
                <Icon name="close" class="size-4" />
              </button>
            </span>
          );
        }}
      </For>
      <button
        type="button"
        class="h-10 rounded-full px-3 text-[15px] font-semibold text-leaf transition-colors hover:bg-ghost-hover"
        onClick={() => filter({ streamers: [] })}
      >
        {t("Show all streamers")}
      </button>
    </div>
  );

  return (
    <>
      <MapSplit
        accent={route() ? own()?.profile?.accent : undefined}
        font={route() ? own()?.profile?.font : undefined}
        covered={covered()}
        stripped={stripped() && !covered()}
        over={placeSide()}
        map={
          <>
            <PlaceMap
              places={shown()}
              day={timelined() && timelineShown() ? (reached() ?? "") : undefined}
              selected={opened()?.id ?? null}
              onSelect={(id) => {
                const spot = spotIndex(id);
                if (spot !== null) {
                  focus(spot, true);
                  return;
                }
                const page =
                  where() !== null
                    ? only()
                    : (pageOf().get(id) ?? owners.get(id) ?? livePlaces().get(id)?.page);
                if (page) {
                  select({ page, id });
                }
              }}
              onPick={() => select(null)}
              onView={view}
              onAim={(seen, zoom) => {
                if (tiled()) {
                  shared.prefetch(seen, zoom, tileFilters());
                }
              }}
              view={linked ?? undefined}
              onControls={(given) => (controls = given)}
              showable={showable()}
              fit={route() !== null || grouped()}
              follow={landing()}
              countries={pickedCountries(picked())}
              visited={fogShown() ? visited() : []}
              label={t("Map")}
              class={[
                "h-[35svh] min-h-48 w-full lg:h-auto lg:flex-1",
                { "sticky top-0 z-1": stripped() },
              ]}
            >
              <MapToggles
                live={liveLayer()}
                onPick={(live) => filter({ live })}
                timeline={everyone() || timelined()}
                onTimeline={(shown) => {
                  move(Infinity);
                  if (shown && timelineView.span !== null) {
                    setUntil(timelineView.day);
                  }
                }}
              />
              <Show
                when={route()}
                fallback={
                  <Show when={current() && home()}>
                    {(found) => (
                      <a
                        href={`${found().path}${viewSearch(query(), centred())}`}
                        class={linkClass}
                        onClick={go}
                      >
                        <Icon name="map" class="size-4 shrink-0 text-leaf" />
                        <span class="truncate">
                          {t("Show only {name}", { name: found().name })}
                        </span>
                      </a>
                    )}
                  </Show>
                }
              >
                <a
                  href={`${asset(pages.travels)}${viewSearch(query(), centred())}`}
                  class={linkClass}
                  onClick={go}
                >
                  <Icon name="globe" class="size-4 shrink-0 text-leaf" />
                  {t("Show all streamers")}
                </a>
              </Show>
            </PlaceMap>
            <Show when={stripped() && !covered()}>
              <PlaceStrip places={shownList().places} onSelect={selectListed} />
            </Show>
            <Show when={everyone() && timelineShown()}>
              <PeriodTimeline
                when={when()}
                counts={months()}
                every={everyMonth()}
                onPick={(when) => pickWhen(when, "timeline")}
              />
            </Show>
            <Show when={timelined() && timelineShown()}>
              <MapTimeline
                days={seenStops()}
                stops={everyStop()}
                outside={outsideStops()}
                range={range()}
                period={period()}
                onTrim={trimTo}
                marks={stopMarks()}
                first={firstStop()}
                last={lastStop()}
                at={at()}
                playing={playing()}
                speed={playSpeed()}
                onSpeed={pickPlaySpeed}
                today={allTimeDay()}
                isAllTime={when().kind === "visited"}
                onAllTime={pickAllTime}
                all={allPlacesShown()}
                onAll={flipAllPlaces}
                onPlayPause={() => (playing() ? pause() : play())}
                onMove={move}
                onSlide={slide}
              />
            </Show>
          </>
        }
      >
        <Show when={route()} fallback={latestSide()}>
          {ownSide()}
        </Show>
      </MapSplit>
      <Show when={signedIn()}>
        {(found) => (
          <Show when={edited()}>
            {(account) => (
              <Loading>
                <PlaceEditor
                  session={found().session}
                  page={account().settings.id}
                  readOnly={!account().editSettings}
                  owner={{
                    name: account().name,
                    avatar: account().avatar,
                    accent: account().settings.accent,
                    verified: account().verified,
                  }}
                  places={ownList()}
                  refresh={async () => {
                    const page = account().settings.id;
                    const places = await loadOwn(found().session, page);
                    await reload(page);
                    return places;
                  }}
                  onSignOut={signOut}
                  onControls={gotEditor}
                />
              </Loading>
            )}
          </Show>
        )}
      </Show>
    </>
  );
}
