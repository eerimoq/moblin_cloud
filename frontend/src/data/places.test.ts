import { describe, expect, it, vi } from "vitest";
import {
  attachment,
  autoPictures,
  changedLinks,
  chosenPicture,
  byDays,
  cleanTags,
  clipLink,
  clipPictures,
  commonTags,
  countriesIn,
  countryCode,
  countryNamed,
  countryFlag,
  countryTag,
  pickedCountries,
  latestStarted,
  currentPlaces,
  dotSpacings,
  layerShows,
  outlineIn,
  visitedCountries,
  countText,
  dateText,
  daysOf,
  filterSearch,
  inDays,
  isDay,
  recentlyUpdated,
  updatedLately,
  updatedText,
  travelersIn,
  countriesInView,
  pickedLive,
  pickedStreamers,
  pickedUpdated,
  pickedVerified,
  pickedWhen,
  planned,
  today,
  soonestFirst,
  tileSearch,
  sharedFields,
  toggledStreamer,
  toggledTag,
  travelerOf,
  withLoaded,
  withTag,
  listedPlace,
  foundPlaces,
  hasTags,
  latestIn,
  loadedPlace,
  linkedClips,
  markedPlace,
  pickedView,
  placeMark,
  viewSearch,
  spotGroups,
  spotId,
  spotIndex,
  movedSpot,
  tileAt,
  withoutSpot,
  localDay,
  undatedCount,
  withSpotLinks,
  linkedPictures,
  linkPicture,
  kickClipsWithoutThumbnail,
  withKickThumbnails,
  withPassedLinks,
  newPictures,
  groupBox,
  pickedTags,
  pinTilts,
  withoutApart,
  withLiveGroups,
  withNearGroups,
  type Pin,
  placesIn,
  cardPicture,
  spotPicture,
  placePicture,
  tagKey,
  tagsOf,
  tagsStarting,
  tilesIn,
  latestSearch,
  filtersSearch,
  twitchVideoEmbedUrl,
  twitchChannelEmbedUrl,
  liveStreamEmbedUrl,
  type LiveStream,
  liveFirst,
  youTubeEmbedUrl,
  timelineDays,
  untilDay,
  type Spot,
} from "./places";

describe("travelerOf", () => {
  const place = (
    id: string,
    latitude: number,
    longitude: number,
    date?: string,
    updatedAt?: number,
  ) => ({
    id,
    name: id,
    latitude,
    longitude,
    date,
    links: [],
    spots: [],
    tags: [],
    updatedAt,
  });

  it("sums a streamer's places", () => {
    expect(
      travelerOf(
        "page",
        [
          place("a", 10, 20, "2025-01-01", 5),
          place("b", -5, 30, "2025-03-01", 9),
          place("c", 0, 0),
        ],
        {},
      ),
    ).toEqual({
      page: "page",
      count: 3,
      updatedAt: 9,
      date: "2025-03-01",
      south: -5,
      west: 0,
      north: 10,
      east: 30,
    });
  });

  it("takes the soonest planned day", () => {
    expect(
      travelerOf("page", [place("a", 0, 0, "2030-05-01"), place("b", 0, 0, "2030-02-01")], {
        after: "2026-01-01",
      })?.date,
    ).toBe("2030-02-01");
  });

  it("is nothing without places", () => {
    expect(travelerOf("page", [], {})).toBeNull();
  });
});

describe("attachment", () => {
  it.each([
    ["https://youtu.be/dQw4w9WgXcQ", { kind: "youtube", id: "dQw4w9WgXcQ" }],
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=4", { kind: "youtube", id: "dQw4w9WgXcQ" }],
    ["https://clips.twitch.tv/FunnyClip-abc_123", { kind: "twitch", id: "FunnyClip-abc_123" }],
    ["https://www.twitch.tv/erik/clip/FunnyClip", { kind: "twitch", id: "FunnyClip" }],
    ["https://www.twitch.tv/videos/2928720616", { kind: "twitchVideo", id: "2928720616" }],
    [
      "https://m.twitch.tv/videos/2928720616/?t=1h2m3s",
      { kind: "twitchVideo", id: "2928720616", start: "1h2m3s" },
    ],
    ["https://www.twitch.tv/videos/2928720616?t=soon", { kind: "twitchVideo", start: undefined }],
    ["https://www.twitch.tv/videos/abc", { kind: "link", host: "twitch.tv" }],
    ["https://twitch.tv.evil.example/videos/123", { kind: "link" }],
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

describe("placePicture", () => {
  const place = (...urls: string[]) => ({
    latitude: 1,
    longitude: 2,
    name: "Tokyo",
    links: urls.map((url) => ({ url })),
    spots: [],
    tags: [],
  });

  it("is the place's picture", () => {
    expect(
      placePicture({
        ...place("https://example.com/a.webp"),
        picture: " https://example.com/photos/Beach.JPG?size=large ",
      }),
    ).toBe("https://example.com/photos/Beach.JPG?size=large");
  });

  it("is nothing without a picture, also with a linked image", () => {
    expect(placePicture({ ...place("https://example.com/a.webp"), picture: null })).toBeNull();
    expect(placePicture({ ...place("https://example.com/a.webp"), picture: "" })).toBeNull();
  });

  it("is nothing when the picture is not a link to an image", () => {
    expect(placePicture({ ...place(), picture: "https://youtu.be/dQw4w9WgXcQ" })).toBeNull();
    expect(placePicture({ ...place(), picture: "http://example.com/a.jpg" })).toBeNull();
  });

  it("is the first linked image from a backend without pictures", () => {
    expect(
      placePicture(
        place(
          "https://youtu.be/dQw4w9WgXcQ",
          "https://example.com/blog/tokyo",
          "https://example.com/a.webp",
          "https://example.com/b.png",
        ),
      ),
    ).toBe("https://example.com/a.webp");
  });

  it("is nothing without a linked image from a backend without pictures", () => {
    expect(placePicture(place())).toBeNull();
    expect(
      placePicture(place("https://youtu.be/dQw4w9WgXcQ", "http://example.com/a.jpg")),
    ).toBeNull();
  });
});

describe("cardPicture", () => {
  const place = (picture: string | null, ...urls: string[]) => ({
    latitude: 1,
    longitude: 2,
    name: "Tokyo",
    picture,
    links: urls.map((url) => ({ url })),
    spots: [],
    tags: [],
  });

  it("is the picture, linked too or not", () => {
    expect(cardPicture(place("https://example.com/a.jpg", "https://example.com/b.jpg"))).toBe(
      "https://example.com/a.jpg",
    );
    expect(cardPicture(place("https://example.com/a.jpg"))).toBe("https://example.com/a.jpg");
    expect(
      cardPicture(
        place(
          "https://example.com/a.jpg",
          "https://youtu.be/dQw4w9WgXcQ",
          " https://example.com/a.jpg",
        ),
      ),
    ).toBe("https://example.com/a.jpg");
  });

  it("is nothing without a picture, which the links show", () => {
    expect(cardPicture(place(null, "https://example.com/a.jpg"))).toBeNull();
    expect(
      cardPicture({ ...place(null, "https://example.com/a.jpg"), picture: undefined }),
    ).toBeNull();
  });
});

describe("spotPicture", () => {
  const spot = (picture?: string) => ({ latitude: 1, longitude: 2, picture });

  it("is the spot's picture", () => {
    expect(spotPicture(spot(" https://example.com/photos/Gate.JPG?size=large "))).toBe(
      "https://example.com/photos/Gate.JPG?size=large",
    );
  });

  it("is nothing without a picture or when it is not a link to an image", () => {
    expect(spotPicture(spot())).toBeNull();
    expect(spotPicture(spot(""))).toBeNull();
    expect(spotPicture(spot("https://youtu.be/dQw4w9WgXcQ"))).toBeNull();
    expect(spotPicture(spot("http://example.com/a.jpg"))).toBeNull();
  });
});

describe("linkedClips", () => {
  it("is the linked Twitch clips, each once", () => {
    expect(
      linkedClips([
        { url: "https://clips.twitch.tv/FunnyClip-abc_123" },
        { url: "https://www.twitch.tv/erik/clip/FunnyClip-abc_123" },
        { url: "https://www.twitch.tv/erik/clip/Other" },
        { url: "https://www.twitch.tv/videos/123" },
        { url: "https://youtu.be/dQw4w9WgXcQ" },
        { url: "" },
      ]),
    ).toEqual(["FunnyClip-abc_123", "Other"]);
  });
});

describe("linkedPictures", () => {
  it("is the thumbnails of the linked YouTube videos and Kick clips", () => {
    expect(
      linkedPictures([
        { url: "https://youtu.be/dQw4w9WgXcQ", description: " The song " },
        {
          url: "https://kick.com/erik/clips/clip_01A",
          description: " Fika ",
          thumbnail: "https://clips.kick.com/clips/1d/clip_01A/thumbnail.webp",
        },
        { url: "https://www.youtube.com/watch?v=aaaaaaaaaaa" },
        { url: "https://clips.twitch.tv/FunnyClip" },
        { url: "https://kick.com/erik/clips/clip_01B" },
        { url: "https://example.com/a.jpg" },
      ]),
    ).toEqual([
      { url: "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg", title: "The song" },
      { url: "https://clips.kick.com/clips/1d/clip_01A/thumbnail.webp", title: "Fika" },
      { url: "https://i.ytimg.com/vi/aaaaaaaaaaa/mqdefault.jpg", title: "" },
    ]);
  });
});

describe("kickClipsWithoutThumbnail", () => {
  it("is the linked Kick clips that have no thumbnail, each once", () => {
    expect(
      kickClipsWithoutThumbnail([
        { url: " https://kick.com/erik/clips/clip_01A " },
        { url: "https://kick.com/erik/clips/clip_01A", spot: 0 },
        {
          url: "https://kick.com/erik/clips/clip_01B",
          thumbnail: "https://clips.kick.com/clips/1d/clip_01B/thumbnail.webp",
        },
        { url: "https://kick.com/erik?clip=clip_01C" },
        { url: "https://kick.com/erik" },
        { url: "https://youtu.be/dQw4w9WgXcQ" },
      ]),
    ).toEqual(["https://kick.com/erik/clips/clip_01A", "https://kick.com/erik?clip=clip_01C"]);
  });
});

describe("withKickThumbnails", () => {
  const thumbnails = new Map<string, string | null>([
    [
      "https://kick.com/erik/clips/clip_01A",
      "https://clips.kick.com/clips/1d/clip_01A/thumbnail.webp",
    ],
    [
      "https://kick.com/erik/clips/clip_01B",
      "https://clips.kick.com/clips/1d/clip_NEW/thumbnail.webp",
    ],
    ["https://kick.com/erik/clips/clip_01C", null],
  ]);

  it("gives the links without a thumbnail the one found for them", () => {
    expect(
      withKickThumbnails(
        [
          { url: " https://kick.com/erik/clips/clip_01A ", description: "Fika", spot: 0 },
          {
            url: "https://kick.com/erik/clips/clip_01B",
            thumbnail: "https://clips.kick.com/clips/1d/clip_01B/thumbnail.webp",
          },
          { url: "https://kick.com/erik/clips/clip_01C" },
          { url: "https://kick.com/erik/clips/clip_01D" },
        ],
        thumbnails,
      ),
    ).toEqual([
      {
        url: " https://kick.com/erik/clips/clip_01A ",
        description: "Fika",
        spot: 0,
        thumbnail: "https://clips.kick.com/clips/1d/clip_01A/thumbnail.webp",
      },
      {
        url: "https://kick.com/erik/clips/clip_01B",
        thumbnail: "https://clips.kick.com/clips/1d/clip_01B/thumbnail.webp",
      },
      { url: "https://kick.com/erik/clips/clip_01C" },
      { url: "https://kick.com/erik/clips/clip_01D" },
    ]);
  });

  it("is the same links when none gets one", () => {
    const links = [
      { url: "https://kick.com/erik/clips/clip_01C" },
      { url: "https://kick.com/erik/clips/clip_01D" },
    ];
    expect(withKickThumbnails(links, thumbnails)).toBe(links);
  });
});

describe("autoPictures", () => {
  const first = { url: "https://clips.twitch.tv/First" };
  const second = { url: "https://clips.twitch.tv/Second" };
  const pictures = new Map([
    ["First", "https://example.com/first.jpg"],
    ["Second", "https://example.com/second.jpg"],
  ]);
  const pictureOf = (link: { url: string }) => linkPicture(link, (slug) => pictures.get(slug));
  const spot = { latitude: 0, longitude: 0 };
  const picked = (picture: string) => ({ picture, autoPicture: picture, spots: [] });

  it("takes the first new link with a picture", () => {
    const links = [{ url: "https://example.com" }, { url: "https://clips.twitch.tv/Unknown" }];
    expect(autoPictures({ links, spots: [] }, pictureOf)).toBeNull();
    expect(autoPictures({ links: [...links, second, first], spots: [] }, pictureOf)).toEqual(
      picked("https://example.com/second.jpg"),
    );
    expect(
      autoPictures({ links: [{ url: "https://youtu.be/dQw4w9WgXcQ" }], spots: [] }, pictureOf),
    ).toEqual(picked("https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg"));
  });

  it("ignores the links that were already there until they are added again", () => {
    const place = { ...spot, name: "", spots: [spot], tags: [] };
    const opened = withPassedLinks({ ...place, links: [first] });
    expect(autoPictures(opened, pictureOf)).toBeNull();
    const added = { ...opened, ...changedLinks(opened, [first, second]) };
    expect(autoPictures(added, pictureOf)?.picture).toBe("https://example.com/second.jpg");
    const without = { ...opened, ...changedLinks(opened, []) };
    const again = { ...without, ...changedLinks(without, [{ ...first, spot: 0 }]) };
    const filled = autoPictures(again, pictureOf);
    expect(filled?.picture).toBe("https://example.com/first.jpg");
    expect(filled?.spots[0].picture).toBe("https://example.com/first.jpg");
  });

  it("leaves a picture that was there, chosen or removed", () => {
    const links = [first];
    const chosen = "https://example.com/first.jpg";
    expect(autoPictures({ links, spots: [], picture: chosen }, pictureOf)).toBeNull();
    expect(
      autoPictures({ links: [], spots: [], picture: chosen, autoPicture: null }, pictureOf),
    ).toBeNull();
    const removed = chosenPicture("", links);
    expect(autoPictures({ ...removed, links, spots: [] }, pictureOf)).toBeNull();
  });

  it("takes the picture of a link added after the picture was removed", () => {
    const removed = chosenPicture("", [first]);
    const links = [first, second].map((link) => ({ ...link, spot: 0 }));
    const filled = autoPictures({ ...removed, links, spots: [{ ...spot, ...removed }] }, pictureOf);
    expect(filled?.picture).toBe("https://example.com/second.jpg");
    expect(filled?.spots[0].picture).toBe("https://example.com/second.jpg");
  });

  it("follows the links it took the picture from", () => {
    const taken = picked("https://example.com/first.jpg");
    expect(autoPictures({ ...taken, links: [second, first] }, pictureOf)).toBeNull();
    expect(autoPictures({ ...taken, links: [second] }, pictureOf)).toEqual(
      picked("https://example.com/second.jpg"),
    );
    expect(autoPictures({ ...taken, links: [] }, pictureOf)).toEqual(picked(""));
    expect(autoPictures({ ...picked(""), links: [first] }, pictureOf)).toEqual(taken);
  });

  it("gives a spot its own links' picture, and the place a spot's when it has no other", () => {
    const inSpot = { ...second, spot: 1 };
    const spots = [spot, spot];
    const pictured = {
      ...spot,
      picture: "https://example.com/second.jpg",
      autoPicture: "https://example.com/second.jpg",
    };
    expect(autoPictures({ links: [inSpot], spots }, pictureOf)).toEqual({
      ...picked("https://example.com/second.jpg"),
      spots: [spot, pictured],
    });
    expect(autoPictures({ links: [inSpot, first], spots }, pictureOf)).toEqual({
      ...picked("https://example.com/first.jpg"),
      spots: [spot, pictured],
    });
  });
});

describe("newPictures", () => {
  it("leaves out the linked pictures and repeats", () => {
    expect(
      newPictures(
        [
          { url: "https://example.com/a.jpg", title: "A" },
          { url: "https://example.com/b.jpg", title: "B" },
          { url: "https://example.com/b.jpg", title: "B again" },
          { url: "https://example.com/c.jpg", title: "C" },
        ],
        [{ url: " https://example.com/a.jpg " }, { url: "https://youtu.be/dQw4w9WgXcQ" }],
      ),
    ).toEqual([
      { url: "https://example.com/b.jpg", title: "B" },
      { url: "https://example.com/c.jpg", title: "C" },
    ]);
  });
});

describe("clipPictures", () => {
  it("is the thumbnails of the clips that have one", () => {
    expect(
      clipPictures([
        { slug: "A", title: "First", thumbnail: "https://example.com/a.jpg" },
        { slug: "B", title: "Second", thumbnail: null },
      ]),
    ).toEqual([{ url: "https://example.com/a.jpg", title: "First" }]);
  });
});

describe("clipLink", () => {
  it("links the clip with its title as description", () => {
    expect(clipLink({ slug: "FunnyClip-abc_123", title: "Funny", thumbnail: null })).toEqual({
      url: "https://clips.twitch.tv/FunnyClip-abc_123",
      description: "Funny",
    });
  });
});

describe("youTubeEmbedUrl", () => {
  it("shows the video from where the link starts", () => {
    expect(youTubeEmbedUrl("dQw4w9WgXcQ", null)).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    );
    expect(youTubeEmbedUrl("dQw4w9WgXcQ", 0)).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    );
    expect(youTubeEmbedUrl("dQw4w9WgXcQ", 3723)).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=3723",
    );
  });
});

describe("twitchVideoEmbedUrl", () => {
  it("shows the video from where the link starts", () => {
    expect(twitchVideoEmbedUrl("123", undefined, "cloud.moblin.app")).toBe(
      "https://player.twitch.tv/?video=123&parent=cloud.moblin.app&autoplay=false",
    );
    expect(twitchVideoEmbedUrl("123", "1h2m3s", "localhost")).toBe(
      "https://player.twitch.tv/?video=123&parent=localhost&autoplay=false&time=1h2m3s",
    );
  });
});

describe("twitchChannelEmbedUrl", () => {
  it("shows the channel's live stream without playing it", () => {
    expect(twitchChannelEmbedUrl("erik", "cloud.moblin.app")).toBe(
      "https://player.twitch.tv/?channel=erik&parent=cloud.moblin.app&autoplay=false",
    );
  });
});

describe("liveStreamEmbedUrl", () => {
  const stream = (platform?: "twitch" | "kick") =>
    ({ login: "erik", platform }) as unknown as LiveStream;

  it("shows a Kick stream in Kick's player and any other in Twitch's", () => {
    expect(liveStreamEmbedUrl(stream("kick"), "cloud.moblin.app")).toBe(
      "https://player.kick.com/erik",
    );
    for (const platform of ["twitch", undefined] as const) {
      expect(liveStreamEmbedUrl(stream(platform), "cloud.moblin.app")).toBe(
        "https://player.twitch.tv/?channel=erik&parent=cloud.moblin.app&autoplay=false",
      );
    }
  });
});

describe("liveFirst", () => {
  it("moves the live entries first and keeps the order of both", () => {
    expect(liveFirst([1, 2, 3, 4, 5], (entry) => entry % 2 === 0)).toEqual([2, 4, 1, 3, 5]);
    expect(liveFirst([1, 2], () => false)).toEqual([1, 2]);
  });
});

describe("dateText", () => {
  it("abbreviates the date whatever the time zone", () => {
    expect(dateText("2025-01-01", "en")).toBe("Jan 1, 2025");
    expect(dateText("2024-02-29", "sv")).toBe("29 feb. 2024");
  });

  it("writes a range out as one shorter text", () => {
    expect(dateText("2025-06-01", "en", "2025-06-05")).toBe("Jun 1\u2009–\u20095, 2025");
    expect(dateText("2025-06-28", "en", "2025-07-02")).toBe("Jun 28\u2009–\u2009Jul 2, 2025");
    expect(dateText("2026-12-31", "en", "2027-01-01")).toBe("Dec 31, 2026\u2009–\u2009Jan 1, 2027");
    expect(dateText("2025-06-01", "sv", "2025-06-05")).toBe("1–5 juni 2025");
    expect(dateText("2026-12-31", "sv", "2027-01-01")).toBe("31 dec. 2026–1 jan. 2027");
  });

  it("is only the first day when the last is not after it", () => {
    expect(dateText("2025-06-01", "en", "2025-06-01")).toBe("Jun 1, 2025");
    expect(dateText("2025-06-01", "en", "2025-05-31")).toBe("Jun 1, 2025");
    expect(dateText("2025-06-01", "en", "later")).toBe("Jun 1, 2025");
  });

  it("keeps what is not a date", () => {
    expect(dateText("someday", "en")).toBe("someday");
    expect(dateText("someday", "en", "2025-06-05")).toBe("someday");
  });
});

describe("listedPlace", () => {
  it("lists a place with its days and picture", () => {
    expect(
      listedPlace(
        {
          id: "a",
          latitude: 1,
          longitude: 2,
          name: "Oslo",
          date: "2025-06-01",
          endDate: "2025-06-05",
          picture: "https://example.com/oslo.jpg",
          links: [],
          spots: [],
          tags: [],
        },
        "en",
      ),
    ).toEqual({
      id: "a",
      name: "Oslo",
      detail: "Jun 1\u2009–\u20095, 2025",
      picture: "https://example.com/oslo.jpg",
    });
  });
});

describe("countText", () => {
  it("stops counting at a hundred", () => {
    expect(countText(99)).toBe("99");
    expect(countText(100)).toBe("100+");
  });
});

describe("countryNamed", () => {
  it("is the country's tag for its English name or its name in the language", () => {
    expect(countryNamed("Sweden", "sv")).toBe("sweden");
    expect(countryNamed(" sverige ", "sv")).toBe("sweden");
    expect(countryNamed("#Norge", "sv")).toBe("norway");
    expect(countryNamed("Deutschland", "de")).toBe("germany");
  });

  it.each(["", "Sverige", "Stockholm", "swe"])("is nothing for %j in English", (text) => {
    expect(countryNamed(text, "en")).toBeNull();
  });
});

describe("countryTag", () => {
  it("is the English name of the country code, whatever language the answer is in", () => {
    expect(countryTag({ address: { country: "Sverige", country_code: "se" } })).toBe("sweden");
    expect(countryTag({ address: { country_code: "US" } })).toBe("united states");
  });

  it.each([
    null,
    {},
    { error: "Unable to geocode" },
    { address: {} },
    { address: { country_code: 7 } },
    { address: { country_code: "sweden" } },
  ])("is nothing for %j", (answer) => {
    expect(countryTag(answer)).toBeNull();
  });
});

describe("pickedCountries", () => {
  it("are the region codes of the countries among the tags", () => {
    expect(pickedCountries(["sweden"])).toEqual(["SE"]);
    expect(pickedCountries(["food", "sweden", "hiking", "norway"])).toEqual(["SE", "NO"]);
    expect(pickedCountries(["food"])).toEqual([]);
  });
});

describe("layerShows", () => {
  it("shows the live places with the live layer and the others with the other places", () => {
    expect([true, false].map((live) => layerShows("all", live))).toEqual([true, true]);
    expect([true, false].map((live) => layerShows("only", live))).toEqual([true, false]);
    expect([true, false].map((live) => layerShows("hidden", live))).toEqual([false, true]);
    expect([true, false].map((live) => layerShows("none", live))).toEqual([false, false]);
  });
});

describe("visitedCountries", () => {
  it("are the region codes of the countries among the places' tags, each once", () => {
    expect(
      visitedCountries([
        { tags: ["sweden", "food"] },
        { tags: ["norway"] },
        { tags: ["sweden"] },
        { tags: [] },
      ]),
    ).toEqual(["SE", "NO"]);
    expect(visitedCountries([{ tags: ["food"] }])).toEqual([]);
  });
});

describe("outlineIn", () => {
  const islands: [number, number][][][] = [
    [
      [
        [10, 10],
        [10, 12],
        [12, 12],
        [10, 10],
      ],
    ],
    [
      [
        [-20, 178],
        [-20, 180],
        [-18, 180],
        [-20, 178],
      ],
    ],
  ];

  it("is whether any polygon's box is in the view", () => {
    expect(outlineIn({ south: 11, west: 11, north: 15, east: 15 }, islands)).toBe(true);
    expect(outlineIn({ south: 13, west: 13, north: 15, east: 15 }, islands)).toBe(false);
    expect(outlineIn({ south: 0, west: 20, north: 30, east: 170 }, islands)).toBe(false);
  });

  it("finds a polygon in a view across the date line", () => {
    expect(outlineIn({ south: -25, west: 179, north: -15, east: -170 }, islands)).toBe(true);
    expect(outlineIn({ south: 0, west: 175, north: 5, east: -175 }, islands)).toBe(false);
  });
});

describe("countryCode", () => {
  it("is the region code of a country tag", () => {
    expect(countryCode("sweden")).toBe("SE");
    expect(countryCode("united states")).toBe("US");
  });

  it("is never a retired code of a country", () => {
    expect(countryCode("germany")).toBe("DE");
    expect(countryCode("myanmar (burma)")).toBe("MM");
    expect(countryCode("serbia")).toBe("RS");
    expect(countryCode("curaçao")).toBe("CW");
  });

  it("is nothing for other tags", () => {
    expect(countryCode("food")).toBeNull();
    expect(countryCode("Sweden")).toBeNull();
  });
});

describe("countryFlag", () => {
  it("is the regional indicator letters of the code", () => {
    expect(countryFlag("SE")).toBe("\u{1F1F8}\u{1F1EA}");
  });
});

describe("countriesInView", () => {
  const country = (tag: string, latitude: number, extra: object = {}) => ({
    tag,
    streamers: 1,
    count: 1,
    updatedAt: 0,
    south: latitude,
    west: 10,
    north: latitude,
    east: 10,
    ...extra,
  });

  it("keeps the countries in view with their code, in the list's order, and leaves out other tags", () => {
    const countries = [
      country("norway", 10, { date: "2024-01-01", updatedAt: 300 }),
      country("sweden", 20, { date: "2025-01-01", updatedAt: 100, streamers: 2, more: true }),
      country("food", 20, { date: "2026-01-01" }),
      country("japan", 50, { date: "2026-01-01" }),
    ];
    const view = { south: 0, west: 0, north: 30, east: 30 };
    expect(countriesInView(view, countries)).toEqual([
      { ...countries[1], code: "SE" },
      { ...countries[0], code: "NO" },
    ]);
    expect(countriesInView(view, countries, {}, true).map((found) => found.tag)).toEqual([
      "norway",
      "sweden",
    ]);
  });
});

describe("countriesIn", () => {
  const places = [
    { tags: ["sweden", "food"], date: "2025-05-01", updatedAt: 100 },
    { tags: ["norway"], date: "2025-07-01", updatedAt: 50 },
    { tags: ["sweden"], date: "2025-03-01", updatedAt: 300 },
    { tags: ["food"], date: "2025-09-01", updatedAt: 400 },
    { tags: ["denmark"] },
  ];

  it("counts the places of each country, latest first, and leaves out places without one", () => {
    expect(countriesIn(places)).toEqual([
      { tag: "norway", code: "NO", count: 1, updatedAt: 50, date: "2025-07-01" },
      { tag: "sweden", code: "SE", count: 2, updatedAt: 300, date: "2025-05-01" },
      { tag: "denmark", code: "DK", count: 1, updatedAt: 0, date: undefined },
    ]);
  });

  it("orders by the soonest day for the planned places", () => {
    expect(countriesIn(places, { after: "2025-01-01" }).map((country) => country.tag)).toEqual([
      "sweden",
      "norway",
      "denmark",
    ]);
    expect(countriesIn(places, { after: "2025-01-01" })[0].date).toBe("2025-03-01");
  });

  it("orders by the last update", () => {
    expect(countriesIn(places, {}, true).map((country) => country.tag)).toEqual([
      "sweden",
      "norway",
      "denmark",
    ]);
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
          address: { country: "Frankrike", country_code: "fr" },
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
        country: "france",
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

describe("loadedPlace", () => {
  const places = [
    {
      id: "a",
      latitude: 59.33,
      longitude: 18.07,
      name: "Stockholm",
      date: "2025-06-01",
      links: [],
      spots: [],
      tags: ["sweden", "city"],
    },
    {
      id: "b",
      latitude: 35.68,
      longitude: 139.69,
      name: "Tokyo",
      date: "2027-01-01",
      links: [],
      spots: [],
      tags: ["japan"],
    },
  ];

  it("is unknown before the places are loaded or when they failed", () => {
    expect(loadedPlace("a", undefined, [], {})).toBe(undefined);
    expect(loadedPlace("a", null, [], {})).toBe(undefined);
  });

  it("is the loaded place", () => {
    expect(loadedPlace("a", places, [], {})?.name).toBe("Stockholm");
    expect(loadedPlace("a", places, ["#Sweden"], { to: "2026-12-14" })?.name).toBe("Stockholm");
  });

  it("is none when the loaded places do not have it", () => {
    expect(loadedPlace("c", places, [], {})).toBe(null);
  });

  it("is none when the loaded place is not picked", () => {
    expect(loadedPlace("a", places, ["japan"], {})).toBe(null);
    expect(loadedPlace("b", places, [], { to: "2026-12-14" })).toBe(null);
  });
});

describe("withLoaded", () => {
  const loaded = {
    id: "a",
    latitude: 59.33,
    longitude: 18.07,
    name: "Stockholm",
    date: "2025-06-01",
    updatedAt: 200,
    text: "Old town",
    picture: "https://example.com/new.jpg",
    links: [],
    spots: [],
    tags: ["sweden"],
  };
  const entry = {
    id: "a",
    page: "erik",
    latitude: 59,
    longitude: 18,
    name: "Old name",
    date: "2025-05-01",
    endDate: "2025-05-03",
    picture: "https://example.com/old.jpg",
  };

  it("keeps an entry whose places are not loaded", () => {
    expect(withLoaded([entry], () => undefined, sharedFields)).toEqual([entry]);
  });

  it("leaves out an entry the loaded places do not have", () => {
    expect(withLoaded([entry], () => null, sharedFields)).toEqual([]);
  });

  it("shows what the loaded place says", () => {
    expect(withLoaded([entry], () => loaded, sharedFields)).toEqual([
      {
        id: "a",
        page: "erik",
        latitude: 59.33,
        longitude: 18.07,
        name: "Stockholm",
        date: "2025-06-01",
        endDate: undefined,
        picture: "https://example.com/new.jpg",
        updatedAt: 200,
      },
    ]);
  });
});

describe("toggledTag", () => {
  it("picks and unpicks a tag", () => {
    expect(toggledTag(["food"], "city")).toEqual(["food", "city"]);
    expect(toggledTag(["food", "city"], "food")).toEqual(["city"]);
  });

  it("drops the first picked tag over the limit", () => {
    expect(toggledTag(["a", "b", "c", "d", "e"], "f")).toEqual(["b", "c", "d", "e", "f"]);
  });
});

describe("hasTags", () => {
  const place = { tags: ["sweden", "food", "boats"] };

  it("needs every tag that is not a country", () => {
    expect(hasTags(place, [])).toBe(true);
    expect(hasTags(place, ["food", "boats"])).toBe(true);
    expect(hasTags(place, ["food", "trains"])).toBe(false);
  });

  it("needs one of the countries", () => {
    expect(hasTags(place, ["sweden", "norway"])).toBe(true);
    expect(hasTags(place, ["norway", "finland"])).toBe(false);
    expect(hasTags(place, ["food", "norway", "sweden"])).toBe(true);
    expect(hasTags(place, ["trains", "sweden"])).toBe(false);
  });
});

describe("withTag", () => {
  it("picks a tag last, once", () => {
    expect(withTag(["sweden", "food"], "sweden")).toEqual(["food", "sweden"]);
  });
});

describe("latestIn", () => {
  const place = (name: string, latitude: number, longitude: number, date?: string) => ({
    id: name,
    page: "erik",
    latitude,
    longitude,
    name,
    date,
  });
  const names = (places: { name: string }[]) => places.map((found) => found.name);

  it("is the places in view, newest first and undated last", () => {
    const places = [
      place("Solna", 59.36, 18, "2024-03-01"),
      place("Undated", 59.3, 18.1),
      place("Sydney", -33.87, 151.21, "2026-01-01"),
      place("Stockholm", 59.33, 18.07, "2025-06-01"),
      place("Uppsala", 59.86, 17.64, "2025-07-01"),
    ];
    expect(names(latestIn({ west: 17.9, south: 59.2, east: 18.2, north: 59.4 }, places))).toEqual([
      "Stockholm",
      "Solna",
      "Undated",
    ]);
    expect(names(latestIn({ west: -180, south: -85, east: 180, north: 85 }, places))).toEqual([
      "Sydney",
      "Uppsala",
      "Stockholm",
      "Solna",
      "Undated",
    ]);
  });

  it("keeps the order of places that are not sorted", () => {
    const places = [place("Solna", 59.36, 18), place("Sydney", -33.87, 151.21)];
    expect(names(placesIn({ west: 150, south: -40, east: 160, north: -30 }, places))).toEqual([
      "Sydney",
    ]);
    expect(placesIn({ west: 0, south: 0, east: 1, north: 1 }, places)).toEqual([]);
  });

  it("is the places on both sides of the date line in a view across it", () => {
    const places = [
      place("Suva", -18.14, 178.44),
      place("Stockholm", 59.33, 18.07),
      place("Apia", -13.83, -171.77),
      place("Honolulu", 21.31, -157.86),
    ];
    expect(names(placesIn({ west: 170, south: -30, east: -165, north: 0 }, places))).toEqual([
      "Suva",
      "Apia",
    ]);
  });

  it("is the most recently updated first when asked, those without a time last", () => {
    const places = [
      { ...place("Solna", 59.36, 18, "2024-03-01"), updatedAt: 300 },
      place("Old", 59.3, 18.1, "2026-01-01"),
      { ...place("Stockholm", 59.33, 18.07, "2025-06-01"), updatedAt: 100 },
      { ...place("Uppsala", 59.86, 17.64, "2023-07-01"), updatedAt: 200 },
    ];
    expect(
      names(latestIn({ west: -180, south: -85, east: 180, north: 85 }, places, {}, true)),
    ).toEqual(["Solna", "Uppsala", "Stockholm", "Old"]);
    expect(
      names(
        latestIn(
          { west: -180, south: -85, east: 180, north: 85 },
          places,
          { after: "2020-01-01" },
          true,
        ),
      ),
    ).toEqual(["Solna", "Uppsala", "Stockholm", "Old"]);
  });

  it("is at most 50 places", () => {
    const places = Array.from({ length: 60 }, (_, index) => place(`Place ${index}`, 0, 0));
    expect(latestIn({ west: -1, south: -1, east: 1, north: 1 }, places)).toHaveLength(50);
  });
});

describe("tilesIn", () => {
  const world = { west: -180, south: -85, east: 180, north: 85 };
  const stockholm = { west: 18, south: 59.25, east: 18.2, north: 59.33 };

  it("is the one tile of the world when zoomed out", () => {
    expect(tilesIn(world, 0)).toEqual([{ z: 0, x: 0, y: 0 }]);
    expect(tilesIn(world, 1.9)).toEqual([{ z: 0, x: 0, y: 0 }]);
    expect(tilesIn({ west: -400, south: -90, east: 400, north: 90 }, 2.5)).toEqual([
      { z: 1, x: 0, y: 0 },
      { z: 1, x: 0, y: 1 },
      { z: 1, x: 1, y: 0 },
      { z: 1, x: 1, y: 1 },
    ]);
  });

  it("is the tiles on both sides of the date line in a view across it", () => {
    expect(tilesIn({ west: 170, south: -30, east: -165, north: 0 }, 4)).toEqual([
      { z: 3, x: 7, y: 4 },
      { z: 3, x: 0, y: 4 },
    ]);
    expect(tilesIn({ west: 10, south: 10, east: 5, north: 20 }, 3)).toEqual([
      { z: 2, x: 2, y: 1 },
      { z: 2, x: 3, y: 1 },
      { z: 2, x: 0, y: 1 },
      { z: 2, x: 1, y: 1 },
    ]);
  });

  it("is a level above the map's zoom", () => {
    expect(tilesIn(stockholm, 11.7)).toEqual([{ z: 10, x: 563, y: 301 }]);
    expect(tilesIn(stockholm, 12)).toEqual([
      { z: 11, x: 1126, y: 602 },
      { z: 11, x: 1126, y: 603 },
      { z: 11, x: 1127, y: 602 },
      { z: 11, x: 1127, y: 603 },
    ]);
  });

  it("stops at the deepest tiles", () => {
    const here = { west: 18.07, south: 59.33, east: 18.07, north: 59.33 };
    expect(tilesIn(here, 19)).toEqual(tilesIn(here, 25));
    expect(tilesIn(here, 19)[0].z).toBe(18);
  });
});

describe("tags", () => {
  it("are lowercased, without their # and extra spaces", () => {
    expect(tagKey("  #Old   Town ")).toBe("old town");
    expect(tagKey("##ÅKER")).toBe("åker");
    expect(tagKey(" # ")).toBe("");
  });

  it("are only kept once, in the order they were given", () => {
    expect(cleanTags([" Food ", "#hiking", "food", " ", "Hiking", "boats"])).toEqual([
      "food",
      "hiking",
      "boats",
    ]);
  });

  it("are listed most used first, then by name", () => {
    expect(
      tagsOf([{ tags: ["food", "boats"] }, { tags: ["hiking", "food"] }, { tags: [] }]),
    ).toEqual(["food", "boats", "hiking"]);
    expect(
      commonTags([
        { tag: "boats", count: 2 },
        { tag: "food", count: 3 },
        { tag: "boats", count: 2 },
      ]),
    ).toEqual(["boats", "food"]);
    const many = Array.from({ length: 25 }, (_, index) => ({ tag: `tag ${index}`, count: 1 }));
    expect(commonTags([...many, { tag: "tag 24", count: 1 }])).toHaveLength(25);
    expect(commonTags([...many, { tag: "tag 24", count: 1 }])[0]).toBe("tag 24");
  });

  it("are found by how they start", () => {
    expect(tagsStarting(["food", "fjords", "seafood"], "f")).toEqual(["food", "fjords"]);
    expect(tagsStarting(["food"], "")).toEqual(["food"]);
  });

  it("are a part of the address", () => {
    expect(filterSearch({ tags: ["old town & more", "food"], when: { kind: "visited" } })).toBe(
      "?tag=old%20town%20%26%20more&tag=food",
    );
    expect(pickedTags("?tag=Old+Town&other=1&tag=%23food&tag=food&tag=")).toEqual([
      "old town",
      "food",
    ]);
    expect(pickedTags("")).toEqual([]);
    expect(pickedTags("?tag=a&tag=b&tag=c&tag=d&tag=e&tag=f")).toEqual(["a", "b", "c", "d", "e"]);
  });
});

describe("pinTilts", () => {
  const pin = (id: string, latitude: number, longitude: number, count?: number) => ({
    id,
    latitude,
    longitude,
    count,
  });

  it("fans out the pins with the same coordinates and leaves the others upright", () => {
    expect([
      ...pinTilts([
        pin("a", 59.33, 18.07),
        pin("b", 57.7, 11.97),
        pin("c", 59.33, 18.07),
        pin("d", 57.7, 11.97),
        pin("e", 59.33, 18.07),
        pin("f", 55.6, 13),
        pin("g", 55.6, 13.00001),
      ]),
    ]).toEqual([
      ["a", { tilt: -40, spread: 40 }],
      ["c", { tilt: 0, spread: 40 }],
      ["e", { tilt: 40, spread: 40 }],
      ["b", { tilt: -20, spread: 40 }],
      ["d", { tilt: 20, spread: 40 }],
      ["f", { tilt: 0, spread: 0 }],
      ["g", { tilt: 0, spread: 0 }],
    ]);
  });

  it("spreads many pins around the whole circle", () => {
    const tilts = pinTilts(Array.from({ length: 12 }, (_, index) => pin(String(index), 1, 2)));
    expect(tilts.get("0")).toEqual({ tilt: -165, spread: 30 });
    expect(tilts.get("11")).toEqual({ tilt: 165, spread: 30 });
  });

  it("leaves groups of places alone", () => {
    expect(pinTilts([pin("a", 1, 2, 3), pin("b", 1, 2)])).toEqual(
      new Map([["b", { tilt: 0, spread: 0 }]]),
    );
  });
});

describe("groupBox", () => {
  it("is the box around a group's places", () => {
    expect(groupBox({ south: 59.33, west: 18, north: 59.36, east: 18.07 })).toEqual([
      59.33, 18, 59.36, 18.07,
    ]);
  });

  it("is missing for a group from a backend that does not send it", () => {
    expect(groupBox({})).toBeUndefined();
  });
});

describe("the days filter", () => {
  it.each([
    ["", { kind: "visited" }],
    ["?tag=food", { kind: "visited" }],
    ["?when=planned", { kind: "planned" }],
    ["?when=all&tag=food", { kind: "all" }],
    ["?when=soon", { kind: "visited" }],
    ["?when=dates", { kind: "dates" }],
    ["?from=2025-06-01", { kind: "dates", from: "2025-06-01" }],
    ["?to=2025-06-30&when=planned", { kind: "dates", to: "2025-06-30" }],
    ["?from=2025-06-01&to=2025-06-30", { kind: "dates", from: "2025-06-01", to: "2025-06-30" }],
    ["?from=2025-02-30&to=last%20summer", { kind: "visited" }],
    ["?from=1899-12-31&to=2025-6-1", { kind: "visited" }],
  ])("reads %s", (search, when) => {
    expect(pickedWhen(search)).toEqual(when);
  });

  it.each([
    [[], { kind: "visited" }, ""],
    [["old town", "food"], { kind: "visited" }, "?tag=old%20town&tag=food"],
    [[], { kind: "planned" }, "?when=planned"],
    [["food"], { kind: "all" }, "?tag=food&when=all"],
    [[], { kind: "dates" }, "?when=dates"],
    [[], { kind: "dates", from: "2025-06-01" }, "?from=2025-06-01"],
    [
      ["food"],
      { kind: "dates", from: "2025-06-01", to: "2025-06-30" },
      "?tag=food&from=2025-06-01&to=2025-06-30",
    ],
  ] as const)("writes %j %j as %s and reads it back", (tags, when, search) => {
    expect(filterSearch({ tags: [...tags], when })).toBe(search);
    expect(pickedWhen(search)).toEqual(when);
  });

  it("keeps only verified streamers in the address", () => {
    expect(filterSearch({ tags: ["food"], when: { kind: "planned" }, verified: true })).toBe(
      "?tag=food&when=planned&verified=true",
    );
    expect(filterSearch({ tags: [], when: { kind: "visited" }, verified: true })).toBe(
      "?verified=true",
    );
    expect(pickedVerified("?tag=food&verified=true")).toBe(true);
    expect(pickedVerified("?verified=1")).toBe(false);
    expect(pickedVerified("")).toBe(false);
  });

  it("keeps the live places layer in the address", () => {
    expect(
      filterSearch({
        tags: ["food"],
        when: { kind: "all" },
        verified: true,
        live: "only",
        updated: true,
      }),
    ).toBe("?tag=food&when=all&verified=true&live=only&sort=updated");
    expect(filterSearch({ tags: [], when: { kind: "visited" }, live: "hidden" })).toBe(
      "?live=hidden",
    );
    expect(filterSearch({ tags: [], when: { kind: "visited" }, live: "all" })).toBe("");
    expect(pickedLive("?tag=food&live=only")).toBe("only");
    expect(pickedLive("?live=hidden")).toBe("hidden");
    expect(pickedLive("?live=none")).toBe("none");
    expect(pickedLive("?live=true")).toBe("all");
    expect(pickedLive("")).toBe("all");
  });

  it("keeps the recently updated order in the address", () => {
    expect(
      filterSearch({ tags: ["food"], when: { kind: "all" }, verified: true, updated: true }),
    ).toBe("?tag=food&when=all&verified=true&sort=updated");
    expect(
      filterSearch({ tags: [], when: { kind: "visited" }, verified: false, updated: true }),
    ).toBe("?sort=updated");
    expect(filterSearch({ tags: [], when: { kind: "visited" } })).toBe("");
    expect(pickedUpdated("?tag=food&sort=updated")).toBe(true);
    expect(pickedUpdated("?sort=date")).toBe(false);
    expect(pickedUpdated("")).toBe(false);
  });

  it("keeps the picked streamers in the address", () => {
    expect(
      filterSearch({ streamers: ["page 1", "page2"], tags: ["food"], when: { kind: "all" } }),
    ).toBe("?streamer=page%201&streamer=page2&tag=food&when=all");
    expect(filterSearch({ streamers: [], tags: [], when: { kind: "visited" } })).toBe("");
    expect(pickedStreamers("?streamer=page%201&tag=food&streamer=page2&streamer=")).toEqual([
      "page 1",
      "page2",
    ]);
    expect(pickedStreamers("?streamer=a&streamer=a")).toEqual(["a"]);
    expect(pickedStreamers("")).toEqual([]);
  });

  it("picks at most 10 streamers", () => {
    const pages = Array.from({ length: 12 }, (_, index) => `page${index}`);
    expect(pickedStreamers(`?${pages.map((page) => `streamer=${page}`).join("&")}`)).toEqual(
      pages.slice(0, 10),
    );
    expect(toggledStreamer(pages.slice(0, 9), "new")).toEqual([...pages.slice(0, 9), "new"]);
    expect(toggledStreamer(pages.slice(0, 10), "new")).toEqual(pages.slice(0, 10));
    expect(toggledStreamer(pages.slice(0, 10), "page3")).toEqual(
      pages.slice(0, 10).filter((page) => page !== "page3"),
    );
  });

  it.each([
    ["?map=12.5/59.3293/18.0686", { zoom: 12.5, latitude: 59.3293, longitude: 18.0686 }],
    ["?tag=food&map=2/-33.86/151.2", { zoom: 2, latitude: -33.86, longitude: 151.2 }],
    ["?map=5/10/190", { zoom: 5, latitude: 10, longitude: -170 }],
    ["?map=5/10/-540", { zoom: 5, latitude: 10, longitude: -180 }],
    ["?map=19/85/180", { zoom: 19, latitude: 85, longitude: 180 }],
    ["?map=20/10/10", null],
    ["?map=-1/10/10", null],
    ["?map=5/86/10", null],
    ["?map=5/10", null],
    ["?map=5/10/10/3", null],
    ["?map=5//10", null],
    ["?map=5/north/10", null],
    ["?map=5/1e1/10", null],
    ["?tag=food", null],
    ["", null],
  ])("reads the map's view in %s", (search, view) => {
    expect(pickedView(search)).toEqual(view);
  });

  it("keeps the map's view next to the filters", () => {
    expect(viewSearch("", { zoom: 12.504, latitude: 59.329304, longitude: 18.068596 })).toBe(
      "?map=12.5/59.3293/18.0686",
    );
    expect(viewSearch("?tag=food", { zoom: 2, latitude: -33.86, longitude: 151.2 })).toBe(
      "?tag=food&map=2/-33.86/151.2",
    );
    expect(viewSearch("?tag=food", null)).toBe("?tag=food");
    expect(viewSearch("", null)).toBe("");
  });

  it.each([
    [true, "7b0c", { page: "", id: "7b0c", spot: null }],
    [true, "7b0c/2", { page: "", id: "7b0c", spot: 2 }],
    [false, "twitch%3A1/7b0c", { page: "twitch:1", id: "7b0c", spot: null }],
    [false, "twitch%3A1/7b0c/0", { page: "twitch:1", id: "7b0c", spot: 0 }],
  ] as const)("names a place in the address, own %j, as %s", (own, mark, place) => {
    expect(placeMark(own, place)).toBe(`#${mark}`);
    expect(markedPlace(own, mark)).toEqual(place);
  });

  it("reads no place or spot from a broken address", () => {
    expect(placeMark(true, null)).toBe("");
    expect(markedPlace(true, "")).toBe(null);
    expect(markedPlace(false, "")).toBe(null);
    expect(markedPlace(false, "7b0c")).toBe(null);
    expect(markedPlace(false, "%E0/7b0c")).toBe(null);
    expect(markedPlace(true, "7b0c/second")).toEqual({ page: "", id: "7b0c", spot: null });
    expect(markedPlace(false, "p/7b0c/-1")).toEqual({ page: "p", id: "7b0c", spot: null });
  });

  it("knows the days that exist", () => {
    expect(
      ["2024-02-29", "2025-02-29", "2025-13-01", "2025-06-31", "25-06-01", ""].map(isDay),
    ).toEqual([true, false, false, false, false, false]);
  });

  it("turns a choice into days", () => {
    expect(daysOf({ kind: "visited" }, "2026-12-10")).toEqual({ to: "2026-12-10" });
    expect(daysOf({ kind: "planned" }, "2026-12-31")).toEqual({ after: "2026-12-31" });
    expect(daysOf({ kind: "all" }, "2026-12-10")).toEqual({});
    expect(daysOf({ kind: "dates" }, "2026-12-10")).toEqual({});
    expect(daysOf({ kind: "dates", from: "2025-06-01", to: "2025-06-30" }, "2026-12-10")).toEqual({
      from: "2025-06-01",
      to: "2025-06-30",
    });
  });

  it("asks for a tile's days after its tags", () => {
    expect(tileSearch({ tags: [], days: {} })).toBe("");
    expect(tileSearch({ tags: ["food"], days: { to: "2026-12-10" } })).toBe(
      "?tag=food&to=2026-12-10",
    );
    expect(tileSearch({ tags: [], days: { after: "2026-12-10" } })).toBe("?after=2026-12-10");
    expect(tileSearch({ tags: ["food"], days: { to: "2026-12-10" }, verified: true })).toBe(
      "?tag=food&to=2026-12-10&verified=true",
    );
    expect(tileSearch({ tags: [], days: { from: "2025-06-01", to: "2025-06-30" } })).toBe(
      "?from=2025-06-01&to=2025-06-30",
    );
    expect(
      tileSearch({ tags: ["food"], days: { to: "2026-12-10" }, verified: true, updated: true }),
    ).toBe("?tag=food&to=2026-12-10&verified=true");
    expect(
      filtersSearch({ tags: ["food"], days: { to: "2026-12-10" }, verified: true, updated: true }),
    ).toBe("?tag=food&to=2026-12-10&verified=true&sort=updated");
  });

  it("sorts a streamer's places by when they were updated, keeping the order of ties", () => {
    const places = [
      { name: "Old" },
      { name: "Second", updatedAt: 200 },
      { name: "Older" },
      { name: "First", updatedAt: 100 },
      { name: "Third", updatedAt: 300 },
    ];
    expect(recentlyUpdated(places).map((place) => place.name)).toEqual([
      "Third",
      "Second",
      "First",
      "Old",
      "Older",
    ]);
    expect(places[0].name).toBe("Old");
  });

  it("calls a place updated in the last day updated lately", () => {
    const now = 1_000_000_000_000;
    expect(updatedLately(now / 1000, now)).toBe(true);
    expect(updatedLately(now / 1000 - 24 * 60 * 60 + 1, now)).toBe(true);
    expect(updatedLately(now / 1000 - 24 * 60 * 60, now)).toBe(false);
    expect(updatedLately(undefined, now)).toBe(false);
  });

  it("merges the streamers of the tiles in view, ordered like the places", () => {
    const at = (page: string, longitude: number, rest: object = {}) => ({
      page,
      count: 2,
      updatedAt: 100,
      south: 10,
      west: longitude,
      north: 20,
      east: longitude + 5,
      ...rest,
    });
    const travelers = [
      at("anna", 0, { date: "2024-01-01", updatedAt: 300 }),
      at("anna", 10, { date: "2025-05-01", more: true }),
      at("erik", 0, { date: "2024-06-01", updatedAt: 200 }),
      at("bo", 0),
      at("far", 100, { date: "2030-01-01" }),
    ];
    const view = { south: 0, west: -10, north: 30, east: 30 };
    const found = travelersIn(view, travelers);
    expect(found.map((traveler) => traveler.page)).toEqual(["anna", "erik", "bo"]);
    expect(found[0]).toMatchObject({ count: 4, more: true, updatedAt: 300, date: "2025-05-01" });
    expect(travelersIn(view, travelers, {}, true).map((traveler) => traveler.page)).toEqual([
      "anna",
      "erik",
      "bo",
    ]);
    expect(travelersIn(view, travelers, { after: "2023-01-01" })[0].date).toBe("2024-01-01");
    expect(
      travelersIn({ south: 0, west: 170, north: 30, east: 3 }, travelers).map(
        (traveler) => traveler.page,
      ),
    ).toEqual(["erik", "anna", "bo"]);
    expect(travelersIn({ south: 30.5, west: -10, north: 40, east: 30 }, travelers)).toEqual([]);
    expect(travelers[0].count).toBe(2);
  });

  it("says how long ago a streamer updated their places in days, months or years", () => {
    const now = 1_000_000_000_000;
    const ago = (days: number) => updatedText(now / 1000 - days * 86_400, "en", now);
    expect(ago(0)).toBe("today");
    expect(ago(1.5)).toBe("yesterday");
    expect(ago(29)).toBe("29 days ago");
    expect(ago(30)).toBe("last month");
    expect(ago(200)).toBe("6 months ago");
    expect(ago(800)).toBe("2 years ago");
    expect(updatedText(now / 1000 + 60, "en", now)).toBe("today");
  });

  const trip = { date: "2025-01-15", endDate: "2025-01-20" };

  it.each([
    [{ date: "2025-06-01" }, {}, true],
    [{}, {}, true],
    [{}, { to: "2025-06-01" }, true],
    [{}, { from: "2025-06-01" }, false],
    [{}, { from: "1900-01-01", to: "2025-06-01" }, false],
    [{ date: "2025-06-01" }, { to: "2025-06-01" }, true],
    [{ date: "2025-06-02" }, { to: "2025-06-01" }, false],
    [{ date: "2025-06-01" }, { from: "2025-06-01" }, true],
    [{ date: "2025-05-31" }, { from: "2025-06-01" }, false],
    [trip, { to: "2025-01-14" }, false],
    [trip, { to: "2025-01-15" }, true],
    [trip, { from: "2025-01-20" }, true],
    [trip, { from: "2025-01-21" }, false],
    [trip, { from: "2025-01-17", to: "2025-01-18" }, true],
    [trip, { after: "2025-01-14" }, true],
    [trip, { after: "2025-01-15" }, false],
    [{}, { after: "1900-01-01" }, false],
    [{ date: "2025-01-15", endDate: "2025-01-10" }, { from: "2025-01-12" }, true],
  ])("has %j in %j: %s", (place, days, found) => {
    expect(inDays(place, days)).toBe(found);
  });

  it("keeps the order, but has what is to come soonest first", () => {
    const places = [
      { name: "Later", date: "2031-03-01" },
      { name: "Soon", date: "2031-02-01" },
      { name: "Trip", ...trip },
      { name: "Old", date: "2020-05-01" },
      { name: "Undated" },
    ];
    const names = (days: { from?: string; to?: string; after?: string }) =>
      byDays(places, days).map((place) => place.name);
    expect(names({})).toEqual(["Later", "Soon", "Trip", "Old", "Undated"]);
    expect(names({ to: "2026-12-10" })).toEqual(["Trip", "Old", "Undated"]);
    expect(names({ from: "2026-12-11" })).toEqual(["Later", "Soon"]);
    expect(names({ after: "2026-12-10" })).toEqual(["Soon", "Later"]);
    expect(names({ from: "2025-01-20" })).toEqual(["Later", "Soon", "Trip"]);
    expect(names({ after: "2025-01-15" })).toEqual(["Soon", "Later"]);
    expect(names({ after: "2025-01-14" })).toEqual(["Trip", "Soon", "Later"]);
    expect(names({ from: "2025-01-18", to: "2031-02-01" })).toEqual(["Soon", "Trip"]);
    expect(places[0].name).toBe("Later");
    expect(
      [{}, { to: "2026-12-10" }, { from: "2026-12-11" }, { after: "2026-12-10" }].map(soonestFirst),
    ).toEqual([false, false, false, true]);
  });

  it("has what is to come soonest first in a view too", () => {
    const place = (name: string, date: string) => ({
      id: name,
      page: "erik",
      latitude: 59.33,
      longitude: 18.07,
      name,
      date,
    });
    const view = { west: 17.9, south: 59.2, east: 18.2, north: 59.4 };
    const places = [place("Later", "2031-03-01"), place("Soon", "2031-02-01")];
    expect(latestIn(view, [...places], { after: "2026-12-10" }).map((found) => found.name)).toEqual(
      ["Soon", "Later"],
    );
    expect(latestIn(view, [...places], { to: "2031-12-11" }).map((found) => found.name)).toEqual([
      "Later",
      "Soon",
    ]);
  });

  it("takes today from the earliest time zone", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-10T09:59:59Z"));
      expect(today()).toBe("2026-12-10");
      vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
      expect(today()).toBe("2026-12-11");
    } finally {
      vi.useRealTimers();
    }
  });

  it("plans a place from the day after today", () => {
    expect(
      [{ date: "2026-12-11" }, { date: "2026-12-10" }, { date: "2020-01-01" }, {}].map((place) =>
        planned(place, "2026-12-10"),
      ),
    ).toEqual([true, false, false, false]);
  });
});

describe("the spots", () => {
  const links = [
    { url: "https://clips.twitch.tv/First", spot: 1 },
    { url: "https://example.com" },
    { url: "https://clips.twitch.tv/Second", description: "Tower", spot: 2 },
    { url: "https://clips.twitch.tv/Third", spot: 1 },
    { url: "https://example.com/lost", spot: 7 },
  ];
  const spots = [
    { latitude: 35.71, longitude: 139.8, name: "Senso-ji" },
    { latitude: 35.66, longitude: 139.7 },
    { latitude: 35.68, longitude: 139.76, name: "Tower" },
  ];

  it("names a spot's pin by its position", () => {
    expect([spotId(0), spotId(9)]).toEqual(["spot:0", "spot:9"]);
    expect(["spot:0", "spot:9", "7b0c", ""].map(spotIndex)).toEqual([0, 9, null, null]);
  });

  it("lists the links outside the spots first and then each spot's", () => {
    expect(spotGroups(links, spots)).toEqual({
      loose: [{ url: "https://example.com" }, { url: "https://example.com/lost", spot: 7 }],
      spots: [
        { index: 0, spot: { latitude: 35.71, longitude: 139.8, name: "Senso-ji" }, links: [] },
        {
          index: 1,
          spot: { latitude: 35.66, longitude: 139.7 },
          links: [
            { url: "https://clips.twitch.tv/First", spot: 1 },
            { url: "https://clips.twitch.tv/Third", spot: 1 },
          ],
        },
        {
          index: 2,
          spot: { latitude: 35.68, longitude: 139.76, name: "Tower" },
          links: [{ url: "https://clips.twitch.tv/Second", description: "Tower", spot: 2 }],
        },
      ],
    });
    expect(spotGroups([], [])).toEqual({ loose: [], spots: [] });
  });

  it("finds where on the tiles a coordinate is", () => {
    expect(tileAt(0, 0, 1)).toEqual({ x: 1, y: 1 });
    expect(tileAt(0, 90, 2)).toEqual({ x: 3, y: 2 });
    const tokyo = tileAt(35.68, 139.76, 15);
    expect([Math.floor(tokyo.x), Math.floor(tokyo.y)]).toEqual([29105, 12903]);
  });

  it("moves a spot and keeps its links in it", () => {
    expect(movedSpot({ links, spots }, 2, 0)).toEqual({
      links: [
        { url: "https://clips.twitch.tv/First", spot: 2 },
        { url: "https://example.com" },
        { url: "https://clips.twitch.tv/Second", description: "Tower", spot: 0 },
        { url: "https://clips.twitch.tv/Third", spot: 2 },
        { url: "https://example.com/lost", spot: 7 },
      ],
      spots: [
        { latitude: 35.68, longitude: 139.76, name: "Tower" },
        { latitude: 35.71, longitude: 139.8, name: "Senso-ji" },
        { latitude: 35.66, longitude: 139.7 },
      ],
    });
    expect(movedSpot({ links, spots }, 0, 1).spots.map((spot) => spot.name)).toEqual([
      undefined,
      "Senso-ji",
      "Tower",
    ]);
  });

  it("changes the links of a spot or of the place", () => {
    expect(
      withSpotLinks({ links, spots }, 1, [
        { url: "https://clips.twitch.tv/Third", spot: 1 },
        { url: "https://example.com/new" },
      ]),
    ).toEqual([
      { url: "https://example.com" },
      { url: "https://example.com/lost" },
      { url: "https://clips.twitch.tv/Third", spot: 1 },
      { url: "https://example.com/new", spot: 1 },
      { url: "https://clips.twitch.tv/Second", description: "Tower", spot: 2 },
    ]);
    expect(withSpotLinks({ links, spots }, null, [{ url: "https://example.com/only" }])).toEqual([
      { url: "https://example.com/only" },
      { url: "https://clips.twitch.tv/First", spot: 1 },
      { url: "https://clips.twitch.tv/Third", spot: 1 },
      { url: "https://clips.twitch.tv/Second", description: "Tower", spot: 2 },
    ]);
  });

  it("removes a spot and takes its links out of it", () => {
    expect(withoutSpot({ links, spots }, 1)).toEqual({
      links: [
        { url: "https://clips.twitch.tv/First" },
        { url: "https://example.com" },
        { url: "https://clips.twitch.tv/Second", description: "Tower", spot: 1 },
        { url: "https://clips.twitch.tv/Third" },
        { url: "https://example.com/lost", spot: 6 },
      ],
      spots: [
        { latitude: 35.71, longitude: 139.8, name: "Senso-ji" },
        { latitude: 35.68, longitude: 139.76, name: "Tower" },
      ],
    });
  });
});

describe("latestSearch", () => {
  it("has the view and the filters", () => {
    expect(
      latestSearch(
        { west: 2.8125, south: 50.2734375, east: 7.03125, north: 53.4375 },
        { tags: ["old town"], days: { to: "2026-12-17" }, verified: true, updated: true },
      ),
    ).toBe(
      "?west=2.8125&south=50.2734375&east=7.03125&north=53.4375&tag=old%20town&to=2026-12-17&verified=true&sort=updated",
    );
  });
});

describe("withoutApart", () => {
  const gothenburg = { latitude: 57.7, longitude: 11.97 };
  const harbour = { latitude: 57.71, longitude: 11.95 };
  const stockholm = { latitude: 59.33, longitude: 18.07 };
  const group = (places: Spot[], count = places.length) => ({
    id: "group",
    name: `${count} places`,
    latitude: places.reduce((sum, place) => sum + place.latitude, 0) / places.length,
    longitude: places.reduce((sum, place) => sum + place.longitude, 0) / places.length,
    count,
    level: 3,
    box: [57.7, 11.95, 59.33, 18.07] as [number, number, number, number],
  });

  it("takes the places drawn on their own out of their group and centres it on the rest", () => {
    const [left] = withoutApart([group([gothenburg, harbour, stockholm])], [stockholm]);
    expect(left.count).toBe(2);
    expect(left.name).toBe("2 places");
    expect(left.latitude).toBeCloseTo(57.705);
    expect(left.longitude).toBeCloseTo(11.96);
  });

  it("removes a group when all its places are drawn on their own", () => {
    expect(withoutApart([group([gothenburg, stockholm])], [gothenburg, stockholm])).toEqual([]);
  });

  it("leaves groups in other cells, of 100 or more and without a level alone", () => {
    const pins = [
      group([gothenburg, stockholm]),
      group([gothenburg, stockholm], 100),
      { ...group([gothenburg, stockholm]), level: undefined },
    ];
    expect(withoutApart(pins, [{ latitude: -33.87, longitude: 151.21 }])).toEqual(pins);
    expect(withoutApart(pins.slice(1), [gothenburg])).toEqual(pins.slice(1));
  });
});

describe("withLiveGroups", () => {
  const live = (id: string, latitude: number, longitude: number): Pin => ({
    id,
    latitude,
    longitude,
    name: `Place ${id}`,
    owner: `Streamer ${id}`,
    live: true,
  });
  const gothenburg = live("a", 57.7, 11.97);
  const harbour = live("b", 57.71, 11.95);
  const sydney = live("c", -33.87, 151.21);
  const group: Pin = {
    id: "group",
    name: "2 places",
    latitude: 59.33,
    longitude: 18.07,
    count: 2,
    level: 3,
    box: [59.3, 18, 59.4, 18.1],
  };

  it("draws the live places of a cell as one group with the rest of the cell", () => {
    const [joined, alone] = withLiveGroups([group, gothenburg, harbour, sydney], 3, null);
    expect(joined).toMatchObject({
      latitude: 57.705,
      longitude: 11.96,
      name: "Streamer a, Streamer b",
      count: 4,
      rest: 2,
      live: true,
      members: [gothenburg, harbour],
      box: [57.7, 11.95, 59.4, 18.1],
    });
    expect(alone).toBe(sydney);
  });

  it("groups an only live place with the rest of its cell, and leaves it alone without", () => {
    expect(withLiveGroups([group, gothenburg], 3, null)).toEqual([
      {
        id: "live:3/4/2",
        latitude: 57.7,
        longitude: 11.97,
        name: "Streamer a",
        count: 3,
        box: [57.7, 11.97, 59.4, 18.1],
        live: true,
        rest: 2,
        members: [gothenburg],
      },
    ]);
    expect(withLiveGroups([gothenburg], 3, null)).toEqual([gothenburg]);
  });

  it("is recently updated when one of its places is", () => {
    expect(withLiveGroups([{ ...group, recent: true }, gothenburg], 3, null)[0].recent).toBe(true);
    expect(withLiveGroups([group, { ...gothenburg, recent: true }], 3, null)[0].recent).toBe(true);
    expect(withLiveGroups([group, gothenburg], 3, null)[0].recent).toBeUndefined();
  });

  it("has the face of its streamer when all of it is one streamer's", () => {
    const bo = { name: "Bo", avatar: "bo.png" };
    const places = [
      { ...group, face: bo },
      { ...gothenburg, owner: "Bo", avatar: "bo.png" },
    ];
    expect(withLiveGroups(places, 3, null)[0].face).toEqual(bo);
    expect(
      withLiveGroups([...places, { ...harbour, owner: "Cleo" }], 3, null)[0].face,
    ).toBeUndefined();
    expect(withLiveGroups([group, places[1]], 3, null)[0].face).toBeUndefined();
  });

  it("leaves the opened place, the places of other cells and the last zoom level alone", () => {
    expect(withLiveGroups([group, gothenburg, harbour], 3, "a")).toMatchObject([
      { count: 3, rest: 2, members: [harbour] },
      gothenburg,
    ]);
    expect(withLiveGroups([gothenburg, sydney], 3, null)).toEqual([gothenburg, sydney]);
    expect(withLiveGroups([group, gothenburg, harbour], 21, null)).toEqual([
      group,
      gothenburg,
      harbour,
    ]);
  });
});

describe("withNearGroups", () => {
  const group = (id: string, latitude: number, longitude: number, count: number): Pin => ({
    id,
    name: `${count} places`,
    latitude,
    longitude,
    count,
    level: 10,
    box: [latitude - 0.25, longitude - 0.25, latitude + 0.25, longitude + 0.25],
  });
  const pin = (id: string, latitude: number, longitude: number, live?: boolean): Pin => ({
    id,
    name: `Place ${id}`,
    owner: `Streamer ${id}`,
    latitude,
    longitude,
    ...(live && { live }),
  });

  it("joins groups closer than half a cell and the pins near them", () => {
    const [joined, far, alone] = withNearGroups(
      [
        group("a", 57.7, 11.97, 3),
        group("b", 57.71, 11.98, 1),
        pin("c", 57.705, 11.975, true),
        group("d", 59.33, 18.07, 2),
        pin("e", 57.7, 12.2),
      ],
      10,
      null,
    );
    expect(joined).toMatchObject({
      id: "a",
      count: 5,
      level: 10,
      name: "Streamer c",
      live: true,
      rest: 4,
      members: [{ id: "c" }],
      box: [57.45, 11.72, 57.96, 12.23],
    });
    expect(joined.latitude).toBeCloseTo(57.703);
    expect(far.id).toBe("d");
    expect(alone.id).toBe("e");
  });

  it("has the face of its streamer when all it joins is one streamer's", () => {
    const bo = { name: "Bo", avatar: "bo.png" };
    const places = [
      { ...group("a", 57.7, 11.97, 5), face: bo },
      { ...group("b", 57.71, 11.98, 4), face: bo },
      { ...pin("c", 57.705, 11.975), owner: "Bo", avatar: "bo.png" },
    ];
    expect(withNearGroups(places, 10, null)).toMatchObject([{ count: 10, face: bo }]);
    const mixed = [...places, { ...pin("d", 57.704, 11.974), owner: "Dan" }];
    expect(withNearGroups(mixed, 10, null)[0].face).toBeUndefined();
    const joinedTo = (count: number) =>
      withNearGroups([places[0], { ...places[1], count }], 10, null)[0];
    expect(joinedTo(94)).toMatchObject({ count: 99, face: bo });
    expect(joinedTo(95).count).toBe(100);
    expect(joinedTo(95).face).toBeUndefined();
    const unknown = [places[0], group("b", 57.71, 11.98, 4)];
    expect(withNearGroups(unknown, 10, null)[0].face).toBeUndefined();
  });

  it("leaves pins apart from groups, the opened place and the last zoom level alone", () => {
    const pins = [pin("a", 57.7, 11.97), pin("b", 57.7001, 11.9701)];
    expect(withNearGroups(pins, 10, null)).toEqual(pins);
    const opened = [group("a", 57.7, 11.97, 3), pin("b", 57.7001, 11.9701)];
    expect(withNearGroups(opened, 10, "b")).toEqual(opened);
    const last = [group("a", 57.7, 11.97, 3), group("b", 57.7001, 11.9701, 2)];
    expect(withNearGroups(last, 21, null)).toEqual(last);
  });
});

describe("timelineDays", () => {
  it("is each start date once, oldest first", () => {
    expect(
      timelineDays([
        { date: "2026-03-10" },
        {},
        { date: "2026-02-27" },
        { date: "2026-03-10" },
        { date: "2025-12-31" },
      ]),
    ).toEqual(["2025-12-31", "2026-02-27", "2026-03-10"]);
  });

  it("has no days without dated places", () => {
    expect(timelineDays([])).toEqual([]);
    expect(timelineDays([{}, {}])).toEqual([]);
  });

  it("leaves out dates that are no days", () => {
    expect(timelineDays([{ date: "soon" }, { date: "2026-03-10" }])).toEqual(["2026-03-10"]);
  });
});

describe("latestStarted", () => {
  const ids = (places: { id: string; date?: string }[]) =>
    latestStarted(places).map((place) => place.id);

  it("is the place with the latest start date", () => {
    expect(
      ids([
        { id: "a", date: "2026-03-01" },
        { id: "b", date: "2026-03-10" },
        { id: "c", date: "2026-03-05" },
      ]),
    ).toEqual(["b"]);
  });

  it("is every place that started on the latest day", () => {
    expect(
      ids([
        { id: "a", date: "2026-03-10" },
        { id: "b", date: "2026-03-01" },
        { id: "c", date: "2026-03-10" },
      ]),
    ).toEqual(["a", "c"]);
  });

  it("is never a place without a date", () => {
    expect(ids([{ id: "a" }, { id: "b", date: "2026-03-01" }, { id: "c" }])).toEqual(["b"]);
    expect(ids([{ id: "a" }])).toEqual([]);
  });
});

describe("dotSpacings", () => {
  const spacings = (pixels: [number, number][]) =>
    pixels.map((_, index) =>
      dotSpacings(
        pixels.map(([x, y], index) => ({
          id: String(index),
          latitude: (Math.atan(Math.sinh(Math.PI * (1 - y / 32768))) * 180) / Math.PI,
          longitude: (x / 65536) * 360 - 180,
        })),
      ).get(String(index)),
    );

  it("is the distance to the nearest dot at zoom 8", () => {
    expect(
      spacings([
        [1000, 1000],
        [1010, 1000],
        [1010, 1030],
      ]),
    ).toEqual([10, 10, 30]);
  });

  it("finds the nearest dot past others that are closer sideways", () => {
    expect(
      spacings([
        [1000, 1000],
        [1005, 3000],
        [1040, 1000],
      ]),
    ).toEqual([40, 2000, 40]);
  });

  it("leaves out places at the same spot", () => {
    expect(
      spacings([
        [1000, 1000],
        [1000, 1000],
        [1001, 1000],
        [1100, 1000],
      ]),
    ).toEqual([100, 100, 99, 99]);
  });

  it("has an end for a place far from the others", () => {
    expect(spacings([[1000, 1000]])).toEqual([4096]);
  });
});

describe("currentPlaces", () => {
  const now = Date.parse("2026-03-10T10:00:00Z");
  const ids = (places: { id: string; date?: string; endDate?: string; page?: string }[]) => [
    ...currentPlaces(places, (place) => place.page, now),
  ];

  it("is the place whose days include today, the one that started last first", () => {
    expect(
      ids([
        { id: "next", date: "2026-03-12" },
        { id: "long", date: "2026-03-01", endDate: "2026-03-20" },
        { id: "short", date: "2026-03-08", endDate: "2026-03-11" },
        { id: "before", date: "2026-03-09" },
      ]),
    ).toEqual(["short"]);
  });

  it("is a place of the day somewhere in the world when none is of today", () => {
    expect(
      ids([
        { id: "tomorrow", date: "2026-03-11" },
        { id: "yesterday", date: "2026-03-09" },
      ]),
    ).toEqual(["yesterday"]);
  });

  it("is no place when the streamer is not travelling", () => {
    expect(
      ids([
        { id: "undated" },
        { id: "old", date: "2025-03-01" },
        { id: "last", date: "2025-08-13" },
        { id: "planned", date: "2026-06-01" },
      ]),
    ).toEqual([]);
  });

  it("is the place that started last when it lasts and the streamer is not travelling", () => {
    expect([
      ...currentPlaces(
        [
          { id: "undated", page: "one" },
          { id: "old", date: "2025-03-01", page: "one" },
          { id: "last", date: "2025-08-13", page: "one" },
          { id: "planned", date: "2026-06-01", page: "one" },
          { id: "before", date: "2026-03-01", page: "two" },
          { id: "today", date: "2026-03-10", page: "two" },
          { id: "next", date: "2026-06-01", page: "three" },
          { id: "later", date: "2026-07-01", page: "three" },
        ],
        (place) => place.page,
        now,
        true,
      ),
    ]).toEqual(["last", "today"]);
  });

  it("is the only place whatever its days", () => {
    expect(ids([{ id: "old", date: "2025-03-01" }])).toEqual(["old"]);
    expect(ids([{ id: "planned", date: "2026-06-01" }])).toEqual(["planned"]);
    expect(ids([{ id: "undated" }])).toEqual(["undated"]);
    expect(ids([])).toEqual([]);
  });

  it("is one place for each streamer", () => {
    expect(
      ids([
        { id: "a", date: "2026-03-01", page: "one" },
        { id: "b", date: "2026-03-10", page: "one" },
        { id: "c", date: "2024-04-01", page: "two" },
        { id: "d", date: "2024-04-01", page: "three" },
        { id: "e", date: "2024-05-01", page: "three" },
      ]),
    ).toEqual(["b", "c"]);
  });
});

describe("untilDay", () => {
  const places = [
    { id: "a", date: "2026-03-01" },
    { id: "b", date: "2026-03-05", endDate: "2026-03-09" },
    { id: "c" },
    { id: "d", date: "2026-03-10" },
  ];
  const ids = (day: string) => untilDay(places, day).map((place) => place.id);

  it("keeps the places that started on or before the day", () => {
    expect(ids("2026-03-01")).toEqual(["a", "c"]);
    expect(ids("2026-03-04")).toEqual(["a", "c"]);
    expect(ids("2026-03-05")).toEqual(["a", "b", "c"]);
    expect(ids("2026-03-10")).toEqual(["a", "b", "c", "d"]);
  });

  it("always keeps the places without a date", () => {
    expect(ids("1999-01-01")).toEqual(["c"]);
  });
});

describe("localDay", () => {
  it("is the day where the streamer is", () => {
    expect(localDay(new Date(2026, 0, 5, 0, 30))).toBe("2026-01-05");
    expect(localDay(new Date(2026, 11, 31, 23, 30))).toBe("2026-12-31");
  });
});

describe("undatedCount", () => {
  it("counts the places without a date", () => {
    expect(undatedCount([{ date: "2026-03-01" }, {}, { date: "" }, { date: undefined }])).toBe(3);
  });
});
