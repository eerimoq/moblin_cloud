import type { JSX } from "@solidjs/web";
import type { GeoJSONSource, Map as GlMap, Marker } from "maplibre-gl";
import { createEffect, createSignal, onSettled, Show } from "solid-js";
import { t } from "../i18n";
import {
  contains,
  fitting,
  nearTo,
  padded,
  smallestZoom,
  spotAt,
  viewAround,
  viewOf,
  worldSpot,
  wrappedLongitude,
  wrappedView,
} from "../data/mapView";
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
import { isColor } from "../data/remoteControl";
import NoMap from "./NoMap";
import { clusterPin, pinPreview, placePin, placePreview, type PinParts } from "./placePins";
import { placeDots } from "./placeDots";
import { placeFog, type Paint } from "./placeFog";
import { activeOnClick, isZoomedOut, wheelZoom, zoomBar } from "./placeZoom";

type Point = { x: number; y: number };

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
  const [failed, setFailed] = createSignal(false);
  let map: GlMap | undefined;
  let createMarker: ((parts: PinParts, draggable: boolean) => Marker) | undefined;
  let outline: Outline | null = null;
  let visited: string[] = [];
  let fogDrawn = "";
  let fogAsked = 0;
  let placed = false;
  let fitted = "";
  let showButton: HTMLButtonElement | undefined;
  const embedded = props.embedded === true;
  const spots = new Map<string, string>();
  const markers = new Map<string, { marker: Marker; drawn: string }>();
  const tracks = new Map<string, Pin[]>();
  const glides = new Map<string, { from: Point; to: Point; passed: number; duration: number }>();
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const standing = new Map<string, Marker>();
  let gliding = 0;
  let trackedDay: string | undefined;
  let glidedAt = 0;
  let steppedAt = 0;
  let dots: ReturnType<typeof placeDots> | undefined;
  let fog: ReturnType<typeof placeFog> | undefined;
  let preview: ReturnType<typeof placePreview> | undefined;
  let under = new Set<string>();
  let hovered: string | null = null;
  let planned = new Map<
    string,
    {
      place: Pin;
      drawn: () => string;
      kept: boolean;
      dot: boolean;
      create: () => Marker;
      stand: () => Marker;
      press: () => void;
      preview: () => ReturnType<typeof pinPreview>;
    }
  >();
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

  const at = ({ lat, lng }: { lat: number; lng: number }): [number, number] => [
    Math.round(Math.max(-90, Math.min(90, lat)) * 1e5) / 1e5,
    Math.round(wrappedLongitude(lng) * 1e5) / 1e5,
  ];

  const zoomOf = (map: GlMap) => map.getZoom() + 1;
  const viewOn = (centre: Spot, zoom: number) =>
    viewAround(centre, zoom, container.clientWidth, container.clientHeight);
  const centreOf = (map: GlMap): Spot => {
    const { lat, lng } = map.getCenter();
    return { latitude: lat, longitude: lng };
  };
  const shownView = (map: GlMap) => viewOn(centreOf(map), zoomOf(map));
  const near = (longitude: number) => nearTo(map?.getCenter().lng ?? 0, longitude);

  const go = (map: GlMap, centre: Spot, zoom: number, duration: number) => {
    const to = {
      center: [centre.longitude, centre.latitude] as [number, number],
      zoom: Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), zoom - 1)),
    };
    if (duration === 0) {
      map.jumpTo(to);
    } else {
      map.flyTo({ ...to, duration });
    }
  };

  const show = (places: Spot[], maxZoom: number, animate: boolean) => {
    if (map && places.length > 0) {
      const { centre, zoom } = fitting(
        padded(viewOf(places, map.getCenter().lng), 0.3),
        container.clientWidth,
        container.clientHeight,
      );
      go(map, centre, Math.min(maxZoom, zoom), animate ? 600 : 0);
    }
  };

  const zoomOutFully = (map: GlMap) => map.easeTo({ zoom: map.getMinZoom(), duration: 400 });

  const fitShown = () => {
    const places = latest.showable?.places ?? [];
    show(places, latest.showable?.close && places.length > 1 ? 17 : 12, true);
  };

  const offer = () => {
    if (showButton) {
      showButton.hidden = latest.showable === undefined;
      showButton.disabled = !latest.showable?.places.length;
      showButton.title = latest.showable?.title ?? "";
      showButton.ariaLabel = showButton.title;
    }
  };

  const paintOf = (style: (probe: HTMLElement) => void): Paint => {
    const probe = document.createElement("span");
    probe.className = "place-color";
    style(probe);
    container.append(probe);
    const pen = document.createElement("canvas").getContext("2d");
    if (!pen) {
      return [0, 0, 0];
    }
    pen.fillStyle = getComputedStyle(probe).color;
    probe.remove();
    pen.fillRect(0, 0, 1, 1);
    const [red, green, blue] = pen.getImageData(0, 0, 1, 1).data;
    return [red / 255, green / 255, blue / 255];
  };
  const accents = new Map<string, Paint>();
  const accentPaint = (accent: string) => {
    let paint = accents.get(accent);
    if (!paint) {
      paint = paintOf((probe) => {
        probe.dataset.accent = isColor(accent) ? "custom" : accent;
        probe.style.setProperty("--accent", accent);
      });
      accents.set(accent, paint);
    }
    return paint;
  };
  const light = matchMedia("(prefers-color-scheme: light)");
  let fogPaint: { color: Paint; opacity: number } | undefined;
  const paintFog = () =>
    (fogPaint ??= {
      color: paintOf((probe) => {
        probe.style.color = light.matches ? "var(--color-ink)" : "var(--color-page)";
      }),
      opacity: light.matches ? 0.35 : 0.55,
    });

  const outlineData = () => ({
    type: "Feature" as const,
    properties: {},
    geometry: {
      type: "MultiLineString" as const,
      coordinates: (outline ?? [])
        .flat()
        .map((ring) =>
          [...ring, ring[0]].map(([latitude, longitude]): [number, number] => [
            longitude,
            latitude,
          ]),
        ),
    },
  });
  const outlineColor = () =>
    `rgb(${paintOf(() => {})
      .map((part) => Math.round(part * 255))
      .join()})`;
  const drawOutline = () => {
    const source = map?.getSource<GeoJSONSource>("outline");
    if (source) {
      source.setData(outlineData());
      map?.setPaintProperty("outline", "line-color", outlineColor());
    }
  };

  const dress = (map: GlMap) => {
    if (!fog || !dots || map.getLayer("fog")) {
      return;
    }
    map.addLayer(fog.layer);
    if (!map.getSource("outline")) {
      map.addSource("outline", { type: "geojson", data: outlineData() });
    }
    if (!map.getLayer("outline")) {
      map.addLayer({
        id: "outline",
        type: "line",
        source: "outline",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": outlineColor(), "line-width": 2.5 },
      });
    }
    map.addLayer(dots.layer);
  };

  const refog = () => {
    const codes = visited;
    const asked = ++fogAsked;
    if (!map) {
      return;
    }
    if (codes.length === 0) {
      if (fogDrawn !== "") {
        fogDrawn = "";
        fog?.show([]);
      }
      return;
    }
    void Promise.all(codes.map((code) => countryOutline(code, true))).then((coarse) => {
      if (asked !== fogAsked) {
        return;
      }
      const view = map && zoomOf(map) >= 5 ? wrappedView(padded(shownView(map), 0.5)) : null;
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
          fogDrawn = drawn;
          fog?.show(found.flatMap((polygons) => polygons ?? []));
        }
      });
    });
  };

  let dotted = false;
  const wantsDots = (map: GlMap) => {
    if (zoomOf(map) < 7) {
      return true;
    }
    const most = dotted ? 300 : 400;
    if (latest.places.length <= most) {
      return false;
    }
    const view = shownView(map);
    const centre = map.getCenter().lng;
    let seen = 0;
    for (const place of latest.places) {
      if (
        place.small === true &&
        contains(view, place.latitude, nearTo(centre, place.longitude)) &&
        ++seen > most
      ) {
        return true;
      }
    }
    return false;
  };
  const zoomInto = (map: GlMap, place: Pin) => {
    if (!place.box) {
      return;
    }
    const [south, west, north, east] = place.box;
    const fit = (share: number) =>
      fitting(
        { south, west, north, east },
        container.clientWidth * share,
        container.clientHeight * share,
      );
    const now = zoomOf(map);
    const zoom = Math.min(
      map.getMaxZoom() + 1,
      Math.max(now, fit(0.6).zoom, Math.min(now + 0.5, fit(0.8).zoom)),
    );
    const { centre } = fit(1);
    props.onAim?.(wrappedView(viewOn(centre, zoom)), zoom);
    go(map, centre, zoom, Math.min(1500, Math.max(250, (zoom - now) * 250)));
  };

  const lifts = new WeakMap<Marker, number>();
  const putAt = (marker: Marker, latitude: number, longitude: number) => {
    marker.setLngLat([near(longitude), latitude]);
    marker.getElement().style.zIndex = String(
      Math.round(worldSpot(latitude, longitude).y * 2 ** 18) + (lifts.get(marker) ?? 0) * 1024,
    );
  };
  const putMarker = (place: Pin, parts: PinParts, draggable: boolean) => {
    const marker = createMarker!(parts, draggable);
    parts.element.dataset.place = place.id;
    lifts.set(marker, parts.lift);
    putAt(marker, place.latitude, place.longitude);
    return marker;
  };

  const pointOf = (id: string): Point | null => {
    const pin = planned.get(id);
    if (!map || !pin) {
      return null;
    }
    const marker = markers.get(id)?.marker;
    return map.project(
      marker ? marker.getLngLat() : [near(pin.place.longitude), pin.place.latitude],
    );
  };
  const followPreview = () => {
    const point = hovered === null ? null : pointOf(hovered);
    if (point) {
      preview?.move(point);
    }
  };
  const hover = (id: string | null) => {
    if (id === hovered) {
      return;
    }
    hovered = id;
    preview?.hide();
    const shown = id === null ? null : planned.get(id)?.preview();
    const point = id === null ? null : pointOf(id);
    if (shown && point) {
      preview?.show(shown, point);
    }
  };

  const plan = (map: GlMap) => {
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
    const hoveredBefore = hovered === null ? undefined : planned.get(hovered)?.drawn();
    planned = new Map(
      places.map((given) => {
        const place = given.dim && !dotted ? { ...given, dim: false } : given;
        const picked = place.id === selected;
        const { tilt, spread } = tilts.get(place.id) ?? { tilt: 0, spread: 0 };
        const dragged = movable && !place.fixed && (picked || place.spot === true);
        const dot = isDot(place);
        const grouped = place.members !== undefined || place.count !== undefined;
        return [
          place.id,
          {
            place,
            drawn: () => JSON.stringify([place, picked, dragged, tilt, spread, dot]),
            kept: picked || dragged,
            dot,
            create: () => {
              const marker = putMarker(
                place,
                grouped ? clusterPin(place) : placePin(place, picked, tilt, spread),
                dragged,
              );
              marker.on("dragend", () => props.onMove?.(place.id, ...at(marker.getLngLat())));
              marker.on("drag", followPreview);
              return marker;
            },
            stand: () =>
              putMarker(place, placePin({ ...place, latest: false }, false, tilt, spread), false),
            press: () => (grouped ? zoomInto(map, place) : props.onSelect(place.id)),
            preview: () => pinPreview(place, picked, tilt, spread, dot),
          },
        ];
      }),
    );
    if (hovered !== null && planned.get(hovered)?.drawn() !== hoveredBefore) {
      hover(null);
    }
    dots?.show(
      places.flatMap((place) => {
        const spacing = spacings.get(place.id);
        return spacing === undefined ? [] : [{ ...place, spacing }];
      }),
    );
    for (const [id, known] of markers) {
      if (planned.get(id)?.drawn() !== known.drawn) {
        known.marker.remove();
        markers.delete(id);
      }
    }
  };

  const spotOf = (place: Pin): Point => {
    const glide = glides.get(place.id);
    if (!glide) {
      return worldSpot(place.latitude, place.longitude);
    }
    const share = Math.min(1, glide.passed / glide.duration);
    const eased = share * share * (3 - 2 * share);
    const { from, to } = glide;
    return { x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased };
  };

  const putOnGlide = (marker: Marker, place: Pin) => {
    const { x, y } = spotOf(place);
    const { latitude, longitude } = spotAt(x, y);
    putAt(marker, latitude, longitude);
  };

  const sweepStanding = () => {
    for (const [id, marker] of standing) {
      if (dotted || !glides.has(id)) {
        marker.remove();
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
        const marker = markers.get(place.id)?.marker;
        if (marker) {
          putOnGlide(marker, place);
        }
        if (glide.passed >= glide.duration) {
          glides.delete(place.id);
        }
      }
    }
    sweepStanding();
    followPreview();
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
    const started: [string, Point, Point][] = [];
    for (const [track, pins] of tracked) {
      const known = tracks.get(track) ?? [];
      const left = known.map(spotOf);
      for (const place of pins) {
        if (!travelled || still.matches || known.some(({ id }) => id === place.id)) {
          continue;
        }
        const to = worldSpot(place.latitude, place.longitude);
        const away = (point: Point) => Math.hypot(point.x - to.x, point.y - to.y);
        const [from] = left
          .map((point) => ({ x: point.x + Math.round(to.x - point.x), y: point.y }))
          .sort((first, second) => away(first) - away(second));
        if (from && away(from) > 0) {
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
    if (!map) {
      return;
    }
    const view = shownView(map);
    const centre = map.getCenter().lng;
    const entered = padded(view, 0.2);
    const left = padded(view, 0.5);
    sweepStanding();
    for (const { place, drawn, kept, dot, create, stand } of planned.values()) {
      if (dot) {
        continue;
      }
      const known = markers.get(place.id);
      if (!dotted && glides.has(place.id) && !standing.has(place.id)) {
        standing.set(place.id, stand().addTo(map));
      }
      const visible =
        kept ||
        glides.has(place.id) ||
        contains(known ? left : entered, place.latitude, nearTo(centre, place.longitude));
      if (known && !visible) {
        known.marker.remove();
        markers.delete(place.id);
      } else if (!known && visible) {
        const marker = create();
        if (glides.has(place.id)) {
          putOnGlide(marker, place);
        }
        marker.addTo(map);
        markers.set(place.id, { marker, drawn: drawn() });
      }
    }
    if (hovered !== null && !planned.get(hovered)?.dot && !markers.has(hovered)) {
      hover(null);
    }
  };

  const draw = () => {
    const { places, selected, fit, refit, follow } = latest;
    if (!map || container.clientWidth === 0 || container.clientHeight === 0) {
      return;
    }
    plan(map);
    followTracks();
    placeVisible();
    followPreview();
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
      if (!settled && zoomOf(map) < 5) {
        go(map, target, 6, 0);
      } else if (zoomOf(map) < 5) {
        go(map, target, 5, 1000);
      } else if (!comfortable(map, target)) {
        map.panTo([near(target.longitude), target.latitude]);
      }
    } else if (places.length > 0 && ((!placed && fit) || (refit && fitted !== shown))) {
      placed = true;
      fitted = shown;
      show(places, props.fitZoom ?? 6, settled);
    }
  };

  const comfortable = (map: GlMap, spot: Spot) =>
    contains(padded(shownView(map), -0.2), spot.latitude, near(spot.longitude));

  createEffect(read, (current) => {
    latest = current;
    offer();
    draw();
  });

  const countries = () => (props.countries ?? []).join(" ");

  createEffect(countries, (shown) => {
    if (!shown) {
      outline = null;
      drawOutline();
    } else {
      void Promise.all(shown.split(" ").map((code) => countryOutline(code))).then((found) => {
        if (countries() === shown) {
          outline = found.flatMap((polygons) => polygons ?? []);
          drawOutline();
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
    const start = latest.view;
    placed = start !== undefined;
    const centre: Spot = start ?? { latitude: 25, longitude: 10 };
    const size = () => smallestZoom(container.clientWidth, container.clientHeight);
    const zoom = Math.max(size(), start?.zoom ?? 0, 0);
    const told = (centre: Spot, zoom: number, zoomedOut: boolean) => {
      const [latitude, longitude] = at({ lat: centre.latitude, lng: centre.longitude });
      latest.onView?.(wrappedView(viewOn(centre, zoom)), zoom, zoomedOut, { latitude, longitude });
    };
    told(centre, zoom, zoom - size() < 0.001);

    let waiting: (() => void) | undefined;
    const ready =
      <Given extends unknown[]>(control: (map: GlMap, ...given: Given) => void) =>
      (...given: Given) => {
        if (map) {
          control(map, ...given);
        } else {
          waiting = () => map && control(map, ...given);
        }
      };
    latest.onControls?.({
      zoomOutFully: ready(zoomOutFully),
      fit: ready(fitShown),
      show: ready((_, places) => show(places, 12, true)),
      zoomInTo: ready((map, places) => show(places, Math.max(12, zoomOf(map)), true)),
      panTo: ready((map, places) => {
        if (places.length > 0) {
          const { west, south, east, north } = viewOf(places, map.getCenter().lng);
          map.panTo([(west + east) / 2, (south + north) / 2]);
        }
      }),
      moveTo: ready((map, view) => go(map, view, view.zoom, 0)),
    });

    let stop: (() => void) | undefined;
    let left = false;
    import("./mapEngine")
      .then(({ createMap, Marker }) => {
        if (left) {
          return;
        }
        const created = createMap(container, props.label, {
          center: [centre.longitude, centre.latitude],
          zoom: zoom - 1,
          dragPan: !embedded,
        });
        createMarker = ({ element, anchor, opacity }, draggable) =>
          new Marker({ element, anchor, opacity: String(opacity), draggable });
        stop = run(created, told);
        const control = waiting;
        waiting = undefined;
        control?.();
      })
      .catch(() => !left && setFailed(true));
    return () => {
      left = true;
      stop?.();
    };
  });

  const run = (
    created: GlMap,
    told: (centre: Spot, zoom: number, zoomedOut: boolean) => void,
  ): (() => void) => {
    map = created;
    fog = placeFog(created, paintFog);
    dots = placeDots(created, accentPaint);
    preview = placePreview(container);
    created.on("style.load", () => dress(created));
    const { others, limit } = zoomBar(created, [
      {
        shapes: '<path d="M14 4h6v6M10 20H4v-6M20 4l-6 6M4 20l6-6" />',
        title: "",
        press: fitShown,
      },
      {
        shapes:
          '<circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />',
        title: t("Zoom out fully"),
        press: () => zoomOutFully(created),
      },
    ]);
    const [fitButton, outButton] = others;
    showButton = fitButton;
    offer();

    const listening = new AbortController();
    const { signal } = listening;
    const markerAt = (target: EventTarget | null) =>
      (target as Element | null)?.closest<HTMLElement>(".maplibregl-marker") ?? null;
    const inner = created.getCanvasContainer();
    container.addEventListener(
      "pointermove",
      (event) => {
        if (event.pointerType !== "mouse" || event.buttons !== 0) {
          return;
        }
        const marker = markerAt(event.target);
        if (marker) {
          hover(marker.dataset.place ?? null);
          return;
        }
        const { left, top } = container.getBoundingClientRect();
        const dot = inner.contains(event.target as Node)
          ? dots?.at({ x: event.clientX - left, y: event.clientY - top })
          : null;
        inner.classList.toggle("place-dot-under", Boolean(dot));
        hover(dot && !under.has(dot) ? dot : null);
      },
      { signal },
    );
    container.addEventListener("pointerleave", () => hover(null), { signal });
    container.addEventListener(
      "focusin",
      (event) => {
        const marker = markerAt(event.target);
        const place = planned.get(marker?.dataset.place ?? "")?.place;
        if (marker?.matches(":focus-visible") && place) {
          if (!contains(shownView(created), place.latitude, near(place.longitude))) {
            created.panTo([near(place.longitude), place.latitude]);
          }
          hover(place.id);
        }
      },
      { signal },
    );
    container.addEventListener("focusout", () => hover(null), { signal });
    container.addEventListener(
      "keydown",
      (event) => {
        const marker = markerAt(event.target);
        if (marker && event.key === "Enter") {
          planned.get(marker.dataset.place ?? "")?.press();
        }
      },
      { signal },
    );
    created.on("click", (event) => {
      const marker = markerAt(event.originalEvent.target);
      const id = marker ? marker.dataset.place : dots?.at(event.point);
      if (id) {
        marker?.blur();
        planned.get(id)?.press();
      } else {
        props.onPick?.(...at(event.lngLat));
      }
    });
    created.on("move", () => {
      if (dotted !== wantsDots(created)) {
        plan(created);
      }
      placeVisible();
      followPreview();
    });
    const view = () => {
      outButton.disabled = isZoomedOut(created);
      limit();
      told(centreOf(created), zoomOf(created), isZoomedOut(created));
    };
    created.on("moveend", () => {
      refog();
      view();
    });
    light.addEventListener(
      "change",
      () => {
        accents.clear();
        fogPaint = undefined;
        drawOutline();
        dots?.recolor();
      },
      { signal },
    );

    const stopWheel = wheelZoom(created, area);
    const stopActive = embedded ? activeOnClick(created, container, area) : undefined;

    let width = 0;
    let height = 0;
    const fit = () => {
      if (container.clientWidth === width && container.clientHeight === height) {
        return;
      }
      const { places, selected } = latest;
      const target = places.find((place) => place.id === selected);
      const seen =
        target &&
        contains(
          viewAround(centreOf(created), zoomOf(created), width, height),
          target.latitude,
          near(target.longitude),
        );
      const first = width === 0 || height === 0;
      width = container.clientWidth;
      height = container.clientHeight;
      if (width === 0 || height === 0) {
        return;
      }
      created.resize();
      created.setMinZoom(smallestZoom(width, height) - 1);
      if (first && !placed) {
        created.setZoom(created.getMinZoom());
      }
      if (target && seen && !comfortable(created, target)) {
        created.jumpTo({ center: [near(target.longitude), target.latitude] });
      }
      if (first) {
        draw();
      }
      created.redraw();
      view();
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(container);
    refog();

    return () => {
      listening.abort();
      stopWheel();
      stopActive?.();
      cancelAnimationFrame(gliding);
      observer.disconnect();
      preview?.hide();
      markers.clear();
      standing.clear();
      created.remove();
      map = undefined;
      fog = undefined;
      dots = undefined;
      showButton = undefined;
    };
  };

  return (
    <div ref={(element) => (area = element)} class={["relative", props.class]}>
      <div
        ref={(element) => (container = element)}
        role="application"
        aria-label={props.label}
        class="place-map isolate size-full"
      >
        <Show when={failed()}>
          <NoMap />
        </Show>
      </div>
      {props.children}
    </div>
  );
}
