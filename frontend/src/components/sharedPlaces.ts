import {
  commonTags,
  countText,
  groupBox,
  latestIn,
  placeTile,
  tileSearch,
  tilesIn,
  travelersIn,
  type SharedPlace,
  type Streamers,
  type TagCount,
  type TileEntry,
  type TileFilters,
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
    {
      key: string;
      places: TileEntry[];
      latest: SharedPlace[];
      travelers: Traveler[];
      tags: TagCount[];
    }
  >();
  const asked = new Set<string>();
  const owners = new Map<string, string>();
  const streamers: Streamers = {};
  let wanted: { view: View; filters: TileFilters; search: string; keys: string[] } | null = null;
  let drawn: string | null = null;

  const draw = () => {
    if (!wanted) {
      return;
    }
    const { view, filters, search, keys } = wanted;
    const found = keys.flatMap((key) => tiles.get(key) ?? []);
    if (found.length < keys.length) {
      return;
    }
    owners.clear();
    drawn = search;
    options.onDraw({
      tags: commonTags(found.flatMap((tile) => tile.tags)),
      latest: latestIn(
        view,
        found.flatMap((tile) => tile.latest),
        filters.days,
        filters.updated,
      ),
      travelers: travelersIn(
        view,
        found.flatMap((tile) => tile.travelers),
        filters.days,
        filters.updated,
      ),
      pins: found.flatMap(({ key, places }) =>
        places.map((entry, index): Pin => {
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
          const owner = streamers[entry.page];
          const streamer = owner && shownStreamer(owner, null);
          return {
            ...entry,
            detail: streamer?.name,
            avatar: streamer?.avatar ?? undefined,
            owner: streamer?.name,
            verified: streamer?.verified,
            accent: owner?.accent ?? undefined,
            recent: updatedLately(entry.updatedAt),
          };
        }),
      ),
    });
  };

  const load = (view: View, zoom: number, filters: TileFilters) => {
    const search = tileSearch(filters);
    const inView = tilesIn(view, zoom);
    const keys = inView.map(({ z, x, y }) => `${z}/${x}/${y}${search}`);
    for (const [index, tile] of inView.entries()) {
      const key = keys[index];
      if (tiles.has(key) || asked.has(key)) {
        continue;
      }
      asked.add(key);
      placeTile(tile, filters)
        .then((answer) => {
          Object.assign(streamers, answer.streamers);
          tiles.set(key, {
            key,
            places: answer.places,
            latest: answer.latest ?? [],
            travelers: answer.travelers ?? [],
            tags: answer.tags ?? [],
          });
          if (wanted?.keys.includes(key)) {
            draw();
          }
        })
        .catch(() => {
          if (wanted?.keys.includes(key)) {
            options.onFail?.();
          }
        })
        .finally(() => asked.delete(key));
    }
    return { search, keys };
  };

  const ask = (view: View, zoom: number, filters: TileFilters) => {
    const { search, keys } = load(view, zoom, filters);
    wanted = { view, filters, search, keys };
    if (drawn !== null && drawn !== search && !keys.every((key) => tiles.has(key))) {
      drawn = null;
      options.onWait?.();
    }
    draw();
  };

  const prefetch = (view: View, zoom: number, filters: TileFilters) => {
    load(view, zoom, filters);
  };

  return { ask, prefetch, owners, streamers };
}
