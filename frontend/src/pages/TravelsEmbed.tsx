import { createSignal, onSettled } from "solid-js";
import { asset } from "../asset";
import PlaceMap from "../components/PlaceMap";
import type { Pin } from "../components/placePins";
import { sharedPlaces } from "../components/sharedPlaces";
import { pages } from "../data/links";
import { today } from "../data/places";
import { t } from "../i18n";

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
            `${asset(pages.travels)}#${encodeURIComponent(page)}/${encodeURIComponent(id)}`,
            "_blank",
            "noopener",
          );
        }
      }}
      onView={(seen, zoom) => shared.ask(seen, zoom, [], { to: today() }, true)}
      onAim={(seen, zoom) => shared.prefetch(seen, zoom, [], { to: today() }, true)}
      fit={false}
      embedded
      label={t("Map")}
      class="h-dvh w-full"
    />
  );
}
