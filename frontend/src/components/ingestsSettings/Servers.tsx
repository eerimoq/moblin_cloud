import { createSignal, Show } from "solid-js";
import { Footer, MenuRow, Secret, Section, TextRow, ToggleRow } from "../sceneEditor/Form";
import { CreatePage, type CreateField } from "../sceneEditor/wizards/Sheet";
import {
  LatencySection,
  NameRow,
  PublishUrls,
  streamsOf,
  StreamsSection,
  type IngestsFormProps,
  type StreamFormProps,
} from "./shared";
import {
  newStream,
  portError,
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
  type IngestKind,
  type SettingsIngests,
  type StreamOf,
} from "../../data/moblinIngests";
import { makeUniqueName, newUuid } from "../../data/moblinSettings";
import { t } from "../../i18n";

const nameFooter = () => t("The stream name is shown in the list of cameras in scene settings.");

const identifiers = [
  { id: "streamId", name: t("Stream id") },
  { id: "port", name: t("Port") },
];

const portHelp = () =>
  t(
    "Only needed for cameras that cannot send a stream id. Any stream id is accepted on this port.",
  );

export const createStreamName = (name: string, names: string[]) =>
  name.trim() || makeUniqueName(t("My stream"), names);

export const nameField = (
  name: () => string,
  setName: (name: string) => void,
  streams: { id: string; name: string }[],
): CreateField => ({
  header: t("Name"),
  placeholder: createStreamName(
    "",
    streams.map((stream) => stream.name),
  ),
  value: name,
  onInput: setName,
  error: () => (name().trim() === "" ? null : streamNameError(name().trim(), streams)),
});

export const hasError = (fields: CreateField[]) =>
  fields.some((field) => (field.error?.() ?? null) !== null);

function pushCreate<Kind extends IngestKind>(
  form: IngestsFormProps,
  kind: Kind,
  secret: CreateField[],
  fill: (stream: StreamOf<Kind>) => void,
) {
  const streams = streamsOf(form.ingests, kind);
  const [name, setName] = createSignal("");
  const fields = [nameField(name, setName, streams), ...secret];
  form.stack.push({
    title: t("Create stream"),
    render: () => (
      <CreatePage
        fields={fields}
        disabled={hasError(fields)}
        onCreate={() => {
          const stream = newStream(kind, newUuid());
          stream.name = createStreamName(
            name(),
            streams.map((stream) => stream.name),
          );
          fill(stream);
          form.edit((draft) => {
            streamsOf(draft, kind).push(stream);
          });
          form.stack.pop();
        }}
      />
    ),
  });
}

function EnabledSection(props: {
  enabled: boolean;
  banner: string;
  onToggle: (enabled: boolean) => void;
}) {
  return (
    <Section footer={props.enabled ? props.banner : undefined}>
      <ToggleRow label={t("Enabled")} on={props.enabled} onToggle={props.onToggle} />
    </Section>
  );
}

function PortSection(props: {
  form: IngestsFormProps;
  label: string;
  port: number;
  footer: string;
  disabled: boolean;
  validate: (text: string) => string | null;
  onSubmit: (ingests: SettingsIngests, port: number) => void;
}) {
  return (
    <Section footer={props.footer}>
      <TextRow
        stack={props.form.stack}
        label={props.label}
        value={String(props.port)}
        disabled={props.disabled}
        validate={props.validate}
        onSubmit={(port) => props.form.edit((draft) => props.onSubmit(draft, Number(port)))}
      />
    </Section>
  );
}

type KeyedKind = "rtmpServer" | "whipServer";

function createKeyedStream(form: IngestsFormProps, kind: KeyedKind) {
  const streams = streamsOf(form.ingests, kind);
  const [streamKey, setStreamKey] = createSignal(randomHumanString());
  pushCreate(
    form,
    kind,
    form.remote.secrets
      ? [
          {
            header: t("Stream key"),
            value: streamKey,
            onInput: setStreamKey,
            error: () => streamKeyError(streamKey().trim(), streams),
          },
        ]
      : [],
    (stream) => {
      stream.streamKey = form.remote.secrets ? streamKey().trim() : "";
    },
  );
}

function KeyedStreamRows(props: { form: StreamFormProps<KeyedKind>; kind: KeyedKind }) {
  const locked = () => props.form.ingests[props.kind].enabled;
  return (
    <Section footer={nameFooter()}>
      <NameRow form={props.form} kind={props.kind} disabled={locked()} />
      <Secret allowed={props.form.remote.secrets} label={t("Stream key")}>
        <TextRow
          stack={props.form.stack}
          label={t("Stream key")}
          value={props.form.stream.streamKey}
          disabled={locked()}
          validate={(streamKey) =>
            streamKeyError(
              streamKey,
              streamsOf(props.form.ingests, props.kind),
              props.form.stream.id,
            )
          }
          onSubmit={(streamKey) =>
            props.form.editStream((stream) => {
              stream.streamKey = streamKey;
            })
          }
        />
      </Secret>
    </Section>
  );
}

function RtmpServerStream(props: StreamFormProps<"rtmpServer">) {
  const server = () => props.ingests.rtmpServer;
  return (
    <>
      <KeyedStreamRows form={props as StreamFormProps<KeyedKind>} kind="rtmpServer" />
      <LatencySection
        stack={props.stack}
        latency={props.stream.latency}
        normal={2000}
        disabled={server().enabled}
        onSubmit={(latency) =>
          props.editStream((stream) => {
            stream.latency = latency;
          })
        }
      />
      <PublishUrls
        form={props}
        hidden={!props.remote.secrets}
        footer={t(
          "Enter one of the URLs into the RTMP publisher device to send video to this stream. Usually enter the WiFi or Personal Hotspot URL.",
        )}
        format={(host) => rtmpPublishUrl(host, server().port, props.stream)}
      />
    </>
  );
}

export function RtmpServer(props: IngestsFormProps) {
  const server = () => props.ingests.rtmpServer;
  return (
    <>
      <Footer>
        {t(
          "The RTMP server allows Moblin to receive video streams over the network. This allows the use of some drones and other cameras as sources.",
        )}
      </Footer>
      <EnabledSection
        enabled={server().enabled}
        banner={t("Disable the RTMP server to change its settings.")}
        onToggle={(enabled) =>
          props.edit((draft) => {
            draft.rtmpServer.enabled = enabled;
          })
        }
      />
      <PortSection
        form={props}
        label={t("Port")}
        port={server().port}
        footer={t("The TCP port the RTMP server listens for RTMP publishers on.")}
        disabled={server().enabled}
        validate={(port) => portError(port)}
        onSubmit={(draft, port) => {
          draft.rtmpServer.port = port;
        }}
      />
      <StreamsSection
        form={props}
        kind="rtmpServer"
        locked={server().enabled}
        footer={t("Each stream can receive video from one RTMP publisher, typically a drone.")}
        onCreate={() => createKeyedStream(props, "rtmpServer")}
        render={(form) => <RtmpServerStream {...form} />}
      />
    </>
  );
}

function WhipServerStream(props: StreamFormProps<"whipServer">) {
  const server = () => props.ingests.whipServer;
  return (
    <>
      <KeyedStreamRows form={props as unknown as StreamFormProps<KeyedKind>} kind="whipServer" />
      <LatencySection
        stack={props.stack}
        latency={props.stream.latency}
        normal={100}
        disabled={server().enabled}
        onSubmit={(latency) =>
          props.editStream((stream) => {
            stream.latency = latency;
          })
        }
      />
      <Section>
        <ToggleRow
          label={t("Sync timestamps")}
          on={props.stream.syncTimestamps}
          disabled={server().enabled}
          onToggle={(on) =>
            props.editStream((stream) => {
              stream.syncTimestamps = on;
            })
          }
        />
      </Section>
      <PublishUrls
        form={props}
        hidden={!props.remote.secrets}
        footer={t(
          "Enter one of the URLs into the WHIP publisher device to send video to this stream. Usually enter the WiFi or Personal Hotspot URL.",
        )}
        format={(host) => whipPublishUrl(host, server().port, props.stream)}
      />
    </>
  );
}

export function WhipServer(props: IngestsFormProps) {
  const server = () => props.ingests.whipServer;
  return (
    <>
      <Footer>
        {t("The WHIP server allows Moblin to receive video streams over the network.")}
      </Footer>
      <EnabledSection
        enabled={server().enabled}
        banner={t("Disable the WHIP server to change its settings.")}
        onToggle={(enabled) =>
          props.edit((draft) => {
            draft.whipServer.enabled = enabled;
          })
        }
      />
      <PortSection
        form={props}
        label={t("Port")}
        port={server().port}
        footer={t("The TCP port the WHIP server listens for WHIP streams on.")}
        disabled={server().enabled}
        validate={(port) => portError(port)}
        onSubmit={(draft, port) => {
          draft.whipServer.port = port;
        }}
      />
      <StreamsSection
        form={props}
        kind="whipServer"
        locked={server().enabled}
        onCreate={() => createKeyedStream(props, "whipServer")}
        render={(form) => <WhipServerStream {...form} />}
      />
    </>
  );
}

function RistServerStream(props: StreamFormProps<"ristServer">) {
  const server = () => props.ingests.ristServer;
  return (
    <>
      <Section footer={nameFooter()}>
        <NameRow form={props} kind="ristServer" disabled={server().enabled} />
      </Section>
      <Section footer={t("The virtual destination port for this stream.")}>
        <TextRow
          stack={props.stack}
          label={t("Virtual port")}
          value={String(props.stream.virtualDestinationPort)}
          disabled={server().enabled}
          validate={(port) => virtualPortError(port, server().streams, props.stream.id)}
          onSubmit={(port) =>
            props.editStream((stream) => {
              stream.virtualDestinationPort = Number(port);
            })
          }
        />
      </Section>
      <LatencySection
        stack={props.stack}
        latency={props.stream.latency}
        normal={2000}
        disabled={server().enabled}
        onSubmit={(latency) =>
          props.editStream((stream) => {
            stream.latency = latency;
          })
        }
      />
      <PublishUrls
        form={props}
        hidden={false}
        footer={t(
          "Enter one of the URLs into the RIST publisher device to send video to this stream. Usually enter the WiFi or Personal Hotspot URL.",
        )}
        format={(host) => ristPublishUrl(host, server().port, props.stream)}
      />
    </>
  );
}

function createRistStream(form: IngestsFormProps) {
  const streams = form.ingests.ristServer.streams;
  const [port, setPort] = createSignal(String(uniqueVirtualPort(streams)));
  pushCreate(
    form,
    "ristServer",
    [
      {
        header: t("Virtual port"),
        value: port,
        onInput: setPort,
        error: () => virtualPortError(port().trim(), streams),
        footer: () => t("The virtual destination port for this stream."),
      },
    ],
    (stream) => {
      stream.virtualDestinationPort = Number(port().trim());
    },
  );
}

export function RistServer(props: IngestsFormProps) {
  const server = () => props.ingests.ristServer;
  return (
    <>
      <Footer>
        {t("The RIST server allows Moblin to receive video streams over the network.")}
      </Footer>
      <EnabledSection
        enabled={server().enabled}
        banner={t("Disable the RIST server to change its settings.")}
        onToggle={(enabled) =>
          props.edit((draft) => {
            draft.ristServer.enabled = enabled;
          })
        }
      />
      <PortSection
        form={props}
        label={t("Port")}
        port={server().port}
        footer={t("The UDP port the RIST server listens for RIST publishers on.")}
        disabled={server().enabled}
        validate={(port) => udpPortError(port, props.ingests, "rist")}
        onSubmit={(draft, port) => {
          draft.ristServer.port = port;
        }}
      />
      <StreamsSection
        form={props}
        kind="ristServer"
        locked={server().enabled}
        footer={t("Each stream can receive video from one RIST publisher.")}
        onCreate={() => createRistStream(props)}
        render={(form) => <RistServerStream {...form} />}
      />
    </>
  );
}

function SrtlaServerStream(props: StreamFormProps<"srtlaServer">) {
  const server = () => props.ingests.srtlaServer;
  return (
    <>
      <Section footer={nameFooter()}>
        <NameRow form={props} kind="srtlaServer" disabled={server().enabled} />
      </Section>
      <Section footer={props.stream.srtPort === null ? undefined : portHelp()}>
        <MenuRow
          label={t("Identify by")}
          items={identifiers}
          selected={props.stream.srtPort === null ? "streamId" : "port"}
          disabled={server().enabled}
          onPick={(identifier) =>
            props.editStream((stream) => {
              stream.srtPort = identifier === "port" ? uniqueSrtStreamPort(props.ingests) : null;
            })
          }
        />
        <Show
          when={props.stream.srtPort !== null}
          fallback={
            <Secret allowed={props.remote.secrets} label={t("Stream id")}>
              <TextRow
                stack={props.stack}
                label={t("Stream id")}
                value={props.stream.streamId}
                disabled={server().enabled}
                footers={[t("May only contain letters and digits.")]}
                validate={(streamId) => streamIdError(streamId, server().streams, props.stream.id)}
                onSubmit={(streamId) =>
                  props.editStream((stream) => {
                    stream.streamId = streamId;
                  })
                }
              />
            </Secret>
          }
        >
          <TextRow
            stack={props.stack}
            label={t("SRT port")}
            value={String(props.stream.srtPort)}
            disabled={server().enabled}
            validate={(port) => udpPortError(port, props.ingests, { streamId: props.stream.id })}
            onSubmit={(port) =>
              props.editStream((stream) => {
                stream.srtPort = Number(port);
              })
            }
          />
        </Show>
      </Section>
      <PublishUrls
        form={props}
        title={t("SRT URLs")}
        hidden={!props.remote.secrets && props.stream.srtPort === null}
        footer={t(
          "Enter one of the URLs into the SRT(LA) publisher device to send video to this stream. Usually enter the WiFi or Personal Hotspot URL.",
        )}
        format={(host) => srtPublishUrl(host, server().srtPort, props.stream)}
      />
      <Show when={props.stream.srtPort === null}>
        <PublishUrls
          form={props}
          title={t("SRTLA URLs")}
          hidden={!props.remote.secrets}
          format={(host) => srtlaPublishUrl(host, server().srtlaPort, props.stream)}
        />
      </Show>
    </>
  );
}

function CreateSrtlaStream(props: IngestsFormProps) {
  const streams = props.ingests.srtlaServer.streams;
  const names = streams.map((stream) => stream.name);
  const [name, setName] = createSignal("");
  const [identifier, setIdentifier] = createSignal("streamId");
  const [streamId, setStreamId] = createSignal(randomHumanString());
  const [port, setPort] = createSignal(String(uniqueSrtStreamPort(props.ingests)));
  const nameInput = nameField(name, setName, streams);
  const streamIdInput: CreateField = {
    header: t("Stream id"),
    value: streamId,
    onInput: setStreamId,
    error: () => streamIdError(streamId().trim(), streams),
    footer: () => t("May only contain letters and digits."),
  };
  const portInput: CreateField = {
    header: t("SRT port"),
    value: port,
    onInput: setPort,
    error: () => udpPortError(port().trim(), props.ingests, { streamId: "" }),
    footer: portHelp,
  };
  const fields = () => {
    if (identifier() === "port") {
      return [nameInput, portInput];
    }
    return props.remote.secrets ? [nameInput, streamIdInput] : [nameInput];
  };
  return (
    <CreatePage
      fields={fields()}
      disabled={hasError(fields())}
      onCreate={() => {
        const stream = newStream("srtlaServer", newUuid());
        stream.name = createStreamName(name(), names);
        if (identifier() === "port") {
          stream.streamId = props.remote.secrets ? randomHumanString() : "";
          stream.srtPort = Number(port().trim());
        } else {
          stream.streamId = props.remote.secrets ? streamId().trim() : "";
        }
        props.edit((draft) => {
          draft.srtlaServer.streams.push(stream);
        });
        props.stack.pop();
      }}
    >
      <Section>
        <MenuRow
          label={t("Identify by")}
          items={identifiers}
          selected={identifier()}
          onPick={setIdentifier}
        />
      </Section>
    </CreatePage>
  );
}

export function SrtlaServer(props: IngestsFormProps) {
  const server = () => props.ingests.srtlaServer;
  return (
    <>
      <EnabledSection
        enabled={server().enabled}
        banner={t("Disable the SRT(LA) server to change its settings.")}
        onToggle={(enabled) =>
          props.edit((draft) => {
            draft.srtlaServer.enabled = enabled;
          })
        }
      />
      <PortSection
        form={props}
        label={t("SRT port")}
        port={server().srtPort}
        footer={t("The UDP port the SRT(LA) server listens for SRT publishers on.")}
        disabled={server().enabled}
        validate={(port) => udpPortError(port, props.ingests, "srt")}
        onSubmit={(draft, port) => {
          draft.srtlaServer.srtPort = port;
        }}
      />
      <PortSection
        form={props}
        label={t("SRTLA port")}
        port={server().srtlaPort}
        footer={`${t("The UDP port the SRT(LA) server listens for SRTLA publishers on.")} ${t(
          "The UDP port {port} will also be used.",
          { port: String(server().srtlaPort + 1) },
        )}`}
        disabled={server().enabled}
        validate={(port) => udpPortError(port, props.ingests, "srtla")}
        onSubmit={(draft, port) => {
          draft.srtlaServer.srtlaPort = port;
        }}
      />
      <StreamsSection
        form={props}
        kind="srtlaServer"
        locked={server().enabled}
        footer={t("Each stream can receive video from one SRT(LA) publisher.")}
        onCreate={() =>
          props.stack.push({
            title: t("Create stream"),
            render: () => <CreateSrtlaStream {...props} />,
          })
        }
        render={(form) => <SrtlaServerStream {...form} />}
      />
    </>
  );
}
