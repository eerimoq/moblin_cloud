import { describe, expect, it } from "vitest";
import { attachment, dateText, foundPlaces } from "./places";

describe("attachment", () => {
  it.each([
    ["https://youtu.be/dQw4w9WgXcQ", { kind: "youtube", id: "dQw4w9WgXcQ" }],
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=4", { kind: "youtube", id: "dQw4w9WgXcQ" }],
    ["https://clips.twitch.tv/FunnyClip-abc_123", { kind: "twitch", id: "FunnyClip-abc_123" }],
    ["https://www.twitch.tv/erik/clip/FunnyClip", { kind: "twitch", id: "FunnyClip" }],
    ["https://example.com/photos/Beach.JPG?size=large", { kind: "image" }],
    ["https://example.com/a.webp", { kind: "image" }],
    ["https://www.example.com/blog/tokyo", { kind: "link", host: "example.com" }],
    ["https://example.com/a.jpg/more", { kind: "link", host: "example.com" }],
  ])("shows %s as its kind", (link, expected) => {
    expect(attachment(link)).toMatchObject(expected);
  });

  it.each(["", "not a link", "http://example.com/a.jpg", "javascript:alert(1)", "dQw4w9WgXcQ"])(
    "shows nothing for %s",
    (link) => {
      expect(attachment(link)).toBeNull();
    },
  );
});

describe("dateText", () => {
  it("writes the date out whatever the time zone", () => {
    expect(dateText("2025-01-01", "en")).toBe("January 1, 2025");
    expect(dateText("2024-02-29", "sv")).toBe("29 februari 2024");
  });

  it("keeps what is not a date", () => {
    expect(dateText("someday", "en")).toBe("someday");
  });
});

describe("foundPlaces", () => {
  it("reads the name, the rest of the address and the position", () => {
    expect(
      foundPlaces([
        {
          name: "Tour Eiffel",
          display_name: "Tour Eiffel, 5, Avenue Anatole France, Paris, France",
          lat: "48.8582599",
          lon: "2.2945006",
        },
        { name: "", display_name: "Köpenhamn, Danmark", lat: "55.6867243", lon: "12.5700724" },
        { name: "Nowhere", display_name: "Somewhere else", lat: "1", lon: "2" },
      ]),
    ).toEqual([
      {
        name: "Tour Eiffel",
        detail: "5, Avenue Anatole France, Paris, France",
        latitude: 48.85826,
        longitude: 2.2945,
      },
      { name: "Köpenhamn", detail: "Danmark", latitude: 55.68672, longitude: 12.57007 },
      { name: "Nowhere", detail: "Somewhere else", latitude: 1, longitude: 2 },
    ]);
  });

  it("skips what has no name or position and answers nothing for anything but a list", () => {
    expect(
      foundPlaces([
        { name: "No position", display_name: "No position" },
        { display_name: "", lat: "1", lon: "2" },
        { name: "Bad", lat: "north", lon: "2" },
        null,
        "text",
      ]),
    ).toEqual([]);
    expect(foundPlaces({ error: "Unable to geocode" })).toEqual([]);
    expect(foundPlaces(null)).toEqual([]);
  });

  it("keeps names within what a place may have", () => {
    expect(foundPlaces([{ name: "x".repeat(150), lat: "1", lon: "2" }])[0].name).toHaveLength(100);
  });
});
