import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createIngests } from "./store";
import { BackendError } from "../../data/backend";
import type { Control } from "../../data/account";

type Moblin = { ingests: Record<string, unknown>; refuse: boolean; sent: Control[] };

const refusal = "Moblin refused the change. Reload the ingests and try again.";

const kindOf = (control: Control) => Object.keys(control)[0];

const setUp = (readOnly = false) => {
  const moblin: Moblin = {
    ingests: { rtmpServer: { enabled: true, port: 1936, streams: [{ id: "A", name: "Drone" }] } },
    refuse: false,
    sent: [],
  };
  const request = async <T>(control: Control): Promise<T> => {
    moblin.sent.push(control);
    switch (kindOf(control)) {
      case "getIngests":
        return { ingests: structuredClone(moblin.ingests) } as T;
      case "getEditorOptions":
        return { options: {} } as T;
      case "updateIngests":
        if (moblin.refuse) {
          throw new BackendError(409, refusal);
        }
        moblin.ingests = (
          control as { updateIngests: { ingests: Record<string, unknown> } }
        ).updateIngests.ingests;
        return undefined as T;
      default:
        return undefined as T;
    }
  };
  return { moblin, store: createIngests(request, () => readOnly) };
};

const kinds = (moblin: Moblin) => moblin.sent.map(kindOf);

describe("ingests store", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("the ingests are fetched and never sent back unchanged", async () => {
    const { moblin, store } = setUp();
    await store.load();
    expect(store.state.value?.rtmpServer).toEqual({
      enabled: true,
      port: 1936,
      streams: [{ id: "A", name: "Drone", streamKey: "", latency: 2000 }],
    });
    await store.flush();
    expect(kinds(moblin)).toEqual(["getIngests", "getEditorOptions"]);
  });

  test("an edit sends all ingests", async () => {
    const { moblin, store } = setUp();
    await store.load();
    store.edit((draft) => {
      draft.rtmpServer.enabled = false;
    });
    await store.flush();
    expect(kinds(moblin).slice(2)).toEqual(["updateIngests"]);
    expect(moblin.ingests).toEqual({
      rtmpServer: {
        enabled: false,
        port: 1936,
        streams: [{ id: "A", name: "Drone", streamKey: "", latency: 2000 }],
      },
      srtlaServer: { enabled: false, srtPort: 4000, srtlaPort: 5000, streams: [] },
      srtClient: { streams: [] },
      ristServer: { enabled: false, port: 6500, streams: [] },
      rtspClient: { streams: [] },
      whipServer: { enabled: false, port: 8310, streams: [] },
      whepClient: { streams: [] },
      mobcamClient: null,
      softwareVideoDecoding: false,
    });
  });

  test("a refused update takes Moblin's ingests", async () => {
    const { moblin, store } = setUp();
    await store.load();
    moblin.refuse = true;
    store.edit((draft) => {
      draft.softwareVideoDecoding = true;
    });
    await store.flush();
    expect([store.state.value?.softwareVideoDecoding, store.state.error]).toEqual([false, refusal]);
  });

  test("a Moblin without the ingests requests can't be configured", async () => {
    const store = createIngests(async () => {
      throw new BackendError(409, refusal);
    });
    await store.load();
    expect([store.state.value, store.state.error]).toEqual([
      null,
      "This Moblin can't be configured remotely.",
    ]);
  });

  test("a read-only viewer changes nothing", async () => {
    const { moblin, store } = setUp(true);
    await store.load();
    store.edit((draft) => {
      draft.softwareVideoDecoding = true;
    });
    await store.flush();
    await vi.runAllTimersAsync();
    expect(store.state.value?.softwareVideoDecoding).toBe(false);
    expect(kinds(moblin)).toEqual(["getIngests", "getEditorOptions"]);
  });
});
