import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import Activity from "../components/Activity";
import Graphs from "../components/Graphs";
import Icon, { type IconName } from "../components/Icon";
import MoblinScreen, {
  NotConnected,
  topLeftIcons,
  topRightIcons,
} from "../components/MoblinScreen";
import MomMessage, { messageErrorText } from "../components/MomMessage";
import { Notice, Spinner } from "../components/PageParts";
import Tiles, {
  type Leaf,
  type LeafActions,
  type Pane,
  type PanelKind,
  panelKinds,
  sanitize,
} from "../components/Tiles";
import { useDeviceFeed, usePreviewFeed, type DeviceFeed } from "../components/deviceFeed";
import {
  type Account,
  controlDevice,
  type Device,
  fetchMonitorLayout,
  saveMonitorLayout,
  sendTest,
  type StatusItem,
  type TrafficDirection,
} from "../data/account";
import { BackendError, isSignedOut } from "../data/backend";
import { effectName, effects, isFart } from "../data/effects";
import { cssColor, shownPreset, type Tally, tallyPresets } from "../data/tally";
import { formatBytes } from "../format";
import { createFlash } from "../flash";
import { fullscreen, fullscreenOffered, toggleFullscreen } from "../viewport";
import { t } from "../i18n";

const defaultLayout = (): Pane => ({
  split: "row",
  sizes: [0.6, 0.4],
  children: [
    {
      split: "column",
      sizes: [0.65, 0.35],
      children: [{ panel: "phone" }, { panel: "graphs" }],
    },
    {
      split: "column",
      sizes: [0.7, 0.3],
      children: [{ panel: "activity" }, { panel: "status" }],
    },
  ],
});

const panelNames = (): Record<PanelKind, string> => ({
  phone: t("Phone"),
  activity: t("Activity"),
  graphs: t("Graphs"),
  status: t("Status"),
  message: t("Message to the streamer"),
  toybox: t("Toybox"),
  web: t("Web page"),
  tally: t("Tally"),
});

const panelIcons: Record<PanelKind, IconName> = {
  phone: "screen",
  activity: "list",
  graphs: "chart",
  status: "info",
  message: "chat",
  toybox: "sparkles",
  web: "globe",
  tally: "broadcast",
};

const devicePanels: PanelKind[] = ["phone", "graphs", "status", "message"];

const layouts = new Map<string, Pane>();
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let unsaved: (() => void) | null = null;

const flush = () => {
  clearTimeout(saveTimer);
  unsaved?.();
  unsaved = null;
};

addEventListener("pagehide", flush);

const twitchChatUrl = (login: string) =>
  `https://www.twitch.tv/embed/${encodeURIComponent(login)}/chat?parent=${location.hostname}${
    matchMedia("(prefers-color-scheme: light)").matches ? "" : "&darkpopout"
  }`;

const menuItemClass =
  "flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[14px] text-ink transition-colors hover:bg-ghost disabled:opacity-50";

type CopyTarget = { id: string; label: string };

type Placement = { above: boolean; right: boolean; room: number };

function popupPlacement(
  anchor: Element,
  popup: HTMLElement | undefined,
  limit: number,
  right: boolean,
): Placement {
  const rect = anchor.getBoundingClientRect();
  const below = innerHeight - rect.bottom - 12;
  const above = rect.top - 12;
  const flip = (popup?.scrollHeight ?? 0) > below && above > below;
  const width = popup?.offsetWidth ?? 0;
  const fitsLeft = rect.left + width <= innerWidth - 12;
  const fitsRight = rect.right - width >= 12;
  return {
    above: flip,
    right: right ? fitsRight || !fitsLeft : !fitsLeft && fitsRight,
    room: Math.min(limit, flip ? above : below),
  };
}

const popupSide = (placement: Placement) =>
  `${placement.above ? "bottom-full mb-1" : "top-full mt-1"} ${placement.right ? "right-0" : "left-0"}`;

function PaneMenu(props: {
  leaf: Leaf;
  actions: LeafActions;
  onReset: () => void;
  copyTargets: CopyTarget[];
  onCopy: (page: string) => Promise<void>;
}) {
  const [open, setOpen] = createSignal(false);
  const [copied, setCopied] = createSignal<string[]>([]);
  createEffect(open, (isOpen) => {
    if (!isOpen) {
      setCopied([]);
    }
  });
  const [placement, setPlacement] = createSignal<Placement>({
    above: false,
    right: true,
    room: Infinity,
  });
  let menu: HTMLDivElement | undefined;
  let popup: HTMLDivElement | undefined;

  createEffect(open, (isOpen) => {
    if (!isOpen) {
      return;
    }
    setPlacement(popupPlacement(menu!, popup, Infinity, true));
    const onPointerDown = (event: PointerEvent) => {
      if (!menu?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  });

  const run = (action: () => void) => {
    setOpen(false);
    action();
  };

  return (
    <div ref={(element) => (menu = element)} class="relative">
      <button
        type="button"
        aria-label={t("Pane menu")}
        aria-haspopup="menu"
        aria-expanded={open() ? "true" : "false"}
        onClick={() => setOpen(!open())}
        class="grid size-7 place-items-center rounded-full text-ink-2 transition-colors hover:bg-ghost-hover hover:text-ink aria-expanded:bg-ghost-hover"
      >
        <Icon name="more" class="size-4" />
      </button>
      <Show when={open()}>
        <div
          ref={(element) => (popup = element)}
          role="menu"
          style={{ "max-height": `${placement().room}px` }}
          class={[
            "absolute z-30 flex w-max",
            popupSide(placement()),
            "min-w-48 flex-col overflow-y-auto rounded-xl border-[1.5px] border-line bg-card py-1.5 shadow-xl",
          ]}
        >
          <Show when={fullscreenOffered()}>
            <button
              type="button"
              role="menuitem"
              class={menuItemClass}
              onClick={() => run(toggleFullscreen)}
            >
              {fullscreen() ? t("Leave full screen") : t("Full screen")}
            </button>
            <div class="my-1 border-t border-line" />
          </Show>
          <button
            type="button"
            role="menuitem"
            class={menuItemClass}
            onClick={() => run(() => props.actions.split("row"))}
          >
            {t("Split right")}
          </button>
          <button
            type="button"
            role="menuitem"
            class={menuItemClass}
            onClick={() => run(() => props.actions.split("column"))}
          >
            {t("Split down")}
          </button>
          <Show when={props.leaf.panel === "web" && (props.leaf.url || props.leaf.twitchChat)}>
            <button
              type="button"
              role="menuitem"
              class={menuItemClass}
              onClick={() =>
                run(() => props.actions.change({ panel: "web", device: props.leaf.device }))
              }
            >
              {t("Change web page")}
            </button>
          </Show>
          <button
            type="button"
            role="menuitem"
            class={menuItemClass}
            disabled={!props.actions.remove}
            onClick={() => run(() => props.actions.remove?.())}
          >
            {t("Remove pane")}
          </button>
          <div class="my-1 border-t border-line" />
          <button
            type="button"
            role="menuitem"
            class={menuItemClass}
            onClick={() => run(props.onReset)}
          >
            {t("Reset layout")}
          </button>
          <Show when={props.copyTargets.length > 0}>
            <div class="my-1 border-t border-line" />
            <span class="px-3 py-1 text-[12px] font-semibold text-muted">
              {t("Copy layout to")}
            </span>
            <For each={props.copyTargets}>
              {(target) => (
                <button
                  type="button"
                  role="menuitem"
                  class={menuItemClass}
                  disabled={copied().includes(target.id)}
                  onClick={() =>
                    void props
                      .onCopy(target.id)
                      .then(() => setCopied([...copied(), target.id]))
                      .catch(() => {})
                  }
                >
                  <span class="min-w-0 flex-1 truncate">{target.label}</span>
                  <Show when={copied().includes(target.id)}>
                    <Icon name="check" class="size-4 shrink-0 text-leaf" />
                  </Show>
                </button>
              )}
            </For>
          </Show>
        </div>
      </Show>
    </div>
  );
}

type PickerOption = { value: string; label: string; icon?: IconName; dot?: string };

function PanePicker(props: {
  label: string;
  value: string;
  options: PickerOption[];
  shown: string;
  icon?: IconName;
  plain?: boolean;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = createSignal(false);
  const [placement, setPlacement] = createSignal<Placement>({
    above: false,
    right: false,
    room: 320,
  });
  let picker: HTMLDivElement | undefined;
  let button: HTMLButtonElement | undefined;
  let list: HTMLDivElement | undefined;

  const items = () => [...(list?.querySelectorAll<HTMLButtonElement>("[role=option]") ?? [])];
  const focusItem = (index: number) => {
    const all = items();
    all[(index + all.length) % all.length]?.focus();
  };
  const close = () => {
    setOpen(false);
    button?.focus();
  };

  createEffect(open, (isOpen) => {
    if (!isOpen) {
      return;
    }
    setPlacement(popupPlacement(button!, list, 320, false));
    const selected = items().findIndex((item) => item.getAttribute("aria-selected") === "true");
    focusItem(Math.max(selected, 0));
    const onPointerDown = (event: PointerEvent) => {
      if (!picker?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  });

  const onKeyDown = (event: KeyboardEvent) => {
    const index = items().indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "Escape") {
      close();
    } else if (event.key === "ArrowDown") {
      focusItem(index + 1);
    } else if (event.key === "ArrowUp") {
      focusItem(index - 1);
    } else if (event.key === "Home") {
      focusItem(0);
    } else if (event.key === "End") {
      focusItem(-1);
    } else if (event.key === "Tab") {
      setOpen(false);
      return;
    } else {
      return;
    }
    event.preventDefault();
  };

  return (
    <div ref={(element) => (picker = element)} class="relative min-w-0">
      <button
        ref={(element) => (button = element)}
        type="button"
        aria-label={props.label}
        aria-haspopup="listbox"
        aria-expanded={open() ? "true" : "false"}
        onClick={() => setOpen(!open())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
          }
        }}
        class={[
          "flex h-7 max-w-full min-w-0 items-center gap-1 rounded-md px-1.5 text-ink transition-colors outline-none hover:bg-ghost focus-visible:bg-ghost aria-expanded:bg-ghost",
          { "font-semibold": !props.plain },
        ]}
      >
        <Show when={props.icon}>
          {(icon) => <Icon name={icon()} class="size-4 shrink-0 text-muted" />}
        </Show>
        <span class="truncate">{props.shown}</span>
        <Icon
          name="chevron-down"
          class={`size-3 shrink-0 text-ink-2 transition-transform ${open() ? "rotate-180" : ""}`}
        />
      </button>
      <Show when={open()}>
        <div
          ref={(element) => (list = element)}
          role="listbox"
          aria-label={props.label}
          onKeyDown={onKeyDown}
          style={{ "max-height": `${placement().room}px` }}
          class={[
            "absolute z-30 flex w-max",
            popupSide(placement()),
            "max-w-72 min-w-44 flex-col overflow-y-auto rounded-xl border-[1.5px] border-line bg-card py-1.5 shadow-xl",
          ]}
        >
          <For each={props.options}>
            {(option) => (
              <button
                type="button"
                role="option"
                aria-selected={option.value === props.value ? "true" : "false"}
                onClick={() => {
                  close();
                  if (option.value !== props.value) {
                    props.onChange(option.value);
                  }
                }}
                class="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[14px] text-ink transition-colors outline-none hover:bg-ghost focus-visible:bg-ghost"
              >
                <Show when={option.icon}>
                  {(icon) => <Icon name={icon()} class="size-4 shrink-0 text-muted" />}
                </Show>
                <Show when={option.dot}>
                  {(dot) => <span class={["size-2 shrink-0 rounded-full", dot()]} />}
                </Show>
                <span class="min-w-0 flex-1 truncate">{option.label}</span>
                <Icon
                  name="check"
                  class={`size-4 shrink-0 text-leaf ${option.value === props.value ? "" : "invisible"}`}
                />
              </button>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}

const connectionDot = (device: Device) =>
  device.connected ? "bg-leaf" : device.reconnecting ? "bg-amber" : "bg-muted";

function PaneFrame(props: {
  leaf: Leaf;
  actions: LeafActions;
  preview: boolean;
  devices: Device[];
  device: Device | undefined;
  onReset: () => void;
  copyTargets: CopyTarget[];
  onCopy: (page: string) => Promise<void>;
  children: JSX.Element;
}) {
  const hasDevice = () => devicePanels.includes(props.leaf.panel) && props.devices.length > 1;
  return (
    <section class="flex size-full min-h-0 min-w-0 flex-col rounded-xl border border-line bg-card">
      <header
        {...props.actions.drag}
        class="@container flex h-9 shrink-0 items-center gap-1 border-b border-line pr-1 text-[13px]"
      >
        <span
          title={t("Drag to move this pane")}
          class="w-1 shrink-0 cursor-grab self-stretch active:cursor-grabbing"
        />
        <PanePicker
          label={t("Panel")}
          value={props.leaf.panel}
          shown={panelNames()[props.leaf.panel]}
          icon={panelIcons[props.leaf.panel]}
          options={panelKinds.map((kind) => ({
            value: kind,
            label: panelNames()[kind],
            icon: panelIcons[kind],
          }))}
          onChange={(panel) =>
            props.actions.change({ panel: panel as PanelKind, device: props.leaf.device })
          }
        />
        <Show when={hasDevice()}>
          <span class="text-muted">·</span>
          <PanePicker
            plain
            label={t("Device")}
            value={props.leaf.device ?? ""}
            shown={
              props.leaf.device
                ? (props.device?.name ?? "")
                : t("Automatic ({name})", { name: props.device?.name ?? "" })
            }
            options={[
              {
                value: "",
                label: t("Automatic ({name})", { name: props.device?.name ?? "" }),
              },
              ...props.devices.map((device) => ({
                value: device.id,
                label: device.name,
                dot: connectionDot(device),
              })),
            ]}
            onChange={(device) =>
              props.actions.change({ ...props.leaf, device: device || undefined })
            }
          />
        </Show>
        <span
          title={t("Drag to move this pane")}
          class="flex-1 cursor-grab self-stretch active:cursor-grabbing"
        />
        <Show when={props.leaf.panel === "phone" && props.preview}>
          <button
            type="button"
            aria-pressed={props.leaf.hidePreview === true ? "true" : "false"}
            aria-label={
              props.leaf.hidePreview ? t("Show stream preview") : t("Hide stream preview")
            }
            title={t("Hiding the stream preview saves bandwidth on the phone.")}
            onClick={() =>
              props.actions.change({
                ...props.leaf,
                hidePreview: props.leaf.hidePreview ? undefined : true,
              })
            }
            class="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2 text-[13px] font-semibold text-ink-2 transition-colors hover:bg-ghost-hover hover:text-ink"
          >
            <Icon name={props.leaf.hidePreview ? "eye" : "eye-off"} class="size-4" />
            <span class="hidden @lg:inline">
              {props.leaf.hidePreview ? t("Show stream preview") : t("Hide stream preview")}
            </span>
          </button>
        </Show>
        <Show when={props.leaf.panel === "phone"}>
          <button
            type="button"
            aria-pressed={props.leaf.window === true ? "true" : "false"}
            aria-label={props.leaf.window ? t("Show as a phone") : t("Show as a window")}
            title={props.leaf.window ? t("Show as a phone") : t("Show as a window")}
            onClick={() =>
              props.actions.change({ ...props.leaf, window: props.leaf.window ? undefined : true })
            }
            class="grid size-7 shrink-0 place-items-center rounded-full text-ink-2 transition-colors hover:bg-ghost-hover hover:text-ink"
          >
            <Icon name={props.leaf.window ? "smartphone" : "screen"} class="size-4" />
          </button>
        </Show>
        <Show when={props.actions.maximize}>
          {(maximize) => (
            <button
              type="button"
              aria-pressed={props.actions.maximized ? "true" : "false"}
              aria-label={props.actions.maximized ? t("Restore pane") : t("Maximize pane")}
              title={props.actions.maximized ? t("Restore pane") : t("Maximize pane")}
              onClick={() => maximize()()}
              class="grid size-7 shrink-0 place-items-center rounded-full text-ink-2 transition-colors hover:bg-ghost-hover hover:text-ink"
            >
              <Icon name={props.actions.maximized ? "minimize" : "maximize"} class="size-4" />
            </button>
          )}
        </Show>
        <PaneMenu
          leaf={props.leaf}
          actions={props.actions}
          onReset={props.onReset}
          copyTargets={props.copyTargets}
          onCopy={props.onCopy}
        />
      </header>
      <div class="relative min-h-0 flex-1 overflow-auto rounded-b-xl">{props.children}</div>
    </section>
  );
}

function Note(props: { children: JSX.Element }) {
  return <p class="px-3 py-3 text-[14px] text-muted">{props.children}</p>;
}

function PhonePanel(props: {
  session: string;
  page: string;
  device: Device;
  account: Account;
  hidden: boolean;
  window: boolean;
  feed: DeviceFeed;
}) {
  const previewDevice = createMemo(() =>
    props.account.preview && !props.hidden ? props.device.id : null,
  );
  const previewFeed = createMemo(() => {
    const device = previewDevice();
    return device === null ? null : usePreviewFeed(props.session, props.page, device);
  });
  const online = () => props.feed.connected() && props.feed.streaming();
  const control = () => props.account.remoteControl === "control";
  return (
    <div class="flex h-full min-h-0 flex-col gap-2 p-2">
      <Show when={!props.account.preview || !control() || (!props.account.goLive && control())}>
        <div class="flex flex-wrap gap-x-3 text-[12px] text-muted">
          <Show when={!props.account.preview}>
            <span>{t("The streamer has not let you see the stream preview.")}</span>
          </Show>
          <Show when={!control()}>
            <span>{t("The streamer has not let you control Moblin.")}</span>
          </Show>
          <Show when={control() && !props.account.goLive}>
            <span>{t("The streamer has not let you go live.")}</span>
          </Show>
        </div>
      </Show>
      <div class="relative flex min-h-0 flex-1 flex-col">
        <MoblinScreen
          fit
          window={props.window}
          page={props.page}
          state={props.feed.state()}
          status={props.feed.status()}
          settings={props.feed.settings()}
          preview={props.feed.connected() ? (previewFeed()?.() ?? null) : null}
          goLive={props.account.goLive}
          secrets={props.account.secrets}
          remoteControl={control()}
          connected={online()}
          pending={props.feed.pending()}
          onControl={(control) => props.feed.control(control)}
          onRequest={props.feed.request}
        />
        <Show when={props.feed.loaded() && !online()}>
          <NotConnected name={props.device.name} pane />
        </Show>
      </div>
    </div>
  );
}

function StatusRow(props: { icon: IconName; item: StatusItem }) {
  return (
    <li
      class={[
        "flex min-w-0 items-center gap-2",
        props.item.ok === false ? "text-danger" : "text-ink",
      ]}
      title={props.item.message}
    >
      <Icon name={props.icon} class="size-3.5 shrink-0 text-muted" />
      <span class="truncate">{props.item.message}</span>
    </li>
  );
}

const trafficAmount = (direction: TrafficDirection) =>
  t("{messages} messages, {size}", {
    messages: direction.messages.toLocaleString(),
    size: formatBytes(direction.bytes),
  });

const compactTraffic = (direction: TrafficDirection) =>
  `${formatBytes(direction.bytes)} (${direction.messages.toLocaleString()})`;

function StatusPanel(props: { device: Device; feed: DeviceFeed }) {
  const status = () => props.feed.status();
  const state = () => props.feed.state();
  const flags = () => {
    const general = status().general;
    const items: { icon: IconName; item: StatusItem }[] = [];
    if (state().streaming !== undefined) {
      items.push({
        icon: "broadcast",
        item: { message: state().streaming ? t("Live") : t("Not live"), ok: true },
      });
    }
    if (state().recording) {
      items.push({ icon: "record", item: { message: t("Recording") } });
    }
    if (state().muted) {
      items.push({ icon: "mic-off", item: { message: t("Muted"), ok: false } });
    }
    if (general.batteryLevel !== undefined) {
      items.push({
        icon: "bolt",
        item: {
          message: general.batteryCharging
            ? t("Battery {level} %, charging", { level: general.batteryLevel })
            : t("Battery {level} %", { level: general.batteryLevel }),
          ok: general.batteryCharging || general.batteryLevel > 15,
        },
      });
    }
    if (general.flame) {
      items.push({
        icon: "flame",
        item: {
          message:
            general.flame === "Red"
              ? t("Very hot")
              : general.flame === "Yellow"
                ? t("Hot")
                : t("Thermal state normal"),
          ok: general.flame !== "Red",
        },
      });
    }
    if (general.wiFiSsid) {
      items.push({ icon: "connection", item: { message: general.wiFiSsid } });
    }
    return items;
  };
  const left = () => topLeftIcons.filter(([key]) => status().topLeft[key] !== undefined);
  const right = () => topRightIcons.filter(([key]) => status().topRight[key] !== undefined);

  return (
    <Show
      when={props.feed.connected()}
      fallback={
        <Note>
          {props.device.reconnecting
            ? t("{name} is reconnecting.", { name: props.device.name })
            : t("{name} is not connected", { name: props.device.name })}
        </Note>
      }
    >
      <ul class="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-x-4 gap-y-1 p-3 text-[13px]">
        <For keyed={false} each={flags()}>
          {(entry) => <StatusRow icon={entry().icon} item={entry().item} />}
        </For>
        <For each={left()}>
          {([key, icon]) => <StatusRow icon={icon} item={status().topLeft[key]!} />}
        </For>
        <For each={right()}>
          {([key, icon]) => <StatusRow icon={icon} item={status().topRight[key]!} />}
        </For>
        <Show when={props.feed.traffic()}>
          {(traffic) => (
            <li
              class="flex min-w-0 items-center gap-2 text-ink"
              title={[
                t("Received from Moblin: {amount}", {
                  amount: trafficAmount(traffic().received),
                }),
                t("Sent to Moblin: {amount}", { amount: trafficAmount(traffic().sent) }),
              ].join("\n")}
            >
              <Icon name="server" class="size-3.5 shrink-0 text-muted" />
              <span class="truncate tabular-nums">
                ↑ {compactTraffic(traffic().received)} ↓ {compactTraffic(traffic().sent)}
              </span>
            </li>
          )}
        </Show>
      </ul>
    </Show>
  );
}

function WebPanel(props: { leaf: Leaf; account: Account; actions: LeafActions }) {
  const [address, setAddress] = createSignal("");
  const source = () =>
    props.leaf.twitchChat
      ? props.account.twitch
        ? twitchChatUrl(props.account.twitch.login)
        : null
      : (props.leaf.url ?? null);
  const valid = () => {
    try {
      return new URL(address().trim()).protocol === "https:";
    } catch {
      return false;
    }
  };
  return (
    <Show
      when={source()}
      fallback={
        <div class="flex flex-col gap-3 p-3 text-[14px]">
          <Show when={props.leaf.twitchChat}>
            <p class="text-muted">{t("The streamer has no Twitch account linked.")}</p>
          </Show>
          <form
            class="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (valid()) {
                props.actions.change({
                  panel: "web",
                  device: props.leaf.device,
                  url: address().trim(),
                });
              }
            }}
          >
            <input
              type="url"
              value={address()}
              onInput={(event) => setAddress(event.currentTarget.value)}
              placeholder="https://"
              aria-label={t("Web page address")}
              class="h-9 min-w-0 flex-1 rounded-xl border-[1.5px] border-line bg-well px-3 text-[15px] text-ink placeholder:text-muted focus:border-leaf focus:outline-none"
            />
            <button
              type="submit"
              disabled={!valid()}
              class="h-9 rounded-full bg-moss px-4 font-display text-[15px] font-semibold text-white hover:bg-moss-bright disabled:opacity-60"
            >
              {t("Show")}
            </button>
          </form>
          <Show when={props.account.twitch}>
            <button
              type="button"
              onClick={() =>
                props.actions.change({ panel: "web", device: props.leaf.device, twitchChat: true })
              }
              class="inline-flex h-9 items-center gap-2 self-start rounded-full border-[1.5px] border-ghost-line bg-ghost px-4 font-display text-[15px] font-semibold text-ink hover:bg-ghost-hover"
            >
              <Icon name="twitch" class="size-4" />
              {t("Twitch chat")}
            </button>
          </Show>
          <p class="text-[13px] text-muted">
            {t("Some sites do not allow being shown inside another page.")}
          </p>
        </div>
      }
    >
      {(src) => (
        <iframe
          src={src()}
          title={props.leaf.twitchChat ? t("Twitch chat") : t("Web page")}
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals allow-storage-access-by-user-activation"
          allow="storage-access"
          class="absolute inset-0 size-full border-0"
        />
      )}
    </Show>
  );
}

function WhoopeeCushion(props: { squished: boolean }) {
  return (
    <svg viewBox="0 0 120 102" aria-hidden="true" class="w-24 overflow-visible">
      <g class={props.squished ? "cushion-squish" : ""}>
        <path
          d="M50 62 L52 80 Q47 85 44 88 L76 88 Q73 85 68 80 L70 62 Z"
          fill="var(--color-cushion)"
          stroke="var(--color-cushion-dark)"
          stroke-width="2"
          stroke-linejoin="round"
        />
        <path
          d="M52 74 H68 M53 81 H67"
          stroke="var(--color-cushion-dark)"
          stroke-width="2"
          stroke-linecap="round"
        />
        <ellipse
          cx="60"
          cy="38"
          rx="50"
          ry="30"
          fill="var(--color-cushion)"
          stroke="var(--color-cushion-dark)"
          stroke-width="2"
        />
        <ellipse
          cx="60"
          cy="38"
          rx="43"
          ry="23"
          fill="none"
          stroke="var(--color-cushion-dark)"
          stroke-width="1.5"
          stroke-dasharray="3 4"
          opacity="0.6"
        />
        <ellipse
          cx="38"
          cy="25"
          rx="13"
          ry="5"
          fill="var(--color-cushion-shine)"
          transform="rotate(-18 38 25)"
        />
      </g>
      <Show when={props.squished}>
        <g
          class="cushion-puff"
          fill="none"
          stroke="var(--color-muted)"
          stroke-width="2.5"
          stroke-linecap="round"
        >
          <path d="M46 92 q-6 4 -10 10" />
          <path d="M60 94 q2 4 0 8" />
          <path d="M74 92 q6 4 10 10" />
        </g>
      </Show>
    </svg>
  );
}

function Buzzer(props: { squished: boolean }) {
  return (
    <svg viewBox="0 0 120 102" aria-hidden="true" class="w-24 overflow-visible">
      <Show when={props.squished}>
        <g
          class="cushion-puff"
          fill="none"
          stroke="var(--color-muted)"
          stroke-width="2.5"
          stroke-linecap="round"
        >
          <path d="M30 22 q-8 -6 -14 -4" />
          <path d="M60 12 v-10" />
          <path d="M90 22 q8 -6 14 -4" />
        </g>
      </Show>
      <g class={props.squished ? "cushion-squish" : ""}>
        <path
          d="M28 68 A32 34 0 0 1 92 68 Z"
          fill="var(--color-leaf)"
          stroke="var(--color-ink)"
          stroke-width="2"
          stroke-linejoin="round"
        />
        <ellipse
          cx="46"
          cy="46"
          rx="9"
          ry="4"
          fill="var(--color-cushion-shine)"
          transform="rotate(-30 46 46)"
        />
      </g>
      <rect
        x="14"
        y="68"
        width="92"
        height="20"
        rx="8"
        fill="var(--color-well)"
        stroke="var(--color-ink)"
        stroke-width="2"
      />
    </svg>
  );
}

function EffectButton(props: { effect: string; onSend: (effect: string) => Promise<boolean> }) {
  const [sending, setSending] = createSignal(false);
  const [sent, flashSent] = createFlash(3000);
  const [squished, squish] = createFlash(700);

  return (
    <button
      type="button"
      disabled={sending()}
      onClick={async () => {
        squish();
        setSending(true);
        try {
          if (await props.onSend(props.effect)) {
            flashSent();
          }
        } finally {
          setSending(false);
        }
      }}
      class="flex w-32 flex-col items-center gap-1 rounded-2xl p-2 outline-none hover:bg-ghost focus-visible:bg-ghost disabled:opacity-70"
    >
      <Show when={isFart(props.effect)} fallback={<Buzzer squished={squished()} />}>
        <WhoopeeCushion squished={squished()} />
      </Show>
      <span
        aria-live="polite"
        class="flex items-center gap-1 text-center font-display text-[15px] font-semibold text-ink"
      >
        <Show when={sent()}>
          <Icon name="check" class="size-4 shrink-0 text-leaf" />
        </Show>
        {sent() ? t("Sent") : effectName(props.effect)}
      </span>
    </button>
  );
}

function ToyboxPanel(props: { session: string; page: string; onSignOut: () => void }) {
  const [error, setError] = createSignal<string | null>(null);

  const send = async (effect: string) => {
    setError(null);
    try {
      await sendTest(props.session, "effect", { effect }, props.page);
      return true;
    } catch (error) {
      if (isSignedOut(error)) {
        props.onSignOut();
        return false;
      }
      setError(
        error instanceof BackendError && error.status < 500 && error.message
          ? error.message
          : t("Something went wrong. Try again."),
      );
      return false;
    }
  };

  return (
    <div class="flex flex-col gap-2 p-3">
      <div class="flex flex-wrap gap-2">
        <For each={effects}>{(effect) => <EffectButton effect={effect} onSend={send} />}</For>
      </div>
      <Show when={error()}>
        {(error) => (
          <Notice error onClose={() => setError(null)}>
            {error()}
          </Notice>
        )}
      </Show>
    </div>
  );
}

function TallyPanel(props: {
  session: string;
  page: string;
  account: Account;
  onSignOut: () => void;
}) {
  const [sending, setSending] = createSignal<string[]>([]);
  const [error, setError] = createSignal<string | null>(null);
  const control = () => props.account.remoteControl === "control";

  const toggle = async (device: Device, preset: Tally) => {
    if (sending().includes(device.id)) {
      return;
    }
    setSending((current) => [...current, device.id]);
    setError(null);
    try {
      await controlDevice(
        props.session,
        props.page,
        device.id,
        shownPreset(device.tally) === preset ? { hideTally: {} } : { showTally: preset },
      );
    } catch (error) {
      if (isSignedOut(error)) {
        props.onSignOut();
      } else {
        setError(messageErrorText(error));
      }
    } finally {
      setSending((current) => current.filter((id) => id !== device.id));
    }
  };

  return (
    <div class="flex flex-col gap-3 p-3">
      <Show when={!control()}>
        <span class="text-[12px] text-muted">
          {t("The streamer has not let you control Moblin.")}
        </span>
      </Show>
      <Show
        when={props.account.devices.length > 0}
        fallback={
          <span class="text-[13px] text-muted">{t("The streamer has no Moblin devices yet.")}</span>
        }
      >
        <For keyed={false} each={props.account.devices}>
          {(device) => (
            <div class="flex flex-wrap items-center gap-2">
              <span class="flex w-32 min-w-0 items-center gap-1.5 text-[14px] font-semibold text-ink">
                <span
                  class={[
                    "size-2 shrink-0 rounded-full",
                    device().connected ? "bg-leaf" : "bg-line",
                  ]}
                />
                <span class="truncate" title={device().name}>
                  {device().name}
                </span>
              </span>
              <For each={tallyPresets}>
                {(preset) => (
                  <button
                    type="button"
                    disabled={!control() || !device().connected}
                    aria-pressed={shownPreset(device().tally) === preset ? "true" : "false"}
                    onClick={() => void toggle(device(), preset)}
                    style={{
                      "background-color": cssColor(preset.background),
                      color: cssColor(preset.foreground),
                    }}
                    class={[
                      "min-w-24 rounded-xl px-3 py-1.5 font-display text-[14px] font-bold tracking-wide outline-none disabled:opacity-50",
                      shownPreset(device().tally) === preset
                        ? "ring-2 ring-ink ring-offset-2 ring-offset-page"
                        : "hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ink",
                    ]}
                  >
                    {preset.message}
                  </button>
                )}
              </For>
            </div>
          )}
        </For>
      </Show>
      <Show when={error()}>
        {(error) => (
          <Notice error onClose={() => setError(null)}>
            {error()}
          </Notice>
        )}
      </Show>
    </div>
  );
}

function DevicePanel(props: {
  session: string;
  page: string;
  device: Device;
  account: Account;
  leaf: Leaf;
  onSignOut: () => void;
}) {
  const feed = useDeviceFeed(props.session, props.page, props.device.id, props.onSignOut);
  return (
    <Show when={props.leaf.panel} keyed>
      {(panel) => {
        switch (panel) {
          case "phone":
            return (
              <PhonePanel
                session={props.session}
                page={props.page}
                device={props.device}
                account={props.account}
                hidden={props.leaf.hidePreview === true}
                window={props.leaf.window === true}
                feed={feed}
              />
            );
          case "graphs":
            return <Graphs compact history={feed.history()} />;
          case "status":
            return <StatusPanel device={props.device} feed={feed} />;
          default:
            return (
              <div class="p-3">
                <MomMessage
                  compact
                  session={props.session}
                  page={props.page}
                  device={props.device.id}
                  enabled={
                    props.account.remoteControl !== "none" && feed.connected() && feed.streaming()
                  }
                  onSignOut={props.onSignOut}
                />
              </div>
            );
        }
      }}
    </Show>
  );
}

export default function Monitor(props: {
  session: string;
  page: string;
  account: Account;
  copyTargets: CopyTarget[];
  recentChanges: number;
  onSignOut: () => void;
}) {
  const failed = (error: unknown) => {
    if (isSignedOut(error)) {
      props.onSignOut();
    }
  };

  const [layout, setLayout] = createSignal<Pane | null>(layouts.get(props.page) ?? null);
  const page = props.page;
  fetchMonitorLayout(props.session, page)
    .then((saved) => sanitize(saved.layout) ?? defaultLayout())
    .catch((error) => {
      failed(error);
      return layouts.get(page) ?? defaultLayout();
    })
    .then((loaded) => {
      if (!unsaved) {
        layouts.set(page, loaded);
        setLayout(loaded);
      }
    });

  const change = (next: Pane) => {
    layouts.set(page, next);
    setLayout(next);
    const session = props.session;
    unsaved = () => void saveMonitorLayout(session, page, next).catch(failed);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 1000);
  };
  onCleanup(flush);

  const copy = (target: string) => {
    const shown = layout();
    if (!shown) {
      return Promise.resolve();
    }
    return saveMonitorLayout(props.session, target, shown).then(
      () => void layouts.set(target, shown),
      (error) => {
        failed(error);
        throw error;
      },
    );
  };
  const copyTargets = () => props.copyTargets.filter((target) => target.id !== props.page);

  const deviceOf = (leaf: Leaf) => {
    const devices = props.account.devices;
    return (
      (leaf.device ? devices.find((device) => device.id === leaf.device) : undefined) ??
      devices.find((device) => device.connected) ??
      devices[0]
    );
  };

  const body = (leaf: () => Leaf, actions: LeafActions) => {
    const device = () => deviceOf(leaf());
    return (
      <Show when={leaf().panel} keyed>
        {(panel) =>
          panel === "activity" ? (
            <Activity
              session={props.session}
              page={props.page}
              kinds={leaf().kinds}
              recentChanges={props.recentChanges}
              onKinds={(kinds) => actions.change({ ...leaf(), kinds })}
              onSignOut={props.onSignOut}
            />
          ) : panel === "toybox" ? (
            <ToyboxPanel session={props.session} page={props.page} onSignOut={props.onSignOut} />
          ) : panel === "web" ? (
            <WebPanel leaf={leaf()} account={props.account} actions={actions} />
          ) : props.account.remoteControl === "none" ? (
            <Note>{t("The streamer has not let you use the remote control.")}</Note>
          ) : panel === "tally" ? (
            <TallyPanel
              session={props.session}
              page={props.page}
              account={props.account}
              onSignOut={props.onSignOut}
            />
          ) : (
            <Show
              when={device()?.id}
              keyed
              fallback={<Note>{t("The streamer has no Moblin devices yet.")}</Note>}
            >
              {(id) => (
                <DevicePanel
                  session={props.session}
                  page={props.page}
                  device={props.account.devices.find((device) => device.id === id)!}
                  account={props.account}
                  leaf={leaf()}
                  onSignOut={props.onSignOut}
                />
              )}
            </Show>
          )
        }
      </Show>
    );
  };

  return (
    <Show when={layout()} fallback={<Spinner />}>
      {(shown) => (
        <Tiles
          layout={shown()}
          onChange={change}
          leaf={(leaf, actions) => (
            <PaneFrame
              leaf={leaf()}
              actions={actions}
              preview={props.account.preview}
              devices={props.account.devices}
              device={deviceOf(leaf())}
              onReset={() => change(defaultLayout())}
              copyTargets={copyTargets()}
              onCopy={copy}
            >
              {body(leaf, actions)}
            </PaneFrame>
          )}
        />
      )}
    </Show>
  );
}
