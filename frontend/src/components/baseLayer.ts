import L from "leaflet";
import { mapStyle, mapTiles } from "../data/links";

const drawsVectors = () => {
  const context = document.createElement("canvas").getContext("webgl2");
  context?.getExtension("WEBGL_lose_context")?.loseContext();
  return context !== null;
};

export function addRasterLayer(map: L.Map) {
  const tiles = mapTiles();
  const credit = document.createElement("span");
  credit.textContent = tiles.attribution;
  L.tileLayer(tiles.url, {
    maxZoom: 19,
    attribution: tiles.attribution
      ? credit.innerHTML
      : '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
  }).addTo(map);
}

export function addBaseLayer(map: L.Map) {
  const style = mapStyle();
  if (!style || !drawsVectors()) {
    addRasterLayer(map);
    return;
  }
  let removed = false;
  map.on("unload", () => (removed = true));
  import("./vectorLayer")
    .then(({ addVectorLayer }) => {
      if (!removed) {
        addVectorLayer(map, style);
      }
    })
    .catch(() => {
      if (!removed) {
        addRasterLayer(map);
      }
    });
}
