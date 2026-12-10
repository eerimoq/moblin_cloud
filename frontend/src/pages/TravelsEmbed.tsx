import { createSignal, onSettled } from "solid-js";
import { asset } from "../asset";
import PlaceMap from "../components/PlaceMap";
import type { Pin } from "../components/placePins";
import { pages } from "../data/links";
import {
  groupBox,
  placeTile,
  tilesIn,
  type Streamers,
  type TileEntry,
  type View,
} from "../data/places";
import { shownStreamer } from "../data/remoteControl";
import { t } from "../i18n";

export default function TravelsEmbed() {
  const [pins, setPins] = createSignal<Pin[]>([]);
  const tiles = new Map<string, TileEntry[]>();
  const asked = new Set<string>();
  const owners = new Map<string, string>();
  const streamers: Streamers = {};
  let needed: string[] = [];

  const draw = () => {
    if (!needed.every((key) => tiles.has(key))) {
      return;
    }
    owners.clear();
    setPins(
      needed.flatMap((key) =>
        (tiles.get(key) ?? []).map((entry, index): Pin => {
          if ("count" in entry) {
            return {
              id: `${key}/${index}`,
              latitude: entry.latitude,
              longitude: entry.longitude,
              name: t("{count} places", { count: entry.count < 100 ? entry.count : "100+" }),
              count: entry.count,
              box: groupBox(entry),
            };
          }
          owners.set(entry.id, entry.page);
          const found = streamers[entry.page];
          return {
            id: entry.id,
            latitude: entry.latitude,
            longitude: entry.longitude,
            name: entry.name,
            detail: found && shownStreamer(found, null)?.name,
            accent: found?.accent ?? undefined,
            picture: entry.picture,
          };
        }),
      ),
    );
  };

  const view = (seen: View, zoom: number) => {
    const wanted = tilesIn(seen, zoom);
    needed = wanted.map(({ z, x, y }) => `${z}/${x}/${y}`);
    for (const [index, tile] of wanted.entries()) {
      const key = needed[index];
      if (tiles.has(key) || asked.has(key)) {
        continue;
      }
      asked.add(key);
      placeTile(tile, [])
        .then((answer) => {
          Object.assign(streamers, answer.streamers);
          tiles.set(key, answer.places);
          draw();
        })
        .catch(() => {})
        .finally(() => asked.delete(key));
    }
    draw();
  };

  onSettled(() => {
    document.documentElement.style.scrollbarGutter = "auto";
  });

  return (
    <PlaceMap
      places={pins()}
      selected={null}
      onSelect={(id) => {
        const page = owners.get(id);
        if (page) {
          open(
            `${asset(pages.travels)}#${encodeURIComponent(page)}/${encodeURIComponent(id)}`,
            "_blank",
            "noopener",
          );
        }
      }}
      onView={view}
      fit={false}
      embedded
      label={t("Map")}
      class="h-dvh w-full"
    />
  );
}
