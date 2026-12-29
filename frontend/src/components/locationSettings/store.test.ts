import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { newPrivacyRegion } from "../../data/moblinLocationSettings";
import { createLocation } from "./store";
import { BackendError } from "../../data/backend";
import type { Control } from "../../data/account";

type Moblin = {
  location: Record<string, unknown>;
  refuse: boolean;
  sent: Control[];
};

const refusal = "Moblin refused the change. Reload the location settings and try again.";

const kindOf = (control: Control) => Object.keys(control)[0];

const setUp = (readOnly = false) => {
  const moblin: Moblin = {
    location: { enabled: true, distanceFilter: { tenMeters: {} }, distance: 1200 },
    refuse: false,
    sent: [],
  };
  const request = async <T>(control: Control): Promise<T> => {
    moblin.sent.push(control);
    switch (kindOf(control)) {
      case "getLocation":
        return { location: structuredClone(moblin.location) } as T;
      case "getEditorOptions":
        return { options: { showAllSettings: true } } as T;
      case "updateLocation":
        if (moblin.refuse) {
          throw new BackendError(409, refusal);
        }
        moblin.location = (
          control as { updateLocation: { location: Record<string, unknown> } }
        ).updateLocation.location;
        return undefined as T;
      default:
        return undefined as T;
    }
  };
  const location = createLocation(request, () => readOnly);
  return { moblin, location };
};

const kinds = (moblin: Moblin) => moblin.sent.map(kindOf);

describe("location store", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("the location is fetched and never sent back unchanged", async () => {
    const { moblin, location } = setUp();
    await location.load();
    expect(location.state.value).toMatchObject({
      enabled: true,
      desiredAccuracy: { best: {} },
      distanceFilter: { tenMeters: {} },
    });
    await location.flush();
    expect(kinds(moblin)).toEqual(["getLocation", "getEditorOptions"]);
  });

  test("an edit sends the whole location", async () => {
    const { moblin, location } = setUp();
    await location.load();
    const region = newPrivacyRegion("A");
    location.edit((draft) => {
      draft.desiredAccuracy = { hundredMeters: {} };
      draft.resetWhenGoingLive = true;
      draft.privacyRegions.push(region);
    });
    await location.flush();
    expect(kinds(moblin).slice(2)).toEqual(["updateLocation"]);
    expect(moblin.location).toEqual({
      enabled: true,
      desiredAccuracy: { hundredMeters: {} },
      distanceFilter: { tenMeters: {} },
      resetWhenGoingLive: true,
      distance: 1200,
      privacyRegions: [region],
    });
  });

  test("a refused update takes Moblin's location and is not retried", async () => {
    const { moblin, location } = setUp();
    await location.load();
    moblin.refuse = true;
    location.edit((draft) => {
      draft.enabled = false;
    });
    await location.flush();
    expect([location.state.value?.enabled, location.state.error]).toEqual([true, refusal]);
    const sent = moblin.sent.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(moblin.sent.length).toBe(sent);
  });

  test("a Moblin without the location requests can't be configured", async () => {
    const location = createLocation(async () => {
      throw new BackendError(409, refusal);
    });
    await location.load();
    expect([location.state.value, location.state.error]).toEqual([
      null,
      "This Moblin can't be configured remotely.",
    ]);
  });

  test("a read-only viewer reads the location but changes nothing", async () => {
    const { moblin, location } = setUp(true);
    await location.load();
    location.edit((draft) => {
      draft.enabled = false;
    });
    await location.flush();
    await vi.runAllTimersAsync();
    expect(location.state.value?.enabled).toBe(true);
    expect(kinds(moblin)).toEqual(["getLocation", "getEditorOptions"]);
  });
});
