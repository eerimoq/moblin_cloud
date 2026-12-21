import {
  commonTags,
  countriesInView,
  filtersSearch,
  groupBox,
  groupName,
  latestIn,
  latestSearch,
  placeLatest,
  placeTile,
  tileSearch,
  tilesIn,
  travelersIn,
  type ListedCountry,
  type Pin,
  type SharedCountry,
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

export function sharedPlaces(options: {
  onDraw: (shown: {
    pins: Pin[];
    level: number;
    tags: string[];
    latest: SharedPlace[];
    travelers: Traveler[];
    countries: ListedCountry[];
  }) => void;
  onWait?: (part: "pins" | "list") => void;
  onFail?: () => void;
  listed: boolean;
}) {
  const tiles = new Map<
    string,
    { key: string; z: number; places: TileEntry[]; tags: TagCount[] }
  >();
  const lists = new Map<
    string,
    { latest: SharedPlace[]; travelers: Traveler[]; countries: SharedCountry[] }
  >();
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

  const draw = () => {
    if (!wanted) {
      return;
    }
    const { view, filters, keys, pinsSearch, list, listSearch } = wanted;
    const found = keys.flatMap((key) => tiles.get(key) ?? []);
    const shown = list === null ? { latest: [], travelers: [], countries: [] } : lists.get(list);
    if (found.length < keys.length || !shown) {
      return;
    }
    owners.clear();
    drawnPins = pinsSearch;
    drawnList = listSearch;
    options.onDraw({
      level: found[0].z + 3,
      tags: commonTags(found.flatMap((tile) => tile.tags)),
      latest: latestIn(view, shown.latest, filters.days, filters.updated),
      travelers: travelersIn(view, shown.travelers, filters.days, filters.updated),
      countries: countriesInView(view, shown.countries, filters.days, filters.updated),
      pins: found.flatMap(({ key, z, places }) =>
        places.map((entry, index): Pin => {
          if ("count" in entry) {
            const faces = (entry.pages ?? []).flatMap(({ page }) => {
              const owner = streamers[page];
              const streamer = owner && shownStreamer(owner, null);
              return streamer
                ? [
                    {
                      name: streamer.name,
                      avatar: streamer.avatar ?? undefined,
                    },
                  ]
                : [];
            });
            return {
              id: `${key}/${index}`,
              latitude: entry.latitude,
              longitude: entry.longitude,
              name: groupName(entry.count),
              count: entry.count,
              level: z + 3,
              box: groupBox(entry),
              recent: updatedLately(entry.updatedAt),
              ...(faces.length > 0 && { faces }),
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

  const isWanted = (key: string) => wanted?.keys.includes(key) || wanted?.list === key;

  const fetched = <T>(
    key: string,
    request: () => Promise<T & { streamers?: Streamers }>,
    keep: (answer: T) => void,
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
          (answer) =>
            tiles.set(key, { key, z: tile.z, places: answer.places, tags: answer.tags ?? [] }),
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
          lists.set(list, {
            latest: answer.latest ?? [],
            travelers: answer.travelers ?? [],
            countries: answer.countries ?? [],
          }),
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
    draw();
  };

  const prefetch = (view: View, zoom: number, filters: TileFilters) => {
    loadTiles(view, zoom, filters);
  };

  return { ask, prefetch, owners, streamers };
}
