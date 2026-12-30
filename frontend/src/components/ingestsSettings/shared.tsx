import { For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { Remote } from "../MoblinParts";
import {
  ButtonRow,
  NumberRow,
  PageRow,
  ReorderableList,
  Section,
  TextRow,
  ToggleLink,
  ValueRow,
} from "../sceneEditor/Form";
import type { Stack } from "../sceneEditor/Stack";
import { copyText } from "../CopyButton";
import Icon from "../Icon";
import type { Ingests } from "./store";
import { editById, sameId } from "../../data/moblinSettings";
import {
  publishHosts,
  streamNameError,
  type IngestKind,
  type IngestStream,
  type SettingsIngests,
  type StreamOf,
} from "../../data/moblinIngests";
import { removeWhere } from "../../store";
import { t } from "../../i18n";

export type IngestsFormProps = {
  store: Ingests;
  remote: Remote;
  stack: Stack;
  ingests: SettingsIngests;
  edit: (change: (ingests: SettingsIngests) => void) => void;
};

export type StreamFormProps<Kind extends IngestKind> = IngestsFormProps & {
  stream: StreamOf<Kind>;
  editStream: (change: (stream: StreamOf<Kind>) => void) => void;
};

export const streamsOf = <Kind extends IngestKind>(ingests: SettingsIngests, kind: Kind) =>
  (ingests[kind]?.streams ?? []) as StreamOf<Kind>[];

const isEnabled = (stream: IngestStream) => "enabled" in stream && stream.enabled === true;

function StreamPage<Kind extends IngestKind>(props: {
  form: IngestsFormProps;
  kind: Kind;
  id: string;
  render: (form: StreamFormProps<Kind>) => JSX.Element;
}) {
  const stream = () =>
    streamsOf(props.form.ingests, props.kind).find((stream) => sameId(stream.id, props.id));
  return (
    <Show when={stream()}>
      {(current) =>
        props.render({
          get store() {
            return props.form.store;
          },
          get remote() {
            return props.form.remote;
          },
          get stack() {
            return props.form.stack;
          },
          get edit() {
            return props.form.edit;
          },
          get ingests() {
            return props.form.ingests;
          },
          get stream() {
            return current();
          },
          editStream: (change) =>
            props.form.edit((draft) =>
              editById(streamsOf(draft, props.kind), props.id, (stream) => change(stream)),
            ),
        })
      }
    </Show>
  );
}

export function StreamsSection<Kind extends IngestKind>(props: {
  form: IngestsFormProps;
  kind: Kind;
  toggles?: boolean;
  locked?: boolean;
  creatable?: boolean;
  footer?: string;
  onCreate: () => void;
  render: (form: StreamFormProps<Kind>) => JSX.Element;
}) {
  const row = (stream: StreamOf<Kind>) => (
    <PageRow
      stack={props.form.stack}
      label={stream.name}
      title={t("Stream")}
      render={() => (
        <StreamPage form={props.form} kind={props.kind} id={stream.id} render={props.render} />
      )}
    />
  );
  return (
    <Section header={t("Streams")} footer={props.footer}>
      <ReorderableList<StreamOf<Kind>>
        items={streamsOf(props.form.ingests, props.kind)}
        render={(stream) => (
          <Show when={props.toggles} fallback={row(stream)}>
            <ToggleLink
              label={stream.name}
              on={isEnabled(stream)}
              onToggle={(enabled) =>
                props.form.edit((draft) =>
                  editById(streamsOf(draft, props.kind), stream.id, (item) => {
                    Object.assign(item, { enabled });
                  }),
                )
              }
            >
              {row(stream)}
            </ToggleLink>
          </Show>
        )}
        onDelete={(stream) =>
          props.form.edit((draft) =>
            removeWhere(streamsOf(draft, props.kind), (candidate) =>
              sameId(candidate.id, stream.id),
            ),
          )
        }
        deleteDisabled={() => props.locked ?? false}
      />
      <Show when={props.creatable ?? true}>
        <ButtonRow label={t("Create")} disabled={props.locked} onClick={props.onCreate} />
      </Show>
    </Section>
  );
}

export function NameRow<Kind extends IngestKind>(props: {
  form: StreamFormProps<Kind>;
  kind: Kind;
  disabled?: boolean;
}) {
  return (
    <TextRow
      stack={props.form.stack}
      label={t("Name")}
      value={props.form.stream.name}
      disabled={props.disabled}
      validate={(name) =>
        streamNameError(name, streamsOf(props.form.ingests, props.kind), props.form.stream.id)
      }
      onSubmit={(name) =>
        props.form.editStream((stream) => {
          stream.name = name;
        })
      }
    />
  );
}

export function LatencySection(props: {
  stack: Stack;
  latency: number;
  normal: 100 | 2000;
  disabled?: boolean;
  onSubmit: (latency: number) => void;
}) {
  return (
    <Section footer={t("The higher, the lower risk of stuttering.")}>
      <NumberRow
        stack={props.stack}
        label={t("Latency")}
        value={props.latency}
        display={`${props.latency} ms`}
        minimum={5}
        maximum={10000}
        integer
        disabled={props.disabled}
        footers={[t("5 or more milliseconds. {latency} ms by default.", { latency: props.normal })]}
        onSubmit={props.onSubmit}
      />
    </Section>
  );
}

export function PublishUrls(props: {
  form: IngestsFormProps;
  hidden: boolean;
  title?: string;
  footer?: string;
  format: (host: string) => string;
}) {
  const hosts = () => publishHosts(props.form.store.state.options?.webRemote.addresses ?? []);
  const title = () => props.title ?? t("Publish URLs");
  return (
    <Section header={title()} footer={props.footer}>
      <Show when={!props.hidden} fallback={<ValueRow label={title()} value={t("Hidden")} />}>
        <For each={hosts()}>
          {(host) => (
            <div class="flex min-h-[44px] items-center gap-3 px-4 py-2 text-[15px]">
              <span class="min-w-0 flex-1 break-all">{props.format(host)}</span>
              <button
                type="button"
                aria-label={t("Copy")}
                class="shrink-0 text-phone-tint"
                onClick={() => void copyText(props.format(host))}
              >
                <Icon name="copy" class="size-[18px]" />
              </button>
            </div>
          )}
        </For>
      </Show>
    </Section>
  );
}
