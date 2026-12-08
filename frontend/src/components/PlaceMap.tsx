import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { createEffect, onSettled } from "solid-js";
import { mapTiles } from "../data/links";
import type { View } from "../data/places";

export type Pin = {
  id: string;
  latitude: number;
  longitude: number;
  name: string;
  count?: number;
  picture?: string;
  detail?: string;
};

const clusterIcon = (count: number) => {
  const size = count < 10 ? 32 : count < 100 ? 38 : count < 1000 ? 44 : 52;
  return L.divIcon({
    className: "place-cluster",
    html: `<span>${count < 10000 ? count : `${Math.floor(count / 1000)}k`}</span>`,
    iconSize: [size, size],
  });
};

const pinIcon = (selected: boolean) => {
  const width = selected ? 30 : 24;
  const height = selected ? 40 : 32;
  return L.divIcon({
    className: selected ? "place-pin place-pin-selected" : "place-pin",
    html: `<svg viewBox="-1 -1 26 34" width="${width}" height="${height}" aria-hidden="true"><path d="M12 0C5.4 0 0 5.4 0 12c0 9 12 20 12 20s12-11 12-20C24 5.4 18.6 0 12 0z" fill="currentColor" stroke="white" stroke-width="1.5"/><circle cx="12" cy="12" r="4.5" fill="white"/></svg>`,
    iconSize: [width, height],
    iconAnchor: [width / 2, height],
    tooltipAnchor: [0, -height],
  });
};

export default function PlaceMap(props: {
  places: Pin[];
  selected: string | null;
  onSelect: (id: string) => void;
  onPick?: (latitude: number, longitude: number) => void;
  onMove?: (id: string, latitude: number, longitude: number) => void;
  onView?: (view: View, zoom: number) => void;
  fit?: boolean;
  movable?: boolean;
  label: string;
  class?: string;
}) {
  let container!: HTMLDivElement;
  let map: L.Map | undefined;
  let pins: L.LayerGroup | undefined;
  let placed = false;
  let shown: string | null = null;
  let latest: readonly [
    Pin[],
    string | null,
    boolean,
    ((view: View, zoom: number) => void) | undefined,
    boolean,
  ] = [[], null, false, undefined, true];

  const at = (point: L.LatLng): [number, number] => [
    Math.round(Math.max(-90, Math.min(90, point.lat)) * 1e5) / 1e5,
    Math.round(Math.max(-180, Math.min(180, point.lng)) * 1e5) / 1e5,
  ];

  const draw = () => {
    const [places, selected, movable, , fitted] = latest;
    if (!map || !pins) {
      return;
    }
    pins.clearLayers();
    for (const place of places) {
      if (place.count !== undefined) {
        const cluster = L.marker([place.latitude, place.longitude], {
          icon: clusterIcon(place.count),
          title: place.name,
          alt: place.name,
        });
        cluster.on("click", () =>
          map?.flyTo(cluster.getLatLng(), Math.min(map.getMaxZoom(), map.getZoom() + 2), {
            duration: 0.5,
          }),
        );
        pins.addLayer(cluster);
        continue;
      }
      const picked = place.id === selected;
      const marker = L.marker([place.latitude, place.longitude], {
        icon: pinIcon(picked),
        alt: place.name,
        draggable: picked && movable,
        zIndexOffset: picked ? 1000 : 0,
      });
      marker.on("click", () => props.onSelect(place.id));
      marker.on("dragend", () => props.onMove?.(place.id, ...at(marker.getLatLng())));
      const link = place.picture;
      let pictureHeight = 143;
      const position = () => {
        const preview = marker.getTooltip();
        if (!map || !preview) {
          return;
        }
        const point = map.latLngToContainerPoint(marker.getLatLng());
        const size = map.getSize();
        const height = picked ? 40 : 32;
        const above =
          point.y - height >= (link ? 77 + pictureHeight : 70) ||
          point.y - height > size.y - point.y;
        preview.options.direction = above ? "top" : "bottom";
        preview.options.offset = L.point(
          Math.max(110 - point.x, Math.min(0, size.x - 110 - point.x)),
          above ? 0 : height,
        );
      };
      marker.on("mouseover", position);
      marker.bindTooltip(
        () => {
          const preview = document.createElement("div");
          if (link) {
            const picture = document.createElement("img");
            picture.alt = "";
            picture.referrerPolicy = "no-referrer";
            picture.onerror = () => picture.remove();
            picture.onload = () => {
              pictureHeight = Math.min(255, (191 * picture.naturalHeight) / picture.naturalWidth);
              position();
              marker.getTooltip()?.update();
            };
            picture.src = link;
            preview.append(picture);
          }
          const name = document.createElement("span");
          name.textContent = place.name;
          preview.append(name);
          if (place.detail) {
            const detail = document.createElement("span");
            detail.textContent = place.detail;
            preview.append(detail);
          }
          return preview;
        },
        { direction: "top", className: "place-preview", opacity: 1 },
      );
      pins.addLayer(marker);
    }
    const target = places.find((place) => place.id === selected);
    const key = target ? `${target.id} ${target.latitude} ${target.longitude}` : null;
    if (target && shown !== key) {
      const point = L.latLng(target.latitude, target.longitude);
      if (!placed && map.getZoom() < 5) {
        map.setView(point, 6);
      } else if (map.getZoom() < 5) {
        map.flyTo(point, 5);
      } else if (!map.getBounds().pad(-0.2).contains(point)) {
        map.panTo(point);
      }
      placed = true;
    } else if (!placed && fitted && places.length > 0) {
      map.fitBounds(
        L.latLngBounds(places.map((place) => [place.latitude, place.longitude])).pad(0.3),
        { maxZoom: 6 },
      );
      placed = true;
    }
    shown = key;
  };

  createEffect(
    () =>
      [
        props.places,
        props.selected,
        props.movable === true,
        props.onView,
        props.fit !== false,
      ] as const,
    (current) => {
      latest = current;
      draw();
    },
  );

  onSettled(() => {
    const tiles = mapTiles();
    const created = L.map(container, {
      center: [25, 10],
      zoom: 2,
      maxZoom: 19,
      zoomSnap: 0,
      scrollWheelZoom: false,
      maxBounds: [
        [-85, -180],
        [85, 180],
      ],
      maxBoundsViscosity: 1,
      zoomControl: false,
    });
    L.control.zoom({ position: "bottomright" }).addTo(created);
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
    pins = L.layerGroup().addTo(created);
    created.on("click", (event) => props.onPick?.(...at(event.latlng)));

    const internals = created as unknown as {
      _moveStart: (zoomChanged: boolean, noMoveStart: boolean) => void;
      _move: (center: L.LatLng, zoom: number, data: { pinch: boolean }) => void;
      _moveEnd: (zoomChanged: boolean) => void;
    };
    let pinching = false;
    let pinchEnd: ReturnType<typeof setTimeout> | undefined;
    const endPinch = () => {
      clearTimeout(pinchEnd);
      if (pinching) {
        pinching = false;
        internals._moveEnd(true);
      }
    };
    const zoomTo = (wanted: number, around?: L.Point) => {
      const zoom = Math.max(created.getMinZoom(), Math.min(created.getMaxZoom(), wanted));
      const middle = created.getSize().divideBy(2);
      const center = around
        ? created.containerPointToLatLng(
            middle.add(around.subtract(middle).multiplyBy(1 - 1 / created.getZoomScale(zoom))),
          )
        : created.getCenter();
      if (!pinching) {
        pinching = true;
        internals._moveStart(true, false);
      }
      internals._move(center, zoom, { pinch: true });
      clearTimeout(pinchEnd);
      pinchEnd = setTimeout(endPinch, 120);
    };

    let target = created.getZoom();
    let glide: number | undefined;
    const glideOn = () => {
      const zoom = created.getZoom();
      const near = Math.abs(target - zoom) < 0.02;
      zoomTo(near ? target : zoom + (target - zoom) * 0.4);
      glide = near ? undefined : requestAnimationFrame(glideOn);
      if (near) {
        endPinch();
      }
    };
    const step = (delta: number) => {
      const from = glide === undefined ? created.getZoom() : target;
      target = Math.max(created.getMinZoom(), Math.min(created.getMaxZoom(), from + delta));
      glide ??= requestAnimationFrame(glideOn);
      return created;
    };
    created.zoomIn = (delta) => step(delta ?? 1);
    created.zoomOut = (delta) => step(-(delta ?? 1));
    const stopGlide = () => {
      if (glide !== undefined) {
        cancelAnimationFrame(glide);
        glide = undefined;
      }
    };

    let wheeled = 0;
    let wheelAt: L.Point | undefined;
    let frame: number | undefined;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      stopGlide();
      const pixels = event.deltaMode === 0 ? event.deltaY : event.deltaY * 20;
      wheeled += pixels * (event.ctrlKey ? 0.02 : 0.006);
      wheelAt = created.mouseEventToContainerPoint(event);
      frame ??= requestAnimationFrame(() => {
        frame = undefined;
        if (wheelAt) {
          zoomTo(created.getZoom() - wheeled, wheelAt);
        }
        wheeled = 0;
      });
    };
    container.addEventListener("wheel", wheel, { passive: false });

    const fit = () => {
      const [places, selected] = latest;
      const target = places.find((place) => place.id === selected);
      const point = target && L.latLng(target.latitude, target.longitude);
      const seen = point && created.getBounds().contains(point);
      created.invalidateSize();
      if (point && seen && !created.getBounds().pad(-0.2).contains(point)) {
        created.panTo(point, { animate: false });
      }
      const size = created.getSize();
      if (size.x > 0 && size.y > 0) {
        created.setMinZoom(Math.log2(Math.max(size.x, size.y) / 256));
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(container);

    draw();

    const view = () => {
      const bounds = created.getBounds();
      latest[3]?.(
        {
          west: bounds.getWest(),
          south: bounds.getSouth(),
          east: bounds.getEast(),
          north: bounds.getNorth(),
        },
        created.getZoom(),
      );
    };
    created.on("moveend", view);
    view();

    return () => {
      container.removeEventListener("wheel", wheel);
      stopGlide();
      clearTimeout(pinchEnd);
      if (frame !== undefined) {
        cancelAnimationFrame(frame);
      }
      observer.disconnect();
      created.remove();
      map = undefined;
      pins = undefined;
    };
  });

  return (
    <div
      ref={(element) => (container = element)}
      role="application"
      aria-label={props.label}
      class={["place-map isolate", props.class]}
    />
  );
}
