import { describe, expect, it } from "vitest";
import { identitiesOf, shownStreamer } from "./remoteControl";

const twitch = { login: "erik", name: "Erik", avatar: null };
const kick = { login: "erik_k", name: "ErikK", avatar: "https://example.com/a.png" };

describe("identitiesOf", () => {
  it("lists every linked platform, Twitch first", () => {
    expect(identitiesOf({ twitch, kick }, null)).toEqual([
      { login: "erik", name: "Erik", avatar: null, platform: "twitch" },
      { login: "erik_k", name: "ErikK", avatar: "https://example.com/a.png", platform: "kick" },
    ]);
  });

  it("puts the platform of the address first", () => {
    expect(identitiesOf({ twitch, kick }, "kick")).toEqual([
      { login: "erik_k", name: "ErikK", avatar: "https://example.com/a.png", platform: "kick" },
      { login: "erik", name: "Erik", avatar: null, platform: "twitch" },
    ]);
  });

  it("leaves out a platform that is not linked", () => {
    expect(identitiesOf({ twitch: null, kick }, "twitch")).toEqual([
      { login: "erik_k", name: "ErikK", avatar: "https://example.com/a.png", platform: "kick" },
    ]);
    expect(identitiesOf({ twitch: null, kick: null }, null)).toEqual([]);
  });
});

describe("shownStreamer", () => {
  const twitch = { login: "erik", name: "Erik", avatar: "t.png" };
  const kick = { login: "erik_kick", name: "ErikKick", avatar: null };

  it("shows the account's name with the channel of the address", () => {
    expect(shownStreamer({ twitch, kick, name: "Erik Moqvist" }, "kick")).toEqual({
      login: "erik_kick",
      name: "Erik Moqvist",
      avatar: null,
      platform: "kick",
      verified: false,
    });
  });

  it("shows the channel's name when the backend gave no name", () => {
    expect(shownStreamer({ twitch, kick }, null)).toEqual({
      login: "erik",
      name: "Erik",
      avatar: "t.png",
      platform: "twitch",
      verified: false,
    });
    expect(shownStreamer({ twitch: null, kick, name: null }, null)?.name).toBe("ErikKick");
  });

  it("says when the account is verified", () => {
    expect(shownStreamer({ twitch, kick, verified: true }, null)?.verified).toBe(true);
  });

  it("is nothing without a linked platform", () => {
    expect(shownStreamer({ twitch: null, kick: null, name: "Erik" }, null)).toBeNull();
  });
});
