import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { JSX } from "@solidjs/web";
import { createEffect, onSettled } from "solid-js";
import { mapTiles } from "../data/links";
import { t } from "../i18n";
import {
  countryOutline,
  dotSpacings,
  outlineIn,
  pinTilts,
  type MapView,
  type Outline,
  type Pin,
  type Spot,
  type View,
} from "../data/places";
import { clusterMarker, liveGroupMarker, placeMarker } from "./placePins";
import { activeOnClick, smoothZoom } from "./placeZoom";

export type MapControls = {
  zoomOutFully: () => void;
  fit: () => void;
  show: (places: Spot[]) => void;
  zoomInTo: (places: Spot[]) => void;
  panTo: (places: Spot[]) => void;
  moveTo: (view: MapView) => void;
};

export default function PlaceMap(props: {
  places: Pin[];
  selected: string | null;
  onSelect: (id: string) => void;
  onPick?: (latitude: number, longitude: number) => void;
  onMove?: (id: string, latitude: number, longitude: number) => void;
  onView?: (view: View, zoom: number, zoomedOut: boolean, centre: Spot) => void;
  onAim?: (view: View, zoom: number) => void;
  view?: MapView;
  onControls?: (controls: MapControls) => void;
  showable?: { places: Spot[]; title: string; close?: boolean };
  fit?: boolean;
  refit?: boolean;
  fitZoom?: number;
  follow?: boolean;
  movable?: boolean;
  embedded?: boolean;
  countries?: string[];
  visited?: string[];
  label: string;
  class?: string;
  children?: JSX.Element;
}) {
  let container!: HTMLDivElement;
  let area!: HTMLDivElement;
  let map: L.Map | undefined;
  let pins: L.LayerGroup | undefined;
  let border: L.LayerGroup | undefined;
  let outline: Outline | null = null;
  let visited: string[] = [];
  let fog: Outline | null = null;
  let fogDrawn = "";
  let fogAsked = 0;
  let outlineWorld: number | null = null;
  const outlineRenderer = L.svg({ padding: 0.5 });
  let placed = false;
  let fitted = "";
  let showButton: HTMLAnchorElement | undefined;
  const embedded = props.embedded === true;
  const spots = new Map<string, string>();
  const markers = new Map<string, { marker: L.Marker; drawn: string }>();
  const read = () => ({
    places: props.places,
    selected: props.selected,
    movable: props.movable === true,
    onView: props.onView,
    view: props.view,
    onControls: props.onControls,
    showable: props.showable,
    fit: props.fit !== false,
    refit: props.refit === true,
    follow: props.follow !== false,
  });
  let latest!: ReturnType<typeof read>;

  const at = (point: L.LatLng): [number, number] => [
    Math.round(Math.max(-90, Math.min(90, point.lat)) * 1e5) / 1e5,
    Math.round(L.Util.wrapNum(point.lng, [-180, 180], true) * 1e5) / 1e5,
  ];

  const near = (longitude: number) =>
    longitude + Math.round(((map?.getCenter().lng ?? 0) - longitude) / 360) * 360;

  const wrapPins = () => {
    for (const { marker } of markers.values()) {
      const spot = marker.getLatLng();
      const longitude = near(spot.lng);
      if (longitude !== spot.lng) {
        marker.setLatLng([spot.lat, longitude]);
      }
    }
  };

  const show = (places: Spot[], maxZoom: number, animate: boolean) => {
    if (places.length > 0) {
      map?.fitBounds(
        L.latLngBounds(places.map((place) => [place.latitude, near(place.longitude)])).pad(0.3),
        { maxZoom, animate },
      );
    }
  };

  const fitShown = () => {
    const places = latest.showable?.places ?? [];
    show(places, latest.showable?.close && places.length > 1 ? 17 : 12, true);
  };

  const offer = () => {
    if (showButton) {
      showButton.style.display = latest.showable?.places.length ? "" : "none";
      showButton.title = latest.showable?.title ?? "";
      showButton.ariaLabel = showButton.title;
    }
  };

  const drawOutline = (again: boolean) => {
    if (!map || !border) {
      return;
    }
    const world = Math.round(map.getCenter().lng / 360);
    if (!again && world === outlineWorld) {
      return;
    }
    outlineWorld = world;
    border.clearLayers();
    const copies = [world - 1, world, world + 1];
    const shifted = (polygons: Outline, copy: number) =>
      polygons.map((polygon) =>
        polygon.map((ring) =>
          ring.map(([latitude, longitude]): L.LatLngTuple => [latitude, longitude + copy * 360]),
        ),
      );
    if (fog) {
      const west = world * 360 - 540;
      const east = world * 360 + 540;
      border.addLayer(
        L.polygon(
          [
            [
              [-90, west],
              [90, west],
              [90, east],
              [-90, east],
            ],
            ...copies.flatMap((copy) => shifted(fog ?? [], copy).flat()),
          ],
          {
            className: "place-fog",
            interactive: false,
            renderer: outlineRenderer,
            smoothFactor: 0,
          },
        ),
      );
    }
    if (outline) {
      for (const copy of copies) {
        border.addLayer(
          L.polygon(shifted(outline, copy), {
            className: "place-country",
            interactive: false,
            renderer: outlineRenderer,
            smoothFactor: 0,
          }),
        );
      }
    }
  };

  const refog = () => {
    const codes = visited;
    const asked = ++fogAsked;
    if (codes.length === 0) {
      fog = null;
      fogDrawn = "";
      drawOutline(true);
      return;
    }
    void Promise.all(codes.map((code) => countryOutline(code, true))).then((coarse) => {
      if (asked !== fogAsked) {
        return;
      }
      const view = map && map.getZoom() >= 5 ? seenIn(map.getBounds().pad(0.5)) : null;
      const detailed = coarse.map(
        (found) => view !== null && found !== null && outlineIn(view, found),
      );
      const drawn = codes.map((code, index) => (detailed[index] ? `${code}+` : code)).join(" ");
      if (drawn === fogDrawn) {
        return;
      }
      void Promise.all(
        codes.map((code, index) =>
          detailed[index] ? countryOutline(code) : Promise.resolve(coarse[index]),
        ),
      ).then((found) => {
        if (asked === fogAsked) {
          fog = found.flatMap((polygons) => polygons ?? []);
          fogDrawn = drawn;
          drawOutline(true);
        }
      });
    });
  };

  let dotted = false;
  const isZoomedOut = (zoom: number) => zoom < 7;
  const draw = () => {
    const { places, selected, movable, fit, refit, follow } = latest;
    if (!map || !pins) {
      return;
    }
    const kept = new Set<string>();
    dotted = isZoomedOut(map.getZoom());
    const isDot = (place: Pin) =>
      dotted &&
      place.small === true &&
      place.id !== selected &&
      place.live !== true &&
      place.latest !== true;
    const tilts = pinTilts(places.filter((place) => !isDot(place)));
    const spacings = dotSpacings(places.filter(isDot));
    for (const place of places) {
      const picked = place.id === selected;
      const { tilt, spread } = tilts.get(place.id) ?? { tilt: 0, spread: 0 };
      const dragged = movable && !place.fixed && (picked || place.spot === true);
      const dot = spacings.get(place.id);
      const drawn = JSON.stringify([place, picked, dragged, tilt, spread, dot]);
      const known = markers.get(place.id);
      kept.add(place.id);
      if (known?.drawn === drawn) {
        continue;
      }
      if (known) {
        pins.removeLayer(known.marker);
      }
      let marker: L.Marker;
      const aim = (bounds: L.LatLngBounds, zoom: number) => props.onAim?.(seenIn(bounds), zoom);
      if (place.members) {
        marker = liveGroupMarker(map, place, aim);
      } else if (place.count !== undefined) {
        marker = clusterMarker(map, place, place.count, aim);
      } else {
        marker = placeMarker(map, place, picked, dragged, tilt, spread, dot);
        marker.on("click", () => props.onSelect(place.id));
        marker.on("dragend", () => props.onMove?.(place.id, ...at(marker.getLatLng())));
      }
      marker.setLatLng([place.latitude, near(place.longitude)]);
      pins.addLayer(marker);
      markers.set(place.id, { marker, drawn });
    }
    for (const [id, { marker }] of markers) {
      if (!kept.has(id)) {
        pins.removeLayer(marker);
        markers.delete(id);
      }
    }
    const target = places.find((place) => place.id === selected);
    const shown = places.map((place) => place.id).join(" ");
    const spot = (place: Pin) => `${place.latitude} ${place.longitude}`;
    const moved = target && spots.get(target.id) !== spot(target);
    const settled = placed;
    for (const place of places) {
      spots.set(place.id, spot(place));
    }
    if (target && follow && moved) {
      placed = true;
      const point = L.latLng(target.latitude, near(target.longitude));
      if (!settled && map.getZoom() < 5) {
        map.setView(point, 6);
      } else if (map.getZoom() < 5) {
        map.flyTo(point, 5);
      } else if (!map.getBounds().pad(-0.2).contains(point)) {
        map.panTo(point);
      }
    } else if (places.length > 0 && ((!placed && fit) || (refit && fitted !== shown))) {
      placed = true;
      fitted = shown;
      show(places, props.fitZoom ?? 6, settled);
    }
  };

  const seenIn = (bounds: L.LatLngBounds): View => {
    const whole = bounds.getEast() - bounds.getWest() >= 360;
    return {
      west: whole ? -180 : L.Util.wrapNum(bounds.getWest(), [-180, 180], true),
      south: bounds.getSouth(),
      east: whole ? 180 : L.Util.wrapNum(bounds.getEast(), [-180, 180], true),
      north: bounds.getNorth(),
    };
  };

  createEffect(read, (current) => {
    latest = current;
    offer();
    draw();
  });

  const countries = () => (props.countries ?? []).join(" ");

  createEffect(countries, (shown) => {
    outline = null;
    drawOutline(true);
    if (shown) {
      void Promise.all(shown.split(" ").map((code) => countryOutline(code))).then((found) => {
        if (countries() === shown) {
          outline = found.flatMap((polygons) => polygons ?? []);
          drawOutline(true);
        }
      });
    }
  });

  createEffect(
    () => (props.visited ?? []).join(" "),
    (shown) => {
      visited = shown ? shown.split(" ") : [];
      refog();
    },
  );

  onSettled(() => {
    const tiles = mapTiles();
    const start = latest.view;
    placed = start !== undefined;
    const created = L.map(container, {
      center: start ? [start.latitude, start.longitude] : [25, 10],
      zoom: start?.zoom ?? 2,
      maxZoom: 19,
      zoomSnap: 0,
      dragging: !embedded,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      maxBounds: [
        [-85, -Infinity],
        [85, Infinity],
      ],
      maxBoundsViscosity: 1,
      zoomControl: false,
    });
    const zoomBar = L.control.zoom({ position: "bottomright" }).addTo(created).getContainer();
    const shower = L.DomUtil.create("a", "place-zoom-button", zoomBar);
    shower.href = "#";
    shower.role = "button";
    shower.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-6 6M4 20l6-6" /></svg>';
    L.DomEvent.disableClickPropagation(shower);
    L.DomEvent.on(shower, "click", (event) => {
      L.DomEvent.preventDefault(event);
      fitShown();
    });
    showButton = shower;
    offer();
    const zoomOutFully = L.DomUtil.create("a", "place-zoom-button", zoomBar);
    zoomOutFully.href = "#";
    zoomOutFully.title = t("Zoom out fully");
    zoomOutFully.role = "button";
    zoomOutFully.ariaLabel = zoomOutFully.title;
    zoomOutFully.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></svg>';
    L.DomEvent.disableClickPropagation(zoomOutFully);
    const zoomOut = () => created.zoomOut(created.getZoom() - created.getMinZoom());
    L.DomEvent.on(zoomOutFully, "click", (event) => {
      L.DomEvent.preventDefault(event);
      zoomOut();
    });
    const isOut = () => created.getZoom() - created.getMinZoom() < 0.001;
    const zoomedOut = () => {
      const out = isOut();
      zoomOutFully.classList.toggle("leaflet-disabled", out);
      zoomOutFully.ariaDisabled = String(out);
    };
    created.on("zoomend zoomlevelschange", zoomedOut);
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
    border = L.layerGroup().addTo(created);
    pins = L.layerGroup().addTo(created);
    created.on("click", (event) => props.onPick?.(...at(event.latlng)));
    created.on("move", () => {
      wrapPins();
      drawOutline(false);
    });
    const drawnOutline = outlineRenderer as unknown as { _zoom?: number; _reset: () => void };
    created.on("zoom", () => {
      if (drawnOutline._zoom === undefined || !border?.getLayers().length) {
        return;
      }
      let scale = created.getZoomScale(created.getZoom(), drawnOutline._zoom);
      if (scale < 0.7) {
        drawnOutline._reset();
        scale = 1;
      }
      container.style.setProperty("--place-country-scale", String(scale));
    });
    created.on("moveend", () => {
      container.style.removeProperty("--place-country-scale");
      refog();
    });

    let active = !embedded;
    const stopZoom = smoothZoom(created, area, () => !active);
    const stopActive = embedded
      ? activeOnClick(created, container, area, (on) => (active = on))
      : () => {};

    let sized = false;
    const fit = () => {
      const { places, selected } = latest;
      const target = places.find((place) => place.id === selected);
      const point = target && L.latLng(target.latitude, near(target.longitude));
      const seen = point && created.getBounds().contains(point);
      created.invalidateSize();
      if (point && seen && !created.getBounds().pad(-0.2).contains(point)) {
        created.panTo(point, { animate: false });
      }
      const size = created.getSize();
      if (size.x > 0 && size.y > 0) {
        created.setMinZoom(Math.log2(Math.max(size.x, size.y) / 256));
        if (!sized && !placed) {
          created.setZoom(created.getMinZoom(), { animate: false });
        }
        sized = true;
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(container);

    const sizeDots = (zoom: number) =>
      container.style.setProperty("--place-dot-zoom", String(2 ** (zoom - 8)));
    created.on("zoom", () => {
      sizeDots(created.getZoom());
      if (dotted !== isZoomedOut(created.getZoom())) {
        draw();
      }
    });
    created.on("zoomanim", ({ zoom }) => sizeDots(zoom));
    sizeDots(created.getZoom());
    draw();
    drawOutline(true);

    const view = () => {
      const [latitude, longitude] = at(created.getCenter());
      latest.onView?.(seenIn(created.getBounds()), created.getZoom(), isOut(), {
        latitude,
        longitude,
      });
    };
    created.on("moveend zoomlevelschange", view);
    view();
    latest.onControls?.({
      zoomOutFully: zoomOut,
      fit: fitShown,
      show: (places) => show(places, 12, true),
      zoomInTo: (places) => show(places, Math.max(12, created.getZoom()), true),
      panTo: (places) => {
        if (places.length > 0) {
          created.panTo(
            L.latLngBounds(
              places.map((place) => [place.latitude, near(place.longitude)]),
            ).getCenter(),
          );
        }
      },
      moveTo: (view) =>
        created.setView([view.latitude, near(view.longitude)], view.zoom, { animate: false }),
    });

    return () => {
      stopZoom();
      stopActive();
      markers.clear();
      observer.disconnect();
      created.remove();
      map = undefined;
      showButton = undefined;
      pins = undefined;
      border = undefined;
    };
  });

  return (
    <div ref={(element) => (area = element)} class={["relative", props.class]}>
      <div
        ref={(element) => (container = element)}
        role="application"
        aria-label={props.label}
        class="place-map isolate size-full"
      />
      {props.children}
    </div>
  );
}
