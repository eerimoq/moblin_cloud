import {
  commonTags,
  countText,
  groupBox,
  latestIn,
  placeTile,
  tileSearch,
  tilesIn,
  travelersIn,
  type Days,
  type SharedPlace,
  type Streamers,
  type TagCount,
  type TileEntry,
  type Traveler,
  type View,
  updatedLately,
} from "../data/places";
import { shownStreamer } from "../data/remoteControl";
import { t } from "../i18n";
import type { Pin } from "./placePins";

export function sharedPlaces(options: {
  onDraw: (shown: {
    pins: Pin[];
    latest: SharedPlace[];
    travelers: Traveler[];
    tags: string[];
  }) => void;
  onWait?: () => void;
  onFail?: () => void;
}) {
  const tiles = new Map<
    string,
    { places: TileEntry[]; latest: SharedPlace[]; travelers: Traveler[]; tags: TagCount[] }
  >();
  const asked = new Set<string>();
  const owners = new Map<string, string>();
  const streamers: Streamers = {};
  let needed: string[] = [];
  let seen: View | null = null;
  let range: Days = {};
  let newest = false;
  let search = "";
  let drawn: string | null = null;

  const draw = () => {
    if (!seen || !needed.every((key) => tiles.has(key))) {
      return;
    }
    owners.clear();
    drawn = search;
    options.onDraw({
      tags: commonTags(needed.flatMap((key) => tiles.get(key)?.tags ?? [])),
      latest: latestIn(
        seen,
        needed.flatMap((key) => tiles.get(key)?.latest ?? []),
        range,
        newest,
      ),
      travelers: travelersIn(
        seen,
        needed.flatMap((key) => tiles.get(key)?.travelers ?? []),
        range,
        newest,
      ),
      pins: needed.flatMap((key) =>
        (tiles.get(key)?.places ?? []).map((entry, index): Pin => {
          if ("count" in entry) {
            return {
              id: `${key}/${index}`,
              latitude: entry.latitude,
              longitude: entry.longitude,
              name: t("{count} places", { count: countText(entry.count) }),
              count: entry.count,
              box: groupBox(entry),
              recent: updatedLately(entry.updatedAt),
            };
          }
          owners.set(entry.id, entry.page);
          const found = streamers[entry.page];
          const streamer = found && shownStreamer(found, null);
          return {
            ...entry,
            detail: streamer?.name,
            avatar: streamer?.avatar ?? undefined,
            owner: streamer?.name,
            verified: streamer?.verified,
            accent: found?.accent ?? undefined,
            recent: updatedLately(entry.updatedAt),
          };
        }),
      ),
    });
  };

  const load = (
    view: View,
    zoom: number,
    tags: string[],
    days: Days,
    verified: boolean,
    updated: boolean,
  ) => {
    const query = tileSearch(tags, days, verified, updated);
    const wanted = tilesIn(view, zoom);
    const keys = wanted.map(({ z, x, y }) => `${z}/${x}/${y}${query}`);
    for (const [index, tile] of wanted.entries()) {
      const key = keys[index];
      if (tiles.has(key) || asked.has(key)) {
        continue;
      }
      asked.add(key);
      placeTile(tile, tags, days, verified, updated)
        .then((answer) => {
          Object.assign(streamers, answer.streamers);
          tiles.set(key, {
            places: answer.places,
            latest: answer.latest ?? [],
            travelers: answer.travelers ?? [],
            tags: answer.tags ?? [],
          });
          if (needed.includes(key)) {
            draw();
          }
        })
        .catch(() => {
          if (needed.includes(key)) {
            options.onFail?.();
          }
        })
        .finally(() => asked.delete(key));
    }
    return keys;
  };

  const ask = (
    view: View,
    zoom: number,
    tags: string[],
    days: Days,
    verified = false,
    updated = false,
  ) => {
    seen = view;
    range = days;
    newest = updated;
    search = tileSearch(tags, days, verified, updated);
    needed = load(view, zoom, tags, days, verified, updated);
    if (drawn !== null && drawn !== search && !needed.every((key) => tiles.has(key))) {
      drawn = null;
      options.onWait?.();
    }
    draw();
  };

  const prefetch = (
    view: View,
    zoom: number,
    tags: string[],
    days: Days,
    verified = false,
    updated = false,
  ) => {
    load(view, zoom, tags, days, verified, updated);
  };

  return { ask, prefetch, owners, streamers };
}
