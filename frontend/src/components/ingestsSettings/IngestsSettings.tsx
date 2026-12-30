import { onSettled, Show, type Component } from "solid-js";
import type { Remote } from "../MoblinParts";
import { Loading } from "../MoblinParts";
import { ErrorText, FooterLines, PageRow, Section, ToggleRow, setter } from "../sceneEditor/Form";
import type { Stack } from "../sceneEditor/Stack";
import { MobcamClient, RtspClient, SrtClient, WhepClient } from "./Clients";
import { RistServer, RtmpServer, SrtlaServer, WhipServer } from "./Servers";
import type { IngestsFormProps } from "./shared";
import { createIngests, type Ingests } from "./store";
import { activeStreams, type IngestKind } from "../../data/moblinIngests";
import { SettingsPanel } from "../SettingsPanel";
import { t } from "../../i18n";

function IngestRow(props: {
  form: IngestsFormProps;
  kind: IngestKind;
  label: string;
  page: Component<IngestsFormProps>;
}) {
  return (
    <PageRow
      stack={props.form.stack}
      label={props.label}
      value={String(activeStreams(props.form.ingests, props.kind))}
      render={() => {
        const Page = props.page;
        return (
          <>
            <Page {...props.form} />
            <ErrorText text={props.form.store.state.error} />
          </>
        );
      }}
    />
  );
}

function IngestsRoot(props: IngestsFormProps) {
  return (
    <>
      <Section footer={<ErrorText text={props.store.state.error} />}>
        <IngestRow form={props} kind="rtmpServer" label={t("RTMP server")} page={RtmpServer} />
        <IngestRow form={props} kind="srtlaServer" label={t("SRT(LA) server")} page={SrtlaServer} />
        <IngestRow form={props} kind="srtClient" label={t("SRT client")} page={SrtClient} />
        <IngestRow form={props} kind="ristServer" label={t("RIST server")} page={RistServer} />
        <IngestRow form={props} kind="rtspClient" label={t("RTSP client")} page={RtspClient} />
        <IngestRow form={props} kind="whipServer" label={t("WHIP server")} page={WhipServer} />
        <IngestRow form={props} kind="whepClient" label={t("WHEP client")} page={WhepClient} />
        <Show when={props.ingests.mobcamClient}>
          <IngestRow
            form={props}
            kind="mobcamClient"
            label={t("Mobcam client")}
            page={MobcamClient}
          />
        </Show>
      </Section>
      <Section
        footer={
          <FooterLines
            lines={[
              t(
                "Decode ingested video on the CPU instead of using the hardware video decoder. Uses more CPU, battery and generates more heat, but can decode video the hardware decoder does not support and allows decoding more streams at the same time.",
              ),
              "",
              t("Only enable this if hardware video decoding does not work."),
            ]}
          />
        }
      >
        <ToggleRow
          label={t("Software video decoding")}
          on={props.ingests.softwareVideoDecoding}
          onToggle={setter(props.edit, "softwareVideoDecoding")}
        />
      </Section>
    </>
  );
}

function IngestsPage(props: { store: Ingests; remote: Remote; stack: Stack }) {
  onSettled(() => void props.store.load());
  const form = (): IngestsFormProps | undefined => {
    const ingests = props.store.state.value;
    if (!ingests) {
      return undefined;
    }
    return {
      store: props.store,
      remote: props.remote,
      stack: props.stack,
      get ingests() {
        return props.store.state.value ?? ingests;
      },
      edit: props.store.edit,
    };
  };
  return (
    <Show
      when={form()}
      fallback={
        <Show when={props.store.state.error} fallback={<Loading />}>
          <ErrorText text={props.store.state.error} />
        </Show>
      }
    >
      {(form) => <IngestsRoot {...form()} />}
    </Show>
  );
}

export default function IngestsSettings(props: { remote: Remote; onBack: () => void }) {
  return (
    <SettingsPanel
      title={t("Ingests")}
      remote={props.remote}
      onBack={props.onBack}
      create={(request) => createIngests(request, () => props.remote.readOnly)}
      render={(store, stack) => <IngestsPage store={store} remote={props.remote} stack={stack} />}
    />
  );
}
