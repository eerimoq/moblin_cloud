import { describe, expect, test } from "vitest";
import {
  activeStreams,
  defaultIngests,
  mobcamDevices,
  normalizeIngests,
  portError,
  publishHosts,
  randomHumanString,
  ristPublishUrl,
  rtmpPublishUrl,
  srtlaPublishUrl,
  srtPublishUrl,
  streamIdError,
  streamKeyError,
  streamNameError,
  udpPortError,
  uniqueSrtStreamPort,
  uniqueVirtualPort,
  virtualPortError,
  whipPublishUrl,
} from "./moblinIngests";

const srtlaStream = { id: "A", name: "One", streamId: "abc", srtPort: null };

const withSrtlaStreams = () => {
  const ingests = defaultIngests();
  ingests.srtlaServer.streams = [srtlaStream, { ...srtlaStream, id: "B", srtPort: 4001 }];
  return ingests;
};

describe("ingests", () => {
  test("missing fields get Moblin's defaults and unknown ones are kept", () => {
    const ingests = normalizeIngests({
      srtlaServer: { srtPort: 4100, streams: [{ id: "A", name: "One" }] },
      whipServer: { streams: [{ id: "B", name: "Two", newer: 1 }] },
      mobcamClient: { streams: [{ id: "C", name: "Three" }] },
      newer: true,
    });
    expect(ingests).toEqual({
      ...defaultIngests(),
      srtlaServer: {
        enabled: false,
        srtPort: 4100,
        srtlaPort: 5000,
        streams: [{ id: "A", name: "One", streamId: "", srtPort: null }],
      },
      whipServer: {
        enabled: false,
        port: 8310,
        streams: [
          { id: "B", name: "Two", streamKey: "", latency: 100, syncTimestamps: true, newer: 1 },
        ],
      },
      mobcamClient: {
        streams: [{ id: "C", name: "Three", serial: "", port: 7790, enabled: false, latency: 100 }],
        knownDevices: [],
      },
      newer: true,
    });
  });

  test.each([
    ["", undefined, "Empty names are not allowed."],
    ["One", undefined, "The name 'One' is already in use."],
    ["One", "a", null],
    ["Two", undefined, null],
  ])("the name %s for %s", (name, id, error) => {
    expect(streamNameError(name, [srtlaStream], id)).toBe(error);
  });

  test.each([
    ["1", null],
    ["65535", null],
    ["0", "Too small"],
    ["65536", "Too big"],
    ["1.5", "Not a number"],
    ["", "Not a number"],
  ])("the port %s", (port, error) => {
    expect(portError(port)).toBe(error);
  });

  test.each([
    ["4000", "srt", null],
    ["4001", "srt", "Already in use"],
    ["5000", "srt", "Already in use"],
    ["5001", "srt", "Already in use"],
    ["6500", "srt", "Already in use"],
    ["3999", "srtla", "Already in use"],
    ["65534", "srtla", null],
    ["65535", "srtla", "Too big"],
    ["5001", "rist", "Already in use"],
    ["6500", "rist", null],
    ["4001", { streamId: "B" }, null],
    ["4001", { streamId: "" }, "Already in use"],
  ] as const)("the UDP port %s for %s", (port, owner, error) => {
    expect(udpPortError(port, withSrtlaStreams(), owner)).toBe(error);
  });

  test("a new stream's SRT port is the first free one", () => {
    expect([
      uniqueSrtStreamPort(defaultIngests()),
      uniqueSrtStreamPort(withSrtlaStreams()),
    ]).toEqual([4001, 4002]);
  });

  test("stream keys, stream ids and virtual ports are unique", () => {
    const key = { id: "A", streamKey: "abc" };
    expect([streamKeyError("abc", [key]), streamKeyError("abc", [key], "A")]).toEqual([
      "Already in use",
      null,
    ]);
    expect([
      streamIdError("abc", [srtlaStream]),
      streamIdError("abc", [srtlaStream], "A"),
      streamIdError("a-b", []),
    ]).toEqual(["Already in use", null, "Bad character"]);
    const rist = { id: "A", name: "One", virtualDestinationPort: 2, latency: 2000 };
    expect([
      virtualPortError("2", [rist]),
      virtualPortError("2", [rist], "A"),
      virtualPortError("3", [rist]),
      uniqueVirtualPort([rist]),
    ]).toEqual(["Already in use", null, "Must be even", 4]);
  });

  test("the publish URLs use the phone's IPv4 addresses and its hotspot", () => {
    expect(publishHosts(["moblin.local", "192.168.1.2"])).toEqual(["192.168.1.2", "172.20.10.1"]);
    const keyed = { id: "A", name: "One", streamKey: "abc", latency: 100, syncTimestamps: true };
    const rist = { id: "A", name: "One", virtualDestinationPort: 4, latency: 2000 };
    expect([
      rtmpPublishUrl("1.2.3.4", 1935, keyed),
      whipPublishUrl("1.2.3.4", 8310, keyed),
      ristPublishUrl("1.2.3.4", 6500, rist),
      srtPublishUrl("1.2.3.4", 4000, srtlaStream),
      srtPublishUrl("1.2.3.4", 4000, { ...srtlaStream, srtPort: 4001 }),
      srtPublishUrl("1.2.3.4", 4000, { ...srtlaStream, streamId: "" }),
      srtlaPublishUrl("1.2.3.4", 5000, srtlaStream),
    ]).toEqual([
      "rtmp://1.2.3.4:1935/live/abc",
      "whip://1.2.3.4:8310/whip/stream/abc",
      "rist://1.2.3.4:6500?virt-dst-port=4",
      "srt://1.2.3.4:4000?streamid=abc",
      "srt://1.2.3.4:4001",
      "srt://1.2.3.4:4000",
      "srtla://1.2.3.4:5000?streamid=abc",
    ]);
  });

  test("an unknown Mobcam device is still shown when picked", () => {
    const ingests = defaultIngests();
    ingests.mobcamClient = { streams: [], knownDevices: [{ serial: "S1", name: "iPhone" }] };
    const stream = { id: "A", name: "One", serial: "S2", port: 7790, enabled: false, latency: 100 };
    expect(mobcamDevices(ingests, stream)).toEqual([
      { id: "", name: "Any" },
      { id: "S1", name: "iPhone (S1)" },
      { id: "S2", name: "S2" },
    ]);
  });

  test("only what runs is counted as active", () => {
    const ingests = withSrtlaStreams();
    expect(activeStreams(ingests, "srtlaServer")).toBe(0);
    ingests.srtlaServer.enabled = true;
    expect(activeStreams(ingests, "srtlaServer")).toBe(2);
    ingests.srtClient.streams = [
      { id: "A", name: "One", url: "srt://a:1", enabled: true },
      { id: "B", name: "Two", url: "srt://b:1", enabled: false },
    ];
    expect([activeStreams(ingests, "srtClient"), activeStreams(ingests, "mobcamClient")]).toEqual([
      1, 0,
    ]);
  });

  test("a random stream id is a valid one", () => {
    expect(streamIdError(randomHumanString(), [])).toBeNull();
  });
});
