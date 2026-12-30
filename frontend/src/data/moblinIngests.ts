import { idOf, isPlainObject, merged, mergedList, sameId } from "./moblinSettings";
import { t } from "../i18n";

export type IngestStream = { id: string; name: string };

export type RtmpServerStream = IngestStream & { streamKey: string; latency: number };

export type SrtlaServerStream = IngestStream & { streamId: string; srtPort: number | null };

export type SrtClientStream = IngestStream & { url: string; enabled: boolean };

export type RistServerStream = IngestStream & { virtualDestinationPort: number; latency: number };

export type RtspTransport = "rtpRtspTcp" | "rtpUdp";

export type RtspClientStream = SrtClientStream & { latency: number; transport: RtspTransport };

export type WhipServerStream = RtmpServerStream & { syncTimestamps: boolean };

export type WhepClientStream = SrtClientStream & { latency: number; syncTimestamps: boolean };

export type MobcamClientStream = IngestStream & {
  serial: string;
  port: number;
  enabled: boolean;
  latency: number;
};

export type MobcamDevice = { serial: string; name: string };

type Server<Stream> = { enabled: boolean; port: number; streams: Stream[] };

export type SettingsIngests = {
  rtmpServer: Server<RtmpServerStream>;
  srtlaServer: {
    enabled: boolean;
    srtPort: number;
    srtlaPort: number;
    streams: SrtlaServerStream[];
  };
  srtClient: { streams: SrtClientStream[] };
  ristServer: Server<RistServerStream>;
  rtspClient: { streams: RtspClientStream[] };
  whipServer: Server<WhipServerStream>;
  whepClient: { streams: WhepClientStream[] };
  mobcamClient: { streams: MobcamClientStream[]; knownDevices: MobcamDevice[] } | null;
  softwareVideoDecoding: boolean;
};

export type IngestKind = Exclude<keyof SettingsIngests, "softwareVideoDecoding">;

export type StreamOf<Kind extends IngestKind> = NonNullable<
  SettingsIngests[Kind]
>["streams"][number];

const personalHotspotAddress = "172.20.10.1";

const newStreams: { [Kind in IngestKind]: (id: string) => StreamOf<Kind> } = {
  rtmpServer: (id) => ({ id, name: "", streamKey: "", latency: 2000 }),
  srtlaServer: (id) => ({ id, name: "", streamId: "", srtPort: null }),
  srtClient: (id) => ({ id, name: "", url: "", enabled: false }),
  ristServer: (id) => ({ id, name: "", virtualDestinationPort: 2, latency: 2000 }),
  rtspClient: (id) => ({
    id,
    name: "",
    url: "",
    enabled: false,
    latency: 2000,
    transport: "rtpRtspTcp",
  }),
  whipServer: (id) => ({ id, name: "", streamKey: "", latency: 100, syncTimestamps: true }),
  whepClient: (id) => ({
    id,
    name: "",
    url: "",
    enabled: false,
    latency: 100,
    syncTimestamps: true,
  }),
  mobcamClient: (id) => ({ id, name: "", serial: "", port: 7790, enabled: false, latency: 100 }),
};

export const newStream = <Kind extends IngestKind>(kind: Kind, id: string): StreamOf<Kind> =>
  newStreams[kind](id);

export const defaultIngests = (): SettingsIngests => ({
  rtmpServer: { enabled: false, port: 1935, streams: [] },
  srtlaServer: { enabled: false, srtPort: 4000, srtlaPort: 5000, streams: [] },
  srtClient: { streams: [] },
  ristServer: { enabled: false, port: 6500, streams: [] },
  rtspClient: { streams: [] },
  whipServer: { enabled: false, port: 8310, streams: [] },
  whepClient: { streams: [] },
  mobcamClient: null,
  softwareVideoDecoding: false,
});

export const normalizeIngests = (raw: Record<string, unknown>): SettingsIngests => {
  const ingests = merged(defaultIngests(), raw);
  for (const kind of Object.keys(newStreams) as IngestKind[]) {
    const ingest = ingests[kind];
    if (ingest) {
      const streams = isPlainObject(raw[kind]) ? raw[kind].streams : undefined;
      ingest.streams = mergedList<IngestStream>(streams, (stream, index) =>
        newStream(kind, idOf(stream, `${kind}:${index}`)),
      ) as never;
    }
  }
  if (ingests.mobcamClient) {
    ingests.mobcamClient.knownDevices ??= [];
  }
  return ingests;
};

export const rtspTransports: { id: RtspTransport; name: string }[] = [
  { id: "rtpRtspTcp", name: "RTP/RTSP/TCP" },
  { id: "rtpUdp", name: "RTP/UDP" },
];

export const randomHumanString = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(15)))).replace(/[+/=]/g, "");

const inUse = () => t("Already in use");

export const streamNameError = (name: string, streams: IngestStream[], id?: string) => {
  if (name === "") {
    return t("Empty names are not allowed.");
  }
  return streams.some((stream) => stream.name === name && !sameId(stream.id, id))
    ? t("The name '{name}' is already in use.", { name })
    : null;
};

export const streamKeyError = (
  streamKey: string,
  streams: { id: string; streamKey: string }[],
  id?: string,
) =>
  streams.some((stream) => stream.streamKey === streamKey && !sameId(stream.id, id))
    ? inUse()
    : null;

export const streamIdError = (streamId: string, streams: SrtlaServerStream[], id?: string) => {
  if (!/^[a-zA-Z0-9]*$/.test(streamId)) {
    return t("Bad character");
  }
  return streams.some((stream) => stream.streamId === streamId && !sameId(stream.id, id))
    ? inUse()
    : null;
};

export const portError = (text: string, maximum = 65535) => {
  if (!/^\d+$/.test(text)) {
    return t("Not a number");
  }
  if (Number(text) < 1) {
    return t("Too small");
  }
  return Number(text) > maximum ? t("Too big") : null;
};

export type UdpPortOwner = "srt" | "srtla" | "rist" | { streamId: string };

const usedUdpPorts = (ingests: SettingsIngests, owner: UdpPortOwner) => {
  const { srtPort, srtlaPort, streams } = ingests.srtlaServer;
  const isOwner = (id: string) => typeof owner === "object" && sameId(owner.streamId, id);
  return [
    ...(owner === "srt" ? [] : [srtPort]),
    ...(owner === "srtla" ? [] : [srtlaPort, srtlaPort + 1]),
    ...(owner === "rist" ? [] : [ingests.ristServer.port]),
    ...streams.flatMap((stream) =>
      stream.srtPort === null || isOwner(stream.id) ? [] : [stream.srtPort],
    ),
  ];
};

export const udpPortError = (text: string, ingests: SettingsIngests, owner: UdpPortOwner) => {
  const error = portError(text, owner === "srtla" ? 65534 : 65535);
  if (error !== null) {
    return error;
  }
  const port = Number(text);
  const used = usedUdpPorts(ingests, owner);
  return used.includes(port) || (owner === "srtla" && used.includes(port + 1)) ? inUse() : null;
};

export const uniqueSrtStreamPort = (ingests: SettingsIngests) => {
  const used = usedUdpPorts(ingests, { streamId: "" });
  let port = 4001;
  while (used.includes(port)) {
    port += 1;
  }
  return port;
};

export const virtualPortError = (text: string, streams: RistServerStream[], id?: string) => {
  const error = portError(text);
  if (error !== null) {
    return error;
  }
  if (Number(text) % 2 !== 0) {
    return t("Must be even");
  }
  return streams.some(
    (stream) => stream.virtualDestinationPort === Number(text) && !sameId(stream.id, id),
  )
    ? inUse()
    : null;
};

export const uniqueVirtualPort = (streams: RistServerStream[]) => {
  let port = 2;
  while (streams.some((stream) => stream.virtualDestinationPort === port)) {
    port += 2;
  }
  return port;
};

export const publishHosts = (addresses: string[]) => [
  ...addresses.filter((address) => /^\d+(\.\d+){3}$/.test(address)),
  personalHotspotAddress,
];

export const rtmpPublishUrl = (host: string, port: number, stream: RtmpServerStream) =>
  `rtmp://${host}:${port}/live/${stream.streamKey}`;

export const whipPublishUrl = (host: string, port: number, stream: WhipServerStream) =>
  `whip://${host}:${port}/whip/stream/${stream.streamKey}`;

export const ristPublishUrl = (host: string, port: number, stream: RistServerStream) =>
  `rist://${host}:${port}?virt-dst-port=${stream.virtualDestinationPort}`;

const withStreamId = (url: string, stream: SrtlaServerStream) =>
  stream.streamId === "" ? url : `${url}?streamid=${stream.streamId}`;

export const srtPublishUrl = (host: string, port: number, stream: SrtlaServerStream) =>
  stream.srtPort === null
    ? withStreamId(`srt://${host}:${port}`, stream)
    : `srt://${host}:${stream.srtPort}`;

export const srtlaPublishUrl = (host: string, port: number, stream: SrtlaServerStream) =>
  withStreamId(`srtla://${host}:${port}`, stream);

export const mobcamDevices = (ingests: SettingsIngests, stream: MobcamClientStream) => {
  const known = ingests.mobcamClient?.knownDevices ?? [];
  const serials = known.map((device) => device.serial);
  if (stream.serial !== "" && !serials.includes(stream.serial)) {
    serials.push(stream.serial);
  }
  return [
    { id: "", name: t("Any") },
    ...serials.map((serial) => {
      const name = known.find((device) => device.serial === serial)?.name;
      return { id: serial, name: name ? `${name} (${serial})` : serial };
    }),
  ];
};

export const activeStreams = (ingests: SettingsIngests, kind: IngestKind) => {
  const ingest = ingests[kind];
  if (!ingest) {
    return 0;
  }
  if ("enabled" in ingest) {
    return ingest.enabled ? ingest.streams.length : 0;
  }
  return (ingest.streams as { enabled: boolean }[]).filter((stream) => stream.enabled).length;
};
