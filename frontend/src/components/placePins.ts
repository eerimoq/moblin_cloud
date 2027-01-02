import { countText, type Face, type Pin } from "../data/places";
import { isColor } from "../data/remoteControl";
import { t } from "../i18n";
import { verifiedCheck, verifiedDisc } from "./VerifiedBadge";

export type Preview = {
  content: (resized: () => void) => HTMLElement;
  above: [number, number];
  below: number;
  reach: number;
  needed: number;
};

export type PinParts = {
  element: HTMLElement;
  anchor: "bottom" | "center";
  opacity: number;
  lift: number;
};

const pinElement = (
  className: string,
  content: string | HTMLElement,
  width: number,
  height: number,
) => {
  const element = document.createElement("div");
  element.className = className;
  element.style.width = `${width}px`;
  element.style.height = `${height}px`;
  if (typeof content === "string") {
    element.innerHTML = content;
  } else {
    element.append(content);
  }
  return element;
};

const pinTop = (tilt: number, height: number): [number, number] => [
  Math.sin((tilt * Math.PI) / 180) * height,
  -Math.cos((tilt * Math.PI) / 180) * height,
];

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
  return pinElement(
    [
      "place-pin",
      selected && "place-pin-selected",
      recent && "place-pin-recent",
      live && "place-pin-live",
    ]
      .filter(Boolean)
      .join(" "),
    `${live ? liveIcon().outerHTML : ""}<svg viewBox="-1 -1 26 34" width="${width}" height="${height}" style="transform:rotate(${tilt}deg)" aria-hidden="true">${shadow}${selected ? `<path class="place-pin-outline" d="${pinShape}"/>` : ""}<path d="${pinShape}" fill="currentColor" stroke="white" stroke-width="1.5"/>${picture ? '<path d="M7.5 7.5h1.7l1-1.7h3.6l1 1.7h1.7a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 15V9a1.5 1.5 0 0 1 1.5-1.5z" fill="white"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/>' : '<circle cx="12" cy="12" r="4.5" fill="white"/>'}</svg>`,
    width,
    height,
  );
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

const streamerLine = (name: string, place: Pin) => {
  const line = document.createElement("span");
  line.append(faceOf(name, place.avatar), name);
  if (place.verified) {
    line.append(verifiedMark());
  }
  return line;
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

const decoded = new Set<string>();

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
  const picture = faceOf(owner, avatar);
  face.append(picture);
  if (picture instanceof HTMLImageElement && !decoded.has(picture.src)) {
    badge.style.visibility = "hidden";
    const show = () => {
      badge.style.visibility = "";
      clearTimeout(late);
    };
    const late = setTimeout(show, 300);
    picture.decode().then(() => {
      decoded.add(picture.src);
      show();
    }, show);
  }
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
  return pinElement(
    [
      "place-pin place-badge",
      selected && "place-pin-selected",
      recent && "place-pin-recent",
      live && "place-pin-live",
    ]
      .filter(Boolean)
      .join(" "),
    badge,
    size,
    height,
  );
};

const labelled = (element: HTMLElement, name: string, title: boolean) => {
  element.tabIndex = 0;
  element.role = "button";
  element.ariaLabel = name;
  if (title) {
    element.title = name;
  }
  return element;
};

export function clusterPin(place: Pin): PinParts {
  const members = place.members;
  const count = place.count ?? members?.length ?? 0;
  const size = clusterSize(count, place.face);
  const content = clusterContent(count, place.face);
  if (members) {
    const streams = document.createElement("strong");
    streams.className = "place-live-count";
    streams.innerHTML = liveIcon().innerHTML;
    streams.append(String(members.length));
    content.append(streams);
  }
  return {
    element: labelled(pinElement(clusterClass(place), content, size, size), place.name, true),
    anchor: "center",
    opacity: 1,
    lift: members ? 500 : 0,
  };
}

const looksOf = (place: Pin, picked: boolean) => {
  const spot = place.spot === true;
  return {
    spot,
    owner: spot ? undefined : place.owner,
    selected: spot ? place.marked === true : picked,
    live: !spot && place.live === true,
    latest: !spot && place.latest === true,
  };
};

export function placePin(place: Pin, picked: boolean, tilt: number, spread: number): PinParts {
  const { spot, owner, selected, live, latest } = looksOf(place, picked);
  const recent = place.recent === true;
  const element =
    owner !== undefined
      ? badgeIcon(selected, owner, place.avatar, tilt, spread, recent, live, latest)
      : pinIcon(selected, Boolean(place.picture), tilt, spot, recent, live, latest);
  if (place.accent) {
    element.dataset.accent = isColor(place.accent) ? "custom" : place.accent;
    if (isColor(place.accent)) {
      element.style.setProperty("--accent", place.accent);
    }
  }
  return {
    element: labelled(element, place.name, false),
    anchor: "bottom",
    opacity: place.dim && !picked && !live ? 0.5 : 1,
    lift: picked ? 1000 : place.marked ? 2000 : latest ? 750 : live ? 500 : 0,
  };
}

function livePreview(place: Pin, members: Pin[]): Preview {
  const size = clusterSize(place.count ?? members.length, place.face);
  const listed = members.length > 6 ? members.slice(0, 5) : members;
  const lines = 1 + listed.length + (listed.length < members.length ? 1 : 0) + (place.rest ? 1 : 0);
  const content = () => {
    const preview = document.createElement("div");
    const now = document.createElement("span");
    now.append(liveLabel(), t("{count} streaming now", { count: String(members.length) }));
    preview.append(now);
    for (const member of listed) {
      preview.append(streamerLine(member.owner ?? member.name, member));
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
  return {
    content,
    above: [0, -size / 2],
    below: size / 2,
    reach: size / 2,
    needed: 16 + 26 * lines,
  };
}

export function pinPreview(
  place: Pin,
  picked: boolean,
  tilt: number,
  spread: number,
  dot: boolean,
): Preview | null {
  if (place.members) {
    return livePreview(place, place.members);
  }
  if (place.count !== undefined) {
    return null;
  }
  const { spot, owner, selected, live, latest } = looksOf(place, picked);
  const height = dot
    ? 8
    : owner !== undefined
      ? badgeHeight(selected, latest, spread)
      : pinHeight(selected, spot, latest);
  return {
    content: (resized) => {
      const preview = document.createElement("div");
      if (place.picture) {
        const picture = document.createElement("img");
        picture.alt = "";
        picture.referrerPolicy = "no-referrer";
        picture.onerror = () => picture.remove();
        picture.onload = resized;
        picture.src = place.picture;
        preview.append(picture);
      }
      const name = document.createElement("span");
      name.textContent = place.name;
      preview.append(name);
      if (owner !== undefined) {
        preview.append(streamerLine(owner, place));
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
    },
    above: dot ? [0, -8] : pinTop(tilt, height),
    below: dot ? 8 : 0,
    reach: height,
    needed: place.picture ? 220 : 70,
  };
}

export function placePreview(container: HTMLElement) {
  let open: { preview: Preview; element: HTMLElement; needed: number } | undefined;
  let point = { x: 0, y: 0 };
  const put = () => {
    if (!open) {
      return;
    }
    const { preview, element, needed } = open;
    const { clientWidth, clientHeight } = container;
    const up =
      point.y - preview.reach >= needed || point.y - preview.reach > clientHeight - point.y;
    const [aside, above] = preview.above;
    const x = Math.max(110, Math.min(clientWidth - 110, point.x + aside));
    const y = up ? point.y + above - 6 : point.y + preview.below + 6;
    element.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, ${up ? "-100%" : "0"})`;
  };
  const hide = () => {
    open?.element.remove();
    open = undefined;
  };
  return {
    hide,
    move: (to: { x: number; y: number }) => {
      point = to;
      put();
    },
    show: (preview: Preview, at: { x: number; y: number }) => {
      hide();
      point = at;
      const element = document.createElement("div");
      element.className = "place-preview";
      const made = { preview, element, needed: preview.needed };
      element.append(
        preview.content(() => {
          made.needed = element.offsetHeight + 12;
          put();
        }),
      );
      open = made;
      container.append(element);
      put();
    },
  };
}
