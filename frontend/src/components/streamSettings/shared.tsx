import { createSignal, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { rowClass, Toggle, type Remote } from "../MoblinParts";
import { ToggleRow, useReadOnly } from "../sceneEditor/Form";
import type { Stack } from "../sceneEditor/Stack";
import type { Streams } from "./store";
import { sameId } from "../../data/moblinSettings";
import type { SettingsStream } from "../../data/moblinStreamSettings";
import Icon from "../Icon";

export type StreamFormProps = {
  streams: Streams;
  remote: Remote;
  stack: Stack;
  stream: SettingsStream;
  edit: (change: (stream: SettingsStream) => void) => void;
};

export const isLive = (remote: Remote) => remote.state.streaming === true;

export const isRecording = (remote: Remote) => remote.state.recording === true;

export const liveOrRecording = (remote: Remote) => isLive(remote) || isRecording(remote);

export const inUse = (props: { remote: Remote; stream: SettingsStream }) =>
  sameId(props.remote.settings?.currentStreamId, props.stream.id);

export function sensitive(value: string) {
  return value === "" ? "" : "••••••";
}

export function parseInt32(text: string) {
  if (!/^[+-]?\d+$/.test(text)) {
    return null;
  }
  const value = Number(text);
  return value >= -2147483648 && value <= 2147483647 ? value : null;
}

export function parseFloat32(text: string) {
  if (text === "") {
    return null;
  }
  const value = Number(text);
  return Number.isNaN(value) ? null : value;
}

export function showAllSettings(props: StreamFormProps) {
  return props.streams.state.options?.showAllSettings ?? false;
}

export function liveDisabled(props: StreamFormProps) {
  return inUse(props) && isLive(props.remote);
}

export function recordingDisabled(props: StreamFormProps) {
  return inUse(props) && isRecording(props.remote);
}

export function liveOrRecordingDisabled(props: StreamFormProps) {
  return inUse(props) && liveOrRecording(props.remote);
}

export function TextBlock(props: { children: JSX.Element }) {
  return <div class="px-4 py-2 text-[17px]">{props.children}</div>;
}

export function ToggleLinkRow(props: {
  label: string;
  on: boolean;
  disabled?: boolean;
  onToggle: (on: boolean) => void;
  onClick: () => void;
}) {
  const readOnly = useReadOnly();
  return (
    <div class={rowClass}>
      <button
        type="button"
        class="min-w-0 flex-1 truncate text-left"
        onClick={() => props.onClick()}
      >
        {props.label}
      </button>
      <Toggle
        label={props.label}
        on={props.on}
        disabled={(props.disabled ?? false) || readOnly()}
        onToggle={props.onToggle}
      />
      <button
        type="button"
        aria-label={props.label}
        class="shrink-0"
        onClick={() => props.onClick()}
      >
        <Icon name="chevron-right" class="size-[16px] text-phone-border" />
      </button>
    </div>
  );
}

type FieldsOf<T> = {
  [Key in keyof SettingsStream]-?: SettingsStream[Key] extends T ? Key : never;
}[keyof SettingsStream];

export function StreamToggle(props: {
  form: StreamFormProps;
  label: string;
  field: FieldsOf<boolean>;
  disabled?: boolean;
}) {
  return (
    <ToggleRow
      label={props.label}
      on={props.form.stream[props.field]}
      disabled={props.disabled}
      onToggle={(on) =>
        props.form.edit((draft) => {
          draft[props.field] = on;
        })
      }
    />
  );
}

export function CommitSlider(props: {
  label?: string;
  value: number;
  minimum: number;
  maximum: number;
  step: number;
  disabled?: boolean;
  format?: (value: number) => string;
  onChange?: (value: number) => void;
  onSubmit: (value: number) => void;
}) {
  const [dragging, setDragging] = createSignal<number | null>(null);
  const value = () => dragging() ?? props.value;
  const readOnly = useReadOnly();
  return (
    <div class={[rowClass, "gap-3"]}>
      <Show when={props.label}>
        <span class="shrink-0">{props.label}</span>
      </Show>
      <input
        type="range"
        class="min-w-0 flex-1 accent-white disabled:opacity-50"
        min={props.minimum}
        max={props.maximum}
        step={props.step}
        value={value()}
        disabled={props.disabled || readOnly()}
        onInput={(event) => {
          const next = Number(event.currentTarget.value);
          setDragging(next);
          props.onChange?.(next);
        }}
        onChange={(event) => {
          props.onSubmit(Number(event.currentTarget.value));
          setDragging(null);
        }}
      />
      <Show when={props.format}>
        {(format) => (
          <span class="min-w-[56px] shrink-0 text-right text-phone-border">
            {format()(value())}
          </span>
        )}
      </Show>
    </div>
  );
}
