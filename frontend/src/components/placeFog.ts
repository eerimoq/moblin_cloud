import type { CustomLayerInterface, Map as GlMap } from "maplibre-gl";
import { worldSpot } from "../data/mapView";
import type { Outline } from "../data/places";
import { glArray, glProgram, highLow } from "./mapGl";

export type Paint = [number, number, number];

export function placeFog(map: GlMap, paint: () => { color: Paint; opacity: number }) {
  let triangles = new Float32Array();
  let changed = true;
  let drawing:
    | {
        shader: ReturnType<typeof glProgram>;
        lands: ReturnType<typeof glArray>;
        screen: ReturnType<typeof glArray>;
      }
    | undefined;

  const layer: CustomLayerInterface = {
    id: "fog",
    type: "custom",
    onAdd: (_, context) => {
      const gl = context as WebGL2RenderingContext;
      const shader = glProgram(
        gl,
        `layout(location = 0) in vec4 spot;
        uniform vec4 middle;
        uniform vec2 scale;
        uniform bool whole;
        void main() {
          vec2 away = (spot.xz - middle.xz) + (spot.yw - middle.yw);
          gl_Position = whole ? vec4(spot.xy, 0, 1) : vec4(away * scale, 0, 1);
        }`,
        `precision mediump float;
        uniform vec4 color;
        out vec4 drawn;
        void main() {
          drawn = color;
        }`,
      );
      const screen = glArray(gl, [4]);
      screen.fill(new Float32Array([-1, -1, 0, 0, 3, -1, 0, 0, -1, 3, 0, 0]));
      drawing = {
        shader,
        lands: glArray(gl, [4]),
        screen,
      };
      changed = true;
    },
    render: (context) => {
      if (!drawing || triangles.length === 0) {
        return;
      }
      const gl = context as WebGL2RenderingContext;
      const { shader, lands, screen } = drawing;
      const { at } = shader;
      if (changed) {
        changed = false;
        lands.fill(triangles);
      }
      const { clientWidth, clientHeight } = map.getCanvas();
      const world = 512 * 2 ** map.getZoom();
      const centre = map.getCenter();
      const { x, y } = worldSpot(centre.lat, centre.lng);
      shader.use();
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.STENCIL_TEST);
      gl.stencilMask(0xff);
      gl.clearStencil(0);
      gl.clear(gl.STENCIL_BUFFER_BIT);
      gl.colorMask(false, false, false, false);
      gl.stencilFunc(gl.ALWAYS, 0, 0xff);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT);
      gl.uniform1i(at("whole"), 0);
      gl.uniform2f(at("scale"), (2 * world) / clientWidth, (-2 * world) / clientHeight);
      const half = clientWidth / world / 2;
      for (let copy = Math.floor(x - half); copy <= Math.floor(x + half); copy++) {
        gl.uniform4f(at("middle"), ...highLow(x - copy), ...highLow(y));
        lands.draw(gl.TRIANGLES, triangles.length / 4);
      }
      const { color, opacity } = paint();
      gl.colorMask(true, true, true, true);
      gl.stencilFunc(gl.EQUAL, 0, 0xff);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1i(at("whole"), 1);
      const [red, green, blue] = color.map((part) => part * opacity);
      gl.uniform4f(at("color"), red, green, blue, opacity);
      screen.draw(gl.TRIANGLES, 3);
    },
    onRemove: () => {
      drawing?.lands.remove();
      drawing?.screen.remove();
      drawing?.shader.remove();
      drawing = undefined;
    },
  };

  return {
    layer,
    show: (visited: Outline) => {
      const spots: number[] = [];
      for (const ring of visited.flat()) {
        const corners = ring.map(([latitude, longitude]) => {
          const { x, y } = worldSpot(latitude, longitude);
          return [...highLow(x), ...highLow(y)];
        });
        for (let index = 1; index < corners.length - 1; index++) {
          spots.push(...corners[0], ...corners[index], ...corners[index + 1]);
        }
      }
      triangles = new Float32Array(spots);
      changed = true;
      map.triggerRepaint();
    },
  };
}
