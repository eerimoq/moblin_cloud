import { createMemo, createSignal, onSettled } from "solid-js";
import { asset } from "../asset";
import PlaceMap from "../components/PlaceMap";
import type { Pin } from "../data/places";
import { followLive, withLive } from "../components/liveStreams";
import { sharedPlaces } from "../components/sharedPlaces";
import { pages } from "../data/links";
import {
  inDays,
  placeMark,
  today,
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
  const shown = createMemo(() =>
    withLive(pins(), verified(), live().streamers, {
      level: level(),
      grouped: (stream) => inDays(stream, filters().days),
    }),
  );

  onSettled(() => {
    document.documentElement.style.scrollbarGutter = "auto";
    return followLive(setLive);
  });

  return (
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
      label={t("Map")}
      class="h-dvh w-full"
    />
  );
}
