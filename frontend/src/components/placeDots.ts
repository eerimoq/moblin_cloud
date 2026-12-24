import L from "leaflet";
import { isColor } from "../data/remoteControl";

export type Dot = {
  id: string;
  latitude: number;
  longitude: number;
  spacing: number;
  accent?: string;
};

type Placed = Dot & { x: number; y: number };

const crs = L.CRS.EPSG3857;
const worldWidth = 256;

const dotSize = (spacing: number, zoom: number) =>
  Math.max(0.5, Math.min(1, (spacing * 2 ** (zoom - 8)) / 12));

export function placeDots(map: L.Map, container: HTMLElement) {
  const canvas = L.DomUtil.create("canvas", "place-dots", map.getPane("shadowPane"));
  const context = canvas.getContext("2d");
  const probe = L.DomUtil.create("span", "place-dots-color", container);
  const colors = new Map<string, string>();
  const sprites = new Map<string, HTMLCanvasElement>();
  let dots: Placed[] = [];
  let ratio = 1;

  const colorOf = (accent = "") => {
    let color = colors.get(accent);
    if (color === undefined) {
      probe.dataset.accent = isColor(accent) ? "custom" : accent;
      probe.style.setProperty("--accent", accent);
      color = getComputedStyle(probe).color;
      colors.set(accent, color);
    }
    return color;
  };

  const spriteOf = (color: string, size: number) => {
    const step = Math.round(size * 24);
    const key = `${step} ${color}`;
    const known = sprites.get(key);
    if (known) {
      return known;
    }
    const scale = (step / 24) * ratio;
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = Math.ceil(12 * scale) * 2;
    const pen = sprite.getContext("2d");
    if (pen) {
      const disc = (radius: number, fill: string) => {
        pen.fillStyle = fill;
        pen.beginPath();
        pen.arc(0, 0, radius, 0, 2 * Math.PI);
        pen.fill();
      };
      pen.translate(sprite.width / 2, sprite.height / 2);
      pen.scale(scale, scale);
      pen.shadowColor = "rgb(0 0 0 / 0.4)";
      pen.shadowBlur = 4 * scale;
      disc(7, "black");
      pen.shadowColor = "transparent";
      pen.globalCompositeOperation = "destination-out";
      disc(6 + 24 / step, "black");
      pen.globalCompositeOperation = "source-over";
      disc(6 + 24 / step, "rgb(0 0 0 / 0.55)");
      disc(6, "white");
      disc(6 - Math.floor(1.5 * ratio) / ratio, color);
    }
    sprites.set(key, sprite);
    return sprite;
  };

  const projection = () => {
    const middle = crs.latLngToPoint(map.getCenter(), 0);
    const scale = 2 ** map.getZoom();
    const half = map.getSize().divideBy(2);
    return (dot: Placed) => {
      const x = dot.x + Math.round((middle.x - dot.x) / worldWidth) * worldWidth;
      return { x: (x - middle.x) * scale + half.x, y: (dot.y - middle.y) * scale + half.y };
    };
  };

  const paint = () => {
    if (!context) {
      return;
    }
    if (dots.length === 0) {
      canvas.width = 0;
      return;
    }
    const { x: width, y: height } = map.getSize();
    if (ratio !== devicePixelRatio) {
      ratio = devicePixelRatio;
      sprites.clear();
    }
    const wide = Math.round(width * ratio);
    const high = Math.round(height * ratio);
    if (canvas.width !== wide || canvas.height !== high) {
      canvas.width = wide;
      canvas.height = high;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    } else {
      context.clearRect(0, 0, wide, high);
    }
    L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0]));
    const zoom = map.getZoom();
    const project = projection();
    for (const dot of dots) {
      const { x, y } = project(dot);
      if (x > -12 && y > -12 && x < width + 12 && y < height + 12) {
        const sprite = spriteOf(colorOf(dot.accent), dotSize(dot.spacing, zoom));
        context.drawImage(sprite, x * ratio - sprite.width / 2, y * ratio - sprite.height / 2);
      }
    }
  };

  const at = (point: L.Point): string | null => {
    const zoom = map.getZoom();
    const project = projection();
    let nearest = 10;
    let found: string | null = null;
    for (const dot of dots) {
      const { x, y } = project(dot);
      const distance = Math.hypot(x - point.x, y - point.y);
      if (distance > nearest) {
        continue;
      }
      const reach = Math.max(
        12 * dotSize(dot.spacing, zoom),
        Math.min(20, dot.spacing * 2 ** (zoom - 8)),
      );
      if (distance <= reach / 2) {
        nearest = distance;
        found = dot.id;
      }
    }
    return found;
  };

  const light = matchMedia("(prefers-color-scheme: light)");
  const recolor = () => {
    colors.clear();
    paint();
  };
  light.addEventListener("change", recolor);

  return {
    show: (shown: Dot[]) => {
      dots = shown
        .map((dot) => ({
          ...dot,
          ...crs.latLngToPoint(L.latLng(dot.latitude, dot.longitude), 0),
        }))
        .sort((first, second) => first.y - second.y);
    },
    paint,
    at,
    remove: () => {
      light.removeEventListener("change", recolor);
      canvas.remove();
      probe.remove();
    },
  };
}
