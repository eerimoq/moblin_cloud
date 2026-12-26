import type { JSX } from "@solidjs/web";
import { createSignal, createUniqueId, For } from "solid-js";
import type { Access } from "../data/account";
import { t } from "../i18n";
import { keepInWindow } from "../tooltip";

const tooltipClass =
  "pointer-events-none invisible absolute bottom-full left-0 z-10 mb-1 w-max max-w-[min(100%,18rem)] lg:max-w-72 rounded-xl border border-line bg-band px-3 py-2 text-[14px] whitespace-normal opacity-0 shadow-lg transition-opacity group-hover:visible group-hover:opacity-100 group-has-[:focus-visible]:visible group-has-[:focus-visible]:opacity-100";

export function AccessPicker(props: {
  access: Access;
  label: string;
  help: string;
  onChange: (access: Access) => Promise<boolean>;
}) {
  const help = createUniqueId();
  const [pending, setPending] = createSignal(false);
  let tooltip: HTMLSpanElement | undefined;
  const options: { value: Access; text: string }[] = [
    { value: "none", text: t("No access") },
    { value: "view", text: t("View only") },
    { value: "control", text: t("View and control") },
  ];
  return (
    <span
      class="group flex max-w-full min-w-0 items-center lg:relative"
      onPointerEnter={() => keepInWindow(tooltip)}
      onFocusIn={() => keepInWindow(tooltip)}
    >
      <select
        value={props.access}
        disabled={pending()}
        aria-label={props.label}
        aria-describedby={help}
        onChange={async (event) => {
          const select = event.currentTarget;
          setPending(true);
          try {
            if (!(await props.onChange(select.value as Access))) {
              select.value = props.access;
            }
          } finally {
            setPending(false);
          }
        }}
        class="h-9 max-w-full min-w-0 rounded-xl border border-line bg-well px-4 text-base text-ink focus:border-leaf focus:outline-none disabled:opacity-50"
      >
        <For each={options}>{(option) => <option value={option.value}>{option.text}</option>}</For>
      </select>
      <span ref={(element) => (tooltip = element)} id={help} role="tooltip" class={tooltipClass}>
        {props.help}
      </span>
    </span>
  );
}

export function PermissionBox(props: {
  checked: boolean;
  disabled?: boolean;
  text: string;
  label: string;
  help: string;
  onChange: (on: boolean) => Promise<boolean>;
}) {
  const help = createUniqueId();
  const [pending, setPending] = createSignal(false);
  let tooltip: HTMLSpanElement | undefined;
  return (
    <label
      class="group flex items-center gap-2 whitespace-nowrap has-[:disabled]:text-muted lg:relative"
      onPointerEnter={() => keepInWindow(tooltip)}
      onFocusIn={() => keepInWindow(tooltip)}
    >
      <input
        type="checkbox"
        checked={props.checked}
        disabled={pending() || props.disabled}
        aria-label={props.label}
        aria-describedby={help}
        onChange={async (event) => {
          const input = event.currentTarget;
          setPending(true);
          try {
            if (!(await props.onChange(input.checked))) {
              input.checked = props.checked;
            }
          } finally {
            setPending(false);
          }
        }}
        class="size-5 accent-moss"
      />
      {props.text}
      <span ref={(element) => (tooltip = element)} id={help} role="tooltip" class={tooltipClass}>
        {props.help}
      </span>
    </label>
  );
}

export function PermissionRow(props: { title: string; children: JSX.Element }) {
  return (
    <div
      role="group"
      aria-label={props.title}
      class="relative flex flex-wrap items-start gap-x-5 gap-y-2"
    >
      <span class="flex w-full shrink-0 items-center text-[12px] sm:h-9 sm:w-36 font-semibold tracking-[0.06em] text-muted uppercase">
        {props.title}
      </span>
      <div class="flex min-h-9 min-w-0 flex-1 flex-wrap items-center gap-x-5 gap-y-2">
        {props.children}
      </div>
    </div>
  );
}
