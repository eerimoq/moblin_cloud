import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { createEffect, onCleanup, onSettled } from "solid-js";
import { mapTiles } from "../../data/links";
import {
  privacyRegionBounds,
  privacyRegionOf,
  type SettingsPrivacyRegion,
} from "../../data/moblinLocationSettings";
import { t } from "../../i18n";

type Area = Omit<SettingsPrivacyRegion, "id">;

const areaKey = (area: Area) =>
  [area.latitude, area.longitude, area.latitudeDelta, area.longitudeDelta].join(" ");

export default function PrivacyRegionMap(props: {
  region: SettingsPrivacyRegion;
  disabled: boolean;
  onChange: (area: Area) => void;
}) {
  let container!: HTMLDivElement;
  let map: L.Map | undefined;
  let shown = "";
  let resized = false;

  const fit = (region: SettingsPrivacyRegion) => {
    const bounds = privacyRegionBounds(region);
    shown = areaKey(region);
    map?.fitBounds(
      [
        [bounds.south, bounds.west],
        [bounds.north, bounds.east],
      ],
      { animate: false },
    );
  };

  onSettled(() => {
    const tiles = mapTiles();
    const created = L.map(container, {
      zoomSnap: 0,
      scrollWheelZoom: false,
      dragging: !props.disabled,
      doubleClickZoom: !props.disabled,
      touchZoom: !props.disabled,
      boxZoom: !props.disabled,
      keyboard: !props.disabled,
      zoomControl: false,
    });
    if (!props.disabled) {
      L.control
        .zoom({ position: "bottomright", zoomInTitle: t("Zoom in"), zoomOutTitle: t("Zoom out") })
        .addTo(created);
    }
    const credit = document.createElement("span");
    credit.textContent = tiles.attribution;
    created.attributionControl.setPrefix(false);
    L.tileLayer(tiles.url, {
      maxZoom: 19,
      attribution: tiles.attribution
        ? credit.innerHTML
        : '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    }).addTo(created);
    map = created;
    fit(props.region);
    created.on("resize", () => {
      resized = true;
    });
    created.on("moveend", () => {
      if (resized || props.disabled) {
        resized = false;
        return;
      }
      const bounds = created.getBounds();
      const area = privacyRegionOf({
        south: bounds.getSouth(),
        west: bounds.getWest(),
        north: bounds.getNorth(),
        east: bounds.getEast(),
      });
      if (areaKey(area) !== shown) {
        shown = areaKey(area);
        props.onChange(area);
      }
    });
  });

  createEffect(
    () => areaKey(props.region),
    (key) => {
      if (map && key !== shown) {
        fit(props.region);
      }
    },
  );

  onCleanup(() => map?.remove());

  return (
    <div
      ref={(element) => (container = element)}
      class="place-map aspect-[4/3] w-full"
      role="application"
      aria-label={t("Privacy region")}
    />
  );
}
