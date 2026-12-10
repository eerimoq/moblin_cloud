import {
  commonTags,
  countText,
  groupBox,
  latestIn,
  placeTile,
  tileSearch,
  tilesIn,
  type Days,
  type SharedPlace,
  type Streamers,
  type TagCount,
  type TileEntry,
  type View,
} from "../data/places";
import { shownStreamer } from "../data/remoteControl";
import { t } from "../i18n";
import type { Pin } from "./placePins";

export function sharedPlaces(options: {
  onDraw: (shown: { pins: Pin[]; latest: SharedPlace[]; tags: string[] }) => void;
  onFail?: () => void;
}) {
  const tiles = new Map<string, { places: TileEntry[]; latest: SharedPlace[]; tags: TagCount[] }>();
  const asked = new Set<string>();
  const owners = new Map<string, string>();
  const streamers: Streamers = {};
  let needed: string[] = [];
  let seen: View | null = null;
  let range: Days = {};

  const draw = () => {
    if (!seen || !needed.every((key) => tiles.has(key))) {
      return;
    }
    owners.clear();
    options.onDraw({
      tags: commonTags(needed.flatMap((key) => tiles.get(key)?.tags ?? [])),
      latest: latestIn(
        seen,
        needed.flatMap((key) => tiles.get(key)?.latest ?? []),
        range,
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
            };
          }
          owners.set(entry.id, entry.page);
          const found = streamers[entry.page];
          const streamer = found && shownStreamer(found, null);
          return {
            ...entry,
            detail: streamer?.name,
            avatar: streamer?.avatar ?? undefined,
            verified: streamer?.verified,
            accent: found?.accent ?? undefined,
          };
        }),
      ),
    });
  };

  const ask = (view: View, zoom: number, tags: string[], days: Days, verified = false) => {
    seen = view;
    range = days;
    const wanted = tilesIn(view, zoom);
    needed = wanted.map(({ z, x, y }) => `${z}/${x}/${y}${tileSearch(tags, days, verified)}`);
    for (const [index, tile] of wanted.entries()) {
      const key = needed[index];
      if (tiles.has(key) || asked.has(key)) {
        continue;
      }
      asked.add(key);
      placeTile(tile, tags, days, verified)
        .then((answer) => {
          Object.assign(streamers, answer.streamers);
          tiles.set(key, {
            places: answer.places,
            latest: answer.latest ?? [],
            tags: answer.tags ?? [],
          });
          draw();
        })
        .catch(() => {
          if (needed.includes(key)) {
            options.onFail?.();
          }
        })
        .finally(() => asked.delete(key));
    }
    draw();
  };

  return { ask, owners, streamers };
}
