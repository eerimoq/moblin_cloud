import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createAudio } from "./store";
import { BackendError } from "../../data/backend";
import type { Control } from "../../data/account";

type Moblin = {
  audio: Record<string, unknown>;
  refuse: boolean;
  sent: Control[];
};

const refusal = "Moblin refused the change. Reload the audio settings and try again.";

const kindOf = (control: Control) => Object.keys(control)[0];

const setUp = (readOnly = false) => {
  const moblin: Moblin = {
    audio: { gainDb: 3 },
    refuse: false,
    sent: [],
  };
  const request = async <T>(control: Control): Promise<T> => {
    moblin.sent.push(control);
    switch (kindOf(control)) {
      case "getAudio":
        return { audio: structuredClone(moblin.audio) } as T;
      case "getEditorOptions":
        return { options: { showAllSettings: true } } as T;
      case "updateAudio":
        if (moblin.refuse) {
          throw new BackendError(409, refusal);
        }
        moblin.audio = (
          control as { updateAudio: { audio: Record<string, unknown> } }
        ).updateAudio.audio;
        return undefined as T;
      default:
        return undefined as T;
    }
  };
  const audio = createAudio(request, () => readOnly);
  return { moblin, audio };
};

const kinds = (moblin: Moblin) => moblin.sent.map(kindOf);

describe("audio store", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("the audio is fetched and never sent back unchanged", async () => {
    const { moblin, audio } = setUp();
    await audio.load();
    expect(audio.state.value).toMatchObject({
      gainDb: 3,
      audioOutputToInputChannelsMap: { channel1: 0, channel2: 1 },
    });
    await audio.flush();
    expect(kinds(moblin)).toEqual(["getAudio", "getEditorOptions"]);
  });

  test("an edit sends the whole audio", async () => {
    const { moblin, audio } = setUp();
    await audio.load();
    audio.edit((draft) => {
      draft.preferStereoMic = true;
    });
    await audio.flush();
    expect(kinds(moblin).slice(2)).toEqual(["updateAudio"]);
    expect(moblin.audio).toMatchObject({ gainDb: 3, preferStereoMic: true });
  });

  test("a refused update takes Moblin's audio and is not retried", async () => {
    const { moblin, audio } = setUp();
    await audio.load();
    moblin.refuse = true;
    audio.edit((draft) => {
      draft.audioOutputToInputChannelsMap.channel1 = 1;
    });
    await audio.flush();
    expect([audio.state.value?.audioOutputToInputChannelsMap.channel1, audio.state.error]).toEqual([
      0,
      refusal,
    ]);
    const sent = moblin.sent.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(moblin.sent.length).toBe(sent);
  });

  test("a Moblin without the audio requests can't be configured", async () => {
    const audio = createAudio(async () => {
      throw new BackendError(409, refusal);
    });
    await audio.load();
    expect([audio.state.value, audio.state.error]).toEqual([
      null,
      "This Moblin can't be configured remotely.",
    ]);
  });

  test("a read-only viewer reads the audio but changes nothing", async () => {
    const { moblin, audio } = setUp(true);
    await audio.load();
    audio.edit((draft) => {
      draft.gainDb = 12;
    });
    await audio.flush();
    await vi.runAllTimersAsync();
    expect(audio.state.value?.gainDb).toBe(3);
    expect(kinds(moblin)).toEqual(["getAudio", "getEditorOptions"]);
  });
});
