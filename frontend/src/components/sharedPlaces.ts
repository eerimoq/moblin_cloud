import {
  commonTags,
  countText,
  filtersSearch,
  groupBox,
  latestIn,
  latestSearch,
  placeLatest,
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
  onDraw: (shown: { pins: Pin[]; tags: string[] }) => void;
  onList?: (shown: { latest: SharedPlace[]; travelers: Traveler[] }) => void;
  onWait?: (part: "pins" | "list") => void;
  onFail?: () => void;
  listed: boolean;
}) {
  const tiles = new Map<string, { key: string; places: TileEntry[]; tags: TagCount[] }>();
  const lists = new Map<string, { latest: SharedPlace[]; travelers: Traveler[] }>();
  const asked = new Set<string>();
  const owners = new Map<string, string>();
  const streamers: Streamers = {};
  let wanted: {
    view: View;
    filters: TileFilters;
    keys: string[];
    pinsSearch: string;
    list: string | null;
    listSearch: string;
  } | null = null;
  let drawnPins: string | null = null;
  let drawnList: string | null = null;

  const drawPins = () => {
    if (!wanted) {
      return;
    }
    const { keys, pinsSearch } = wanted;
    const found = keys.flatMap((key) => tiles.get(key) ?? []);
    if (found.length < keys.length) {
      return;
    }
    owners.clear();
    drawnPins = pinsSearch;
    options.onDraw({
      tags: commonTags(found.flatMap((tile) => tile.tags)),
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

  const drawList = () => {
    if (!wanted || wanted.list === null) {
      return;
    }
    const { view, filters, list, listSearch } = wanted;
    const shown = lists.get(list);
    if (!shown) {
      return;
    }
    drawnList = listSearch;
    options.onList?.({
      latest: latestIn(view, shown.latest, filters.days, filters.updated),
      travelers: travelersIn(view, shown.travelers, filters.days, filters.updated),
    });
  };

  const isWanted = (key: string) => wanted?.keys.includes(key) || wanted?.list === key;

  const fetched = <T>(
    key: string,
    request: () => Promise<T & { streamers?: Streamers }>,
    keep: (answer: T) => void,
    draw: () => void,
  ) => {
    if (asked.has(key)) {
      return;
    }
    asked.add(key);
    request()
      .then((answer) => {
        Object.assign(streamers, answer.streamers);
        keep(answer);
        if (isWanted(key)) {
          draw();
        }
      })
      .catch(() => {
        if (isWanted(key)) {
          options.onFail?.();
        }
      })
      .finally(() => asked.delete(key));
  };

  const loadTiles = (view: View, zoom: number, filters: TileFilters) => {
    const search = tileSearch(filters);
    const inView = tilesIn(view, zoom);
    const keys = inView.map(({ z, x, y }) => `${z}/${x}/${y}${search}`);
    for (const [index, tile] of inView.entries()) {
      const key = keys[index];
      if (!tiles.has(key)) {
        fetched(
          key,
          () => placeTile(tile, filters),
          (answer) => tiles.set(key, { key, places: answer.places, tags: answer.tags ?? [] }),
          drawPins,
        );
      }
    }
    return keys;
  };

  const ask = (view: View, zoom: number, filters: TileFilters) => {
    const keys = loadTiles(view, zoom, filters);
    const list = options.listed ? latestSearch(view, filters) : null;
    if (list !== null && !lists.has(list)) {
      fetched(
        list,
        () => placeLatest(view, filters),
        (answer) =>
          lists.set(list, { latest: answer.latest ?? [], travelers: answer.travelers ?? [] }),
        drawList,
      );
    }
    const pinsSearch = tileSearch(filters);
    const listSearch = filtersSearch(filters);
    wanted = { view, filters, keys, pinsSearch, list, listSearch };
    if (drawnPins !== null && drawnPins !== pinsSearch && !keys.every((key) => tiles.has(key))) {
      drawnPins = null;
      options.onWait?.("pins");
    }
    if (list !== null && drawnList !== null && drawnList !== listSearch && !lists.has(list)) {
      drawnList = null;
      options.onWait?.("list");
    }
    drawPins();
    drawList();
  };

  const prefetch = (view: View, zoom: number, filters: TileFilters) => {
    loadTiles(view, zoom, filters);
  };

  return { ask, prefetch, owners, streamers };
}
