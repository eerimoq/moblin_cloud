import { describe, expect, it } from "vitest";
import { sharedLink } from "./share";

describe("sharedLink", () => {
  it("moves the opened place into the query of the backend's share page", () => {
    expect(
      sharedLink(
        "https://cloud.moblin.app/travels/?sort=updated&map=19/32.71594/-117.16392#YLFeikGppsBulk2_/27725203-55e5-46c6-8cfc-66402a9f4fda",
        "/",
        "https://cloud-api.moblin.app",
      ),
    ).toBe(
      "https://cloud-api.moblin.app/share/travels/?sort=updated&map=19/32.71594/-117.16392&place=YLFeikGppsBulk2_/27725203-55e5-46c6-8cfc-66402a9f4fda",
    );
  });

  it("keeps a map without an opened place as it is", () => {
    expect(
      sharedLink("https://cloud.moblin.app/erik/travels", "/", "https://cloud-api.moblin.app"),
    ).toBe("https://cloud-api.moblin.app/share/erik/travels");
  });

  it("goes through a backend on the frontend's own domain and leaves the base path out", () => {
    expect(
      sharedLink(
        "https://example.com/moblin_cloud/erik/travels?tag=a#27725203-55e5/2",
        "/moblin_cloud/",
        "/api",
      ),
    ).toBe("https://example.com/api/share/erik/travels?tag=a&place=27725203-55e5/2");
  });

  it("leaves out an address part that is not a place", () => {
    expect(
      sharedLink("https://cloud.moblin.app/travels/#%22%3E", "/", "https://cloud-api.moblin.app"),
    ).toBe("https://cloud-api.moblin.app/share/travels/");
  });
});
