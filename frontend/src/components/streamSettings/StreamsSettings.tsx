import { For, Show, onSettled } from "solid-js";
import { Loading, type Remote } from "../MoblinParts";
import { ButtonRow, ErrorText, LinkRow, Section } from "../sceneEditor/Form";
import type { Stack } from "../sceneEditor/Stack";
import { StreamSettings } from "./StreamSettings";
import { StreamWizard, createWizard } from "./wizard/StreamWizard";
import { createStreams, type StreamItem, type Streams } from "./store";
import { Toggle } from "../MoblinParts";
import { makeUniqueName } from "../../data/moblinSettings";
import { type StreamFormProps, liveOrRecording } from "./shared";
import { SettingsPanel } from "../SettingsPanel";
import { pushPage } from "./wizard/shared";
import { cloneStream } from "../../data/moblinStreamSettings";
import { t } from "../../i18n";

const formProps = (
  streams: Streams,
  remote: Remote,
  stack: Stack,
  id: string,
): StreamFormProps | undefined => {
  const stream = streams.stream(id);
  if (!stream) {
    return undefined;
  }
  return {
    streams,
    remote,
    stack,
    get stream() {
      return streams.stream(id) ?? stream;
    },
    edit: (change) => streams.edit(id, change),
  };
};

function StreamPage(props: { streams: Streams; remote: Remote; stack: Stack; id: string }) {
  onSettled(() => void props.streams.load(props.id));
  return (
    <Show
      when={formProps(props.streams, props.remote, props.stack, props.id)}
      fallback={
        <Show
          when={props.streams.loading(props.id)}
          fallback={<ErrorText text={props.streams.state.error} />}
        >
          <Loading />
        </Show>
      }
    >
      {(form) => <StreamSettings {...form()} />}
    </Show>
  );
}

function StreamRow(props: { streams: Streams; remote: Remote; stack: Stack; item: StreamItem }) {
  const open = () => {
    const { id, name } = props.item;
    props.stack.push({
      title: () => props.streams.list().find((item) => item.id === id)?.name ?? name,
      render: () => (
        <StreamPage streams={props.streams} remote={props.remote} stack={props.stack} id={id} />
      ),
    });
  };
  const duplicate = async () => {
    const stream = await props.streams.load(props.item.id);
    if (stream) {
      props.streams.add({
        ...cloneStream(stream),
        name: makeUniqueName(stream.name, props.streams.names()),
      });
    }
  };
  return (
    <div class="flex items-center">
      <div class="flex items-center pl-4">
        <Toggle
          label={props.item.name}
          on={props.item.enabled}
          disabled={props.item.enabled || liveOrRecording(props.remote) || props.remote.readOnly}
          onToggle={() => props.streams.select(props.item.id)}
        />
      </div>
      <div class="min-w-0 flex-1">
        <LinkRow label={props.item.name} onClick={open} />
      </div>
      <Show when={props.remote.secrets && !props.remote.readOnly}>
        <button
          type="button"
          class="shrink-0 px-2 text-[15px] text-phone-tint disabled:opacity-35"
          disabled={props.streams.loading(props.item.id)}
          onClick={() => void duplicate()}
        >
          {t("Duplicate")}
        </button>
      </Show>
      <button
        type="button"
        class="shrink-0 px-2 pr-4 text-[15px] text-phone-live disabled:opacity-35"
        disabled={props.item.enabled || props.remote.readOnly}
        onClick={() => props.streams.remove(props.item.id)}
      >
        {t("Delete")}
      </button>
    </div>
  );
}

const highestBitrate = (remote: Remote) => {
  const bitrates = remote.settings?.bitratePresets.map((preset) => preset.bitrate) ?? [];
  return bitrates.length > 0 ? Math.max(...bitrates) : undefined;
};

function StreamsList(props: { streams: Streams; remote: Remote; stack: Stack }) {
  const create = () =>
    pushPage(
      createWizard(
        props.streams,
        props.stack,
        () => highestBitrate(props.remote),
        (stream) => {
          props.stack.reset();
          props.streams.add(stream);
          props.streams.select(stream.id);
        },
      ),
      t("Create stream"),
      StreamWizard,
    );
  return (
    <Show when={props.remote.settings} fallback={<Loading />}>
      <Section footer={<ErrorText text={props.streams.state.error} />}>
        <For each={props.streams.list()} keyed={(item) => item.id}>
          {(item) => (
            <StreamRow
              streams={props.streams}
              remote={props.remote}
              stack={props.stack}
              item={item()}
            />
          )}
        </For>
        <Show when={props.remote.secrets && !props.remote.readOnly}>
          <ButtonRow
            label={t("Create")}
            disabled={liveOrRecording(props.remote)}
            onClick={create}
          />
        </Show>
      </Section>
    </Show>
  );
}

export default function StreamsSettings(props: { remote: Remote; onBack: () => void }) {
  return (
    <SettingsPanel
      title={t("Streams")}
      remote={props.remote}
      onBack={props.onBack}
      create={(request) =>
        createStreams(
          request,
          props.remote.control,
          () => props.remote.settings,
          () => props.remote.readOnly,
        )
      }
      render={(streams, stack) => (
        <StreamsList streams={streams} remote={props.remote} stack={stack} />
      )}
    />
  );
}
