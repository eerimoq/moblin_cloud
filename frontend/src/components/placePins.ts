import L from "leaflet";
import { isColor } from "../data/remoteControl";

export type Pin = {
  id: string;
  latitude: number;
  longitude: number;
  name: string;
  count?: number;
  picture?: string;
  detail?: string;
  accent?: string;
};

const clusterIcon = (count: number) => {
  const size = count < 10 ? 32 : count < 100 ? 38 : count < 1000 ? 44 : 52;
  return L.divIcon({
    className: "place-cluster",
    html: `<span>${count < 10000 ? count : `${Math.floor(count / 1000)}k`}</span>`,
    iconSize: [size, size],
  });
};

const pinIcon = (selected: boolean, picture: boolean) => {
  const width = selected ? 30 : 24;
  const height = selected ? 40 : 32;
  return L.divIcon({
    className: selected ? "place-pin place-pin-selected" : "place-pin",
    html: `<svg viewBox="-1 -1 26 34" width="${width}" height="${height}" aria-hidden="true"><path d="M12 0C5.4 0 0 5.4 0 12c0 9 12 20 12 20s12-11 12-20C24 5.4 18.6 0 12 0z" fill="currentColor" stroke="white" stroke-width="1.5"/>${picture ? '<path d="M7.5 7.5h1.7l1-1.7h3.6l1 1.7h1.7a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 15V9a1.5 1.5 0 0 1 1.5-1.5z" fill="white"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/>' : '<circle cx="12" cy="12" r="4.5" fill="white"/>'}</svg>`,
    iconSize: [width, height],
    iconAnchor: [width / 2, height],
    tooltipAnchor: [0, -height],
  });
};

export function clusterMarker(map: L.Map, place: Pin, count: number) {
  const cluster = L.marker([place.latitude, place.longitude], {
    icon: clusterIcon(count),
    title: place.name,
    alt: place.name,
  });
  cluster.on("click", () =>
    map.flyTo(cluster.getLatLng(), Math.min(map.getMaxZoom(), map.getZoom() + 2), {
      duration: 0.5,
    }),
  );
  return cluster;
}

let peeked: (() => void) | undefined;

export function placeMarker(map: L.Map, place: Pin, picked: boolean, draggable: boolean) {
  const marker = L.marker([place.latitude, place.longitude], {
    icon: pinIcon(picked, Boolean(place.picture)),
    alt: place.name,
    draggable,
    zIndexOffset: picked ? 1000 : 0,
  });
  if (place.accent) {
    const accent = place.accent;
    marker.on("add", () => {
      const element = marker.getElement();
      if (element) {
        element.dataset.accent = isColor(accent) ? "custom" : accent;
        if (isColor(accent)) {
          element.style.setProperty("--accent", accent);
        }
      }
    });
  }
  const pin = picked ? 40 : 32;
  let needed = place.picture ? 220 : 70;
  const position = () => {
    const preview = marker.getTooltip();
    if (!preview) {
      return;
    }
    const point = map.latLngToContainerPoint(marker.getLatLng());
    const size = map.getSize();
    const above = point.y - pin >= needed || point.y - pin > size.y - point.y;
    preview.options.direction = above ? "top" : "bottom";
    preview.options.offset = L.point(
      Math.max(110 - point.x, Math.min(0, size.x - 110 - point.x)),
      above ? 0 : pin,
    );
  };
  const content = () => {
    const preview = document.createElement("div");
    if (place.picture) {
      const picture = document.createElement("img");
      picture.alt = "";
      picture.referrerPolicy = "no-referrer";
      picture.onerror = () => picture.remove();
      picture.onload = () => {
        const height = marker.getTooltip()?.getElement()?.offsetHeight;
        if (height) {
          needed = height + 12;
          position();
          marker.getTooltip()?.update();
        }
      };
      picture.src = place.picture;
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
  };
  const options: L.TooltipOptions = { direction: "top", className: "place-preview", opacity: 1 };
  if (matchMedia("(hover: hover)").matches) {
    marker.on("mouseover", position);
    marker.bindTooltip(content, options);
  } else if (!draggable) {
    const moved = () => {
      position();
      marker.getTooltip()?.update();
    };
    const close = () => {
      if (peeked === close) {
        peeked = undefined;
      }
      map.off("preclick", close);
      map.off("moveend", moved);
      marker.unbindTooltip();
    };
    marker.on("contextmenu", () => {
      if (!marker.getTooltip()) {
        peeked?.();
        peeked = close;
        marker.bindTooltip(content, { ...options, permanent: true });
        moved();
        map.on("preclick", close);
        map.on("moveend", moved);
      }
    });
    marker.on("remove", close);
  }
  return marker;
}
