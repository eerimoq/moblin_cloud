import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createCamera } from "./store";
import { BackendError } from "../../data/backend";
import type { Control } from "../../data/account";

type Moblin = {
  camera: Record<string, unknown>;
  refuse: boolean;
  sent: Control[];
};

const refusal = "Moblin refused the change. Reload the camera settings and try again.";

const kindOf = (control: Control) => Object.keys(control)[0];

const setUp = (readOnly = false) => {
  const moblin: Moblin = {
    camera: {
      tapToFocus: true,
      zoom: {
        back: [
          { id: "A", name: "1x", x: 1 },
          { id: "B", name: "2x", x: 2 },
        ],
      },
    },
    refuse: false,
    sent: [],
  };
  const request = async <T>(control: Control): Promise<T> => {
    moblin.sent.push(control);
    switch (kindOf(control)) {
      case "getCamera":
        return { camera: structuredClone(moblin.camera) } as T;
      case "getEditorOptions":
        return { options: { showAllSettings: true } } as T;
      case "updateCamera":
        if (moblin.refuse) {
          throw new BackendError(409, refusal);
        }
        moblin.camera = (
          control as { updateCamera: { camera: Record<string, unknown> } }
        ).updateCamera.camera;
        return undefined as T;
      default:
        return undefined as T;
    }
  };
  const camera = createCamera(request, () => readOnly);
  return { moblin, camera };
};

const kinds = (moblin: Moblin) => moblin.sent.map(kindOf);

describe("camera store", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("the camera is fetched and never sent back unchanged", async () => {
    const { moblin, camera } = setUp();
    await camera.load();
    expect(camera.state.value).toMatchObject({
      tapToFocus: true,
      mirrorFrontCamera: "Stream and screen",
      zoom: { speed: 5 },
    });
    await camera.flush();
    expect(kinds(moblin)).toEqual(["getCamera", "getEditorOptions"]);
  });

  test("an edit sends the whole camera", async () => {
    const { moblin, camera } = setUp();
    await camera.load();
    camera.edit((draft) => {
      draft.fixedHorizon = true;
      draft.zoom.back[1].x = 3;
    });
    await camera.flush();
    expect(kinds(moblin).slice(2)).toEqual(["updateCamera"]);
    expect(moblin.camera).toMatchObject({
      tapToFocus: true,
      fixedHorizon: true,
      zoom: {
        speed: 5,
        back: [
          { id: "A", x: 1 },
          { id: "B", x: 3 },
        ],
      },
    });
  });

  test("a refused update takes Moblin's camera and is not retried", async () => {
    const { moblin, camera } = setUp();
    await camera.load();
    moblin.refuse = true;
    camera.edit((draft) => {
      draft.zoom.back[0].x = 100;
    });
    await camera.flush();
    expect([camera.state.value?.zoom.back[0].x, camera.state.error]).toEqual([1, refusal]);
    const sent = moblin.sent.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(moblin.sent.length).toBe(sent);
  });

  test("a Moblin without the camera requests can't be configured", async () => {
    const camera = createCamera(async () => {
      throw new BackendError(409, refusal);
    });
    await camera.load();
    expect([camera.state.value, camera.state.error]).toEqual([
      null,
      "This Moblin can't be configured remotely.",
    ]);
  });

  test("a read-only viewer reads the camera but changes nothing", async () => {
    const { moblin, camera } = setUp(true);
    await camera.load();
    camera.edit((draft) => {
      draft.tapToFocus = false;
    });
    await camera.flush();
    await vi.runAllTimersAsync();
    expect(camera.state.value?.tapToFocus).toBe(true);
    expect(kinds(moblin)).toEqual(["getCamera", "getEditorOptions"]);
  });
});
