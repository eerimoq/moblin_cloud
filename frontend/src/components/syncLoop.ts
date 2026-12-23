import { errorText } from "./sceneEditor/store";
import { BackendError } from "../data/backend";

export const refused = (error: unknown) => error instanceof BackendError && error.status === 409;

export type SyncLoop = {
  markDirty: () => void;
  flush: () => Promise<void>;
  dispose: () => void;
  disposed: () => boolean;
};

export function createSyncLoop(
  push: () => Promise<void>,
  onError: (error: string) => void,
): SyncLoop {
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let syncing: Promise<void> | null = null;
  let lastSync = 0;
  let disposed = false;

  const schedule = (wait: number) => {
    timer = setTimeout(() => {
      timer = undefined;
      void sync();
    }, wait);
  };

  const markDirty = () => {
    dirty = true;
    if (timer !== undefined || syncing || disposed) {
      return;
    }
    const wait = lastSync + 1000 - Date.now();
    if (wait <= 0) {
      void sync();
    } else {
      schedule(wait);
    }
  };

  const run = async () => {
    lastSync = Date.now();
    dirty = false;
    try {
      await Promise.resolve();
      await push();
    } catch (error) {
      onError(errorText(error));
      dirty = true;
      if (!disposed) {
        schedule(5000);
      }
    }
  };

  const sync = async () => {
    if (syncing) {
      return;
    }
    syncing = run();
    try {
      await syncing;
    } finally {
      syncing = null;
    }
    if (dirty && timer === undefined) {
      markDirty();
    }
  };

  const flush = async () => {
    while (syncing) {
      await syncing;
    }
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    if (dirty) {
      await sync();
    }
  };

  return {
    markDirty,
    flush,
    dispose: () => {
      disposed = true;
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    },
    disposed: () => disposed,
  };
}
