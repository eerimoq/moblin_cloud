import "maplibre-gl/dist/maplibre-gl.css";
import { MaplibreGL } from "@maplibre/maplibre-gl-leaflet";
import type L from "leaflet";
import { setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";

setWorkerUrl(new URL(workerUrl, location.href).href);

const link = (url: string, name: string) =>
  `<a href="${url}" target="_blank" rel="noopener">${name}</a>`;

type Internals = {
  _glMap: { resize: () => void };
  _resizeContainer: () => void;
  _update: () => void;
};

const VectorLayer = MaplibreGL.extend({
  _resize(this: Internals) {
    this._resizeContainer();
    this._glMap.resize();
    this._update();
  },
}) as unknown as typeof MaplibreGL;

export function addVectorLayer(map: L.Map, style: string) {
  const layer = new VectorLayer({
    style,
    interactive: false,
    updateInterval: 0,
    attributionControl: {
      customAttribution: [
        link("https://openfreemap.org", "OpenFreeMap"),
        link("https://www.openmaptiles.org/", "&copy; OpenMapTiles"),
        `Data from ${link("https://www.openstreetmap.org/copyright", "OpenStreetMap")}`,
      ].join(" "),
    },
  } as ConstructorParameters<typeof MaplibreGL>[0]);
  layer.addTo(map);
  layer.getMaplibreMap().setTransformConstrain((center, zoom) => ({ center: center.wrap(), zoom }));
  const redraw = () => layer.getMaplibreMap().redraw();
  map.on("move zoomend resize", redraw);
  layer.on("remove", () => map.off("move zoomend resize", redraw));
}
