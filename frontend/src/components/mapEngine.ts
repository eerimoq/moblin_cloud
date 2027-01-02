import "maplibre-gl/dist/maplibre-gl.css";
import { AttributionControl, Map as GlMap, setWorkerUrl, type MapOptions } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { baseStyle, emptyStyle } from "./baseLayer";

export { Marker } from "maplibre-gl";

setWorkerUrl(new URL(workerUrl, location.href).href);

export function createMap(
  container: HTMLElement,
  label: string,
  options: Omit<MapOptions, "container" | "style">,
) {
  const map = new GlMap({
    container,
    style: emptyStyle(),
    maxZoom: 18,
    maxPitch: 0,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    doubleClickZoom: false,
    trackResize: false,
    attributionControl: false,
    canvasContextAttributes: { antialias: true },
    locale: { "Map.Title": label },
    ...options,
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.scrollZoom.setWheelZoomRate(1 / 100);
  map.addControl(new AttributionControl({ compact: false }), "bottom-right");
  let removed = false;
  map.once("remove", () => (removed = true));
  baseStyle()
    .then((style) => {
      if (!removed) {
        map.setStyle(style, { diff: false });
      }
    })
    .catch(() => {});
  return map;
}
