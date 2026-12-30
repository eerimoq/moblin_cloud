import { createContext, createSignal, For, onCleanup, Show, useContext } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Choices, PhoneSwitch, rowClass, Toggle } from "../MoblinParts";
import type { Page, Stack } from "./Stack";
import {
  type FeatureVideo,
  featureVideoThumbnailUrl,
  featureVideoUrl,
} from "../../data/featureVideos";
import type { RgbColor } from "../../data/moblinSettings";
import { clamped } from "../../data/sceneEditorGeometry";
import { toPixels } from "../../data/widgetOutlines";
import { t } from "../../i18n";
import Icon, { type IconName } from "../Icon";

export const ReadOnly = createContext<() => boolean>(() => false);

export const useReadOnly = () => useContext(ReadOnly);

type Edit<T> = (change: (draft: T) => void) => void;

export function setter<T, K extends keyof T>(edit: Edit<T>, key: K): (value: T[K]) => void;
export function setter<T, P extends keyof T, K extends keyof T[P]>(
  edit: Edit<T>,
  parent: P,
  key: K,
): (value: T[P][K]) => void;
export function setter(edit: Edit<Record<string, any>>, ...path: string[]) {
  return (value: unknown) =>
    edit((draft) => {
      (path.length === 2 ? draft[path[0]] : draft)[path[path.length - 1]] = value;
    });
}

export function Section(props: { header?: string; footer?: JSX.Element; children: JSX.Element }) {
  return (
    <div class="flex flex-col">
      <Show when={props.header}>
        <span class="px-4 pb-1.5 text-[13px] text-phone-border uppercase">{props.header}</span>
      </Show>
      <div class="flex flex-col divide-y divide-phone-separator overflow-hidden rounded-[10px] bg-phone-row">
        {props.children}
      </div>
      <Show when={props.footer}>
        <span class="px-4 pt-1.5 text-[13px] text-phone-border">{props.footer}</span>
      </Show>
    </div>
  );
}

export function FooterLines(props: { lines: string[] }) {
  return (
    <span class="flex flex-col">
      <For each={props.lines}>{(line) => <span>{line === "" ? "\u00a0" : line}</span>}</For>
    </span>
  );
}

export function Footer(props: { children: JSX.Element }) {
  return <span class="px-4 text-[13px] text-phone-border">{props.children}</span>;
}

export function ErrorText(props: { text: string | null }) {
  return (
    <Show when={props.text}>
      <span class="font-bold text-phone-live">{props.text}</span>
    </Show>
  );
}

export function LinkRow(props: {
  label: string;
  value?: string;
  icon?: IconName;
  badge?: IconName;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      class={rowClass}
      disabled={props.disabled}
      onClick={() => props.onClick()}
    >
      <Show when={props.icon}>
        {(icon) => <Icon name={icon()} class="size-[18px] shrink-0 text-phone-tint" />}
      </Show>
      <span class="min-w-0 flex-1 truncate">{props.label}</span>
      <Show when={props.badge}>
        {(badge) => <Icon name={badge()} class="size-[18px] shrink-0 text-phone-warn" />}
      </Show>
      <Show when={props.value !== undefined}>
        <span class="max-w-[45%] truncate text-phone-border">{props.value}</span>
      </Show>
      <Icon name="chevron-right" class="size-[16px] shrink-0 text-phone-border" />
    </button>
  );
}

export function CheckRow(props: { label: string; checked: boolean; onClick: () => void }) {
  const readOnly = useReadOnly();
  return (
    <button type="button" class={rowClass} disabled={readOnly()} onClick={() => props.onClick()}>
      <span class="min-w-0 flex-1 truncate">{props.label}</span>
      <Show when={props.checked}>
        <Icon name="check" class="size-[18px] text-phone-tint" />
      </Show>
    </button>
  );
}

export function PageRow(props: {
  stack: Stack;
  label: string;
  title?: Page["title"];
  value?: string;
  icon?: IconName;
  badge?: IconName;
  disabled?: boolean;
  render: Page["render"];
}) {
  return (
    <LinkRow
      label={props.label}
      value={props.value}
      icon={props.icon}
      badge={props.badge}
      disabled={props.disabled}
      onClick={() => props.stack.push({ title: props.title ?? props.label, render: props.render })}
    />
  );
}

export function FeatureVideosGrid(props: { header: string; videos: FeatureVideo[] }) {
  return (
    <div class="flex flex-col">
      <span class="px-4 pb-1.5 text-[13px] text-phone-border uppercase">{props.header}</span>
      <div class="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-[15px]">
        <For each={props.videos}>
          {(video) => (
            <a
              class="relative grid aspect-9/16 place-items-center overflow-hidden rounded-[10px] bg-phone-row"
              href={featureVideoUrl(video)}
              target="_blank"
              rel="noreferrer"
              aria-label={t("Watch on YouTube")}
            >
              <img
                class="absolute inset-0 size-full object-cover"
                src={featureVideoThumbnailUrl(video)}
                alt=""
                loading="lazy"
              />
              <span class="relative grid size-[40px] place-items-center rounded-full bg-black/50 text-white">
                <Icon name="play" class="size-[20px] fill-current" />
              </span>
            </a>
          )}
        </For>
      </div>
    </div>
  );
}

export function FeatureVideosSection(props: { videos: FeatureVideo[] }) {
  return <FeatureVideosGrid header={t("Help and inspiration")} videos={props.videos} />;
}

export function ToggleRow(props: {
  label: string;
  icon?: IconName;
  on: boolean;
  disabled?: boolean;
  onToggle: (on: boolean) => void;
  children?: JSX.Element;
}) {
  const readOnly = useReadOnly();
  return (
    <PhoneSwitch
      label={props.label}
      icon={props.icon}
      on={props.on}
      disabled={(props.disabled ?? false) || readOnly()}
      onToggle={props.onToggle}
    >
      {props.children}
    </PhoneSwitch>
  );
}

export function ButtonRow(props: {
  label: string;
  destructive?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  const readOnly = useReadOnly();
  return (
    <button
      type="button"
      class={[
        rowClass,
        "justify-center",
        props.destructive ? "text-phone-live" : "text-phone-tint",
      ]}
      disabled={props.disabled || readOnly()}
      onClick={() => props.onClick()}
    >
      {props.label}
    </button>
  );
}

export function TextEditPage(props: {
  value: string;
  placeholder?: string;
  multiline?: boolean;
  footers?: string[];
  validate?: (value: string) => string | null;
  onSubmit: (value: string) => void;
  onDone?: () => void;
}) {
  const readOnly = useReadOnly();
  const [value, setValue] = createSignal(props.value);
  const error = () => props.validate?.(value().trim()) ?? null;
  const submit = () => {
    if (!readOnly() && error() === null && value() !== props.value) {
      props.onSubmit(value().trim());
    }
  };
  const done = () => {
    submit();
    props.onDone?.();
  };
  return (
    <Section
      footer={
        <span class="flex flex-col gap-1">
          <ErrorText text={error()} />
          <For each={props.footers ?? []}>
            {(footer) => <span class="whitespace-pre-wrap">{footer}</span>}
          </For>
        </span>
      }
    >
      <Show
        when={props.multiline}
        fallback={
          <input
            type="text"
            class={[rowClass, "bg-transparent outline-none placeholder:text-phone-border"]}
            value={value()}
            placeholder={props.placeholder}
            readonly={readOnly()}
            onInput={(event) => setValue(event.currentTarget.value)}
            onBlur={submit}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                done();
              }
            }}
          />
        }
      >
        <textarea
          class="min-h-[132px] w-full resize-none bg-transparent px-4 py-2 text-[17px] outline-none placeholder:text-phone-border"
          value={value()}
          placeholder={props.placeholder}
          readonly={readOnly()}
          onInput={(event) => setValue(event.currentTarget.value)}
          onBlur={submit}
        />
      </Show>
    </Section>
  );
}

export function TextRow(props: {
  stack: Stack;
  label: string;
  value: string;
  display?: string;
  placeholder?: string;
  multiline?: boolean;
  masked?: boolean;
  disabled?: boolean;
  footers?: string[];
  validate?: (value: string) => string | null;
  onSubmit: (value: string) => void;
}) {
  return (
    <LinkRow
      label={props.label}
      value={props.masked && props.value ? "••••••" : (props.display ?? props.value)}
      disabled={props.disabled}
      onClick={() =>
        props.stack.push({
          title: props.label,
          render: () => (
            <TextEditPage
              value={props.value}
              placeholder={props.placeholder}
              multiline={props.multiline}
              footers={props.footers}
              validate={props.validate}
              onSubmit={props.onSubmit}
              onDone={() => props.stack.pop()}
            />
          ),
        })
      }
    />
  );
}

export function ToggleLink(props: {
  label: string;
  on: boolean;
  onToggle: (on: boolean) => void;
  children: JSX.Element;
}) {
  const readOnly = useReadOnly();
  return (
    <div class="flex items-center">
      <div class="min-w-0 flex-1">{props.children}</div>
      <div class="flex items-center pr-4">
        <Toggle label={props.label} on={props.on} disabled={readOnly()} onToggle={props.onToggle} />
      </div>
    </div>
  );
}

export function NumberRow(props: {
  stack: Stack;
  label: string;
  value: number;
  display?: string;
  minimum?: number;
  maximum?: number;
  integer?: boolean;
  disabled?: boolean;
  footers?: string[];
  onSubmit: (value: number) => void;
}) {
  return (
    <TextRow
      stack={props.stack}
      label={props.label}
      value={String(props.value)}
      display={props.display}
      disabled={props.disabled}
      footers={props.footers}
      validate={(text) => {
        const number = Number(text.trim());
        if (text.trim() === "" || Number.isNaN(number)) {
          return t("Not a number");
        }
        if (props.integer && !Number.isInteger(number)) {
          return t("Not a number");
        }
        if (props.minimum !== undefined && number < props.minimum) {
          return t("Too small");
        }
        if (props.maximum !== undefined && number > props.maximum) {
          return t("Too big");
        }
        return null;
      }}
      onSubmit={(text) => props.onSubmit(Number(text))}
    />
  );
}

export type PickerItem = { id: string; name: string };

export function InlinePicker<Id extends string = string>(props: {
  items: PickerItem[];
  selected: string | undefined;
  footers?: string[];
  onPick: (id: Id) => void;
}) {
  const items = () =>
    props.selected !== undefined && !props.items.some((item) => item.id === props.selected)
      ? [...props.items, { id: props.selected, name: t("Unknown 😢") }]
      : props.items;
  const readOnly = useReadOnly();
  return (
    <Choices
      items={items()}
      selected={props.selected}
      disabled={readOnly()}
      footer={props.footers?.join("\n")}
      onPick={(id) => props.onPick(id as Id)}
    />
  );
}

export function PickerRow<Id extends string = string>(props: {
  stack: Stack;
  label: string;
  title?: string;
  icon?: IconName;
  items: PickerItem[];
  selected: string | undefined;
  footers?: string[];
  badge?: IconName;
  disabled?: boolean;
  onPick: (id: Id) => void;
}) {
  const name = () =>
    props.items.find((item) => item.id === props.selected)?.name ??
    (props.selected === undefined ? "" : t("Unknown 😢"));
  return (
    <LinkRow
      label={props.label}
      value={name()}
      icon={props.icon}
      badge={props.badge}
      disabled={props.disabled}
      onClick={() =>
        props.stack.push({
          title: props.title ?? props.label,
          render: () => (
            <InlinePicker<Id>
              items={props.items}
              selected={props.selected}
              footers={props.footers}
              onPick={(id) => {
                props.onPick(id);
                props.stack.pop();
              }}
            />
          ),
        })
      }
    />
  );
}

export function MenuRow<Id extends string = string>(props: {
  label: string;
  items: PickerItem[];
  selected: string;
  disabled?: boolean;
  onPick: (id: Id) => void;
}) {
  const readOnly = useReadOnly();
  return (
    <label class={[rowClass, "justify-between"]}>
      <span class="min-w-0 flex-1 truncate">{props.label}</span>
      <select
        class="max-w-[50%] appearance-none truncate bg-transparent text-right text-phone-border outline-none [text-align-last:right] disabled:opacity-50"
        value={props.selected}
        disabled={props.disabled || readOnly()}
        onChange={(event) => props.onPick(event.currentTarget.value as Id)}
      >
        <For each={props.items}>
          {(item) => (
            <option value={item.id} selected={item.id === props.selected}>
              {item.name}
            </option>
          )}
        </For>
      </select>
      <Icon name="chevron-down" class="size-[14px] shrink-0 text-phone-border" />
    </label>
  );
}

export function SliderRow(props: {
  label?: string;
  value: number;
  minimum: number;
  maximum: number;
  step: number;
  format?: (value: number) => string;
  wide?: boolean;
  onChange: (value: number) => void;
  onCommit?: (value: number) => void;
}) {
  const readOnly = useReadOnly();
  return (
    <fieldset disabled={readOnly()} class="contents">
      <div class={[rowClass, "gap-3"]}>
        <Show when={props.label}>
          <span class="shrink-0">{props.label}</span>
        </Show>
        <input
          type="range"
          class="min-w-0 flex-1 accent-white"
          min={props.minimum}
          max={props.maximum}
          step={props.step}
          value={props.value}
          onInput={(event) => props.onChange(Number(event.currentTarget.value))}
          onChange={(event) => props.onCommit?.(Number(event.currentTarget.value))}
        />
        <Show when={props.format}>
          {(format) => (
            <span
              class={[
                "shrink-0 text-right whitespace-nowrap text-phone-border",
                props.wide ? "w-[72px]" : "w-[56px]",
              ]}
            >
              {format()(props.value)}
            </span>
          )}
        </Show>
      </div>
    </fieldset>
  );
}

function RepeatButton(props: {
  icon: IconName;
  disabled: boolean;
  onEditing?: (editing: boolean) => void;
  onAction: () => void;
}) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pressing = false;
  const stop = () => {
    clearTimeout(timer);
    clearInterval(timer);
    timer = undefined;
    if (pressing) {
      pressing = false;
      props.onEditing?.(false);
    }
  };
  const start = () => {
    stop();
    pressing = true;
    props.onEditing?.(true);
    props.onAction();
    timer = setTimeout(() => {
      timer = setInterval(() => {
        if (props.disabled) {
          stop();
        } else {
          props.onAction();
        }
      }, 15);
    }, 300);
  };
  onCleanup(stop);
  return (
    <button
      type="button"
      class="grid size-[36px] shrink-0 touch-none place-items-center text-phone-tint disabled:opacity-35"
      disabled={props.disabled}
      onPointerDown={(event) => {
        if (event.button === 0) {
          event.currentTarget.setPointerCapture(event.pointerId);
          start();
        }
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onClick={(event) => {
        if (event.detail === 0) {
          props.onEditing?.(true);
          props.onAction();
          props.onEditing?.(false);
        }
      }}
    >
      <Icon name={props.icon} class="size-[28px]" />
    </button>
  );
}

export function ValueEditCompact(props: {
  title: string;
  value: number;
  minimum: number;
  maximum: number;
  zero?: number;
  total: number;
  mirror?: boolean;
  decrementIcon: IconName;
  incrementIcon: IconName;
  onChange: (value: number) => void;
  onEditing?: (editing: boolean) => void;
}) {
  const zero = () => props.zero ?? 0;
  const pixels = (value: number) => zero() + toPixels(value, props.total - zero());
  const format = (value: number) => pixels(value).toFixed(2);
  const setPixels = (value: number) => {
    if (props.total !== zero()) {
      props.onChange(
        clamped(((value - zero()) * 100) / (props.total - zero()), props.minimum, props.maximum),
      );
    }
  };
  const add = (offset: number) => setPixels(pixels(props.value) + offset);
  const [text, setText] = createSignal<string | null>(null);
  const submitText = () => {
    const typed = text();
    if (typed === null) {
      return;
    }
    const number = Number(typed.trim());
    if (!Number.isNaN(number) && typed.trim() !== "") {
      props.onEditing?.(true);
      setPixels(number);
      props.onEditing?.(false);
    }
    setText(null);
  };
  const readOnly = useReadOnly();
  return (
    <fieldset disabled={readOnly()} class="contents">
      <div class="flex min-h-[44px] w-full items-center gap-2 px-4 py-1">
        <span class="min-w-[60px] shrink-0">{props.title}</span>
        <input
          type="text"
          inputmode="decimal"
          class="min-w-0 flex-1 rounded-[6px] bg-phone-screen px-2 py-1 text-[17px] outline-none"
          value={text() ?? format(props.value)}
          onInput={(event) => setText(event.currentTarget.value)}
          onBlur={submitText}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              submitText();
            }
          }}
        />
        <RepeatButton
          icon={props.decrementIcon}
          disabled={props.value === (props.mirror ? props.maximum : props.minimum)}
          onEditing={props.onEditing}
          onAction={() => add(props.mirror ? 1 : -1)}
        />
        <RepeatButton
          icon={props.incrementIcon}
          disabled={props.value === (props.mirror ? props.minimum : props.maximum)}
          onEditing={props.onEditing}
          onAction={() => add(props.mirror ? -1 : 1)}
        />
      </div>
    </fieldset>
  );
}

const toHex = (color: RgbColor) =>
  `#${[color.red, color.green, color.blue].map((part) => Math.round(part).toString(16).padStart(2, "0")).join("")}`;

export function ColorRow(props: {
  label: string;
  color: RgbColor;
  opacity?: boolean;
  onChange: (color: RgbColor) => void;
}) {
  const readOnly = useReadOnly();
  return (
    <fieldset disabled={readOnly()} class="contents">
      <div class={[rowClass, "justify-between"]}>
        <span class="min-w-0 flex-1 truncate">{props.label}</span>
        <Show when={props.opacity}>
          <input
            type="range"
            class="w-[80px] accent-white"
            min={0}
            max={1}
            step={0.01}
            value={props.color.opacity ?? 1}
            title={t("Opacity")}
            onInput={(event) =>
              props.onChange({ ...props.color, opacity: Number(event.currentTarget.value) })
            }
          />
        </Show>
        <input
          type="color"
          class="size-[28px] shrink-0 cursor-pointer rounded-full border-0 bg-transparent p-0"
          value={toHex(props.color)}
          onInput={(event) => {
            const hex = event.currentTarget.value;
            props.onChange({
              ...props.color,
              red: parseInt(hex.slice(1, 3), 16),
              green: parseInt(hex.slice(3, 5), 16),
              blue: parseInt(hex.slice(5, 7), 16),
            });
          }}
        />
      </div>
    </fieldset>
  );
}

export function ReorderableList<T extends { id: string }>(props: {
  items: T[];
  render: (item: T) => JSX.Element;
  onMove?: (from: number, to: number) => void;
  onDelete?: (item: T) => void;
  deleteDisabled?: (item: T) => boolean;
}) {
  const readOnly = useReadOnly();
  const [dragging, setDragging] = createSignal<number | null>(null);
  return (
    <For each={props.items}>
      {(item, index) => (
        <div
          class={["flex min-h-[44px] items-center", { "opacity-50": dragging() === index() }]}
          draggable={props.onMove !== undefined && !readOnly() ? "true" : "false"}
          onDragStart={(event) => {
            setDragging(index());
            event.dataTransfer?.setData("text/plain", String(index()));
          }}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            const from = dragging();
            setDragging(null);
            if (from !== null && from !== index()) {
              props.onMove?.(from, index());
            }
          }}
          onDragEnd={() => setDragging(null)}
        >
          <Show when={props.onMove}>
            <span class="cursor-grab pl-4 text-phone-border">
              <Icon name="menu" class="size-[18px]" />
            </span>
          </Show>
          <div class="min-w-0 flex-1">{props.render(item)}</div>
          <Show when={props.onDelete}>
            {(onDelete) => (
              <button
                type="button"
                aria-label={t("Remove")}
                class="grid size-[44px] shrink-0 place-items-center text-phone-live disabled:opacity-35"
                disabled={readOnly() || props.deleteDisabled?.(item)}
                onClick={() => onDelete()(item)}
              >
                <Icon name="trash" class="size-[18px]" />
              </button>
            )}
          </Show>
        </div>
      )}
    </For>
  );
}

export function PlainRow(props: { children: JSX.Element }) {
  return <div class={rowClass}>{props.children}</div>;
}

export function Secret(props: { allowed: boolean; label: string; children: JSX.Element }) {
  return (
    <Show when={props.allowed} fallback={<ValueRow label={props.label} value={t("Hidden")} />}>
      {props.children}
    </Show>
  );
}

export function ValueRow(props: { label: string; value: string }) {
  return (
    <div class={rowClass}>
      <span class="min-w-0 flex-1 truncate">{props.label}</span>
      <span class="max-w-[55%] truncate text-phone-border">{props.value}</span>
    </div>
  );
}
