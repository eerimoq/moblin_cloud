import { tileAt, type Spot, type View } from "./places";

const highest = 85.0511;
const tileSize = 256;

export const worldSpot = (latitude: number, longitude: number) =>
  tileAt(Math.max(-highest, Math.min(highest, latitude)), longitude, 0);

export const spotAt = (x: number, y: number): Spot => ({
  latitude: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI,
  longitude: x * 360 - 180,
});

export const wrappedLongitude = (longitude: number) =>
  Math.abs(longitude) <= 180 ? longitude : longitude - Math.round(longitude / 360) * 360;

export const nearTo = (centre: number, longitude: number) =>
  longitude + Math.round((centre - longitude) / 360) * 360;

export const smallestZoom = (width: number, height: number) =>
  Math.log2(Math.max(width, height) / tileSize);

export function viewAround(centre: Spot, zoom: number, width: number, height: number): View {
  const world = tileSize * 2 ** zoom;
  const { x, y } = worldSpot(centre.latitude, centre.longitude);
  const northWest = spotAt(x - width / world / 2, Math.max(0, y - height / world / 2));
  const southEast = spotAt(x + width / world / 2, Math.min(1, y + height / world / 2));
  return {
    west: northWest.longitude,
    south: southEast.latitude,
    east: southEast.longitude,
    north: northWest.latitude,
  };
}

export const padded = (view: View, share: number): View => {
  const wide = (view.east - view.west) * share;
  const high = (view.north - view.south) * share;
  return {
    west: view.west - wide,
    south: view.south - high,
    east: view.east + wide,
    north: view.north + high,
  };
};

export const contains = (view: View, latitude: number, longitude: number) =>
  latitude >= view.south &&
  latitude <= view.north &&
  longitude >= view.west &&
  longitude <= view.east;

export function wrappedView(view: View): View {
  const whole = view.east - view.west >= 360;
  return {
    ...view,
    west: whole ? -180 : wrappedLongitude(view.west),
    east: whole ? 180 : wrappedLongitude(view.east),
  };
}

export const viewOf = (spots: Spot[], centre: number): View => {
  const latitudes = spots.map(({ latitude }) => latitude);
  const longitudes = spots.map(({ longitude }) => nearTo(centre, longitude));
  return {
    west: longitudes.reduce((least, longitude) => Math.min(least, longitude)),
    south: latitudes.reduce((least, latitude) => Math.min(least, latitude)),
    east: longitudes.reduce((most, longitude) => Math.max(most, longitude)),
    north: latitudes.reduce((most, latitude) => Math.max(most, latitude)),
  };
};

export function fitting(view: View, width: number, height: number) {
  const northWest = worldSpot(view.north, view.west);
  const southEast = worldSpot(view.south, view.east);
  return {
    centre: spotAt((northWest.x + southEast.x) / 2, (northWest.y + southEast.y) / 2),
    zoom: Math.log2(
      Math.min(width / (southEast.x - northWest.x), height / (southEast.y - northWest.y)) /
        tileSize,
    ),
  };
}

export function stillTiles(view: View, width: number, height: number) {
  const { centre, zoom } = fitting(view, width, height);
  const z = Math.max(0, Math.min(19, Math.ceil(zoom)));
  const count = 2 ** z;
  const size = tileSize * 2 ** (zoom - z);
  const { x, y } = worldSpot(centre.latitude, centre.longitude);
  const left = width / 2 - x * count * size;
  const top = height / 2 - y * count * size;
  const tiles = [];
  for (
    let row = Math.max(0, Math.floor(-top / size));
    row < count && top + row * size < height;
    row++
  ) {
    for (let column = Math.floor(-left / size); left + column * size < width; column++) {
      tiles.push({
        z,
        x: ((column % count) + count) % count,
        y: row,
        left: ((left + column * size) / width) * 100,
        top: ((top + row * size) / height) * 100,
        width: (size / width) * 100,
        height: (size / height) * 100,
      });
    }
  }
  return tiles;
}
