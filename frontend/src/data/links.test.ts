import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllGlobals());

describe("cloudName", () => {
  it("uses a trimmed instance name on either landing page", async () => {
    vi.stubGlobal("window", {
      config: { landingPage: "compact", instanceName: "  My workspace  " },
    });
    const { cloudName, instanceName } = await import("./links");
    expect(cloudName()).toBe("Moblin Cloud — My workspace");
    expect(instanceName()).toBe("My workspace");
    window.config.landingPage = "default";
    expect(cloudName()).toBe("Moblin Cloud — My workspace");
    expect(instanceName()).toBe("My workspace");
  });

  it("keeps the project name when the instance name is absent or blank", async () => {
    vi.stubGlobal("window", { config: {} });
    const { cloudName } = await import("./links");
    expect(cloudName()).toBe("Moblin Cloud");
    window.config.instanceName = "   ";
    expect(cloudName()).toBe("Moblin Cloud");
  });
});

describe("mapTiles", () => {
  const openStreetMap = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

  it("is OpenStreetMap's unless a tile address is set", async () => {
    vi.stubGlobal("window", { config: {} });
    const { mapTiles } = await import("./links");
    expect(mapTiles()).toEqual({ url: openStreetMap, attribution: null });
    window.config.mapTilesUrl = "  ";
    expect(mapTiles()?.url).toBe(openStreetMap);
  });

  it("answers the trimmed address and attribution", async () => {
    vi.stubGlobal("window", { config: { mapTilesUrl: " https://tiles.example/{z}/{x}/{y}.png " } });
    const { mapTiles } = await import("./links");
    expect(mapTiles()).toEqual({ url: "https://tiles.example/{z}/{x}/{y}.png", attribution: null });
    window.config.mapTilesAttribution = " © Example ";
    expect(mapTiles()?.attribution).toBe("© Example");
  });
});

describe("cloudTravelsUrl", () => {
  it("is the travels on Moblin Cloud, under the account name when there is one", async () => {
    vi.stubGlobal("window", { config: {} });
    const { cloudTravelsUrl } = await import("./links");
    expect(cloudTravelsUrl("traveler", "erik")).toBe("https://cloud.moblin.app/traveler/travels");
    expect(cloudTravelsUrl(null, "erik", "a b")).toBe(
      "https://cloud.moblin.app/twitch/erik/travels#a%20b",
    );
    window.config.frontendUrl = " https://example.com/ ";
    expect(cloudTravelsUrl("traveler", "erik", "place")).toBe(
      "https://example.com/traveler/travels#place",
    );
  });
});

describe("streamerPaths", () => {
  it("puts the tip page and the travels under the account name", async () => {
    vi.stubGlobal("window", { config: {} });
    const { streamerPaths } = await import("./links");
    expect(streamerPaths("traveler", { platform: "twitch", login: "erik" })).toEqual({
      overview: "/traveler",
      tip: "/traveler/tip",
      travels: "/traveler/travels",
    });
    expect(streamerPaths("traveler", null)).toEqual({
      overview: "/traveler",
      tip: "/traveler/tip",
      travels: "/traveler/travels",
    });
  });

  it("keeps the channel's addresses without an account name", async () => {
    vi.stubGlobal("window", { config: {} });
    const { streamerPaths } = await import("./links");
    for (const handle of [null, undefined, ""]) {
      expect(streamerPaths(handle, { platform: "kick", login: "erik" })).toEqual({
        overview: null,
        tip: "/kick/erik",
        travels: "/kick/erik/travels",
      });
    }
    expect(streamerPaths(null, null)).toBe(null);
  });
});
