import { createSignal, Show } from "solid-js";
import { Footer, MenuRow, PageRow, Secret, Section, TextRow, ToggleRow } from "../sceneEditor/Form";
import { CreatePage, type CreateField } from "../sceneEditor/wizards/Sheet";
import { UrlPage, type UrlExample } from "../streamSettings/Url";
import {
  LatencySection,
  NameRow,
  streamsOf,
  StreamsSection,
  type IngestsFormProps,
  type StreamFormProps,
} from "./shared";
import { createStreamName, hasError, nameField } from "./Servers";
import {
  mobcamDevices,
  newStream,
  portError,
  rtspTransports,
  type RtspTransport,
} from "../../data/moblinIngests";
import { newUuid } from "../../data/moblinSettings";
import { cleanUrl, isValidUrl } from "../../data/streamUrls";
import { t } from "../../i18n";

type UrlKind = "srtClient" | "rtspClient" | "whepClient";

const urls: Record<UrlKind, { placeholder: string; schemes: string[]; examples: UrlExample[] }> = {
  srtClient: {
    placeholder: "srt://192.168.1.100:4000",
    schemes: ["srt"],
    examples: [
      {
        title: t("BELABOX cloud"),
        url: "srt://eu.srt.belabox.net:4001?streamid=P3Kd229fslEWF3SGRQAsd",
      },
    ],
  },
  rtspClient: {
    placeholder: "rtsp://192.168.1.83/stream1",
    schemes: ["rtsp"],
    examples: [{ title: "TP-Link", url: "rtsp://username:password@192.168.1.83/stream1" }],
  },
  whepClient: { placeholder: "http://foo.com/whep", schemes: ["http", "https"], examples: [] },
};

function CreateUrlStream(props: { form: IngestsFormProps; kind: UrlKind }) {
  const { placeholder, schemes } = urls[props.kind];
  const streams = streamsOf(props.form.ingests, props.kind);
  const [name, setName] = createSignal("");
  const [url, setUrl] = createSignal("");
  const fields: CreateField[] = [
    nameField(name, setName, streams),
    {
      header: t("URL"),
      placeholder,
      value: url,
      onInput: setUrl,
      error: () => (url() === "" ? null : isValidUrl(cleanUrl(url()), schemes)),
    },
  ];
  return (
    <CreatePage
      fields={fields}
      disabled={url() === "" || hasError(fields)}
      onCreate={() => {
        const stream = {
          ...newStream(props.kind, newUuid()),
          name: createStreamName(
            name(),
            streams.map((stream) => stream.name),
          ),
          url: cleanUrl(url()),
        };
        props.form.edit((draft) => {
          (streamsOf(draft, props.kind) as (typeof stream)[]).push(stream);
        });
        props.form.stack.pop();
      }}
    />
  );
}

const pushCreate = (form: IngestsFormProps, kind: UrlKind) =>
  form.stack.push({
    title: t("Create stream"),
    render: () => <CreateUrlStream form={form} kind={kind} />,
  });

function UrlSection(props: { form: StreamFormProps<UrlKind>; kind: UrlKind; disabled?: boolean }) {
  return (
    <Section>
      <Secret allowed={props.form.remote.secrets} label={t("URL")}>
        <PageRow
          stack={props.form.stack}
          label={t("URL")}
          value={props.form.stream.url === "" ? "" : "••••••"}
          render={() => (
            <UrlPage
              stack={props.form.stack}
              value={props.form.stream.url}
              placeholder={urls[props.kind].placeholder}
              allowedSchemes={urls[props.kind].schemes}
              examples={urls[props.kind].examples}
              disabled={props.disabled ?? false}
              onSubmit={(url) =>
                props.form.editStream((stream) => {
                  stream.url = url;
                })
              }
            />
          )}
        />
      </Secret>
    </Section>
  );
}

function SrtClientStream(props: StreamFormProps<"srtClient">) {
  return (
    <>
      <Section>
        <NameRow form={props} kind="srtClient" />
      </Section>
      <UrlSection form={props as unknown as StreamFormProps<UrlKind>} kind="srtClient" />
    </>
  );
}

export function SrtClient(props: IngestsFormProps) {
  return (
    <StreamsSection
      form={props}
      kind="srtClient"
      toggles
      creatable={props.remote.secrets}
      onCreate={() => pushCreate(props, "srtClient")}
      render={(form) => <SrtClientStream {...form} />}
    />
  );
}

function RtspClientStream(props: StreamFormProps<"rtspClient">) {
  return (
    <>
      <Section>
        <NameRow form={props} kind="rtspClient" />
      </Section>
      <UrlSection form={props as unknown as StreamFormProps<UrlKind>} kind="rtspClient" />
      <Section>
        <MenuRow<RtspTransport>
          label={t("Transport")}
          items={rtspTransports}
          selected={props.stream.transport}
          onPick={(transport) =>
            props.editStream((stream) => {
              stream.transport = transport;
            })
          }
        />
      </Section>
      <LatencySection
        stack={props.stack}
        latency={props.stream.latency}
        normal={2000}
        onSubmit={(latency) =>
          props.editStream((stream) => {
            stream.latency = latency;
          })
        }
      />
    </>
  );
}

export function RtspClient(props: IngestsFormProps) {
  return (
    <StreamsSection
      form={props}
      kind="rtspClient"
      toggles
      creatable={props.remote.secrets}
      onCreate={() => pushCreate(props, "rtspClient")}
      render={(form) => <RtspClientStream {...form} />}
    />
  );
}

function WhepClientStream(props: StreamFormProps<"whepClient">) {
  return (
    <>
      <Section>
        <NameRow form={props} kind="whepClient" disabled={props.stream.enabled} />
      </Section>
      <UrlSection
        form={props as unknown as StreamFormProps<UrlKind>}
        kind="whepClient"
        disabled={props.stream.enabled}
      />
      <LatencySection
        stack={props.stack}
        latency={props.stream.latency}
        normal={100}
        disabled={props.stream.enabled}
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
          disabled={props.stream.enabled}
          onToggle={(on) =>
            props.editStream((stream) => {
              stream.syncTimestamps = on;
            })
          }
        />
      </Section>
    </>
  );
}

export function WhepClient(props: IngestsFormProps) {
  return (
    <>
      <Footer>
        {t("The WHEP client allows Moblin to receive video streams from a WHEP endpoint.")}
      </Footer>
      <StreamsSection
        form={props}
        kind="whepClient"
        toggles
        creatable={props.remote.secrets}
        onCreate={() => pushCreate(props, "whepClient")}
        render={(form) => <WhepClientStream {...form} />}
      />
    </>
  );
}

function MobcamClientStream(props: StreamFormProps<"mobcamClient">) {
  return (
    <>
      <Section>
        <NameRow form={props} kind="mobcamClient" disabled={props.stream.enabled} />
      </Section>
      <Section
        footer={t("The iPhone or iPad to receive from. Any connects to the first one found.")}
      >
        <MenuRow
          label={t("Device")}
          items={mobcamDevices(props.ingests, props.stream)}
          selected={props.stream.serial}
          disabled={props.stream.enabled}
          onPick={(serial) =>
            props.editStream((stream) => {
              stream.serial = serial;
            })
          }
        />
      </Section>
      <Section
        footer={t("The port in the stream URL in Moblin on the iPhone or iPad. 7790 by default.")}
      >
        <TextRow
          stack={props.stack}
          label={t("Port")}
          value={String(props.stream.port)}
          disabled={props.stream.enabled}
          validate={(port) => portError(port)}
          onSubmit={(port) =>
            props.editStream((stream) => {
              stream.port = Number(port);
            })
          }
        />
      </Section>
      <LatencySection
        stack={props.stack}
        latency={props.stream.latency}
        normal={100}
        disabled={props.stream.enabled}
        onSubmit={(latency) =>
          props.editStream((stream) => {
            stream.latency = latency;
          })
        }
      />
    </>
  );
}

function CreateMobcamStream(props: IngestsFormProps) {
  const streams = streamsOf(props.ingests, "mobcamClient");
  const [name, setName] = createSignal("");
  const fields = [nameField(name, setName, streams)];
  return (
    <CreatePage
      fields={fields}
      disabled={hasError(fields)}
      onCreate={() => {
        const stream = newStream("mobcamClient", newUuid());
        stream.name = createStreamName(
          name(),
          streams.map((stream) => stream.name),
        );
        props.edit((draft) => {
          draft.mobcamClient?.streams.push(stream);
        });
        props.stack.pop();
      }}
    />
  );
}

export function MobcamClient(props: IngestsFormProps) {
  return (
    <Show when={props.ingests.mobcamClient}>
      <Footer>
        {t(
          "The Mobcam client allows Moblin to receive video and audio from an iPhone or iPad running Moblin, connected to the Mac with a USB cable. Set the stream URL to mobcam://localhost:7790 in Moblin on the iPhone or iPad.",
        )}
      </Footer>
      <StreamsSection
        form={props}
        kind="mobcamClient"
        toggles
        onCreate={() =>
          props.stack.push({
            title: t("Create stream"),
            render: () => <CreateMobcamStream {...props} />,
          })
        }
        render={(form) => <MobcamClientStream {...form} />}
      />
    </Show>
  );
}
