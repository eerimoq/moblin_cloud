import { createSignal, onSettled } from "solid-js";
import { asset } from "../asset";
import PlaceMap from "../components/PlaceMap";
import type { Pin } from "../components/placePins";
import { sharedPlaces } from "../components/sharedPlaces";
import { pages } from "../data/links";
import { placeMark, today, type TileFilters } from "../data/places";
import { t } from "../i18n";

const filters = (): TileFilters => ({ tags: [], days: { to: today() }, verified: true });

export default function TravelsEmbed() {
  const [pins, setPins] = createSignal<Pin[]>([]);
  const shared = sharedPlaces({ onDraw: ({ pins }) => setPins(pins) });

  onSettled(() => {
    document.documentElement.style.scrollbarGutter = "auto";
  });

  return (
    <PlaceMap
      places={pins()}
      selected={null}
      onSelect={(id) => {
        const page = shared.owners.get(id);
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
