import { expect, test } from "vitest";
import { appRequestOf, readOnly, withRemoteControl } from "./apps";

test("going live needs control", () => {
  const live = { ...withRemoteControl(readOnly, "control"), goLive: true };
  expect(withRemoteControl(live, "control")).toEqual(live);
  expect(withRemoteControl(live, "view")).toEqual({ ...readOnly, remoteControl: "view" });
});

test("seeing the stream needs view", () => {
  const seeing = { ...withRemoteControl(readOnly, "view"), preview: true };
  expect(withRemoteControl(seeing, "control")).toEqual({ ...seeing, remoteControl: "control" });
  expect(withRemoteControl(seeing, "none")).toEqual(readOnly);
});

test("seeing the secrets needs view", () => {
  const seeing = { ...withRemoteControl(readOnly, "view"), secrets: true };
  expect(withRemoteControl(seeing, "control")).toEqual({ ...seeing, remoteControl: "control" });
  expect(withRemoteControl(seeing, "none")).toEqual(readOnly);
});

test("moderating needs control", () => {
  const moderating = { ...withRemoteControl(readOnly, "control"), moderate: true };
  expect(withRemoteControl(moderating, "control")).toEqual(moderating);
  expect(withRemoteControl(moderating, "view")).toEqual({ ...readOnly, remoteControl: "view" });
});

test("only a request is read from the address", () => {
  expect(appRequestOf("#request=abc_-1.De")).toBe("abc_-1.De");
  expect(appRequestOf("#request=")).toBeNull();
  expect(appRequestOf("#request=a&session=b")).toBeNull();
  expect(appRequestOf("#session=a")).toBeNull();
});
