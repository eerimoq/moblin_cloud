import L from "leaflet";
import { countText } from "../data/places";
import { isColor } from "../data/remoteControl";
import { t } from "../i18n";
import { verifiedCheck, verifiedDisc } from "./VerifiedBadge";

export type Pin = {
  id: string;
  latitude: number;
  longitude: number;
  name: string;
  count?: number;
  spot?: boolean;
  marked?: boolean;
  fixed?: boolean;
  box?: [number, number, number, number];
  picture?: string;
  detail?: string;
  avatar?: string;
  verified?: boolean;
  accent?: string;
  recent?: boolean;
};

const verifiedMark = () => {
  const shape = (name: string, attributes: Record<string, string>) => {
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [key, value] of Object.entries(attributes)) {
      element.setAttribute(key, value);
    }
    return element;
  };
  const mark = shape("svg", { viewBox: "0 0 24 24", role: "img", "aria-label": t("Verified") });
  mark.append(
    shape("circle", { ...verifiedDisc, fill: "currentColor" }),
    shape("path", {
      d: verifiedCheck,
      fill: "none",
      stroke: "white",
      "stroke-width": "2.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    }),
  );
  return mark;
};

const clusterIcon = (count: number, recent: boolean) => {
  const size = count < 10 ? 32 : count < 100 ? 38 : 44;
  return L.divIcon({
    className: recent ? "place-cluster place-cluster-recent" : "place-cluster",
    html: `<span>${countText(count)}</span>`,
    iconSize: [size, size],
  });
};

const pinHeight = (selected: boolean, spot: boolean) => (spot ? 24 : selected ? 40 : 32);

const pinIcon = (
  selected: boolean,
  picture: boolean,
  tilt: number,
  spot: boolean,
  marked: boolean,
  recent: boolean,
) => {
  const height = pinHeight(selected, spot);
  const width = height * 0.75;
  return L.divIcon({
    className: [
      "place-pin",
      (spot ? marked : selected) && "place-pin-selected",
      recent && "place-pin-recent",
    ]
      .filter(Boolean)
      .join(" "),
    html: `<svg viewBox="-1 -1 26 34" width="${width}" height="${height}" style="transform:rotate(${tilt}deg)" aria-hidden="true"><path d="M12 0C5.4 0 0 5.4 0 12c0 9 12 20 12 20s12-11 12-20C24 5.4 18.6 0 12 0z" fill="currentColor" stroke="white" stroke-width="1.5"/>${picture ? '<path d="M7.5 7.5h1.7l1-1.7h3.6l1 1.7h1.7a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 15V9a1.5 1.5 0 0 1 1.5-1.5z" fill="white"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/>' : '<circle cx="12" cy="12" r="4.5" fill="white"/>'}</svg>`,
    iconSize: [width, height],
    iconAnchor: [width / 2, height],
    tooltipAnchor: [
      Math.sin((tilt * Math.PI) / 180) * height,
      -Math.cos((tilt * Math.PI) / 180) * height,
    ],
  });
};

export function clusterMarker(map: L.Map, place: Pin, count: number) {
  const cluster = L.marker([place.latitude, place.longitude], {
    icon: clusterIcon(count, place.recent === true),
    title: place.name,
    alt: place.name,
  });
  cluster.on("click", () => {
    const worlds = cluster.getLatLng().lng - place.longitude;
    const box =
      place.box &&
      L.latLngBounds([place.box[0], place.box[1] + worlds], [place.box[2], place.box[3] + worlds]);
    const zoom = Math.min(
      map.getMaxZoom(),
      Math.max(
        map.getZoom() + 2,
        box ? map.getBoundsZoom(box, false, map.getSize().multiplyBy(0.4)) : 0,
      ),
    );
    map.flyTo(box?.getCenter() ?? cluster.getLatLng(), zoom, {
      duration: Math.min(1.5, (zoom - map.getZoom()) / 4),
    });
  });
  return cluster;
}

export function placeMarker(
  map: L.Map,
  place: Pin,
  picked: boolean,
  draggable: boolean,
  tilt: number,
) {
  const marker = L.marker([place.latitude, place.longitude], {
    icon: pinIcon(
      picked,
      Boolean(place.picture),
      tilt,
      place.spot === true,
      place.marked === true,
      place.recent === true,
    ),
    alt: place.name,
    draggable,
    zIndexOffset: picked ? 1000 : place.marked ? 2000 : 0,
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
  const pin = pinHeight(picked, place.spot === true);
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
  let built: HTMLElement | undefined;
  const content = () => {
    if (built) {
      return built;
    }
    const preview = document.createElement("div");
    built = preview;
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
      const initial = document.createElement("b");
      initial.textContent = place.detail.slice(0, 1).toUpperCase();
      if (place.avatar) {
        const avatar = document.createElement("img");
        avatar.alt = "";
        avatar.referrerPolicy = "no-referrer";
        avatar.onerror = () => avatar.replaceWith(initial);
        avatar.src = place.avatar;
        detail.prepend(avatar);
      } else {
        detail.prepend(initial);
      }
      if (place.verified) {
        detail.append(verifiedMark());
      }
      preview.append(detail);
    }
    return preview;
  };
  const options: L.TooltipOptions = { direction: "top", className: "place-preview", opacity: 1 };
  if (matchMedia("(hover: hover)").matches) {
    marker.on("mouseover", position);
    marker.bindTooltip(content, options);
    marker.on("click", (event) => {
      if (event.originalEvent.type === "click") {
        marker.getElement()?.blur();
      }
    });
  }
  return marker;
}
