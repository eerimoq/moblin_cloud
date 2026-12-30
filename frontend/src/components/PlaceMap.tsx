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
import { placeDots } from "./placeDots";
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
  day?: string;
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
  class?: JSX.ClassValue;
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
  let offered = "";
  const embedded = props.embedded === true;
  const spots = new Map<string, string>();
  const markers = new Map<string, { marker: L.Marker; drawn: string }>();
  const tracks = new Map<string, Pin[]>();
  const glides = new Map<
    string,
    { from: L.Point; to: L.Point; passed: number; duration: number }
  >();
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const standing = new Map<string, L.Marker>();
  let gliding = 0;
  let trackedDay: string | undefined;
  let glidedAt = 0;
  let steppedAt = 0;
  let dots: ReturnType<typeof placeDots> | undefined;
  let under = new Set<string>();
  let hovered: string | null = null;
  let planned: {
    place: Pin;
    drawn: () => string;
    kept: boolean;
    dot: boolean;
    create: () => L.Marker;
    stand: () => L.Marker;
  }[] = [];
  const read = () => ({
    places: props.places,
    day: props.day,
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

  const nearTo = (centre: number, longitude: number) =>
    longitude + Math.round((centre - longitude) / 360) * 360;
  const near = (longitude: number) => nearTo(map?.getCenter().lng ?? 0, longitude);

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
    const disabled = !latest.showable?.places.length;
    const title = latest.showable?.title ?? "";
    const state = `${latest.showable !== undefined} ${disabled} ${title}`;
    if (showButton && state !== offered) {
      offered = state;
      showButton.style.display = latest.showable ? "" : "none";
      showButton.classList.toggle("leaflet-disabled", disabled);
      showButton.ariaDisabled = String(disabled);
      showButton.title = title;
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
  const wantsDots = (map: L.Map) => {
    if (map.getZoom() < 7) {
      return true;
    }
    const most = dotted ? 300 : 400;
    if (latest.places.length <= most) {
      return false;
    }
    const view = map.getBounds();
    const centre = map.getCenter().lng;
    let seen = 0;
    for (const place of latest.places) {
      if (
        place.small === true &&
        view.contains([place.latitude, nearTo(centre, place.longitude)]) &&
        ++seen > most
      ) {
        return true;
      }
    }
    return false;
  };
  const plan = (map: L.Map) => {
    const { places, selected, movable } = latest;
    dotted = wantsDots(map);
    const isDot = (place: Pin) =>
      dotted &&
      place.small === true &&
      place.id !== selected &&
      place.live !== true &&
      place.latest !== true;
    const tilts = pinTilts(places.filter((place) => !isDot(place)));
    const isUnder = (place: Pin) =>
      dotted && !isDot(place) && (place.small === false || place.latest === true);
    under = new Set(places.filter(isUnder).map((place) => place.id));
    const spacings = dotSpacings(places.filter((place) => isDot(place) || under.has(place.id)));
    const aim = (bounds: L.LatLngBounds, zoom: number) => props.onAim?.(seenIn(bounds), zoom);
    planned = places.map((given) => {
      const place = given.dim && !dotted ? { ...given, dim: false } : given;
      const picked = place.id === selected;
      const { tilt, spread } = tilts.get(place.id) ?? { tilt: 0, spread: 0 };
      const dragged = movable && !place.fixed && (picked || place.spot === true);
      const dot = isDot(place);
      return {
        place,
        drawn: () => JSON.stringify([place, picked, dragged, tilt, spread, dot]),
        kept: picked || dragged,
        dot,
        create: () => {
          if (place.members) {
            return liveGroupMarker(map, place, aim);
          }
          if (place.count !== undefined) {
            return clusterMarker(map, place, place.count, aim);
          }
          const marker = placeMarker(map, place, picked, dragged, tilt, spread, dot);
          marker.on("click", () => props.onSelect(place.id));
          marker.on("dragend", () => props.onMove?.(place.id, ...at(marker.getLatLng())));
          return marker;
        },
        stand: () => {
          const plain = { ...place, latest: false };
          const marker = placeMarker(map, plain, false, false, tilt, spread, false);
          marker.on("click", () => props.onSelect(place.id));
          return marker;
        },
      };
    });
    dots?.show(
      places.flatMap((place) => {
        const spacing = spacings.get(place.id);
        return spacing === undefined ? [] : [{ ...place, spacing }];
      }),
    );
    const wanted = new Map(planned.map((pin) => [pin.place.id, pin]));
    for (const [id, known] of markers) {
      if (wanted.get(id)?.drawn() !== known.drawn) {
        pins?.removeLayer(known.marker);
        markers.delete(id);
      }
    }
  };

  const flat = L.CRS.EPSG3857;

  const spotOf = (place: Pin) => {
    const glide = glides.get(place.id);
    if (!glide) {
      return flat.latLngToPoint(L.latLng(place.latitude, place.longitude), 0);
    }
    const share = Math.min(1, glide.passed / glide.duration);
    const eased = share * share * (3 - 2 * share);
    return glide.from.add(glide.to.subtract(glide.from).multiplyBy(eased));
  };

  const sweepStanding = () => {
    for (const [id, marker] of standing) {
      if (dotted || !glides.has(id)) {
        pins?.removeLayer(marker);
        standing.delete(id);
      }
    }
  };

  const stepGlides = () => {
    gliding = 0;
    const now = performance.now();
    const passed = Math.min(50, now - steppedAt);
    steppedAt = now;
    for (const place of latest.places) {
      const glide = glides.get(place.id);
      if (glide) {
        glide.passed += passed;
        const { lat, lng } = flat.pointToLatLng(spotOf(place), 0);
        markers.get(place.id)?.marker.setLatLng([lat, near(lng)]);
        if (glide.passed >= glide.duration) {
          glides.delete(place.id);
        }
      }
    }
    sweepStanding();
    if (glides.size > 0) {
      gliding = requestAnimationFrame(stepGlides);
    }
  };

  const followTracks = () => {
    const { places, day } = latest;
    const travelled = day !== undefined && trackedDay !== undefined && day !== trackedDay;
    trackedDay = day;
    if (day === undefined) {
      tracks.clear();
    }
    const tracked = new Map<string, Pin[]>();
    for (const place of places) {
      if (place.track !== undefined) {
        tracked.set(place.track, [...(tracked.get(place.track) ?? []), place]);
      }
    }
    const now = performance.now();
    const duration = Math.max(1, Math.min(500, now - glidedAt));
    const started: [string, L.Point, L.Point][] = [];
    for (const [track, pins] of tracked) {
      const known = tracks.get(track) ?? [];
      const left = known.map(spotOf);
      for (const place of pins) {
        if (!travelled || still.matches || known.some(({ id }) => id === place.id)) {
          continue;
        }
        const to = flat.latLngToPoint(L.latLng(place.latitude, place.longitude), 0);
        const [from] = left
          .map((point) => L.point(point.x + Math.round((to.x - point.x) / 256) * 256, point.y))
          .sort((first, second) => first.distanceTo(to) - second.distanceTo(to));
        if (from && !from.equals(to)) {
          started.push([place.id, from, to]);
        }
      }
      tracks.set(track, pins);
    }
    const kept = new Set([...tracked.values()].flat().map(({ id }) => id));
    for (const id of glides.keys()) {
      if (!kept.has(id)) {
        glides.delete(id);
      }
    }
    for (const [id, from, to] of started) {
      glides.set(id, { from, to, passed: 0, duration });
      glidedAt = now;
    }
    if (glides.size > 0 && gliding === 0) {
      steppedAt = now;
      gliding = requestAnimationFrame(stepGlides);
    }
  };

  const placeVisible = () => {
    if (!map || !pins) {
      return;
    }
    const view = map.getBounds();
    const centre = map.getCenter().lng;
    const entered = view.pad(0.2);
    const left = view.pad(0.5);
    sweepStanding();
    for (const { place, drawn, kept, dot, create, stand } of planned) {
      const known = markers.get(place.id);
      if (dot && !known && place.id !== hovered) {
        continue;
      }
      const spot = L.latLng(place.latitude, nearTo(centre, place.longitude));
      if (!dotted && glides.has(place.id) && !standing.has(place.id)) {
        const marker = stand().setLatLng(spot);
        pins.addLayer(marker);
        standing.set(place.id, marker);
      }
      const visible = dot
        ? place.id === hovered
        : kept || glides.has(place.id) || (known ? left : entered).contains(spot);
      if (known && !visible) {
        pins.removeLayer(known.marker);
        markers.delete(place.id);
      } else if (!known && visible) {
        const marker = create().setLatLng(spot);
        if (glides.has(place.id)) {
          const { lat, lng } = flat.pointToLatLng(spotOf(place), 0);
          marker.setLatLng([lat, nearTo(centre, lng)]);
        }
        pins.addLayer(marker);
        markers.set(place.id, { marker, drawn: drawn() });
      }
    }
  };

  const draw = () => {
    const { places, selected, fit, refit, follow } = latest;
    if (!map || !pins) {
      return;
    }
    plan(map);
    followTracks();
    placeVisible();
    dots?.paint();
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
    if (!shown) {
      outline = null;
      drawOutline(true);
    } else {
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
    const zoomIcon = (shapes: string) =>
      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes}</svg>`;
    const zoomBar = L.control
      .zoom({
        position: "bottomright",
        zoomInText: zoomIcon('<path d="M12 4v16M4 12h16" />'),
        zoomInTitle: t("Zoom in"),
        zoomOutText: zoomIcon('<path d="M4 12h16" />'),
        zoomOutTitle: t("Zoom out"),
      })
      .addTo(created)
      .getContainer();
    const zoomButton = (shapes: string, press: () => void) => {
      const button = L.DomUtil.create("a", "", zoomBar);
      button.href = "#";
      button.role = "button";
      button.innerHTML = zoomIcon(shapes);
      L.DomEvent.disableClickPropagation(button);
      L.DomEvent.on(button, "click", (event) => {
        L.DomEvent.preventDefault(event);
        press();
      });
      return button;
    };
    showButton = zoomButton('<path d="M14 4h6v6M10 20H4v-6M20 4l-6 6M4 20l6-6" />', fitShown);
    offer();
    const zoomOut = () => created.zoomOut(created.getZoom() - created.getMinZoom());
    const zoomOutFully = zoomButton(
      '<circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />',
      zoomOut,
    );
    zoomOutFully.title = t("Zoom out fully");
    zoomOutFully.ariaLabel = zoomOutFully.title;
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
    dots = placeDots(created, container);
    const hover = (id: string | null) => {
      if (id !== hovered) {
        hovered = id;
        placeVisible();
        if (id !== null) {
          markers.get(id)?.marker.fire("mouseover");
        }
      }
    };
    const point = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || event.buttons !== 0) {
        return;
      }
      const target = event.target as Element;
      const over = target.closest(".leaflet-marker-icon, .leaflet-control");
      const own = hovered !== null && markers.get(hovered)?.marker.getElement() === over;
      if (over && !own) {
        hover(null);
        return;
      }
      const dot = dots?.at(created.mouseEventToContainerPoint(event)) ?? null;
      hover(dot !== null && under.has(dot) ? null : dot);
    };
    container.addEventListener("pointermove", point);
    container.addEventListener("pointerleave", () => hover(null));
    created.on("click", (event) => {
      const dot = dots?.at(event.containerPoint);
      if (dot) {
        props.onSelect(dot);
      } else {
        props.onPick?.(...at(event.latlng));
      }
    });
    created.on("move", () => {
      wrapPins();
      if (dotted !== wantsDots(created)) {
        plan(created);
      }
      placeVisible();
      dots?.paint();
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

    const stopZoom = smoothZoom(created, area);
    const stopActive = embedded ? activeOnClick(created, container, area) : undefined;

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
      stopActive?.();
      cancelAnimationFrame(gliding);
      markers.clear();
      standing.clear();
      dots?.remove();
      dots = undefined;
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
