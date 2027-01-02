import type { CustomLayerInterface, Map as GlMap } from "maplibre-gl";
import { worldSpot } from "../data/mapView";
import { glArray, glProgram, highLow } from "./mapGl";
import type { Paint } from "./placeFog";

export type Dot = {
  id: string;
  latitude: number;
  longitude: number;
  spacing: number;
  accent?: string;
};

type Placed = Dot & { x: number; y: number };

const sizeAt = (spacing: number, zoom: number) =>
  Math.max(0.5, Math.min(1, (spacing * 2 ** (zoom - 7)) / 12));

export function placeDots(map: GlMap, colorOf: (accent: string) => Paint) {
  let dots: Placed[] = [];
  let changed = true;
  let drawing:
    | {
        shader: ReturnType<typeof glProgram>;
        points: ReturnType<typeof glArray>;
      }
    | undefined;

  const layer: CustomLayerInterface = {
    id: "dots",
    type: "custom",
    onAdd: (_, context) => {
      const gl = context as WebGL2RenderingContext;
      const shader = glProgram(
        gl,
        `layout(location = 0) in vec4 spot;
        layout(location = 1) in vec3 accent;
        layout(location = 2) in float spacing;
        uniform vec4 middle;
        uniform vec2 scale;
        uniform float zoomed;
        uniform float ratio;
        out vec3 color;
        out float size;
        void main() {
          vec2 away = (spot.xz - middle.xz) + (spot.yw - middle.yw);
          away.x -= round(away.x);
          size = clamp(spacing * zoomed / 12.0, 0.5, 1.0);
          color = accent;
          gl_Position = vec4(away * scale, 0, 1);
          gl_PointSize = 24.0 * size * ratio;
        }`,
        `precision highp float;
        in vec3 color;
        in float size;
        uniform highp float ratio;
        out vec4 drawn;
        void main() {
          float away = length(gl_PointCoord - 0.5) * 24.0;
          float soft = 0.5 / (size * ratio);
          float shadow = 0.4 * (1.0 - smoothstep(4.0, 11.0, away));
          float edge = 0.55 * (1.0 - smoothstep(-soft, soft, away - 6.0 - 1.0 / size));
          float ring = 1.0 - smoothstep(-soft, soft, away - 6.0);
          float disc = 1.0 - smoothstep(-soft, soft, away - 4.5);
          float dark = shadow + edge * (1.0 - shadow);
          drawn = vec4(mix(vec3(1), color, disc) * ring, ring + dark * (1.0 - ring));
        }`,
      );
      drawing = {
        shader,
        points: glArray(gl, [4, 3, 1]),
      };
      changed = true;
    },
    render: (context) => {
      if (!drawing || dots.length === 0) {
        return;
      }
      const gl = context as WebGL2RenderingContext;
      const { shader, points } = drawing;
      const { at } = shader;
      if (changed) {
        changed = false;
        points.fill(
          new Float32Array(
            dots.flatMap(({ x, y, accent = "", spacing }) => [
              ...highLow(x),
              ...highLow(y),
              ...colorOf(accent),
              spacing,
            ]),
          ),
        );
      }
      const { clientWidth, clientHeight, width } = map.getCanvas();
      const world = 512 * 2 ** map.getZoom();
      const centre = map.getCenter();
      const { x, y } = worldSpot(centre.lat, centre.lng);
      shader.use();
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.STENCIL_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform4f(at("middle"), ...highLow(x), ...highLow(y));
      gl.uniform2f(at("scale"), (2 * world) / clientWidth, (-2 * world) / clientHeight);
      gl.uniform1f(at("zoomed"), 2 ** (map.getZoom() - 7));
      gl.uniform1f(at("ratio"), width / clientWidth);
      points.draw(gl.POINTS, dots.length);
    },
    onRemove: () => {
      drawing?.points.remove();
      drawing?.shader.remove();
      drawing = undefined;
    },
  };

  const at = (point: { x: number; y: number }): string | null => {
    const zoom = map.getZoom();
    const world = 512 * 2 ** zoom;
    const { lat, lng } = map.getCenter();
    const middle = worldSpot(lat, lng);
    const { clientWidth, clientHeight } = map.getCanvas();
    let nearest = 10;
    let found: string | null = null;
    for (const dot of dots) {
      const across = dot.x - middle.x;
      const distance = Math.hypot(
        (across - Math.round(across)) * world + clientWidth / 2 - point.x,
        (dot.y - middle.y) * world + clientHeight / 2 - point.y,
      );
      if (distance > nearest) {
        continue;
      }
      const reach = Math.max(
        12 * sizeAt(dot.spacing, zoom),
        Math.min(20, dot.spacing * 2 ** (zoom - 7)),
      );
      if (distance <= reach / 2) {
        nearest = distance;
        found = dot.id;
      }
    }
    return found;
  };

  const recolor = () => {
    changed = true;
    map.triggerRepaint();
  };

  return {
    layer,
    at,
    recolor,
    show: (shown: Dot[]) => {
      dots = shown
        .map((dot) => ({ ...dot, ...worldSpot(dot.latitude, dot.longitude) }))
        .sort((first, second) => first.y - second.y);
      recolor();
    },
  };
}
