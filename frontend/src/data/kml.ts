import {
  attachment,
  cleanTags,
  isDay,
  placeLinksLimit,
  placeSpotsLimit,
  placeTagsLimit,
  tagKey,
  tagLength,
  type PlaceDetails,
  type PlaceLink,
  type PlaceSpot,
} from "./places";

type XmlElement = { name: string; attributes: Record<string, string>; children: XmlNode[] };

type XmlNode = XmlElement | string;

export class KmlError extends Error {}

const xmlEntities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

const htmlEntities: Record<string, string> = { ...xmlEntities, nbsp: " " };

function decoded(text: string, entities: Record<string, string>) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, name: string) => {
    if (name.startsWith("#")) {
      const code =
        name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    }
    return entities[name.toLowerCase()] ?? entity;
  });
}

function skipped(text: string, end: string, from: number) {
  const at = text.indexOf(end, from);
  if (at === -1) {
    throw new KmlError();
  }
  return at + end.length;
}

function tagEnd(text: string, from: number) {
  let quote: string | null = null;
  for (let at = from; at < text.length; at++) {
    const character = text[at];
    if (quote) {
      if (character === quote) {
        quote = null;
      }
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === ">") {
      return at;
    }
  }
  throw new KmlError();
}

const localName = (name: string) => name.slice(name.indexOf(":") + 1);

function parseXml(text: string): XmlElement {
  const root: XmlElement = { name: "", attributes: {}, children: [] };
  const stack = [root];
  let at = 0;
  while (at < text.length) {
    const top = stack[stack.length - 1];
    const open = text.indexOf("<", at);
    const end = open === -1 ? text.length : open;
    if (end > at) {
      top.children.push(decoded(text.slice(at, end), xmlEntities));
    }
    if (open === -1) {
      break;
    }
    if (text.startsWith("<!--", open)) {
      at = skipped(text, "-->", open + 4);
    } else if (text.startsWith("<![CDATA[", open)) {
      const close = text.indexOf("]]>", open + 9);
      if (close === -1) {
        throw new KmlError();
      }
      top.children.push(text.slice(open + 9, close));
      at = close + 3;
    } else if (text.startsWith("<?", open)) {
      at = skipped(text, "?>", open + 2);
    } else if (text.startsWith("<!", open)) {
      at = skipped(text, ">", open + 2);
    } else {
      const close = tagEnd(text, open + 1);
      const tag = text.slice(open + 1, close);
      if (tag.startsWith("/")) {
        if (stack.length === 1 || localName(tag.slice(1).trim()) !== top.name) {
          throw new KmlError();
        }
        stack.pop();
      } else {
        const closed = tag.endsWith("/");
        const body = closed ? tag.slice(0, -1) : tag;
        const name = /^[^\s/]+/.exec(body)?.[0];
        if (name === undefined) {
          throw new KmlError();
        }
        const attributes: Record<string, string> = {};
        for (const [, key, double, single] of body
          .slice(name.length)
          .matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
          attributes[localName(key)] = decoded(double ?? single, xmlEntities);
        }
        const element: XmlElement = { name: localName(name), attributes, children: [] };
        top.children.push(element);
        if (!closed) {
          stack.push(element);
        }
      }
      at = close + 1;
    }
  }
  if (stack.length !== 1) {
    throw new KmlError();
  }
  return root;
}

const elements = (element: XmlElement, name?: string) =>
  element.children.filter(
    (child): child is XmlElement =>
      typeof child !== "string" && (name === undefined || child.name === name),
  );

const child = (element: XmlElement | undefined, name: string) =>
  element && elements(element, name)[0];

function textOf(element: XmlElement | undefined): string {
  return element
    ? element.children.map((node) => (typeof node === "string" ? node : textOf(node))).join("")
    : "";
}

function found(element: XmlElement, name: string): XmlElement | undefined {
  for (const inner of elements(element)) {
    if (inner.name === name) {
      return inner;
    }
    if (inner.name !== "ExtendedData") {
      const deeper = found(inner, name);
      if (deeper) {
        return deeper;
      }
    }
  }
  return undefined;
}

const firstChars = (text: string, count: number) => Array.from(text).slice(0, count).join("");

const oneLine = (text: string) => text.split(/\s+/).filter(Boolean).join(" ");

export function htmlText(html: string) {
  const tagless = (text: string) => text.replace(/<[^>]*>/g, "");
  const text = html
    .replace(
      /<a\s[^>]*?href\s*=\s*["']?(https:\/\/[^"'\s>]+)["']?[^>]*>([\s\S]*?)<\/a\s*>/gi,
      (_, url: string, label: string) => {
        const shown = oneLine(tagless(label));
        return shown === "" || decoded(shown, htmlEntities) === decoded(url, htmlEntities)
          ? url
          : `[${shown}](${url})`;
      },
    )
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])\s*>/gi, "\n");
  return decoded(tagless(text), htmlEntities)
    .split("\n")
    .map((line) => line.replace(/[ \t\r\f\v]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function day(element: XmlElement | undefined) {
  const text = textOf(element).trim().slice(0, 10);
  return isDay(text) ? text : undefined;
}

function extendedData(placemark: XmlElement) {
  const data = new Map<string, string>();
  for (const entry of elements(child(placemark, "ExtendedData") ?? placemark, "Data")) {
    if (entry.attributes.name) {
      data.set(entry.attributes.name, textOf(child(entry, "value")));
    }
  }
  return data;
}

function parsed(text: string | undefined): unknown {
  try {
    return text === undefined ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
}

const isLink = (link: unknown): link is string =>
  typeof link === "string" && link.length <= 500 && attachment(link) !== null;

const imageLink = (link: unknown) =>
  isLink(link) && attachment(link)?.kind === "image" && !/\.gif$/i.test(new URL(link).pathname)
    ? link
    : undefined;

const shortText = (text: unknown) =>
  typeof text === "string" ? firstChars(oneLine(text), 100) || undefined : undefined;

function spotsOf(value: unknown): PlaceSpot[] {
  return (Array.isArray(value) ? value : [])
    .flatMap(
      (spot: { latitude?: unknown; longitude?: unknown; name?: unknown; picture?: unknown }) => {
        const { latitude, longitude } = spot ?? {};
        if (
          typeof latitude !== "number" ||
          typeof longitude !== "number" ||
          Math.abs(latitude) > 90 ||
          Math.abs(longitude) > 180
        ) {
          return [];
        }
        return [
          { latitude, longitude, name: shortText(spot.name), picture: imageLink(spot.picture) },
        ];
      },
    )
    .slice(0, placeSpotsLimit);
}

function linksOf(value: unknown, spots: number): PlaceLink[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  return value
    .flatMap((link: { url?: unknown; description?: unknown; spot?: unknown }) => {
      if (!isLink(link?.url)) {
        return [];
      }
      const spot = link.spot;
      return [
        {
          url: link.url,
          description: shortText(link.description),
          spot:
            typeof spot === "number" && Number.isInteger(spot) && spot >= 0 && spot < spots
              ? spot
              : undefined,
        },
      ];
    })
    .slice(0, placeLinksLimit);
}

export type KmlPlaces = { places: PlaceDetails[]; shapes: number; unnamed: number };

function placemarkOf(placemark: XmlElement, folders: string[], into: KmlPlaces) {
  const point = found(placemark, "Point");
  const [longitude, latitude] = textOf(child(point, "coordinates"))
    .trim()
    .split(/\s+/)[0]
    .split(",")
    .map(Number);
  if (
    point === undefined ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) {
    into.shapes++;
    return;
  }
  const name = firstChars(oneLine(textOf(child(placemark, "name"))), 100);
  if (name === "") {
    into.unnamed++;
    return;
  }
  const time = child(placemark, "TimeSpan");
  const date = day(child(child(placemark, "TimeStamp"), "when")) ?? day(child(time, "begin"));
  const end = date && day(child(time, "end"));
  const text = firstChars(htmlText(textOf(child(placemark, "description"))), 1000);
  const data = extendedData(placemark);
  const media = (data.get("gx_media_links") ?? "").split(/\s+/).filter(isLink);
  const spots = spotsOf(parsed(data.get("moblin_spots")));
  const tags = parsed(data.get("moblin_tags"));
  const mediaPicture = data.has("moblin_picture") ? undefined : media.map(imageLink).find(Boolean);
  into.places.push({
    latitude,
    longitude,
    name,
    date,
    endDate: end && end > date ? end : undefined,
    text: text || undefined,
    picture: data.has("moblin_picture")
      ? (imageLink(data.get("moblin_picture")) ?? null)
      : (mediaPicture ?? null),
    links:
      linksOf(parsed(data.get("moblin_links")), spots.length) ??
      media
        .filter((url) => url !== mediaPicture)
        .slice(0, placeLinksLimit)
        .map((url) => ({ url })),
    spots,
    tags: cleanTags(
      [
        ...(Array.isArray(tags) ? tags.filter((tag) => typeof tag === "string") : []),
        ...folders,
      ].map((tag) => tagKey(tag).slice(0, tagLength)),
    ).slice(0, placeTagsLimit),
  });
}

function walk(element: XmlElement, folders: string[], into: KmlPlaces) {
  for (const inner of elements(element)) {
    if (inner.name === "Folder") {
      walk(inner, [...folders, textOf(child(inner, "name"))], into);
    } else if (inner.name === "Document") {
      walk(inner, folders, into);
    } else if (inner.name === "Placemark") {
      placemarkOf(inner, folders, into);
    }
  }
}

export function kmlPlaces(text: string): KmlPlaces {
  const kml = child(parseXml(text), "kml");
  if (kml === undefined) {
    throw new KmlError();
  }
  const into: KmlPlaces = { places: [], shapes: 0, unnamed: 0 };
  walk(kml, [], into);
  return into;
}

async function inflated(data: Uint8Array) {
  const stream = new Blob([data.slice()])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function unzippedKml(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 22 - 65535); at--) {
    if (view.getUint32(at, true) === 0x06054b50) {
      end = at;
      break;
    }
  }
  if (end === -1) {
    throw new KmlError();
  }
  const names = new TextDecoder();
  const entries: { name: string; method: number; size: number; offset: number }[] = [];
  let at = view.getUint32(end + 16, true);
  for (let index = view.getUint16(end + 10, true); index > 0; index--) {
    if (view.getUint32(at, true) !== 0x02014b50) {
      throw new KmlError();
    }
    const nameLength = view.getUint16(at + 28, true);
    entries.push({
      name: names.decode(bytes.subarray(at + 46, at + 46 + nameLength)),
      method: view.getUint16(at + 10, true),
      size: view.getUint32(at + 20, true),
      offset: view.getUint32(at + 42, true),
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  const entry =
    entries.find((entry) => entry.name === "doc.kml") ??
    entries.find((entry) => /\.kml$/i.test(entry.name));
  if (entry === undefined || view.getUint32(entry.offset, true) !== 0x04034b50) {
    throw new KmlError();
  }
  const start =
    entry.offset +
    30 +
    view.getUint16(entry.offset + 26, true) +
    view.getUint16(entry.offset + 28, true);
  const data = bytes.subarray(start, start + entry.size);
  if (entry.method === 0) {
    return data;
  }
  if (entry.method === 8) {
    return inflated(data);
  }
  throw new KmlError();
}

export async function kmlText(bytes: Uint8Array) {
  const kml = bytes[0] === 0x50 && bytes[1] === 0x4b ? await unzippedKml(bytes) : bytes;
  return new TextDecoder().decode(kml);
}

const samePlace = (first: PlaceDetails, second: PlaceDetails) =>
  first.name === second.name &&
  Math.abs(first.latitude - second.latitude) < 1e-6 &&
  Math.abs(first.longitude - second.longitude) < 1e-6;

export function newPlaces(places: PlaceDetails[], existing: PlaceDetails[]) {
  const added = places.filter((place) => !existing.some((other) => samePlace(place, other)));
  return { places: added, duplicates: places.length - added.length };
}

const escaped = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&${xmlNames[character]};`);

const xmlNames: Record<string, string> = Object.fromEntries(
  Object.entries(xmlEntities).map(([name, character]) => [character, name]),
);

const coordinates = (spot: { latitude: number; longitude: number }) =>
  `<Point><coordinates>${spot.longitude},${spot.latitude}</coordinates></Point>`;

function placemarkLines(place: PlaceDetails, indent: string) {
  const lines = [`${indent}<Placemark>`, `${indent}  <name>${escaped(place.name)}</name>`];
  if (place.text) {
    lines.push(
      `${indent}  <description>${escaped(escaped(place.text).replace(/\n/g, "<br>"))}</description>`,
    );
  }
  if (place.date) {
    lines.push(
      place.endDate
        ? `${indent}  <TimeSpan><begin>${place.date}</begin><end>${place.endDate}</end></TimeSpan>`
        : `${indent}  <TimeStamp><when>${place.date}</when></TimeStamp>`,
    );
  }
  const data: [string, string][] = [["moblin_picture", place.picture ?? ""]];
  if (place.links.length > 0) {
    data.push(["gx_media_links", place.links.map((link) => link.url).join(" ")]);
    data.push(["moblin_links", JSON.stringify(place.links)]);
  }
  if (place.spots.length > 0) {
    data.push(["moblin_spots", JSON.stringify(place.spots)]);
  }
  if (place.tags.length > 0) {
    data.push(["moblin_tags", JSON.stringify(place.tags)]);
  }
  lines.push(`${indent}  <ExtendedData>`);
  for (const [name, value] of data) {
    lines.push(`${indent}    <Data name="${name}"><value>${escaped(value)}</value></Data>`);
  }
  lines.push(`${indent}  </ExtendedData>`);
  lines.push(
    place.spots.length > 0
      ? `${indent}  <MultiGeometry>${[place, ...place.spots].map(coordinates).join("")}</MultiGeometry>`
      : `${indent}  ${coordinates(place)}`,
  );
  lines.push(`${indent}</Placemark>`);
  return lines;
}

export function placesKml(title: string, places: PlaceDetails[]) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<kml xmlns="http://www.opengis.net/kml/2.2">',
    "  <Document>",
    `    <name>${escaped(title)}</name>`,
    ...places.flatMap((place) => placemarkLines(place, "    ")),
    "  </Document>",
    "</kml>",
    "",
  ].join("\n");
}
