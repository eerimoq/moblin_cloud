import { call, post } from "./backend";
import { links } from "./links";
import type { Identity } from "./remoteControl";
import { mediaLink } from "./youtube";

export type PlaceDetails = {
  latitude: number;
  longitude: number;
  name: string;
  date?: string;
  text?: string;
  links: PlaceLink[];
};

export type PlaceLink = { url: string; description?: string };

export type Place = PlaceDetails & { id: string };

const placesPath = (page: string, rest = "") =>
  `/account/pages/${encodeURIComponent(page)}/places${rest}`;

export const streamerPlaces = async (id: string) =>
  (await call<{ places: Place[] }>(`/pages/${encodeURIComponent(id)}/places`)).places;

export type SharedPlace = {
  id: string;
  page: string;
  latitude: number;
  longitude: number;
  name: string;
  date?: string;
  picture?: string;
};

export type TileEntry = SharedPlace | { latitude: number; longitude: number; count: number };

export type Tile = { z: number; x: number; y: number };

export type View = { west: number; south: number; east: number; north: number };

export type Streamers = Record<
  string,
  { twitch: Identity | null; kick: Identity | null; accent?: string | null }
>;

export const placeTile = ({ z, x, y }: Tile) =>
  call<{ places: TileEntry[]; latest?: SharedPlace[]; streamers?: Streamers }>(
    `/places/tiles/${z}/${x}/${y}`,
  );

export const placesIn = <T extends { latitude: number; longitude: number }>(
  view: View,
  places: T[],
) =>
  places.filter(
    (place) =>
      place.longitude >= view.west &&
      place.longitude <= view.east &&
      place.latitude >= view.south &&
      place.latitude <= view.north,
  );

export const latestIn = (view: View, places: SharedPlace[]) =>
  placesIn(view, places)
    .sort((first, second) => (second.date ?? "").localeCompare(first.date ?? ""))
    .slice(0, 50);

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
  for (let x = column(view.west); x <= column(view.east); x++) {
    for (let y = row(view.north); y <= row(view.south); y++) {
      tiles.push({ z, x, y });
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

export function placePicture(place: PlaceDetails): string | null {
  for (const { url } of place.links) {
    const found = attachment(url);
    if (found?.kind === "image") {
      return found.link;
    }
  }
  return null;
}

export const youTubeEmbedUrl = (video: string, start: number | null) =>
  `https://www.youtube-nocookie.com/embed/${encodeURIComponent(video)}${start ? `?start=${start}` : ""}`;

export const twitchClipEmbedUrl = (clip: string, parent: string) =>
  `https://clips.twitch.tv/embed?clip=${encodeURIComponent(clip)}&parent=${encodeURIComponent(parent)}&autoplay=false`;

export const twitchVideoEmbedUrl = (video: string, start: string | undefined, parent: string) =>
  `https://player.twitch.tv/?video=${encodeURIComponent(video)}&parent=${encodeURIComponent(parent)}&autoplay=false${start ? `&time=${start}` : ""}`;

export function dateText(date: string, language: string): string {
  const time = Date.parse(`${date}T00:00:00Z`);
  return Number.isNaN(time)
    ? date
    : new Intl.DateTimeFormat(language, { dateStyle: "long", timeZone: "UTC" }).format(time);
}

export type Found = { name: string; detail: string; latitude: number; longitude: number };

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
    "accept-language": language,
  }).toString();
  const response = await fetch(url, { referrerPolicy: "strict-origin-when-cross-origin" });
  if (!response.ok) {
    throw new Error(`place search: ${response.status}`);
  }
  return foundPlaces(await response.json());
}
