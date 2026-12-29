import { describe, expect, test } from "vitest";
import {
  defaultAudio,
  normalizeAudio,
  shownOutputChannel,
  storedOutputChannel,
} from "./moblinAudioSettings";

describe("normalizeAudio", () => {
  test("fills a bare audio with Moblin's decode defaults", () => {
    expect(normalizeAudio({})).toEqual(defaultAudio());
  });

  test("keeps what is given and what a newer Moblin adds", () => {
    const audio = normalizeAudio({
      gainDb: 6,
      audioOutputToInputChannelsMap: { channel2: -1 },
      limiter: true,
    }) as unknown as Record<string, unknown>;
    expect([audio.gainDb, audio.limiter, audio.audioOutputToInputChannelsMap]).toEqual([
      6,
      true,
      { channel1: 0, channel2: -1 },
    ]);
  });
});

describe("output channels", () => {
  test("are shown from 1, with 0 for none", () => {
    expect([0, 1, -1].map(shownOutputChannel)).toEqual([1, 2, 0]);
    expect([1, 2, 0, -3].map(storedOutputChannel)).toEqual([0, 1, -1, -1]);
  });
});
