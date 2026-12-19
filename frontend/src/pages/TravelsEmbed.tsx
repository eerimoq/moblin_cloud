import { createEffect, createMemo, createSignal, onSettled } from "solid-js";
import { asset } from "../asset";
import MapToggles, { fogShown } from "../components/MapToggles";
import PlaceMap from "../components/PlaceMap";
import type { Pin } from "../data/places";
import { followLive, withLive } from "../components/liveStreams";
import { sharedPlaces } from "../components/sharedPlaces";
import { pages } from "../data/links";
import {
  inDays,
  layerShows,
  pickedCountries,
  placeCountries,
  placeMark,
  tileSearch,
  today,
  withoutApart,
  type LiveLayer,
  type LiveStream,
  type Streamers,
  type TileFilters,
} from "../data/places";
import { t } from "../i18n";

const filters = (): TileFilters => ({ tags: [], days: { to: today() }, verified: true });

export default function TravelsEmbed() {
  const [pins, setPins] = createSignal<Pin[]>([]);
  const [live, setLive] = createSignal<{ streams: LiveStream[]; streamers: Streamers }>({
    streams: [],
    streamers: {},
  });
  const [level, setLevel] = createSignal<number | null>(null);
  const shared = sharedPlaces({
    onDraw: (drawn) => {
      setPins(drawn.pins);
      setLevel(drawn.level);
    },
    listed: false,
  });
  const verified = createMemo(() =>
    live().streams.filter((stream) => live().streamers[stream.page]?.verified),
  );
  const [layer, setLayer] = createSignal<LiveLayer>("all");
  const [countries, setCountries] = createSignal<string[] | null>(null);
  const others = createMemo(() => {
    if (!layerShows(layer(), false)) {
      return [];
    }
    if (layerShows(layer(), true)) {
      return pins();
    }
    const drawn = new Set(pins().map((pin) => pin.id));
    const ids = new Set(verified().map((stream) => stream.place));
    return withoutApart(
      pins().filter((pin) => !ids.has(pin.id)),
      verified().filter((stream) => !drawn.has(stream.place)),
    );
  });
  const shown = createMemo(() =>
    withLive(others(), layerShows(layer(), true) ? verified() : [], live().streamers, {
      level: level(),
      grouped: (stream) => inDays(stream, filters().days),
    }),
  );
  const visited = createMemo(() =>
    pickedCountries([
      ...(layerShows(layer(), false) ? (countries() ?? []) : []),
      ...(layerShows(layer(), true) ? verified().flatMap((stream) => stream.tags) : []),
    ]),
  );
  createEffect(
    () => fogShown() && countries() === null,
    (wanted) => {
      if (wanted) {
        placeCountries(tileSearch(filters()))
          .then(setCountries)
          .catch(() => {});
      }
    },
  );

  onSettled(() => {
    document.documentElement.style.scrollbarGutter = "auto";
    return followLive(setLive);
  });

  return (
    <div class="relative h-dvh w-full">
      <PlaceMap
        places={shown()}
        selected={null}
        onSelect={(id) => {
          const page =
            shared.owners.get(id) ?? verified().find((stream) => stream.place === id)?.page;
          if (page) {
            open(
              `${asset(pages.travels)}${placeMark(false, { page, id, spot: null })}`,
              "_blank",
              "noopener",
            );
          }
        }}
        onView={(seen, zoom) => shared.ask(seen, zoom, filters())}
        onAim={(seen, zoom) => shared.prefetch(seen, zoom, filters())}
        fit={false}
        embedded
        visited={fogShown() ? visited() : []}
        label={t("Map")}
        class="size-full"
      />
      <MapToggles live={layer()} onPick={setLayer} />
    </div>
  );
}
