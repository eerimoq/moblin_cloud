import { call, post } from "./backend";
import { links } from "./links";
import type { Identity } from "./remoteControl";
import { mediaLink, youTubeThumbnail } from "./youtube";

export type PlaceDetails = {
  latitude: number;
  longitude: number;
  name: string;
  date?: string;
  endDate?: string;
  text?: string;
  picture?: string | null;
  links: PlaceLink[];
  tags: string[];
};

export type PlaceLink = { url: string; description?: string };

export type Place = PlaceDetails & { id: string };

const placesPath = (page: string, rest = "") =>
  `/account/pages/${encodeURIComponent(page)}/places${rest}`;

export const streamerPlaces = async (id: string): Promise<Place[]> =>
  (
    await call<{ places: (Omit<Place, "tags"> & { tags?: string[] })[] }>(
      `/pages/${encodeURIComponent(id)}/places`,
    )
  ).places.map((place) => ({ ...place, tags: place.tags ?? [] }));

export type TagCount = { tag: string; count: number };

export const tagKey = (tag: string) =>
  tag.trim().replace(/^#+/, "").split(/\s+/).filter(Boolean).join(" ").toLowerCase();

export const cleanTags = (tags: string[]) => [
  ...new Set(tags.map(tagKey).filter((tag) => tag !== "")),
];

export const placeTagsLimit = 10;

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

export const tagSearch = (tags: string[]) =>
  tags.length > 0 ? `?${tags.map((tag) => `tag=${encodeURIComponent(tag)}`).join("&")}` : "";

export type SharedPlace = {
  id: string;
  page: string;
  latitude: number;
  longitude: number;
  name: string;
  date?: string;
  endDate?: string;
  picture?: string;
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
    };

export const countText = (count: number) => (count < 100 ? String(count) : "100+");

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
  }
>;

export type FoundStreamer = Streamers[string] & { page: string };

export const findStreamers = async (start: string) =>
  (
    await call<{ streamers: FoundStreamer[] }>(
      `/places/streamers?prefix=${encodeURIComponent(start)}`,
    )
  ).streamers;

export const placeTile = ({ z, x, y }: Tile, tags: string[]) =>
  call<{
    places: TileEntry[];
    latest?: SharedPlace[];
    tags?: TagCount[];
    streamers?: Streamers;
  }>(`/places/tiles/${z}/${x}/${y}${tagSearch(tags)}`);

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

export const latestIn = (view: View, places: SharedPlace[]) =>
  placesIn(view, places)
    .sort((first, second) => (second.date ?? "").localeCompare(first.date ?? ""))
    .slice(0, 50);

export function pinTilts(
  places: { id: string; latitude: number; longitude: number; count?: number }[],
): Map<string, number> {
  const spots = new Map<string, string[]>();
  for (const place of places) {
    if (place.count === undefined) {
      const spot = `${place.latitude} ${place.longitude}`;
      spots.set(spot, [...(spots.get(spot) ?? []), place.id]);
    }
  }
  const tilts = new Map<string, number>();
  for (const ids of spots.values()) {
    const step = Math.min(40, 360 / ids.length);
    for (const [index, id] of ids.entries()) {
      tilts.set(id, (index - (ids.length - 1) / 2) * step);
    }
  }
  return tilts;
}

export function tilesIn(view: View, zoom: number): Tile[] {
  const z = Math.max(0, Math.min(18, Math.floor(zoom) - 1));
  const size = 2 ** z;
  const column = (longitude: number) =>
    Math.max(0, Math.min(size - 1, Math.floor(((longitude + 180) / 360) * size)));
  const row = (latitude: number) => {
    const angle = (Math.max(-85.0511, Math.min(85.0511, latitude)) * Math.PI) / 180;
    const y = (1 - Math.log(Math.tan(angle) + 1 / Math.cos(angle)) / Math.PI) / 2;
    return Math.max(0, Math.min(size - 1, Math.floor(y * size)));
  };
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

export const updatePlace = (session: string, page: string, id: string, place: PlaceDetails) =>
  call<Place>(placesPath(page, `/${encodeURIComponent(id)}`), session, post(place));

export const removePlace = (session: string, page: string, id: string) =>
  call<void>(placesPath(page, `/${encodeURIComponent(id)}/remove`), session, post());

export type Attachment =
  | { kind: "youtube" | "twitch"; id: string; link: string }
  | { kind: "twitchVideo"; id: string; start?: string; link: string }
  | { kind: "image"; link: string }
  | { kind: "link"; link: string; host: string };

const imageExtensions = "jpe?g|png|webp|gif|avif";

const imagePath = new RegExp(`\\.(${imageExtensions})$`, "i");

export const imagePattern = `https://[^?#]+\\.(${imageExtensions.replace(
  /[a-z]/g,
  (letter) => `[${letter}${letter.toUpperCase()}]`,
)})([?#].*)?`;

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
  if (imagePath.test(url.pathname)) {
    return { kind: "image", link: url.href };
  }
  return { kind: "link", link: url.href, host: url.hostname.replace(/^www\./, "") };
}

export function placePicture(place: PlaceDetails): string | null {
  if (place.picture !== undefined) {
    const found = attachment(place.picture ?? "");
    return found?.kind === "image" ? found.link : null;
  }
  for (const { url } of place.links) {
    const found = attachment(url);
    if (found?.kind === "image") {
      return found.link;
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

export function cardPicture(place: PlaceDetails): string | null {
  const picture = placePicture(place);
  return place.links.some(({ url }) => attachment(url)?.link === picture) ? null : picture;
}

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
  for (const { url, description } of links) {
    const found = attachment(url);
    if (found?.kind === "youtube") {
      pictures.push({ url: youTubeThumbnail(found.id), title: description?.trim() ?? "" });
    }
  }
  return pictures;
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

export const youTubeEmbedUrl = (video: string, start: number | null) =>
  `https://www.youtube-nocookie.com/embed/${encodeURIComponent(video)}${start ? `?start=${start}` : ""}`;

export const twitchClipEmbedUrl = (clip: string, parent: string) =>
  `https://clips.twitch.tv/embed?clip=${encodeURIComponent(clip)}&parent=${encodeURIComponent(parent)}&autoplay=false`;

export const twitchVideoEmbedUrl = (video: string, start: string | undefined, parent: string) =>
  `https://player.twitch.tv/?video=${encodeURIComponent(video)}&parent=${encodeURIComponent(parent)}&autoplay=false${start ? `&time=${start}` : ""}`;

export const lastDay = (date: string | undefined, endDate: string | undefined) =>
  date && endDate && endDate > date ? endDate : undefined;

export function dateText(date: string, language: string, endDate?: string): string {
  const time = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(time)) {
    return date;
  }
  const end = Date.parse(`${lastDay(date, endDate)}T00:00:00Z`);
  return Number.isNaN(end)
    ? new Intl.DateTimeFormat(language, { dateStyle: "long", timeZone: "UTC" }).format(time)
    : new Intl.DateTimeFormat(language, { dateStyle: "medium", timeZone: "UTC" }).formatRange(
        time,
        end,
      );
}

export type Found = {
  name: string;
  detail: string;
  latitude: number;
  longitude: number;
  country?: string;
};

export function countryTag(answer: unknown): string | null {
  const code = (answer as { address?: { country_code?: unknown } } | null)?.address?.country_code;
  if (typeof code !== "string" || !/^[a-z]{2}$/i.test(code)) {
    return null;
  }
  const name = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" }).of(
    code.toUpperCase(),
  );
  return name ? tagKey(name).slice(0, tagLength) : null;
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
