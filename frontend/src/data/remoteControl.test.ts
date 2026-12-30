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
  const kick = { login: "erik_kick", name: "ErikKick", avatar: "k.png" };
  const profile = { twitch, kick, name: "Erik Moqvist", avatar: "t.png", verified: false };

  it("shows the account's name with the avatar of the address' channel", () => {
    expect(shownStreamer(profile, "kick")).toEqual({
      name: "Erik Moqvist",
      avatar: "k.png",
      verified: false,
    });
    expect(shownStreamer({ ...profile, avatar: "g.png" }, "twitch")).toEqual({
      name: "Erik Moqvist",
      avatar: "t.png",
      verified: false,
    });
  });

  it("has the account's avatar on an address of no platform", () => {
    expect(shownStreamer({ ...profile, avatar: "k.png", verified: true }, null)).toEqual({
      name: "Erik Moqvist",
      avatar: "k.png",
      verified: true,
    });
  });

  it("has the account's avatar when the address' channel has none", () => {
    expect(
      shownStreamer({ ...profile, kick: { ...kick, avatar: null }, avatar: "t.png" }, "kick"),
    ).toEqual({ name: "Erik Moqvist", avatar: "t.png", verified: false });
    expect(shownStreamer({ ...profile, kick: null, avatar: "g.png" }, "kick")).toEqual({
      name: "Erik Moqvist",
      avatar: "g.png",
      verified: false,
    });
  });

  it("is only the account's name without an avatar", () => {
    expect(
      shownStreamer(
        { twitch: null, kick: null, name: "Erik", avatar: null, verified: false },
        null,
      ),
    ).toEqual({ name: "Erik", avatar: null, verified: false });
  });
});
