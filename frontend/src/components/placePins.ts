import L from "leaflet";
import { countText, type Face, type Pin } from "../data/places";
import { isColor } from "../data/remoteControl";
import { t } from "../i18n";
import { verifiedCheck, verifiedDisc } from "./VerifiedBadge";

const liveLabel = () => {
  const label = document.createElement("strong");
  label.className = "place-live-label";
  label.textContent = t("Live");
  return label;
};

const liveIcon = () => {
  const icon = document.createElement("span");
  icon.className = "place-live-icon";
  icon.innerHTML =
    '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2.5 1.2 9 5l-6.5 3.8z" fill="white"/></svg>';
  return icon;
};

const restLine = (rest: number) => {
  const line = document.createElement("span");
  line.textContent =
    rest === 1
      ? t("1 more place nearby")
      : t("{count} more places nearby", { count: countText(rest) });
  return line;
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

const clusterSize = (count: number, face: Face | undefined) =>
  face
    ? count < 10
      ? 28
      : 34
    : Math.round(28 + (16 * Math.log(Math.min(count, 100) / 2)) / Math.log(50));

const clusterClass = (place: Pin) =>
  [
    "place-cluster",
    place.face && "place-cluster-face",
    place.members && "place-cluster-live",
    place.recent && "place-cluster-recent",
  ]
    .filter(Boolean)
    .join(" ");

const clusterContent = (count: number, face: Face | undefined) => {
  const content = document.createElement("div");
  if (face) {
    const frame = document.createElement("em");
    frame.append(faceOf(face.name, face.avatar));
    content.append(frame);
  }
  const total = document.createElement("span");
  total.textContent = countText(count);
  content.append(total);
  return content;
};

const clusterIcon = (place: Pin, count: number) => {
  const size = clusterSize(count, place.face);
  return L.divIcon({
    className: clusterClass(place),
    html: clusterContent(count, place.face),
    iconSize: [size, size],
  });
};

const dotIcon = (spacing: number) => {
  const dot = document.createElement("div");
  dot.style.setProperty("--spacing", String(spacing));
  return L.divIcon({
    className: "place-dot",
    html: dot,
    iconSize: [20, 20],
    tooltipAnchor: [0, -8],
  });
};

const pinHeight = (selected: boolean, spot: boolean, latest: boolean) =>
  spot ? (selected ? 36 : 24) : selected ? 48 : latest ? 42 : 32;

const pinShape = "M12 0C5.4 0 0 5.4 0 12c0 9 12 20 12 20s12-11 12-20C24 5.4 18.6 0 12 0z";

const pinIcon = (
  selected: boolean,
  picture: boolean,
  tilt: number,
  spot: boolean,
  recent: boolean,
  live: boolean,
  latest: boolean,
) => {
  const height = pinHeight(selected, spot, latest);
  const width = height * 0.75;
  const turn = (tilt * Math.PI) / 180;
  const edge = selected ? 5.5 : 1.5;
  const shadow = `<g class="place-pin-shadow" transform="translate(${Math.sin(turn)} ${Math.cos(turn)})" fill="none" stroke="black" stroke-linejoin="round"><path d="${pinShape}" stroke-width="${edge + 6.5}" opacity="0.04"/><path d="${pinShape}" stroke-width="${edge + 4}" opacity="0.08"/><path d="${pinShape}" stroke-width="${edge + 2}" opacity="0.11"/><path d="${pinShape}" fill="black" stroke-width="${edge}" opacity="0.15"/></g>`;
  return L.divIcon({
    className: [
      "place-pin",
      selected && "place-pin-selected",
      recent && "place-pin-recent",
      live && "place-pin-live",
    ]
      .filter(Boolean)
      .join(" "),
    html: `${live ? liveIcon().outerHTML : ""}<svg viewBox="-1 -1 26 34" width="${width}" height="${height}" style="transform:rotate(${tilt}deg)" aria-hidden="true">${shadow}${selected ? `<path class="place-pin-outline" d="${pinShape}"/>` : ""}<path d="${pinShape}" fill="currentColor" stroke="white" stroke-width="1.5"/>${picture ? '<path d="M7.5 7.5h1.7l1-1.7h3.6l1 1.7h1.7a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 15V9a1.5 1.5 0 0 1 1.5-1.5z" fill="white"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/>' : '<circle cx="12" cy="12" r="4.5" fill="white"/>'}</svg>`,
    iconSize: [width, height],
    iconAnchor: [width / 2, height],
    tooltipAnchor: [
      Math.sin((tilt * Math.PI) / 180) * height,
      -Math.cos((tilt * Math.PI) / 180) * height,
    ],
  });
};

const faceOf = (name: string, avatar: string | undefined) => {
  const initial = document.createElement("b");
  initial.textContent = name.slice(0, 1).toUpperCase();
  if (!avatar) {
    return initial;
  }
  const picture = document.createElement("img");
  picture.alt = "";
  picture.referrerPolicy = "no-referrer";
  picture.onerror = () => picture.replaceWith(initial);
  picture.src = avatar;
  return picture;
};

const badgeSize = (selected: boolean, latest: boolean) => (selected ? 44 : latest ? 38 : 28);

const badgeStem = (selected: boolean, latest: boolean, spread: number) => {
  if (spread === 0) {
    return 0;
  }
  const size = badgeSize(selected, latest);
  const radius = (size / 2 + 2) / Math.sin((spread * Math.PI) / 360);
  return Math.max(0, Math.round(radius - size * Math.SQRT1_2));
};

const badgeHeight = (selected: boolean, latest: boolean, spread: number) =>
  Math.round(badgeSize(selected, latest) * (0.5 + Math.SQRT1_2)) +
  badgeStem(selected, latest, spread);

const badgeIcon = (
  selected: boolean,
  owner: string,
  avatar: string | undefined,
  tilt: number,
  spread: number,
  recent: boolean,
  live: boolean,
  latest: boolean,
) => {
  const size = badgeSize(selected, latest);
  const height = badgeHeight(selected, latest, spread);
  const badge = document.createElement("div");
  badge.style.transform = `rotate(${tilt}deg)`;
  const head = document.createElement("span");
  head.style.transform = `rotate(${-tilt}deg)`;
  const drop = document.createElement("em");
  drop.style.transform = `rotate(${tilt - 45}deg)`;
  const turn = ((tilt - 45) * Math.PI) / 180;
  drop.style.setProperty("--shadow", `${Math.sin(turn)}px ${Math.cos(turn)}px`);
  const face = document.createElement("span");
  face.style.transform = `rotate(${45 - tilt}deg)`;
  face.append(faceOf(owner, avatar));
  drop.append(face);
  head.append(drop);
  if (live) {
    head.append(liveIcon());
  }
  badge.append(head);
  const stem = badgeStem(selected, latest, spread);
  if (stem > 0) {
    const line = document.createElement("i");
    line.style.height = `${stem}px`;
    line.style.marginTop = `${Math.round(size * (Math.SQRT1_2 - 0.5)) - 1}px`;
    badge.append(line);
  }
  return L.divIcon({
    className: [
      "place-pin place-badge",
      selected && "place-pin-selected",
      recent && "place-pin-recent",
      live && "place-pin-live",
    ]
      .filter(Boolean)
      .join(" "),
    html: badge,
    iconSize: [size, height],
    iconAnchor: [size / 2, height],
    tooltipAnchor: [
      Math.sin((tilt * Math.PI) / 180) * height,
      -Math.cos((tilt * Math.PI) / 180) * height,
    ],
  });
};

function steadyMarker(spot: L.LatLngExpression, options: L.MarkerOptions) {
  const marker = L.marker(spot, options);
  const internals = marker as unknown as {
    _setPos: (pos: L.Point) => void;
    _zIndex: number;
    _resetZIndex: () => void;
  };
  const setPos = internals._setPos.bind(marker);
  internals._setPos = (pos) => {
    setPos(pos);
    internals._zIndex =
      Math.round(L.CRS.EPSG3857.latLngToPoint(marker.getLatLng(), 10).y) +
      (marker.options.zIndexOffset ?? 0) * 1024;
    internals._resetZIndex();
  };
  return marker;
}

function zoomInto(
  map: L.Map,
  marker: L.Marker,
  place: Pin,
  onAim: (bounds: L.LatLngBounds, zoom: number) => void,
) {
  const worlds = marker.getLatLng().lng - place.longitude;
  const box =
    place.box &&
    L.latLngBounds([place.box[0], place.box[1] + worlds], [place.box[2], place.box[3] + worlds]);
  const zoom = Math.min(
    map.getMaxZoom(),
    box
      ? Math.max(
          map.getZoom(),
          map.getBoundsZoom(box, false, map.getSize().multiplyBy(0.4)),
          Math.min(
            map.getZoom() + 0.5,
            map.getBoundsZoom(box, false, map.getSize().multiplyBy(0.2)),
          ),
        )
      : map.getZoom() + 2,
  );
  const centre = box?.getCenter() ?? marker.getLatLng();
  const middle = map.project(centre, zoom);
  const half = map.getSize().divideBy(2);
  onAim(
    L.latLngBounds(
      map.unproject(middle.subtract(half), zoom),
      map.unproject(middle.add(half), zoom),
    ),
    zoom,
  );
  map.flyTo(centre, zoom, {
    duration: Math.min(1.5, (zoom - map.getZoom()) / 4),
  });
}

const placePreview = (map: L.Map, marker: L.Marker, top: number, below: number, needed: number) => {
  const preview = marker.getTooltip();
  if (!preview) {
    return;
  }
  const point = map.latLngToContainerPoint(marker.getLatLng());
  const size = map.getSize();
  const above = point.y - top >= needed || point.y - top > size.y - point.y;
  preview.options.direction = above ? "top" : "bottom";
  preview.options.offset = L.point(
    Math.max(110 - point.x, Math.min(0, size.x - 110 - point.x)),
    above ? 0 : below,
  );
};

export function liveGroupMarker(
  map: L.Map,
  place: Pin,
  onAim: (bounds: L.LatLngBounds, zoom: number) => void,
) {
  const members = place.members ?? [];
  const count = place.count ?? members.length;
  const size = clusterSize(count, place.face);
  const group = clusterContent(count, place.face);
  const streams = document.createElement("strong");
  streams.className = "place-live-count";
  streams.innerHTML = liveIcon().innerHTML;
  streams.append(String(members.length));
  group.append(streams);
  const marker = steadyMarker([place.latitude, place.longitude], {
    icon: L.divIcon({
      className: clusterClass(place),
      html: group,
      iconSize: [size, size],
      tooltipAnchor: [0, -size / 2],
    }),
    title: place.name,
    alt: place.name,
    zIndexOffset: 500,
  });
  marker.on("click", () => zoomInto(map, marker, place, onAim));
  if (!matchMedia("(hover: hover)").matches) {
    return marker;
  }
  const listed = members.length > 6 ? members.slice(0, 5) : members;
  const lines = 1 + listed.length + (listed.length < members.length ? 1 : 0) + (place.rest ? 1 : 0);
  marker.on("mouseover", () => placePreview(map, marker, size / 2, size, 16 + 26 * lines));
  const content = () => {
    const preview = document.createElement("div");
    const now = document.createElement("span");
    now.append(liveLabel(), t("{count} streaming now", { count: String(members.length) }));
    preview.append(now);
    for (const member of listed) {
      const line = document.createElement("span");
      line.textContent = member.detail ?? member.name;
      line.prepend(faceOf(member.detail ?? member.name, member.avatar));
      if (member.verified) {
        line.append(verifiedMark());
      }
      preview.append(line);
    }
    if (listed.length < members.length) {
      const more = document.createElement("span");
      more.textContent = t("And {count} more", { count: String(members.length - listed.length) });
      preview.append(more);
    }
    if (place.rest) {
      preview.append(restLine(place.rest));
    }
    return preview;
  };
  marker.bindTooltip(content, { direction: "top", className: "place-preview", opacity: 1 });
  return marker;
}

export function clusterMarker(
  map: L.Map,
  place: Pin,
  count: number,
  onAim: (bounds: L.LatLngBounds, zoom: number) => void,
) {
  const cluster = steadyMarker([place.latitude, place.longitude], {
    icon: clusterIcon(place, count),
    title: place.name,
    alt: place.name,
  });
  cluster.on("click", () => zoomInto(map, cluster, place, onAim));
  return cluster;
}

export function placeMarker(
  map: L.Map,
  place: Pin,
  picked: boolean,
  draggable: boolean,
  tilt: number,
  spread: number,
  dot: number | undefined,
) {
  const spot = place.spot === true;
  const owner = spot ? undefined : place.owner;
  const selected = spot ? place.marked === true : picked;
  const live = !spot && place.live === true;
  const latest = !spot && place.latest === true;
  const marker = steadyMarker([place.latitude, place.longitude], {
    icon:
      dot !== undefined
        ? dotIcon(dot)
        : owner !== undefined
          ? badgeIcon(
              selected,
              owner,
              place.avatar,
              tilt,
              spread,
              place.recent === true,
              live,
              latest,
            )
          : pinIcon(
              selected,
              Boolean(place.picture),
              tilt,
              spot,
              place.recent === true,
              live,
              latest,
            ),
    alt: place.name,
    draggable,
    zIndexOffset:
      dot !== undefined
        ? -500
        : picked
          ? 1000
          : place.marked
            ? 2000
            : latest
              ? 750
              : live
                ? 500
                : 0,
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
  const pin =
    dot !== undefined
      ? 8
      : owner !== undefined
        ? badgeHeight(selected, latest, spread)
        : pinHeight(selected, spot, latest);
  let needed = place.picture ? 220 : 70;
  const position = () => placePreview(map, marker, pin, dot !== undefined ? 16 : pin, needed);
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
      detail.prepend(faceOf(place.detail, place.avatar));
      if (place.verified) {
        detail.append(verifiedMark());
      }
      preview.append(detail);
    }
    if (live) {
      const now = document.createElement("span");
      now.append(liveLabel(), t("Streaming here now"));
      preview.append(now);
    }
    if (place.recent) {
      const recent = document.createElement("span");
      recent.textContent = t("Updated today");
      preview.append(recent);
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
