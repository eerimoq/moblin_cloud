import { asset } from "../asset";
import { call, post } from "./backend";
import { t } from "../i18n";
import { links } from "./links";
import type { Identity } from "./remoteControl";
import { isKickClip, mediaLink, youTubeThumbnail } from "./youtube";

export type PlaceDetails = {
  latitude: number;
  longitude: number;
  name: string;
  date?: string;
  endDate?: string;
  text?: string;
  picture?: string | null;
  autoPicture?: string | null;
  passedLinks?: string[];
  links: PlaceLink[];
  spots: PlaceSpot[];
  tags: string[];
};

export type PlaceLink = { url: string; description?: string; spot?: number; thumbnail?: string };

export type Spot = { latitude: number; longitude: number };

export type Pin = {
  id: string;
  latitude: number;
  longitude: number;
  name: string;
  count?: number;
  level?: number;
  spot?: boolean;
  marked?: boolean;
  fixed?: boolean;
  box?: [number, number, number, number];
  picture?: string;
  avatar?: string;
  owner?: string;
  verified?: boolean;
  accent?: string;
  recent?: boolean;
  latest?: boolean;
  track?: string;
  dim?: boolean;
  small?: boolean;
  live?: boolean;
  rest?: number;
  members?: Pin[];
  face?: Face;
};

export type Face = { name: string; avatar?: string };

export const streamerPin = (
  streamer: { name: string; avatar: string | null; verified?: boolean } | null | undefined,
): Pick<Pin, "owner" | "avatar" | "verified"> => ({
  owner: streamer?.name,
  avatar: streamer?.avatar ?? undefined,
  verified: streamer?.verified,
});

export type PlaceSpot = Spot & {
  name?: string;
  picture?: string;
  autoPicture?: string | null;
  passedLinks?: string[];
};

export const placeSpotsLimit = 10;

export const spotPrefix = "spot:";

export const spotId = (index: number) => `${spotPrefix}${index}`;

export const spotIndex = (id: string) =>
  id.startsWith(spotPrefix) ? Number(id.slice(spotPrefix.length)) : null;

export function tileAt(latitude: number, longitude: number, zoom: number) {
  const tiles = 2 ** zoom;
  return {
    x: ((longitude + 180) / 360) * tiles,
    y: ((1 - Math.asinh(Math.tan((latitude * Math.PI) / 180)) / Math.PI) / 2) * tiles,
  };
}

export function withoutSpot(
  place: { links: PlaceLink[]; spots: PlaceSpot[] },
  index: number,
): { links: PlaceLink[]; spots: PlaceSpot[] } {
  return {
    spots: place.spots.filter((_, at) => at !== index),
    links: place.links.map(({ spot, ...link }) =>
      spot === undefined || spot === index
        ? link
        : { ...link, spot: spot > index ? spot - 1 : spot },
    ),
  };
}

export function movedSpot(
  place: { links: PlaceLink[]; spots: PlaceSpot[] },
  from: number,
  to: number,
): { links: PlaceLink[]; spots: PlaceSpot[] } {
  const order = place.spots.map((_, index) => index);
  order.splice(to, 0, ...order.splice(from, 1));
  return {
    spots: order.map((index) => place.spots[index]),
    links: place.links.map((link) => {
      const at = order.indexOf(link.spot ?? -1);
      return at === -1 ? link : { ...link, spot: at };
    }),
  };
}

export function withSpotLinks(
  place: { links: PlaceLink[]; spots: PlaceSpot[] },
  index: number | null,
  changed: PlaceLink[],
): PlaceLink[] {
  const groups = spotGroups(place.links, place.spots);
  return [
    ...(index === null ? changed : groups.loose).map((loose) => {
      const { spot: _, ...link } = loose;
      return link;
    }),
    ...groups.spots.flatMap((group) =>
      (group.index === index ? changed : group.links).map((link) => ({
        ...link,
        spot: group.index,
      })),
    ),
  ];
}

export type SpotGroup = { index: number; spot: PlaceSpot; links: PlaceLink[] };

export function spotGroups(
  links: PlaceLink[],
  spots: PlaceSpot[],
): { loose: PlaceLink[]; spots: SpotGroup[] } {
  const inSpot = (link: PlaceLink) => link.spot !== undefined && spots[link.spot] !== undefined;
  return {
    loose: links.filter((link) => !inSpot(link)),
    spots: spots.map((spot, index) => ({
      index,
      spot,
      links: links.filter((link) => inSpot(link) && link.spot === index),
    })),
  };
}

export type Place = PlaceDetails & { id: string; updatedAt?: number; public?: boolean };

const placesPath = (page: string, rest = "") =>
  `/account/pages/${encodeURIComponent(page)}/places${rest}`;

type ListedPlaces = {
  places: (Omit<Place, "tags" | "spots"> & { tags?: string[]; spots?: PlaceSpot[] })[];
};

const listedPlaces = (listed: ListedPlaces): Place[] =>
  listed.places.map((place) => ({ ...place, tags: place.tags ?? [], spots: place.spots ?? [] }));

export const streamerPlaces = async (id: string): Promise<Place[]> =>
  listedPlaces(await call<ListedPlaces>(`/pages/${encodeURIComponent(id)}/places`));

export const ownPlaces = async (
  session: string,
  page: string,
): Promise<{ places: Place[]; current: string | null }> => {
  const listed = await call<ListedPlaces & { current?: string }>(placesPath(page), session);
  return { places: listedPlaces(listed), current: listed.current ?? null };
};

export const isPublished = (place: { public?: boolean }) => place.public !== false;

export const undatedCount = (places: { date?: string }[]) =>
  places.filter((place) => !place.date).length;

export type TagCount = { tag: string; count: number };

export const tagKey = (tag: string) =>
  tag.trim().replace(/^#+/, "").split(/\s+/).filter(Boolean).join(" ").toLowerCase();

export const cleanTags = (tags: string[]) => [
  ...new Set(tags.map(tagKey).filter((tag) => tag !== "")),
];

export const placeTagsLimit = 10;

export const placesLimit = (premium: boolean) => (premium ? 2000 : 500);

export const placeLinksLimit = 10;

export const pickedTagsLimit = 5;

export const shownTagsLimit = 20;

export const tagLength = 30;

export function commonTags(counts: TagCount[]): string[] {
  const sums = new Map<string, number>();
  for (const { tag, count } of counts) {
    sums.set(tag, (sums.get(tag) ?? 0) + count);
  }
  return [...sums]
    .sort((first, second) => second[1] - first[1] || first[0].localeCompare(second[0]))
    .map(([tag]) => tag);
}

export const tagsOf = (places: { tags: string[] }[]) =>
  commonTags(places.flatMap((place) => place.tags.map((tag) => ({ tag, count: 1 }))));

export const tagsStarting = (tags: string[], start: string) =>
  tags.filter((tag) => tag.startsWith(start));

export const findTags = async (start: string) =>
  (await call<{ tags: TagCount[] }>(`/places/tags?prefix=${encodeURIComponent(start)}`)).tags.map(
    ({ tag }) => tag,
  );

export const pickedTags = (search: string) =>
  cleanTags(new URLSearchParams(search).getAll("tag")).slice(0, pickedTagsLimit);

export const pickedStreamersLimit = 10;

export const pickedStreamers = (search: string) =>
  [...new Set(new URLSearchParams(search).getAll("streamer"))]
    .filter((page) => page !== "")
    .slice(0, pickedStreamersLimit);

export const toggledStreamer = (pages: string[], page: string) =>
  pages.includes(page)
    ? pages.filter((other) => other !== page)
    : pages.length < pickedStreamersLimit
      ? [...pages, page]
      : pages;

export const withTag = (tags: string[], tag: string) =>
  [...tags.filter((other) => other !== tag), tag].slice(-pickedTagsLimit);

export const toggledTag = (tags: string[], tag: string) =>
  tags.includes(tag) ? tags.filter((other) => other !== tag) : withTag(tags, tag);

export function hasTags(place: { tags: string[] }, tags: string[]) {
  const countries = tags.filter((tag) => countryCode(tag) !== null);
  return (
    tags.every((tag) => countries.includes(tag) || place.tags.includes(tag)) &&
    (countries.length === 0 || countries.some((tag) => place.tags.includes(tag)))
  );
}

export const pickedVerified = (search: string) =>
  new URLSearchParams(search).get("verified") === "true";

const verifiedPairs = (verified: boolean): [string, string][] =>
  verified ? [["verified", "true"]] : [];

export type LiveLayer = "all" | "only" | "hidden" | "none";

export const pickedLive = (search: string): LiveLayer => {
  const live = new URLSearchParams(search).get("live");
  return live === "only" || live === "hidden" || live === "none" ? live : "all";
};

export const layerShows = (layer: LiveLayer, live: boolean) =>
  layer === "all" || layer === (live ? "only" : "hidden");

export const pickedUpdated = (search: string) =>
  new URLSearchParams(search).get("sort") === "updated";

const updatedPairs = (updated: boolean): [string, string][] =>
  updated ? [["sort", "updated"]] : [];

export const recentlyUpdated = <T extends { updatedAt?: number }>(places: T[]) =>
  [...places].sort((first, second) => (second.updatedAt ?? 0) - (first.updatedAt ?? 0));

export const updatedLately = (updatedAt: number | undefined, now = Date.now()) =>
  updatedAt !== undefined && now / 1000 - updatedAt < 24 * 60 * 60;

export function updatedText(updatedAt: number, language: string, now = Date.now()) {
  const days = Math.max(0, Math.floor((now / 1000 - updatedAt) / 86_400));
  const relative = new Intl.RelativeTimeFormat(language, { numeric: "auto" });
  if (days < 30) {
    return relative.format(-days, "day");
  }
  if (days < 365) {
    return relative.format(-Math.floor(days / 30), "month");
  }
  return relative.format(-Math.floor(days / 365), "year");
}

export type Days = { from?: string; to?: string; after?: string };

export type When =
  | { kind: "visited" | "planned" | "all" }
  | { kind: "dates"; from?: string; to?: string };

export const today = () => new Date(Date.now() + 14 * 3600 * 1000).toISOString().slice(0, 10);

export const localDay = (now: Date) =>
  [
    String(now.getFullYear()).padStart(4, "0"),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");

export const isDay = (day: string) => {
  const time = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(`${day}T00:00:00Z`) : NaN;
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(day) && day >= "1900";
};

export function pickedWhen(search: string): When {
  const asked = new URLSearchParams(search);
  const day = (name: string) => {
    const value = asked.get(name) ?? "";
    return isDay(value) ? value : undefined;
  };
  const from = day("from");
  const to = day("to");
  const kind = asked.get("when");
  if (from || to || kind === "dates") {
    return { kind: "dates", ...(from && { from }), ...(to && { to }) };
  }
  return { kind: kind === "planned" || kind === "all" ? kind : "visited" };
}

export function daysOf(when: When, day: string): Days {
  switch (when.kind) {
    case "visited":
      return { to: day };
    case "planned":
      return { after: day };
    case "all":
      return {};
    case "dates":
      return { ...(when.from && { from: when.from }), ...(when.to && { to: when.to }) };
  }
}

const searchOf = (pairs: [string, string | undefined][]) => {
  const kept = pairs.filter(([, value]) => value !== undefined && value !== "");
  return kept.length > 0
    ? `?${kept.map(([name, value]) => `${name}=${encodeURIComponent(value ?? "")}`).join("&")}`
    : "";
};

const tagPairs = (tags: string[]) => tags.map((tag): [string, string] => ["tag", tag]);

export type Filters = {
  streamers: string[];
  tags: string[];
  when: When;
  verified: boolean;
  live: LiveLayer;
  updated: boolean;
};

export const pickedFilters = (search: string): Filters => ({
  streamers: pickedStreamers(search),
  tags: pickedTags(search),
  when: pickedWhen(search),
  verified: pickedVerified(search),
  live: pickedLive(search),
  updated: pickedUpdated(search),
});

export const filterSearch = ({
  streamers = [],
  tags,
  when,
  verified = false,
  live = "all",
  updated = false,
}: Pick<Filters, "tags" | "when"> & Partial<Filters>) =>
  searchOf([
    ...streamers.map((page): [string, string] => ["streamer", page]),
    ...tagPairs(tags),
    ...(when.kind === "dates"
      ? when.from || when.to
        ? ([
            ["from", when.from],
            ["to", when.to],
          ] satisfies [string, string | undefined][])
        : ([["when", "dates"]] satisfies [string, string][])
      : when.kind === "visited"
        ? []
        : ([["when", when.kind]] satisfies [string, string][])),
    ...verifiedPairs(verified),
    ...(live === "all" ? [] : ([["live", live]] satisfies [string, string][])),
    ...updatedPairs(updated),
  ]);

export type MapView = { zoom: number; latitude: number; longitude: number };

export function pickedView(search: string): MapView | null {
  const parts = (new URLSearchParams(search).get("map") ?? "").split("/");
  const [zoom, latitude, longitude] = parts.map((part) =>
    /^-?\d+(\.\d+)?$/.test(part) ? Number(part) : NaN,
  );
  if (
    parts.length !== 3 ||
    Number.isNaN(zoom + latitude + longitude) ||
    zoom < 0 ||
    zoom > 19 ||
    Math.abs(latitude) > 85
  ) {
    return null;
  }
  return {
    zoom,
    latitude,
    longitude:
      Math.abs(longitude) > 180 ? longitude - Math.round(longitude / 360) * 360 : longitude,
  };
}

export const viewSearch = (search: string, view: MapView | null) =>
  view
    ? `${search}${search ? "&" : "?"}map=${[
        Math.round(view.zoom * 100) / 100,
        Math.round(view.latitude * 1e5) / 1e5,
        Math.round(view.longitude * 1e5) / 1e5,
      ].join("/")}`
    : search;

export type MarkedPlace = { page: string; id: string; spot: number | null };

export const placeMark = (own: boolean, place: MarkedPlace | null) =>
  !place
    ? ""
    : `#${own ? place.id : `${encodeURIComponent(place.page)}/${encodeURIComponent(place.id)}`}${
        place.spot === null ? "" : `/${place.spot}`
      }`;

export function markedPlace(own: boolean, mark: string): MarkedPlace | null {
  const [page, id, spot] = own ? ["", ...mark.split("/")] : mark.split("/");
  if ((!own && !page) || !id) {
    return null;
  }
  try {
    return {
      page: decodeURIComponent(page),
      id: own ? id : decodeURIComponent(id),
      spot: /^\d+$/.test(spot ?? "") ? Number(spot) : null,
    };
  } catch {
    return null;
  }
}

export type TileFilters = { tags: string[]; days: Days; verified?: boolean; updated?: boolean };

const tilePairs = ({
  tags,
  days,
  verified = false,
}: TileFilters): [string, string | undefined][] => [
  ...tagPairs(tags),
  ["from", days.from],
  ["to", days.to],
  ["after", days.after],
  ...verifiedPairs(verified),
];

const filtersPairs = (filters: TileFilters): [string, string | undefined][] => [
  ...tilePairs(filters),
  ...updatedPairs(filters.updated ?? false),
];

export const tileSearch = (filters: TileFilters) => searchOf(tilePairs(filters));

export const filtersSearch = (filters: TileFilters) => searchOf(filtersPairs(filters));

export const latestSearch = (view: View, filters: TileFilters) =>
  searchOf([
    ["west", String(view.west)],
    ["south", String(view.south)],
    ["east", String(view.east)],
    ["north", String(view.north)],
    ...filtersPairs(filters),
  ]);

export const soonestFirst = (days: Days) => days.after !== undefined;

export const inDays = (place: { date?: string; endDate?: string }, days: Days) =>
  (days.to === undefined || place.date === undefined || place.date <= days.to) &&
  (days.from === undefined ||
    (place.date !== undefined &&
      (lastDay(place.date, place.endDate) ?? place.date) >= days.from)) &&
  (days.after === undefined || (place.date !== undefined && place.date > days.after));

export function byDays<T extends { date?: string; endDate?: string }>(places: T[], days: Days) {
  const found = places.filter((place) => inDays(place, days));
  return soonestFirst(days)
    ? found.sort((first, second) => (first.date ?? "").localeCompare(second.date ?? ""))
    : found;
}

export const planned = (place: { date?: string }, day: string) => inDays(place, { after: day });

export const timelineDays = (places: { date?: string }[]) =>
  [
    ...new Set(places.flatMap((place) => (place.date && isDay(place.date) ? [place.date] : []))),
  ].sort();

export const untilDay = <T extends { date?: string }>(places: T[], day: string) =>
  places.filter((place) => place.date === undefined || place.date <= day);

export function latestStarted<T extends { date?: string }>(places: T[]) {
  const latest = places.reduce<string | undefined>(
    (latest, { date }) =>
      date !== undefined && (latest === undefined || date > latest) ? date : latest,
    undefined,
  );
  return latest === undefined ? [] : places.filter((place) => place.date === latest);
}

export function currentPlaces<T extends { id: string; date?: string; endDate?: string }>(
  places: T[],
  owner: (place: T) => string | undefined = () => undefined,
  now = Date.now(),
  lasting = false,
): Set<string> {
  const dayIn = (hours: number) => new Date(now + hours * 3_600_000).toISOString().slice(0, 10);
  const [early, day, late] = [dayIn(-12), dayIn(0), dayIn(12)];
  const rank = ({ date, endDate }: T) => {
    if (date === undefined || date > late) {
      return 0;
    }
    const end = lastDay(date, endDate) ?? date;
    return date <= day && end >= day ? 3 : end >= early ? 2 : 1;
  };
  const found = new Map<string | undefined, T>();
  const counts = new Map<string | undefined, number>();
  for (const place of places) {
    const page = owner(place);
    counts.set(page, (counts.get(page) ?? 0) + 1);
    const best = found.get(page);
    const ahead = best ? rank(place) - rank(best) : 1;
    if (ahead > 0 || (ahead === 0 && rank(place) > 0 && (place.date ?? "") > (best?.date ?? ""))) {
      found.set(page, place);
    }
  }
  return new Set(
    [...found]
      .filter(([page, place]) => rank(place) >= (lasting ? 1 : 2) || counts.get(page) === 1)
      .map(([, place]) => place.id),
  );
}

export type SharedPlace = {
  id: string;
  page: string;
  latitude: number;
  longitude: number;
  name: string;
  date?: string;
  endDate?: string;
  picture?: string;
  updatedAt?: number;
};

export type TileEntry =
  | SharedPlace
  | {
      latitude: number;
      longitude: number;
      count: number;
      south?: number;
      west?: number;
      north?: number;
      east?: number;
      updatedAt?: number;
      pages?: string[];
    };

export const countText = (count: number) => (count < 100 ? String(count) : "100+");

export const groupName = (count: number) =>
  count === 1 ? t("1 place") : t("{count} places", { count: countText(count) });

export function cellAt(spot: Spot, level: number) {
  const size = 2 ** level;
  const { x, y } = tileAt(
    Math.max(-85.0511, Math.min(85.0511, spot.latitude)),
    spot.longitude,
    level,
  );
  const inside = (index: number) => Math.max(0, Math.min(size - 1, Math.floor(index)));
  return `${inside(x)}/${inside(y)}`;
}

function groupFace(parts: Pin[]): Face | undefined {
  if (parts.reduce((sum, part) => sum + (part.count ?? 1), 0) >= 100) {
    return undefined;
  }
  const [first, ...others] = parts.map(
    (part): Face | undefined =>
      part.face ??
      (part.owner !== undefined && part.count === undefined
        ? { name: part.owner, avatar: part.avatar }
        : undefined),
  );
  return others.every((face) => face?.name === first?.name && face?.avatar === first?.avatar)
    ? first
    : undefined;
}

export function withNearGroups(pins: Pin[], level: number, opened: string | null): Pin[] {
  if (level > 20) {
    return pins;
  }
  type Heap = { pins: Pin[]; x: number; y: number; weight: number };
  const point = (pin: Pin) =>
    tileAt(Math.max(-85.0511, Math.min(85.0511, pin.latitude)), pin.longitude, level);
  const heapOf = (pin: Pin): Heap => ({ pins: [pin], ...point(pin), weight: pin.count ?? 1 });
  const near = (first: Heap, second: Heap) =>
    Math.hypot(first.x - second.x, first.y - second.y) < 0.5;
  const joined = (first: Heap, second: Heap): Heap => {
    const weight = first.weight + second.weight;
    return {
      pins: [...first.pins, ...second.pins],
      x: (first.x * first.weight + second.x * second.weight) / weight,
      y: (first.y * first.weight + second.y * second.weight) / weight,
      weight,
    };
  };
  const loose = (pin: Pin) => !pin.spot && pin.id !== opened;
  let heaps = pins.filter((pin) => pin.count !== undefined && loose(pin)).map(heapOf);
  for (let merged = true; merged;) {
    merged = false;
    for (let first = 0; first < heaps.length && !merged; first++) {
      for (let second = first + 1; second < heaps.length && !merged; second++) {
        if (near(heaps[first], heaps[second])) {
          heaps = [
            ...heaps.filter((_, index) => index !== first && index !== second),
            joined(heaps[first], heaps[second]),
          ];
          merged = true;
        }
      }
    }
  }
  for (const pin of pins) {
    if (pin.count === undefined && loose(pin)) {
      const single = heapOf(pin);
      const index = heaps.findIndex((heap) => near(heap, single));
      if (index >= 0) {
        heaps[index] = joined(heaps[index], single);
      }
    }
  }
  const drawn = new Map<Pin, Pin | null>();
  for (const heap of heaps) {
    if (heap.pins.length < 2) {
      continue;
    }
    const parts = [...heap.pins].sort((first, second) => (second.count ?? 1) - (first.count ?? 1));
    const members = parts.flatMap(
      (part): Pin[] => part.members ?? (part.live && part.count === undefined ? [part] : []),
    );
    const count = parts.reduce((sum, part) => sum + (part.count ?? 1), 0);
    const corners = parts.flatMap((part): Spot[] =>
      part.box
        ? [
            { latitude: part.box[0], longitude: part.box[1] },
            { latitude: part.box[2], longitude: part.box[3] },
          ]
        : [part],
    );
    const mean = (part: "latitude" | "longitude") =>
      parts.reduce((sum, member) => sum + member[part] * (member.count ?? 1), 0) / count;
    const face = groupFace(parts);
    const group: Pin = {
      id: parts[0].id,
      latitude: mean("latitude"),
      longitude: mean("longitude"),
      name:
        members.length > 0
          ? members.map((member) => member.owner ?? member.name).join(", ")
          : groupName(count),
      count,
      level,
      box: [
        Math.min(...corners.map((corner) => corner.latitude)),
        Math.min(...corners.map((corner) => corner.longitude)),
        Math.max(...corners.map((corner) => corner.latitude)),
        Math.max(...corners.map((corner) => corner.longitude)),
      ],
      ...(parts.some((part) => part.recent) && { recent: true }),
      ...(members.length > 0 && { live: true, rest: count - members.length, members }),
      ...(face && { face }),
    };
    for (const part of heap.pins) {
      drawn.set(part, part === heap.pins[0] ? group : null);
    }
  }
  return pins.flatMap((pin) => {
    const shown = drawn.get(pin);
    return shown === undefined ? [pin] : shown === null ? [] : [shown];
  });
}

export function withLiveGroups(pins: Pin[], level: number, opened: string | null): Pin[] {
  if (level > 20) {
    return pins;
  }
  const cells = new Map<Pin, string>();
  const live = new Map<string, Pin[]>();
  for (const pin of pins) {
    if (pin.live && pin.count === undefined && !pin.spot && pin.id !== opened) {
      const cell = cellAt(pin, level);
      cells.set(pin, cell);
      live.set(cell, [...(live.get(cell) ?? []), pin]);
    }
  }
  if (live.size === 0) {
    return pins;
  }
  const others = new Map<string, Pin[]>();
  for (const pin of pins) {
    if (!cells.has(pin) && !pin.spot && !pin.live && pin.id !== opened) {
      const cell = cellAt(pin, level);
      if (live.has(cell)) {
        cells.set(pin, cell);
        others.set(cell, [...(others.get(cell) ?? []), pin]);
      }
    }
  }
  const drawn = new Set<string>();
  return pins.flatMap((pin): Pin[] => {
    const cell = cells.get(pin);
    if (cell === undefined) {
      return [pin];
    }
    if (drawn.has(cell)) {
      return [];
    }
    drawn.add(cell);
    const streams = live.get(cell) ?? [];
    const rest = (others.get(cell) ?? []).reduce((sum, other) => sum + (other.count ?? 1), 0);
    const corners = [...streams, ...(others.get(cell) ?? [])].flatMap((member): Spot[] =>
      member.box
        ? [
            { latitude: member.box[0], longitude: member.box[1] },
            { latitude: member.box[2], longitude: member.box[3] },
          ]
        : [member],
    );
    const box: [number, number, number, number] = [
      Math.min(...corners.map((corner) => corner.latitude)),
      Math.min(...corners.map((corner) => corner.longitude)),
      Math.max(...corners.map((corner) => corner.latitude)),
      Math.max(...corners.map((corner) => corner.longitude)),
    ];
    if (streams.length === 1 && rest === 0) {
      return [streams[0]];
    }
    const mean = (part: "latitude" | "longitude") =>
      streams.reduce((sum, stream) => sum + stream[part], 0) / streams.length;
    const face = groupFace([...streams, ...(others.get(cell) ?? [])]);
    return [
      {
        id: `live:${level}/${cell}`,
        latitude: mean("latitude"),
        longitude: mean("longitude"),
        name: streams.map((stream) => stream.owner ?? stream.name).join(", "),
        count: streams.length + rest,
        box,
        live: true,
        rest,
        members: streams,
        ...([...streams, ...(others.get(cell) ?? [])].some((part) => part.recent) && {
          recent: true,
        }),
        ...(face && { face }),
      },
    ];
  });
}

export function withoutApart<
  T extends {
    latitude: number;
    longitude: number;
    name: string;
    count?: number;
    level?: number;
    box?: [number, number, number, number];
  },
>(pins: T[], apart: Spot[]): T[] {
  if (apart.length === 0) {
    return pins;
  }
  return pins.flatMap((pin): T[] => {
    const { count, level } = pin;
    if (count === undefined || level === undefined || count >= 100) {
      return [pin];
    }
    const cell = cellAt(pin, level);
    const inside = apart.filter((spot) => cellAt(spot, level) === cell);
    if (inside.length === 0) {
      return [pin];
    }
    const left = count - inside.length;
    if (left <= 0) {
      return [];
    }
    const [south, west, north, east] = pin.box ?? [-90, -180, 90, 180];
    const centre = (sum: number, part: "latitude" | "longitude", low: number, high: number) =>
      Math.max(
        low,
        Math.min(
          high,
          (sum * count - inside.reduce((total, spot) => total + spot[part], 0)) / left,
        ),
      );
    return [
      {
        ...pin,
        latitude: centre(pin.latitude, "latitude", south, north),
        longitude: centre(pin.longitude, "longitude", west, east),
        count: left,
        name: groupName(left),
      },
    ];
  });
}

export function groupBox(group: {
  south?: number;
  west?: number;
  north?: number;
  east?: number;
}): [number, number, number, number] | undefined {
  const { south, west, north, east } = group;
  return south === undefined || west === undefined || north === undefined || east === undefined
    ? undefined
    : [south, west, north, east];
}

export type Tile = { z: number; x: number; y: number };

export type View = { west: number; south: number; east: number; north: number };

export type Streamers = Record<
  string,
  {
    twitch: Identity | null;
    kick: Identity | null;
    name?: string | null;
    handle?: string | null;
    accent?: string | null;
    verified?: boolean;
  }
>;

export type FoundStreamer = Streamers[string] & { page: string };

export const findStreamers = async (start: string) =>
  (
    await call<{ streamers: FoundStreamer[] }>(
      `/places/streamers?prefix=${encodeURIComponent(start)}`,
    )
  ).streamers;

type Visits = {
  count: number;
  more?: boolean;
  updatedAt: number;
  date?: string;
  south: number;
  west: number;
  north: number;
  east: number;
};

export type Traveler = Visits & { page: string };

export type SharedCountry = Visits & { tag: string; streamers: number };

export type ListedCountry = SharedCountry & { code: string };

export const placeTile = ({ z, x, y }: Tile, filters: TileFilters) =>
  call<{ places: TileEntry[]; tags?: TagCount[]; streamers?: Streamers }>(
    `/places/tiles/${z}/${x}/${y}${tileSearch(filters)}`,
  );

export const placeLatest = (view: View, filters: TileFilters) =>
  call<{
    latest?: SharedPlace[];
    travelers?: Traveler[];
    countries?: SharedCountry[];
    streamers?: Streamers;
  }>(`/places/latest${latestSearch(view, filters)}`);

export const placeCountries = (search: string) => call<string[]>(`/places/countries${search}`);

export type LiveStream = {
  page: string;
  place: string;
  name: string;
  picture?: string;
  latitude: number;
  longitude: number;
  platform?: "twitch" | "kick";
  login: string;
  title: string;
  viewers: number;
  startedAt: string;
  thumbnail?: string;
  tags: string[];
  date?: string;
  endDate?: string;
};

export const liveStreams = async () => {
  const answer = await call<{ streams?: LiveStream[]; streamers?: Streamers }>("/places/live");
  return {
    streams: (answer.streams ?? []).map((stream) => ({ ...stream, tags: stream.tags ?? [] })),
    streamers: answer.streamers ?? {},
  };
};

export const liveFirst = <T>(entries: T[], live: (entry: T) => boolean) => [
  ...entries.filter(live),
  ...entries.filter((entry) => !live(entry)),
];

export const placesIn = <T extends { latitude: number; longitude: number }>(
  view: View,
  places: T[],
) =>
  places.filter(
    (place) =>
      (view.west <= view.east
        ? place.longitude >= view.west && place.longitude <= view.east
        : place.longitude >= view.west || place.longitude <= view.east) &&
      place.latitude >= view.south &&
      place.latitude <= view.north,
  );

export function loadedPlace(
  id: string,
  places: Place[] | null | undefined,
  tags: string[],
  days: Days,
): Place | null | undefined {
  if (!places) {
    return undefined;
  }
  const found = places.find((place) => place.id === id);
  return found && inDays(found, days) && hasTags(found, tags.map(tagKey)) ? found : null;
}

export const sharedFields = (place: Place) => ({
  latitude: place.latitude,
  longitude: place.longitude,
  name: place.name,
  date: place.date,
  endDate: place.endDate,
  picture: placePicture(place) ?? undefined,
  updatedAt: place.updatedAt,
});

export const withLoaded = <T>(
  entries: T[],
  find: (entry: T) => Place | null | undefined,
  fields: (place: Place) => Partial<T>,
): T[] =>
  entries.flatMap((entry) => {
    const found = find(entry);
    return found === undefined ? [entry] : found ? [{ ...entry, ...fields(found) }] : [];
  });

const boxIn = (view: View, box: View) =>
  box.south <= view.north &&
  box.north >= view.south &&
  (view.west <= view.east
    ? box.west <= view.east && box.east >= view.west
    : box.east >= view.west || box.west <= view.east);

const dayFirst = (first: string | undefined, second: string | undefined, soonest: boolean) =>
  first === second
    ? 0
    : first === undefined
      ? 1
      : second === undefined
        ? -1
        : soonest
          ? first.localeCompare(second)
          : second.localeCompare(first);

type Dated = { date?: string; updatedAt?: number };

export const shownOrder = (days: Days, updated: boolean) => (first: Dated, second: Dated) =>
  updated
    ? (second.updatedAt ?? 0) - (first.updatedAt ?? 0)
    : dayFirst(first.date, second.date, soonestFirst(days));

export const latestIn = (view: View, places: SharedPlace[], days: Days = {}, updated = false) =>
  placesIn(view, places).sort(shownOrder(days, updated)).slice(0, 50);

type Summed = { count: number; more?: boolean; updatedAt: number; date?: string };

function summed<T extends Summed>(
  entries: T[],
  keyOf: (entry: T) => string,
  days: Days,
  updated: boolean,
): T[] {
  const soonest = soonestFirst(days);
  const order = shownOrder(days, updated);
  const merged = new Map<string, T>();
  for (const entry of entries) {
    const known = merged.get(keyOf(entry));
    if (!known) {
      merged.set(keyOf(entry), { ...entry });
      continue;
    }
    known.count += entry.count;
    known.more = known.more || entry.more;
    known.updatedAt = Math.max(known.updatedAt, entry.updatedAt);
    if (dayFirst(entry.date, known.date, soonest) < 0) {
      known.date = entry.date;
    }
  }
  return [...merged.values()].sort(
    (first, second) => order(first, second) || keyOf(first).localeCompare(keyOf(second)),
  );
}

export function travelerOf(page: string, places: Place[], days: Days): Traveler | null {
  const [first] = [...places].sort(shownOrder(days, false));
  if (!first) {
    return null;
  }
  const latitudes = places.map((place) => place.latitude);
  const longitudes = places.map((place) => place.longitude);
  return {
    page,
    count: places.length,
    updatedAt: Math.max(...places.map((place) => place.updatedAt ?? 0)),
    date: first.date,
    south: Math.min(...latitudes),
    west: Math.min(...longitudes),
    north: Math.max(...latitudes),
    east: Math.max(...longitudes),
  };
}

export function travelersIn(
  view: View,
  travelers: Traveler[],
  days: Days = {},
  updated = false,
): Traveler[] {
  return summed(
    travelers.filter((traveler) => boxIn(view, traveler)),
    (traveler) => traveler.page,
    days,
    updated,
  );
}

export function countriesInView(
  view: View,
  countries: SharedCountry[],
  days: Days = {},
  updated = false,
): ListedCountry[] {
  return summed(
    countries.filter((country) => boxIn(view, country)),
    (country) => country.tag,
    days,
    updated,
  ).flatMap((country) => {
    const code = countryCode(country.tag);
    return code === null ? [] : [{ ...country, code }];
  });
}

export function pinTilts(
  places: { id: string; latitude: number; longitude: number; count?: number }[],
): Map<string, { tilt: number; spread: number }> {
  const spots = new Map<string, string[]>();
  for (const place of places) {
    if (place.count === undefined) {
      const spot = `${place.latitude} ${place.longitude}`;
      spots.set(spot, [...(spots.get(spot) ?? []), place.id]);
    }
  }
  const tilts = new Map<string, { tilt: number; spread: number }>();
  for (const ids of spots.values()) {
    const step = Math.min(40, 360 / ids.length);
    for (const [index, id] of ids.entries()) {
      tilts.set(id, {
        tilt: (index - (ids.length - 1) / 2) * step,
        spread: ids.length > 1 ? step : 0,
      });
    }
  }
  return tilts;
}

export function dotSpacings(
  places: { id: string; latitude: number; longitude: number }[],
): Map<string, number> {
  const points = places
    .map(({ id, latitude, longitude }) => {
      const { x, y } = tileAt(Math.max(-85.0511, Math.min(85.0511, latitude)), longitude, 8);
      return { id, x: x * 256, y: y * 256 };
    })
    .sort((first, second) => first.x - second.x);
  return new Map(
    points.map(({ id, x, y }, index) => {
      let nearest = 4096;
      for (const step of [-1, 1]) {
        for (let at = index + step; at >= 0 && at < points.length; at += step) {
          const other = points[at];
          if (Math.abs(other.x - x) >= nearest) {
            break;
          }
          const distance = Math.hypot(other.x - x, other.y - y);
          if (distance >= 2 && distance < nearest) {
            nearest = distance;
          }
        }
      }
      return [id, Math.round(nearest * 10) / 10];
    }),
  );
}

export function tilesIn(view: View, zoom: number): Tile[] {
  const z = Math.max(0, Math.min(18, Math.floor(zoom) - 1));
  const size = 2 ** z;
  const inside = (index: number) => Math.max(0, Math.min(size - 1, Math.floor(index)));
  const column = (longitude: number) => inside(tileAt(0, longitude, z).x);
  const row = (latitude: number) =>
    inside(tileAt(Math.max(-85.0511, Math.min(85.0511, latitude)), 0, z).y);
  const tiles: Tile[] = [];
  const first = column(view.west);
  const columns =
    view.west <= view.east
      ? column(view.east) - first + 1
      : Math.min(size, size - first + column(view.east) + 1);
  for (let index = 0; index < columns; index++) {
    for (let y = row(view.north); y <= row(view.south); y++) {
      tiles.push({ z, x: (first + index) % size, y });
    }
  }
  return tiles;
}

export const addPlace = (session: string, page: string, place: PlaceDetails) =>
  call<Place>(placesPath(page), session, post(place));

export const importPlaces = async (
  session: string,
  page: string,
  places: PlaceDetails[],
  published: boolean,
) =>
  (
    await call<{ places: Place[] }>(
      placesPath(page, "/import"),
      session,
      post({ places, public: published }),
    )
  ).places;

export const updatePlace = (session: string, page: string, id: string, place: PlaceDetails) =>
  call<Place>(placesPath(page, `/${encodeURIComponent(id)}`), session, post(place));

export const removePlace = (session: string, page: string, id: string) =>
  call<void>(placesPath(page, `/${encodeURIComponent(id)}/remove`), session, post());

export const publishPlaces = (session: string, page: string, ids: string[], published: boolean) =>
  call<{ undated: number } | undefined>(
    placesPath(page, "/publish"),
    session,
    post({ places: ids, public: published }),
  );

export const removePlaces = (session: string, page: string, ids: string[]) =>
  call<void>(placesPath(page, "/remove"), session, post({ places: ids }));

export type Attachment =
  | { kind: "youtube" | "twitch"; id: string; link: string }
  | { kind: "twitchVideo"; id: string; start?: string; link: string }
  | { kind: "image"; link: string }
  | { kind: "link"; link: string; host: string };

export function attachment(link: string): Attachment | null {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:") {
    return null;
  }
  const media = mediaLink(url.href);
  if (media) {
    return { kind: media.platform, id: media.id, link: url.href };
  }
  const video = /^\/videos\/(\d{1,20})\/?$/.exec(url.pathname);
  if (video && /^(www\.|m\.)?twitch\.tv$/.test(url.hostname)) {
    const start = url.searchParams.get("t") ?? "";
    return {
      kind: "twitchVideo",
      id: video[1],
      start: /^(\d+h)?(\d+m)?(\d+s)?$/.test(start) && start !== "" ? start : undefined,
      link: url.href,
    };
  }
  if (/\.(jpe?g|png|webp|gif|avif)$/i.test(url.pathname)) {
    return { kind: "image", link: url.href };
  }
  return { kind: "link", link: url.href, host: url.hostname.replace(/^www\./, "") };
}

function imageLink(link: string): string | null {
  const found = attachment(link);
  return found?.kind === "image" ? found.link : null;
}

export function placePicture(place: PlaceDetails): string | null {
  if (place.picture !== undefined) {
    return imageLink(place.picture ?? "");
  }
  for (const { url } of place.links) {
    const found = imageLink(url);
    if (found) {
      return found;
    }
  }
  return null;
}

export const listedPlace = (place: Place, language: string) => ({
  id: place.id,
  name: place.name,
  detail: place.date && dateText(place.date, language, place.endDate),
  picture: placePicture(place),
});

export type PlacePicture = { url: string; title: string };

export const cardPicture = (place: PlaceDetails) =>
  place.picture === undefined ? null : placePicture(place);

export const spotPicture = (spot: PlaceSpot) => imageLink(spot.picture ?? "");

export function linkedClips(links: PlaceLink[]): string[] {
  const clips = new Set<string>();
  for (const { url } of links) {
    const found = attachment(url);
    if (found?.kind === "twitch") {
      clips.add(found.id);
    }
  }
  return [...clips];
}

export function linkedPictures(links: PlaceLink[]): PlacePicture[] {
  const pictures: PlacePicture[] = [];
  for (const { url, description, thumbnail } of links) {
    const found = attachment(url);
    const picture = found?.kind === "youtube" ? youTubeThumbnail(found.id) : thumbnail;
    if (picture) {
      pictures.push({ url: picture, title: description?.trim() ?? "" });
    }
  }
  return pictures;
}

type Pictured = {
  picture?: string | null;
  autoPicture?: string | null;
  passedLinks?: string[];
};

export type PicturedPlace = Pictured & { links: PlaceLink[]; spots: PlaceSpot[] };

const linkUrls = (links: PlaceLink[]) => links.map((link) => link.url.trim());

export const chosenPicture = (picture: string, links: PlaceLink[]) =>
  picture === ""
    ? { picture, autoPicture: undefined, passedLinks: linkUrls(links) }
    : { picture, autoPicture: null };

export function withPassedLinks(place: PlaceDetails): PlaceDetails {
  const passedLinks = linkUrls(place.links);
  return {
    ...place,
    passedLinks,
    spots: place.spots.map((spot) => ({ ...spot, passedLinks })),
  };
}

export function changedLinks(place: PlaceDetails, links: PlaceLink[]) {
  const urls = linkUrls(links);
  const kept = (passed: string[] | undefined) => passed?.filter((url) => urls.includes(url));
  return {
    links,
    passedLinks: kept(place.passedLinks),
    spots: place.spots.map((spot) => ({ ...spot, passedLinks: kept(spot.passedLinks) })),
  };
}

export function linkPicture(
  link: PlaceLink,
  twitchThumbnail: (slug: string) => string | null | undefined,
): string | null {
  const found = attachment(link.url);
  if (found?.kind === "youtube") {
    return youTubeThumbnail(found.id);
  }
  return (found?.kind === "twitch" ? twitchThumbnail(found.id) : link.thumbnail) ?? null;
}

export function autoPictures(
  place: PicturedPlace,
  pictureOf: (link: PlaceLink) => string | null,
): Pick<PicturedPlace, "picture" | "autoPicture" | "spots"> | null {
  const picked = (current: Pictured, links: PlaceLink[]): string | null => {
    const shown = current.picture?.trim() ?? "";
    if (current.autoPicture === null || (shown !== "" && shown !== current.autoPicture)) {
      return null;
    }
    const pictures = links
      .filter((link) => !current.passedLinks?.includes(link.url.trim()))
      .flatMap((link) => pictureOf(link) ?? []);
    const next = pictures.includes(shown) ? shown : (pictures[0] ?? "");
    return next === shown ? null : next;
  };
  const groups = spotGroups(place.links, place.spots);
  const picture = picked(place, [...groups.loose, ...groups.spots.flatMap((group) => group.links)]);
  const spots = groups.spots.map((group) => picked(group.spot, group.links));
  if (picture === null && spots.every((spot) => spot === null)) {
    return null;
  }
  return {
    picture: picture ?? place.picture,
    autoPicture: picture ?? place.autoPicture,
    spots: place.spots.map((spot, index) => {
      const picture = spots[index];
      return picture === null ? spot : { ...spot, picture, autoPicture: picture };
    }),
  };
}

export function newPictures(pictures: PlacePicture[], links: PlaceLink[]): PlacePicture[] {
  const seen = new Set(links.map((link) => link.url.trim()));
  return pictures.filter((picture) => {
    const fresh = !seen.has(picture.url);
    seen.add(picture.url);
    return fresh;
  });
}

export type PlaceClip = { slug: string; title: string; thumbnail: string | null };

export const clipPictures = (clips: PlaceClip[]): PlacePicture[] =>
  clips.flatMap((clip) => (clip.thumbnail ? [{ url: clip.thumbnail, title: clip.title }] : []));

export const clipLink = (clip: PlaceClip): PlaceLink => ({
  url: `https://clips.twitch.tv/${clip.slug}`,
  description: clip.title,
});

export const placeClips = (
  session: string,
  page: string,
  date: string | undefined,
  endDate: string | undefined,
  clips: string[],
) =>
  call<{ linked: PlaceClip[]; dated: PlaceClip[]; failed: boolean }>(
    placesPath(
      page,
      `/clips?${new URLSearchParams([
        ...(date ? [["date", date]] : []),
        ...(date && endDate ? [["endDate", endDate]] : []),
        ...clips.map((clip) => ["clip", clip]),
      ])}`,
    ),
    session,
  );

export const kickThumbnail = (session: string, page: string, link: string) =>
  call<{ thumbnail: string | null }>(
    placesPath(page, `/kick-thumbnail?${new URLSearchParams({ link })}`),
    session,
  );

export const kickClipsWithoutThumbnail = (links: PlaceLink[]): string[] => [
  ...new Set(
    links.filter((link) => !link.thumbnail && isKickClip(link.url)).map((link) => link.url.trim()),
  ),
];

export function withKickThumbnails(
  links: PlaceLink[],
  thumbnails: Map<string, string | null>,
): PlaceLink[] {
  const found = (link: PlaceLink) =>
    link.thumbnail ? undefined : (thumbnails.get(link.url.trim()) ?? undefined);
  return links.some(found)
    ? links.map((link) => ({ ...link, thumbnail: found(link) ?? link.thumbnail }))
    : links;
}

export const setAutoClips = (session: string, page: string, enabled: boolean) =>
  call<{ autoClips: boolean }>(placesPath(page, "/auto-clips"), session, post({ enabled }));

export const youTubeEmbedUrl = (video: string, start: number | null) =>
  `https://www.youtube-nocookie.com/embed/${encodeURIComponent(video)}${start ? `?start=${start}` : ""}`;

export const twitchClipEmbedUrl = (clip: string, parent: string) =>
  `https://clips.twitch.tv/embed?clip=${encodeURIComponent(clip)}&parent=${encodeURIComponent(parent)}&autoplay=false`;

export const twitchVideoEmbedUrl = (video: string, start: string | undefined, parent: string) =>
  `https://player.twitch.tv/?video=${encodeURIComponent(video)}&parent=${encodeURIComponent(parent)}&autoplay=false${start ? `&time=${start}` : ""}`;

export const twitchChannelEmbedUrl = (channel: string, parent: string) =>
  `https://player.twitch.tv/?channel=${encodeURIComponent(channel)}&parent=${encodeURIComponent(parent)}&autoplay=false`;

export const liveStreamEmbedUrl = (stream: LiveStream, parent: string) =>
  stream.platform === "kick"
    ? `https://player.kick.com/${encodeURIComponent(stream.login)}`
    : twitchChannelEmbedUrl(stream.login, parent);

export const lastDay = (date: string | undefined, endDate: string | undefined) =>
  date && endDate && endDate > date ? endDate : undefined;

const dateFormats = new Map<string, Intl.DateTimeFormat>();

function dateFormat(language: string) {
  const format =
    dateFormats.get(language) ??
    new Intl.DateTimeFormat(language, { dateStyle: "medium", timeZone: "UTC" });
  dateFormats.set(language, format);
  return format;
}

export function dateText(date: string, language: string, endDate?: string): string {
  const time = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(time)) {
    return date;
  }
  const end = Date.parse(`${lastDay(date, endDate)}T00:00:00Z`);
  return Number.isNaN(end)
    ? dateFormat(language).format(time)
    : dateFormat(language).formatRange(time, end);
}

export type Found = {
  name: string;
  detail: string;
  latitude: number;
  longitude: number;
  country?: string;
};

const regionTag = (code: string) => {
  const name = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" }).of(code);
  return name ? tagKey(name).slice(0, tagLength) : null;
};

export function countryTag(answer: unknown): string | null {
  const code = (answer as { address?: { country_code?: unknown } } | null)?.address?.country_code;
  if (typeof code !== "string" || !/^[a-z]{2}$/i.test(code)) {
    return null;
  }
  return regionTag(code.toUpperCase());
}

let countryCodes: Map<string, string> | undefined;

function knownCountries() {
  if (!countryCodes) {
    countryCodes = new Map();
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    for (const first of letters) {
      for (const second of letters) {
        const code = first + second;
        const found = regionTag(code);
        if (found && !countryCodes.has(found) && new Intl.Locale(`und-${code}`).region === code) {
          countryCodes.set(found, code);
        }
      }
    }
  }
  return countryCodes;
}

export const countryCode = (tag: string) => knownCountries().get(tag) ?? null;

export const pickedCountries = (tags: string[]) => [
  ...new Set(tags.map(countryCode).filter((code) => code !== null)),
];

export const visitedCountries = (places: { tags: string[] }[]) =>
  pickedCountries(places.flatMap((place) => place.tags));

export type Outline = [number, number][][][];

const outlines = new Map<string, Promise<Outline | null>>();

export function countryOutline(code: string, coarse = false): Promise<Outline | null> {
  const path = coarse ? `countries/coarse/${code}.json` : `countries/${code}.json`;
  let outline = outlines.get(path);
  if (!outline) {
    outline = fetch(asset(path))
      .then((response) => (response.ok ? (response.json() as Promise<Outline>) : null))
      .catch(() => null);
    outlines.set(path, outline);
  }
  return outline;
}

export const outlineIn = (view: View, outline: Outline) =>
  outline.some(([ring]) => {
    const latitudes = ring.map(([latitude]) => latitude);
    const longitudes = ring.map(([, longitude]) => longitude);
    return boxIn(view, {
      south: Math.min(...latitudes),
      west: Math.min(...longitudes),
      north: Math.max(...latitudes),
      east: Math.max(...longitudes),
    });
  });

export type NamedCountry = { tag: string; code: string; name: string };

export function namedCountries(language: string): NamedCountry[] {
  const names = new Intl.DisplayNames([language], { type: "region" });
  return [...knownCountries()]
    .map(([tag, code]) => ({ tag, code, name: names.of(code) ?? tag }))
    .sort((first, second) => first.name.localeCompare(second.name, language));
}

export function countryNamed(text: string, language: string): string | null {
  const key = tagKey(text);
  if (countryCode(key) !== null) {
    return key;
  }
  return namedCountries(language).find((country) => tagKey(country.name) === key)?.tag ?? null;
}

export const countryFlag = (code: string) =>
  String.fromCodePoint(...[...code].map((letter) => 0x1f1a5 + letter.charCodeAt(0)));

export type Country = {
  tag: string;
  code: string;
  count: number;
  updatedAt: number;
  date?: string;
};

export function countriesIn(
  places: { tags: string[]; date?: string; updatedAt?: number }[],
  days: Days = {},
  updated = false,
): Country[] {
  return summed(
    places.flatMap((place) =>
      place.tags.flatMap((tag): Country[] => {
        const code = countryCode(tag);
        return code === null
          ? []
          : [{ tag, code, count: 1, updatedAt: place.updatedAt ?? 0, date: place.date }];
      }),
    ),
    (country) => country.tag,
    days,
    updated,
  );
}

export async function placeCountry(latitude: number, longitude: number): Promise<string | null> {
  const url = new URL(links.placeCountry);
  url.search = new URLSearchParams({
    lat: String(latitude),
    lon: String(longitude),
    format: "jsonv2",
    zoom: "3",
  }).toString();
  const response = await fetch(url, { referrerPolicy: "strict-origin-when-cross-origin" });
  if (!response.ok) {
    throw new Error(`place country: ${response.status}`);
  }
  return countryTag(await response.json());
}

export function foundPlaces(answer: unknown): Found[] {
  if (!Array.isArray(answer)) {
    return [];
  }
  return answer.flatMap((item: Record<string, unknown>) => {
    const latitude = Number(item?.lat);
    const longitude = Number(item?.lon);
    const parts = typeof item?.display_name === "string" ? item.display_name.split(", ") : [];
    const name = (typeof item?.name === "string" && item.name.trim()) || parts[0];
    if (!name || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return [];
    }
    return [
      {
        name: name.slice(0, 100),
        detail: (parts[0] === name ? parts.slice(1) : parts).join(", "),
        latitude: Math.round(latitude * 1e5) / 1e5,
        longitude: Math.round(longitude * 1e5) / 1e5,
        country: countryTag(item) ?? undefined,
      },
    ];
  });
}

export async function searchPlaces(query: string, language: string): Promise<Found[]> {
  const url = new URL(links.placeSearch);
  url.search = new URLSearchParams({
    q: query,
    format: "jsonv2",
    limit: "8",
    addressdetails: "1",
    "accept-language": language,
  }).toString();
  const response = await fetch(url, { referrerPolicy: "strict-origin-when-cross-origin" });
  if (!response.ok) {
    throw new Error(`place search: ${response.status}`);
  }
  return foundPlaces(await response.json());
}
