import { describe, expect, it } from "vitest";
import { identitiesOf } from "./remoteControl";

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
