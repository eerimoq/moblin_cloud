import { describe, expect, it } from "vitest";
import { htmlText, KmlError, kmlPlaces, kmlText, newPlaces, placesKml } from "./kml";

const myMap = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>Travels</name>
    <Style id="icon"><IconStyle><scale>1</scale></IconStyle></Style>
    <!-- a <comment> -->
    <Folder>
      <name>Japan 2022</name>
      <Placemark>
        <name>Day 1- Narita,
          Honshu</name>
        <styleUrl>#icon</styleUrl>
        <Point>
          <coordinates>
            140.380704,35.779978,0
          </coordinates>
        </Point>
      </Placemark>
      <Placemark>
        <name><![CDATA[Day 2 - Tokyo & Shibuya]]></name>
        <description><![CDATA[<img src="https://example.com/a.jpg" /><br><br>Ramen &amp; <b>karaoke</b><br>See <a href="https://example.com/blog?a=1&amp;b=2">my blog</a>]]></description>
        <TimeSpan><begin>2022-10-02</begin><end>2022-10-04T12:00:00Z</end></TimeSpan>
        <ExtendedData>
          <Data name="gx_media_links">
            <value><![CDATA[https://youtu.be/dQw4w9WgXcQ https://example.com/b.png http://example.com/c.jpg https://example.com/d.jpg]]></value>
          </Data>
        </ExtendedData>
        <Point><coordinates>139.7,35.66,0</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Train ride</name>
        <LineString><coordinates>140.38,35.77,0 139.7,35.66,0</coordinates></LineString>
      </Placemark>
    </Folder>
    <Folder>
      <name>UK &amp; Ireland 2024</name>
      <Folder>
        <name>  #Week   One </name>
        <Placemark>
          <name>Dover</name>
          <description>Ferry from Calais</description>
          <TimeStamp><when>2024-05-01T09:00:00Z</when></TimeStamp>
          <MultiGeometry><Point><coordinates>1.31,51.12</coordinates></Point></MultiGeometry>
        </Placemark>
        <Placemark>
          <name> </name>
          <Point><coordinates>1,51</coordinates></Point>
        </Placemark>
      </Folder>
    </Folder>
    <Placemark>
      <name>Home</name>
      <Point><coordinates>18.07,59.33,0</coordinates></Point>
    </Placemark>
  </Document>
</kml>`;

describe("kmlPlaces", () => {
  it("reads the points of a map with their folders as tags", () => {
    expect(kmlPlaces(myMap)).toEqual({
      places: [
        {
          latitude: 35.779978,
          longitude: 140.380704,
          name: "Day 1- Narita, Honshu",
          date: undefined,
          endDate: undefined,
          text: undefined,
          picture: null,
          links: [],
          spots: [],
          tags: ["japan 2022"],
        },
        {
          latitude: 35.66,
          longitude: 139.7,
          name: "Day 2 - Tokyo & Shibuya",
          date: "2022-10-02",
          endDate: "2022-10-04",
          text: "Ramen & karaoke\nSee [my blog](https://example.com/blog?a=1&b=2)",
          picture: "https://example.com/b.png",
          links: [{ url: "https://youtu.be/dQw4w9WgXcQ" }, { url: "https://example.com/d.jpg" }],
          spots: [],
          tags: ["japan 2022"],
        },
        {
          latitude: 51.12,
          longitude: 1.31,
          name: "Dover",
          date: "2024-05-01",
          endDate: undefined,
          text: "Ferry from Calais",
          picture: null,
          links: [],
          spots: [],
          tags: ["uk & ireland 2024", "week one"],
        },
        {
          latitude: 59.33,
          longitude: 18.07,
          name: "Home",
          date: undefined,
          endDate: undefined,
          text: undefined,
          picture: null,
          links: [],
          spots: [],
          tags: [],
        },
      ],
      shapes: 1,
      unnamed: 1,
    });
  });

  it("keeps names, descriptions, links and tags within the limits", () => {
    const folder = "f".repeat(40);
    const links = Array.from({ length: 12 }, (_, index) => `https://example.com/${index}`);
    const [place] = kmlPlaces(`<kml><Folder><name>${folder}</name><Placemark>
      <name>${"n".repeat(120)}</name>
      <description>${"d".repeat(1200)}</description>
      <ExtendedData><Data name="gx_media_links"><value>${links.join(" ")}</value></Data></ExtendedData>
      <TimeSpan><begin>2024-01-05</begin><end>2024-01-05</end></TimeSpan>
      <Point><coordinates>10,20</coordinates></Point>
    </Placemark></Folder></kml>`).places;
    expect(place.name).toHaveLength(100);
    expect(place.text).toHaveLength(1000);
    expect(place.links).toHaveLength(10);
    expect(place.tags).toEqual(["f".repeat(30)]);
    expect(place.endDate).toBeUndefined();
  });

  it("counts points outside the map as shapes", () => {
    expect(
      kmlPlaces(
        "<kml:kml xmlns:kml='http://www.opengis.net/kml/2.2'><kml:Placemark><kml:name>Far</kml:name><kml:Point><kml:coordinates>200,10</kml:coordinates></kml:Point></kml:Placemark></kml:kml>",
      ),
    ).toEqual({ places: [], shapes: 1, unnamed: 0 });
  });

  it("refuses what is not KML", () => {
    for (const text of ["", "hello", "<gpx></gpx>", "<kml><Folder></kml>", "<kml><name>x"]) {
      expect(() => kmlPlaces(text)).toThrow(KmlError);
    }
  });
});

describe("htmlText", () => {
  it("keeps the text and the links of a description", () => {
    expect(htmlText("<p>First&nbsp;line</p><p>Second   line</p><br/><br/><br/>Last")).toBe(
      "First line\nSecond line\n\nLast",
    );
    expect(htmlText('<a href="https://example.com/">https://example.com/</a>')).toBe(
      "https://example.com/",
    );
    expect(htmlText('<a href="http://example.com/">plain</a> 1 &lt; 2 &#x263A;')).toBe(
      "plain 1 < 2 ☺",
    );
  });
});

async function zipped(name: string, text: string) {
  const data = new Uint8Array(
    await new Response(
      new Blob([new TextEncoder().encode(text)])
        .stream()
        .pipeThrough(new CompressionStream("deflate-raw")),
    ).arrayBuffer(),
  );
  const fileName = new TextEncoder().encode(name);
  const local = new Uint8Array(30 + fileName.length);
  const localView = new DataView(local.buffer);
  localView.setUint32(0, 0x04034b50, true);
  localView.setUint16(8, 8, true);
  localView.setUint32(18, data.length, true);
  localView.setUint16(26, fileName.length, true);
  local.set(fileName, 30);
  const central = new Uint8Array(46 + fileName.length);
  const centralView = new DataView(central.buffer);
  centralView.setUint32(0, 0x02014b50, true);
  centralView.setUint16(10, 8, true);
  centralView.setUint32(20, data.length, true);
  centralView.setUint16(28, fileName.length, true);
  centralView.setUint32(42, 0, true);
  central.set(fileName, 46);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(10, 1, true);
  endView.setUint32(16, local.length + data.length, true);
  const zip = new Uint8Array(local.length + data.length + central.length + end.length);
  zip.set(local, 0);
  zip.set(data, local.length);
  zip.set(central, local.length + data.length);
  zip.set(end, local.length + data.length + central.length);
  return zip;
}

describe("kmlText", () => {
  it("reads KML and the KML in a KMZ", async () => {
    expect(await kmlText(new TextEncoder().encode(myMap))).toBe(myMap);
    expect(await kmlText(await zipped("doc.kml", myMap))).toBe(myMap);
  });

  it("refuses a zip without KML", async () => {
    await expect(kmlText(await zipped("photo.jpg", "x"))).rejects.toThrow(KmlError);
  });
});

describe("newPlaces", () => {
  it("leaves out the places already on the map", () => {
    const place = (name: string, latitude: number) => ({
      latitude,
      longitude: 10,
      name,
      links: [],
      spots: [],
      tags: [],
    });
    expect(
      newPlaces([place("A", 1), place("B", 2), place("A", 3)], [place("A", 1.0000001)]),
    ).toEqual({ places: [place("B", 2), place("A", 3)], duplicates: 1 });
  });
});

describe("placesKml", () => {
  const full = {
    latitude: 59.33,
    longitude: 18.07,
    name: "Stockholm & <Old Town>",
    date: "2025-06-01",
    endDate: "2025-06-03",
    text: '**Midsummer** in "Gamla stan"\n\n- herring\n- 1 < 2 & &amp;',
    picture: "https://example.com/square.jpg",
    links: [
      { url: "https://youtu.be/dQw4w9WgXcQ", spot: 0 },
      { url: "https://example.com/harbour.jpg?a=1&b=2", description: "The harbour" },
    ],
    spots: [
      {
        latitude: 59.32,
        longitude: 18.09,
        name: "Skeppsholmen",
        picture: "https://example.com/island.jpg",
      },
      { latitude: 59.31, longitude: 18.1 },
    ],
    tags: ["midsummer", "sweden"],
  };
  const plain = {
    latitude: -33.87,
    longitude: 151.21,
    name: "Sydney",
    date: "2023-01-05",
    picture: null,
    links: [{ url: "https://example.com/opera.png" }],
    spots: [],
    tags: [],
  };

  it("exports places that import again unchanged", () => {
    expect(kmlPlaces(placesKml("Travels of Sarah & co", [full, plain]))).toEqual({
      places: [full, plain],
      shapes: 0,
      unnamed: 0,
    });
  });

  it("writes standard KML for other apps", () => {
    const kml = placesKml("Travels", [full]);
    expect(kml).toContain("<name>Stockholm &amp; &lt;Old Town&gt;</name>");
    expect(kml).toContain("<TimeSpan><begin>2025-06-01</begin><end>2025-06-03</end></TimeSpan>");
    expect(kml).toContain("&lt;br&gt;&lt;br&gt;- herring");
    expect(kml).toContain(
      '<Data name="gx_media_links"><value>https://youtu.be/dQw4w9WgXcQ https://example.com/harbour.jpg?a=1&amp;b=2</value></Data>',
    );
    expect(kml).toContain(
      "<MultiGeometry><Point><coordinates>18.07,59.33</coordinates></Point><Point><coordinates>18.09,59.32</coordinates></Point>",
    );
    expect(placesKml("Travels", [plain])).toContain(
      "<TimeStamp><when>2023-01-05</when></TimeStamp>",
    );
  });
});

describe("kmlPlaces with exported fields", () => {
  const placemark = (data: string) =>
    kmlPlaces(
      `<kml><Placemark><name>A</name><ExtendedData>${data}</ExtendedData><Point><coordinates>1,2</coordinates></Point></Placemark></kml>`,
    ).places[0];

  it("never takes a GIF as the picture", () => {
    expect(
      placemark(
        '<Data name="gx_media_links"><value>https://example.com/a.gif https://example.com/b.webp</value></Data>',
      ).picture,
    ).toBe("https://example.com/b.webp");
    expect(
      placemark('<Data name="moblin_picture"><value>https://example.com/a.gif</value></Data>')
        .picture,
    ).toBeNull();
  });

  it("falls back to the media links when the exported fields can't be read", () => {
    expect(
      placemark(
        '<Data name="gx_media_links"><value>https://example.com/x</value></Data><Data name="moblin_links"><value>{not json</value></Data><Data name="moblin_spots"><value>[{"latitude":95,"longitude":1},{"latitude":1,"longitude":2,"name":7}]</value></Data><Data name="moblin_tags"><value>["Trip",3]</value></Data>',
      ),
    ).toMatchObject({
      links: [{ url: "https://example.com/x" }],
      spots: [{ latitude: 1, longitude: 2 }],
      tags: ["trip"],
    });
    expect(
      placemark(
        '<Data name="moblin_links"><value>[{"url":"http://example.com/"},{"url":"https://example.com/","spot":3,"description":" Here "}]</value></Data>',
      ).links,
    ).toEqual([{ url: "https://example.com/", description: "Here" }]);
  });
});
