import type { StyleSpecification } from "maplibre-gl";
import { mapStyle, mapTiles } from "../data/links";

export const emptyStyle = (): StyleSpecification => ({ version: 8, sources: {}, layers: [] });

const openStreetMapCredit =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';

function rasterStyle(): StyleSpecification {
  const { url, attribution } = mapTiles();
  const credit = document.createElement("span");
  credit.textContent = attribution;
  const servers = url.includes("{s}") ? ["a", "b", "c"] : [""];
  return {
    version: 8,
    sources: {
      tiles: {
        type: "raster",
        tiles: servers.map((server) =>
          url.replace("{s}", server).replace("{r}", devicePixelRatio > 1 ? "@2x" : ""),
        ),
        tileSize: 256,
        maxzoom: 19,
        attribution: attribution ? credit.innerHTML : openStreetMapCredit,
      },
    },
    layers: [{ id: "tiles", type: "raster", source: "tiles" }],
  };
}

export async function baseStyle(): Promise<StyleSpecification> {
  const address = mapStyle();
  if (!address) {
    return rasterStyle();
  }
  const response = await fetch(address);
  if (!response.ok) {
    throw new Error(`No map style: ${response.status}`);
  }
  return response.json() as Promise<StyleSpecification>;
}
