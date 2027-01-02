import { createMemo, createSignal, For, Show, onSettled } from "solid-js";
import type { JSX } from "@solidjs/web";
import Icon, { type IconName } from "../components/Icon";
import { Avatar } from "../components/HeaderPickers";
import {
  buttonClass,
  cardClass,
  ghostButtonClass,
  inputClass,
  Notice,
  Spinner,
} from "../components/PageParts";
import SectionMenu, {
  createSectionChoice,
  type Section as MenuItem,
} from "../components/SectionMenu";
import {
  allowSignIn,
  dismissSignIn,
  fetchAdminOverview,
  removeSignIn,
  restrictSignIn,
  searchAccounts,
  listAccounts,
  setAccountBanned,
  setAccountFlag,
  type AccountCounts,
  type AccountFlag,
  type AccountOrder,
  type AccountSummary,
  type AdminStats,
  type SignInAccess,
  type SignInPerson,
} from "../data/account";
import { failureRows, kindRows, toolRows, type ToolRow } from "../data/toolCalls";
import { BackendError, isForbidden, isSignedOut } from "../data/backend";
import { platformNames, providerName, providers, type SignInPlatform } from "../data/remoteControl";
import { formatAgo, formatBytes } from "../format";
import { now as clock } from "../components/Latest";
import { ask } from "../components/Modal";
import { createMenu, menuItemClass, menuListClass } from "../components/menu";
import { VerifiedBadge } from "../components/VerifiedBadge";
import { keepInWindow } from "../tooltip";

type Counts = { today: number; week: number; total: number };

const periods: [keyof Counts, string][] = [
  ["today", "Today"],
  ["week", "7 days"],
  ["total", "All time"],
];

const zero: Counts = { today: 0, week: 0, total: 0 };

const add = (a: Counts, b: Counts): Counts => ({
  today: a.today + b.today,
  week: a.week + b.week,
  total: a.total + b.total,
});

const reasonLabels: Record<string, string> = {
  "too-late": "Viewer approved after 30 minutes",
  refunded: "Paid after 30 minutes, refunded",
  "feature-off": "Turned off on the page",
  offline: "Streamer offline",
  "no-wheel": "No wheel in Moblin",
  "too-many-tests": "Over 10 tests a minute on the page",
  "invalid-message": "Message over 200 characters",
  "amount-too-low": "Below the smallest suggested tip",
  "no-such-effect": "Unknown effect",
  "invalid-option": "Unknown spin option",
  "payments-unavailable": "Payment provider not connected",
  provider: "Payment provider failed",
  expired: "Order unknown or expired",
  "not-approved": "Viewer had not approved the payment",
  declined: "Provider declined the payment",
  "already-used": "Payment already used",
  pending: "Provider still reviewing the payment",
  unknown: "Provider did not answer, settled later",
  "not-saved": "Database write failed",
  "moblin-timeout": "Moblin did not answer",
  "moblin-error": "Moblin answered with an error",
  crashed: "Backend error",
  account: "Not signed in",
  "not-signed-in": "Viewer not signed in with Twitch",
  "not-subscribed": "Viewer not subscribed on Twitch",
  "no-spins-left": "Viewer used this month's spins",
  "no-effects-left": "Viewer used this month's effects",
  "no-videos-left": "Viewer used this month's videos",
  "no-media": "No browser widget for videos in Moblin",
  "invalid-video": "Not a YouTube or Twitch clip link, or a start past 24 hours",
  "video-unavailable": "Video or clip missing or not playable",
  youtube: "YouTube did not answer",
  "clip-lookup": "Twitch did not answer",
  "clips-unavailable": "Twitch clip without Twitch sign in configured",
  "clip-too-long": "Clip longer than the page's longest video",
  "tier-excluded": "Viewer's tier gets nothing on the page",
  "not-assistant": "Not the streamer or an assistant they turned on",
  "invalid-arguments": "The AI gave arguments that are not valid",
  "no-permission": "The app was not given the permission",
  "no-ai-apps": "The streamer has not let the assistant use AI apps",
  "no-go-live": "The app was not allowed to go live",
  "old-moblin": "Moblin too old to leave out the keys in its widgets",
  "too-many-calls": "Over 60 calls in a minute",
  "not-found": "Nothing with that id",
  refused: "Moblin refused the change",
  "refused-message": "Moblin refused and said why",
  "nothing-done": "Moblin had nothing to replay or skip",
};

const problemReasons = [
  "provider",
  "unknown",
  "not-saved",
  "payments-unavailable",
  "moblin-timeout",
  "moblin-error",
  "crashed",
  "youtube",
  "clip-lookup",
];

type Problem = { label: string; hint: string; matches: (name: string, reason: string) => boolean };

const providerRows = providers.map((slug) => ({ slug, label: providerName(slug) }));

type ProviderRow = (typeof providerRows)[number];

const servicesText = (offered: ProviderRow[]) =>
  [offered.map(({ label }) => label).join(", "), "Moblin"].filter(Boolean).join(" or ");

const problemsOf = (offered: ProviderRow[]): Problem[] => [
  ...offered.map((provider) => ({
    label: `${provider.label} failed`,
    hint: `${provider.label} could not start or complete a payment, or did not answer.`,
    matches: (name: string, reason: string) =>
      name.startsWith(provider.slug) && (reason === "provider" || reason === "unknown"),
  })),
  ...(offered.length > 0
    ? [
        {
          label: "Payment provider not connected",
          hint: "A viewer tried to pay on a page whose streamer has no working payment account.",
          matches: (_: string, reason: string) => reason === "payments-unavailable",
        },
      ]
    : []),
  {
    label: "Moblin did not answer",
    hint: "Moblin was connected but did not reply in time. It may need an update.",
    matches: (_, reason) => reason === "moblin-timeout",
  },
  {
    label: "Moblin answered with an error",
    hint: "Moblin refused a delivery. Deliveries are retried every 10 seconds, so one stuck request counts many times.",
    matches: (_, reason) => reason === "moblin-error",
  },
  {
    label: "YouTube or Twitch did not answer",
    hint: "A requested video or clip could not be looked up, so the viewer was asked to try again.",
    matches: (_, reason) => reason === "youtube" || reason === "clip-lookup",
  },
  {
    label: "Backend error",
    hint: "Something crashed while handling a request.",
    matches: (_, reason) => reason === "crashed",
  },
  {
    label: "Given up after 7 days",
    hint: "Paid and subscriber requests that never reached a device in 7 days and were dropped.",
    matches: (name) => name.endsWith("Expiries"),
  },
];

type Kind = {
  kind: string;
  label: string;
  icon: IconName;
  orders: string[];
  payments: string[];
  subscribers?: { event: string; reasons: string[] };
  tests: string[];
};

const captureReasons = [
  "too-late",
  "refunded",
  "payments-unavailable",
  "not-saved",
  "not-approved",
  "declined",
  "pending",
  "unknown",
  "crashed",
];

const kinds: Kind[] = [
  {
    kind: "tip",
    label: "Messages",
    icon: "chat",
    orders: [
      "feature-off",
      "payments-unavailable",
      "amount-too-low",
      "invalid-message",
      "provider",
      "not-saved",
    ],
    payments: ["expired", ...captureReasons],
    tests: ["account", "too-many-tests", "invalid-message", "crashed"],
  },
  {
    kind: "spin",
    label: "Wheel spins",
    icon: "wheel",
    orders: [
      "feature-off",
      "no-wheel",
      "offline",
      "payments-unavailable",
      "invalid-option",
      "invalid-message",
      "provider",
      "not-saved",
    ],
    payments: ["expired", "no-wheel", ...captureReasons],
    subscribers: {
      event: "subSpins",
      reasons: [
        "feature-off",
        "not-signed-in",
        "not-subscribed",
        "tier-excluded",
        "no-spins-left",
        "no-wheel",
        "offline",
        "invalid-message",
        "crashed",
        "not-saved",
      ],
    },
    tests: ["account", "too-many-tests", "offline", "no-wheel", "invalid-message", "crashed"],
  },
  {
    kind: "effect",
    label: "Effects",
    icon: "sparkles",
    orders: [
      "feature-off",
      "payments-unavailable",
      "invalid-option",
      "no-such-effect",
      "invalid-message",
      "provider",
      "not-saved",
    ],
    payments: ["expired", ...captureReasons],
    subscribers: {
      event: "subEffects",
      reasons: [
        "feature-off",
        "not-signed-in",
        "not-subscribed",
        "tier-excluded",
        "no-effects-left",
        "no-such-effect",
        "invalid-message",
        "crashed",
        "not-saved",
      ],
    },
    tests: ["account", "too-many-tests", "no-such-effect", "invalid-message", "crashed"],
  },
  {
    kind: "media",
    label: "Media share",
    icon: "play-rectangle",
    orders: [
      "feature-off",
      "no-media",
      "offline",
      "payments-unavailable",
      "invalid-option",
      "invalid-video",
      "video-unavailable",
      "youtube",
      "clip-lookup",
      "clips-unavailable",
      "clip-too-long",
      "invalid-message",
      "provider",
      "not-saved",
    ],
    payments: ["expired", "no-media", ...captureReasons],
    subscribers: {
      event: "subMedia",
      reasons: [
        "feature-off",
        "not-signed-in",
        "not-subscribed",
        "tier-excluded",
        "no-videos-left",
        "no-media",
        "offline",
        "invalid-option",
        "invalid-video",
        "video-unavailable",
        "youtube",
        "clip-lookup",
        "clips-unavailable",
        "clip-too-long",
        "invalid-message",
        "crashed",
        "not-saved",
      ],
    },
    tests: [
      "account",
      "too-many-tests",
      "offline",
      "no-media",
      "invalid-video",
      "video-unavailable",
      "clip-lookup",
      "clips-unavailable",
      "invalid-message",
      "crashed",
    ],
  },
];

type Failure = { reason: string; label: string; counts: Counts; problem: boolean };

type Step = {
  label: string;
  hint?: string;
  counts: Counts;
  failures: Failure[];
  problem?: boolean;
};

const format = (value: number) => value.toLocaleString("en");

const formatTime = (seconds: number) => new Date(seconds * 1000).toLocaleString("en");

const orElse = (value: number | null, show: (value: number) => string, missing = "–") =>
  value === null ? missing : show(value);

const formatDuration = (seconds: number) => {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  if (days > 0) {
    return `${days}d ${hours}h`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m`;
};

const plural = (count: number, one: string, many: string) =>
  `${format(count)} ${count === 1 ? one : many}`;

class Counters {
  private byName = new Map<string, Counts>();

  constructor(counters: AdminStats["counters"]) {
    for (const counter of counters) {
      this.byName.set(counter.name, counter);
    }
  }

  get(name: string): Counts {
    return this.byName.get(name) ?? zero;
  }

  sum(matches: (name: string, reason: string) => boolean): Counts {
    let sum = zero;
    for (const [name, counts] of this.byName) {
      const [event, reason] = name.split("Failed:");
      if (!event.includes("Test") && matches(event, reason ?? "")) {
        sum = add(sum, counts);
      }
    }
    return sum;
  }

  failures(event: string, expected: string[], labels: Record<string, string> = {}): Failure[] {
    const prefix = `${event}Failed:`;
    const unexpected = [...this.byName.keys()]
      .filter((name) => name.startsWith(prefix))
      .map((name) => name.slice(prefix.length))
      .filter((reason) => !expected.includes(reason));
    return [...expected, ...unexpected].map((reason) => ({
      reason,
      label: labels[reason] ?? reasonLabels[reason] ?? reason,
      counts: this.get(`${prefix}${reason}`),
      problem: problemReasons.includes(reason),
    }));
  }

  step(
    name: string,
    label: string,
    hint: string,
    expected: string[],
    labels?: Record<string, string>,
  ): Step {
    return {
      label,
      hint,
      counts: this.get(name),
      failures: this.failures(name, expected, labels),
    };
  }
}

function Cells(props: { counts: Counts; class: string; attention?: boolean }) {
  return (
    <For each={periods}>
      {([period], index) => {
        const value = () => props.counts[period];
        return (
          <td
            class={[
              "px-2 text-right align-top font-mono tabular-nums sm:px-4",
              props.class,
              value() === 0
                ? "text-muted/40"
                : props.attention && index() === 0
                  ? "font-bold text-amber"
                  : "",
            ]}
          >
            {format(value())}
          </td>
        );
      }}
    </For>
  );
}

function Info(props: { icon?: IconName; label?: string; children: JSX.Element }) {
  const [open, setOpen] = createSignal(false);
  let tooltip: HTMLSpanElement | undefined;
  const place = () => keepInWindow(tooltip);
  return (
    <span class="relative">
      <button
        type="button"
        aria-label={props.label ?? "What is this?"}
        aria-expanded={open() ? "true" : "false"}
        class="peer ml-1.5 inline-flex size-6 items-center justify-center rounded-full align-middle text-muted transition-colors hover:bg-ghost hover:text-ink aria-expanded:bg-ghost aria-expanded:text-ink"
        onClick={() => {
          setOpen(!open());
          place();
        }}
        onPointerEnter={place}
        onFocus={place}
        onBlur={() => setOpen(false)}
      >
        <Icon name={props.icon ?? "info"} class="size-4" />
      </button>
      <span
        ref={(element) => (tooltip = element)}
        role="tooltip"
        class={[
          "absolute top-full left-0 z-10 mt-1.5 w-max max-w-[min(24rem,calc(100vw-4rem))] rounded-2xl border border-line bg-card px-4 py-3 text-left font-body text-[14px] leading-snug font-normal tracking-normal text-ink-2 normal-case shadow-xl text-pretty",
          open() ? "block" : "hidden peer-hover:block peer-focus-visible:block",
        ]}
      >
        {props.children}
      </span>
    </span>
  );
}

function StepTable(props: { steps: Step[] }) {
  return (
    <div class={[cardClass, "gap-0! p-0! sm:p-0!"]}>
      <table class="w-full">
        <thead>
          <tr class="text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">
            <th class="px-4 pt-3 pb-2 sm:px-5" />
            <For each={periods}>
              {([, label]) => (
                <th class="w-14 px-2 pt-3 pb-2 text-right whitespace-nowrap sm:w-24 sm:px-4">
                  {label}
                </th>
              )}
            </For>
          </tr>
        </thead>
        <For keyed={false} each={props.steps}>
          {(step) => {
            const seen = () =>
              step()
                .failures.filter((failure) => failure.counts.total > 0)
                .sort(
                  (a, b) =>
                    Number(b.problem) - Number(a.problem) || b.counts.total - a.counts.total,
                );
            const never = () => step().failures.filter((failure) => failure.counts.total === 0);
            const failed = () => seen().reduce((sum, failure) => add(sum, failure.counts), zero);
            return (
              <tbody class="border-t border-line [&>tr:last-child>td]:pb-3">
                <tr>
                  <td
                    class={[
                      "px-4 pt-3 pb-2 align-top text-[16px] font-semibold sm:px-5",
                      step().problem && step().counts.total > 0 ? "text-amber-ink" : "text-ink",
                    ]}
                  >
                    {step().label}
                    <Show when={step().hint}>{(hint) => <Info>{hint()}</Info>}</Show>
                    <Show when={never().length > 0}>
                      <Info icon="failed" label="Never failed with">
                        <span class="font-semibold">Never failed with</span>
                        <ul class="mt-1 list-disc pl-4">
                          <For keyed={false} each={never()}>
                            {(failure) => <li>{failure().label}</li>}
                          </For>
                        </ul>
                      </Info>
                    </Show>
                  </td>
                  <Cells
                    counts={step().counts}
                    class="pt-3 pb-2 text-[17px] font-semibold"
                    attention={step().problem}
                  />
                </tr>
                <Show when={seen().length > 0}>
                  <tr>
                    <td class="px-4 pt-1 pb-0.5 text-[12px] font-semibold tracking-[0.06em] text-muted uppercase sm:px-5">
                      Failed
                    </td>
                    <Cells counts={failed()} class="pt-1 pb-0.5 text-[13px] text-muted" />
                  </tr>
                  <For keyed={false} each={seen()}>
                    {(failure) => (
                      <tr>
                        <td class="px-4 py-0.5 text-[14px] sm:px-5">
                          <span
                            class={[
                              "flex items-baseline gap-2",
                              failure().problem ? "text-amber-ink" : "text-ink-2",
                            ]}
                          >
                            <span
                              class={[
                                "size-1.5 shrink-0 translate-y-[-2px] rounded-full",
                                failure().problem ? "bg-amber" : "bg-muted/40",
                              ]}
                            />
                            {failure().label}
                          </span>
                        </td>
                        <Cells
                          counts={failure().counts}
                          class="py-0.5 text-[14px]"
                          attention={failure().problem}
                        />
                      </tr>
                    )}
                  </For>
                </Show>
              </tbody>
            );
          }}
        </For>
      </table>
    </div>
  );
}

const statusLabels: Record<number, string> = {
  101: "WebSocket connected",
  200: "OK",
  202: "Accepted",
  204: "OK, nothing to return",
  303: "Redirected",
  400: "Bad request",
  401: "Not signed in",
  402: "Payment not completed",
  403: "Forbidden",
  404: "Not found",
  405: "Method not allowed",
  409: "Conflict",
  410: "Expired",
  413: "Too large",
  415: "Unsupported type",
  422: "Unreadable request",
  429: "Too many requests",
  500: "Backend error",
  502: "Provider failed",
  503: "Unavailable",
  504: "Moblin timed out",
};

function CountTable(props: {
  columns: { label: string; hint?: string; width?: string }[];
  empty: boolean;
  emptyText: string;
  footer?: JSX.Element;
  children: JSX.Element;
}) {
  return (
    <div class={[cardClass, "gap-0! p-0! sm:p-0!"]}>
      <table class="w-full">
        <thead>
          <tr class="text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">
            <For each={props.columns}>
              {(column) => (
                <th
                  class={
                    column.width
                      ? [column.width, "px-2 pt-3 pb-2 text-right sm:px-4"]
                      : "px-4 pt-3 pb-2 text-left sm:px-5"
                  }
                >
                  {column.label}
                  <Show when={column.hint}>{(hint) => <Info>{hint()}</Info>}</Show>
                </th>
              )}
            </For>
          </tr>
        </thead>
        <tbody class="border-t border-line [&>tr:first-child>td]:pt-3 [&>tr:last-child>td]:pb-3">
          <Show
            when={!props.empty}
            fallback={
              <tr>
                <td class="px-4 py-3 text-[14px] text-muted sm:px-5" colspan={props.columns.length}>
                  {props.emptyText}
                </td>
              </tr>
            }
          >
            {props.children}
          </Show>
        </tbody>
      </table>
      {props.footer}
    </div>
  );
}

function TopTable<T>(props: {
  columns: { label: string; hint?: string; width?: string }[];
  emptyText: string;
  items: T[];
  children: (item: () => T) => JSX.Element;
}) {
  const [all, setAll] = createSignal(false);
  return (
    <CountTable
      columns={props.columns}
      empty={props.items.length === 0}
      emptyText={props.emptyText}
      footer={
        <Show when={props.items.length > 10}>
          <button
            type="button"
            class="w-full border-t border-line px-4 py-2.5 text-left text-[14px] font-semibold text-leaf hover:underline sm:px-5"
            aria-expanded={all() ? "true" : "false"}
            onClick={() => setAll(!all())}
          >
            {all() ? "Show top 10" : `Show all ${format(props.items.length)}`}
          </button>
        </Show>
      }
    >
      <For keyed={false} each={all() ? props.items : props.items.slice(0, 10)}>
        {props.children}
      </For>
    </CountTable>
  );
}

function StatusTable(props: { statuses: (readonly [number, number])[]; total: number }) {
  return (
    <CountTable
      columns={[
        { label: "Status" },
        { label: "Requests", width: "w-24" },
        { label: "Share", width: "w-16" },
      ]}
      empty={props.statuses.length === 0}
      emptyText="No requests yet."
    >
      <For keyed={false} each={props.statuses}>
        {(entry) => {
          const status = () => entry()[0];
          const count = () => entry()[1];
          return (
            <tr class={status() >= 500 ? "text-amber-ink" : ""}>
              <td class="px-4 py-0.5 text-[14px] sm:px-5">
                <span class="font-mono">{status()}</span>
                <span class="ml-2 text-ink-2">{statusLabels[status()] ?? ""}</span>
              </td>
              <td class="px-2 py-0.5 text-right font-mono text-[14px] tabular-nums sm:px-4">
                {format(count())}
              </td>
              <td class="px-2 py-0.5 text-right font-mono text-[14px] text-muted tabular-nums sm:px-4">
                {((count() / props.total) * 100).toFixed(1)}%
              </td>
            </tr>
          );
        }}
      </For>
    </CountTable>
  );
}

function DatabaseTablesTable(props: { tables: { name: string; rows: number }[] }) {
  return (
    <TopTable
      columns={[
        {
          label: "Database table",
          hint: "Every table of the SQLite database, most rows first, counted when this page was loaded.",
        },
        { label: "Rows", width: "w-32" },
      ]}
      items={props.tables}
      emptyText="No tables."
    >
      {(table) => (
        <tr>
          <td class="px-4 py-0.5 font-mono text-[13px] break-all sm:px-5">{table().name}</td>
          <td
            class={[
              "px-2 py-0.5 text-right font-mono text-[14px] tabular-nums sm:px-4",
              { "text-muted/40": table().rows === 0 },
            ]}
          >
            {format(table().rows)}
          </td>
        </tr>
      )}
    </TopTable>
  );
}

const statusesFrom = (statuses: Record<string, number>, from: number) =>
  Object.entries(statuses).reduce(
    (sum, [status, count]) =>
      Number(status) >= from && Number(status) < from + 100 ? sum + count : sum,
    0,
  );

function EndpointTable(props: { endpoints: AdminStats["server"]["requests"]["endpoints"] }) {
  return (
    <TopTable
      columns={[
        {
          label: "Endpoint",
          hint: "The method and route each request matched, so every page id counts under the same row. Requests that match no route are the * rows.",
        },
        { label: "Requests", width: "w-20 sm:w-24" },
        { label: "4xx", width: "w-14 sm:w-20" },
        { label: "5xx", width: "w-14 sm:w-20" },
      ]}
      items={props.endpoints}
      emptyText="No requests yet."
    >
      {(endpoint) => {
        const clientErrors = () => statusesFrom(endpoint().statuses, 400);
        const serverErrors = () => statusesFrom(endpoint().statuses, 500);
        return (
          <tr>
            <td class="px-4 py-0.5 font-mono text-[13px] break-all sm:px-5">
              <span class="text-ink-2">{endpoint().method}</span> {endpoint().path}
            </td>
            <td class="px-2 py-0.5 text-right font-mono text-[14px] tabular-nums sm:px-4">
              {format(endpoint().total)}
            </td>
            <td
              class={[
                "px-2 py-0.5 text-right font-mono text-[14px] tabular-nums sm:px-4",
                { "text-muted/40": clientErrors() === 0 },
              ]}
            >
              {format(clientErrors())}
            </td>
            <td
              class={[
                "px-2 py-0.5 text-right font-mono text-[14px] tabular-nums sm:px-4",
                serverErrors() === 0 ? "text-muted/40" : "font-bold text-amber",
              ]}
            >
              {format(serverErrors())}
            </td>
          </tr>
        );
      }}
    </TopTable>
  );
}

function DatabaseTable(props: { database: AdminStats["database"] }) {
  return (
    <CountTable
      columns={[
        {
          label: "Database file",
          hint: "The SQLite database and its write-ahead log and shared memory files, as they are on disk right now.",
        },
        { label: "Size", width: "w-24" },
        { label: "Bytes", width: "w-32" },
      ]}
      empty={props.database.files.length === 0}
      emptyText="In memory, no files on disk."
    >
      <For keyed={false} each={props.database.files}>
        {(file) => (
          <tr>
            <td class="px-4 py-0.5 font-mono text-[13px] break-all sm:px-5">{file().name}</td>
            <td class="px-2 py-0.5 text-right font-mono text-[14px] tabular-nums sm:px-4">
              {formatBytes(file().bytes)}
            </td>
            <td class="px-2 py-0.5 text-right font-mono text-[14px] text-muted tabular-nums sm:px-4">
              {format(file().bytes)}
            </td>
          </tr>
        )}
      </For>
      <tr class="font-semibold">
        <td class="px-4 pt-1.5 text-[14px] sm:px-5">Total</td>
        <td class="px-2 pt-1.5 text-right font-mono text-[14px] tabular-nums sm:px-4">
          {formatBytes(props.database.bytes)}
        </td>
        <td class="px-2 pt-1.5 text-right font-mono text-[14px] text-muted tabular-nums sm:px-4">
          {format(props.database.bytes)}
        </td>
      </tr>
    </CountTable>
  );
}

function MessageTable(props: {
  title: string;
  hint: string;
  kinds: AdminStats["moblin"]["messages"]["sent"];
}) {
  return (
    <TopTable
      columns={[
        { label: props.title, hint: props.hint },
        { label: "Messages", width: "w-24" },
        { label: "Bytes", width: "w-24" },
      ]}
      items={props.kinds}
      emptyText="No messages yet."
    >
      {(kind) => (
        <tr
          class={
            kind().kind === "invalid" || kind().kind === "response:error" ? "text-amber-ink" : ""
          }
        >
          <td class="px-4 py-0.5 font-mono text-[13px] break-all sm:px-5">{kind().kind}</td>
          <td class="px-2 py-0.5 text-right font-mono text-[14px] tabular-nums sm:px-4">
            {format(kind().messages)}
          </td>
          <td class="px-2 py-0.5 text-right font-mono text-[14px] text-muted tabular-nums sm:px-4">
            {formatBytes(kind().bytes)}
          </td>
        </tr>
      )}
    </TopTable>
  );
}

function ConnectedTable(props: { connected: AdminStats["moblin"]["connected"]; now: number }) {
  return (
    <CountTable
      columns={[
        {
          label: "Connected now",
          hint: "The 10 devices that connected last of the ones connected right now.",
        },
        { label: "Since", width: "w-32 sm:w-44" },
      ]}
      empty={props.connected.length === 0}
      emptyText="No Moblin is connected."
    >
      <For keyed={false} each={props.connected}>
        {(moblin) => {
          const name = () => moblin().account.name || moblin().account.id;
          return (
            <tr>
              <td class="px-4 py-1.5 sm:px-5">
                <div class="flex items-center gap-3">
                  <span class="shrink-0">
                    <Avatar picked={{ name: name(), avatar: moblin().account.avatar }} />
                  </span>
                  <div class="flex min-w-0 flex-col">
                    <div class="flex flex-wrap items-center gap-x-1.5">
                      <span class="font-semibold wrap-anywhere">{name()}</span>
                      <AccountBadges account={moblin().account} />
                    </div>
                    <span class="text-[13px] wrap-anywhere text-muted">{moblin().device}</span>
                  </div>
                </div>
              </td>
              <td class="px-2 py-1.5 text-right tabular-nums sm:px-4">
                <div class="text-[14px] text-ink-2">
                  {formatDuration(Math.max(0, props.now - moblin().since))}
                </div>
                <div class="text-[13px] text-muted">
                  {new Date(moblin().since * 1000).toLocaleString("en", {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </div>
              </td>
            </tr>
          );
        }}
      </For>
    </CountTable>
  );
}

const share = (part: number) => `${(part * 100).toFixed(1)}%`;

const countCellClass = "px-2 py-0.5 text-right font-mono text-[14px] tabular-nums sm:px-4";

function ToolTable(props: { label: string; hint: string; tools: ToolRow[]; emptyText: string }) {
  const [opened, setOpened] = createSignal<string[]>([]);
  const toggle = (name: string) =>
    setOpened((names) =>
      names.includes(name) ? names.filter((other) => other !== name) : [...names, name],
    );
  return (
    <TopTable
      columns={[
        { label: props.label, hint: props.hint },
        { label: "Calls", width: "w-20 sm:w-24" },
        { label: "Failed", width: "w-16 sm:w-20" },
        { label: "Share", width: "w-16" },
      ]}
      items={props.tools}
      emptyText={props.emptyText}
    >
      {(tool) => {
        const open = () => opened().includes(tool().name);
        return (
          <>
            <tr>
              <td class="px-4 py-0.5 font-mono text-[13px] wrap-anywhere sm:px-5">
                <Show when={tool().failed > 0} fallback={tool().name}>
                  <button
                    type="button"
                    class="inline-flex items-center gap-1 text-left hover:underline"
                    aria-expanded={open() ? "true" : "false"}
                    onClick={() => toggle(tool().name)}
                  >
                    {tool().name}
                    <Icon
                      name="chevron-down"
                      class={
                        open()
                          ? "size-3.5 shrink-0 rotate-180 text-muted"
                          : "size-3.5 shrink-0 text-muted"
                      }
                    />
                  </button>
                </Show>
              </td>
              <td class={countCellClass}>{format(tool().calls)}</td>
              <td class={[countCellClass, { "text-muted/40": tool().failed === 0 }]}>
                {format(tool().failed)}
              </td>
              <td class={[countCellClass, "text-muted"]}>{share(tool().share)}</td>
            </tr>
            <Show when={open()}>
              <For keyed={false} each={tool().failures}>
                {(failure) => (
                  <tr
                    class={problemReasons.includes(failure()[0]) ? "text-amber-ink" : "text-ink-2"}
                  >
                    <td class="py-0.5 pr-4 pl-8 text-[13px] sm:pl-10">
                      {reasonLabels[failure()[0]] ?? failure()[0]}
                    </td>
                    <td />
                    <td class={countCellClass}>{format(failure()[1])}</td>
                    <td />
                  </tr>
                )}
              </For>
            </Show>
          </>
        );
      }}
    </TopTable>
  );
}

function ToolFailureTable(props: { calls: AdminStats["toolCalls"] }) {
  const failures = () => failureRows(props.calls.failed, props.calls.done);
  return (
    <CountTable
      columns={[
        {
          label: "Failed tool calls",
          hint: "Why tool calls failed since the backend started, with each reason's share of all calls. The amber ones are our or Moblin's fault.",
        },
        { label: "Calls", width: "w-20 sm:w-24" },
        { label: "Share", width: "w-16" },
      ]}
      empty={failures().length === 0}
      emptyText="No failed tool calls."
    >
      <For keyed={false} each={failures()}>
        {(failure) => (
          <tr class={problemReasons.includes(failure().reason) ? "text-amber-ink" : "text-ink-2"}>
            <td class="px-4 py-0.5 text-[14px] sm:px-5">
              {reasonLabels[failure().reason] ?? failure().reason}
            </td>
            <td class={countCellClass}>{format(failure().count)}</td>
            <td class={[countCellClass, "text-muted"]}>{share(failure().share)}</td>
          </tr>
        )}
      </For>
    </CountTable>
  );
}

function AiApps(props: { apps: AdminStats["apps"]; calls: AdminStats["toolCalls"] }) {
  const failed = () => Object.values(props.calls.failed).reduce((sum, count) => sum + count, 0);
  const problems = () =>
    Object.entries(props.calls.failed).reduce(
      (sum, [reason, count]) => (problemReasons.includes(reason) ? sum + count : sum),
      0,
    );
  return (
    <div class="flex flex-col gap-4">
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Tile
          label="Connected apps"
          value={format(props.apps.total)}
          hint="AI apps and tokens that streamers have connected and not removed."
        />
        <Tile
          label="Accounts"
          value={format(props.apps.accounts)}
          hint="Accounts with at least one connected AI app or token."
        />
        <Tile
          label="Used in 7 days"
          value={format(props.apps.recent)}
          hint="Connected apps that asked the MCP server for something in the last 7 days."
        />
        <Tile
          label="Tool calls"
          value={format(props.calls.done + failed())}
          hint="What AI apps did or read through the MCP server since the backend started, failed calls included. Counted in memory, so a restart starts over."
        />
        <Tile
          label="Failed calls"
          value={format(failed())}
          hint="Tool calls that failed since the backend started, whatever the reason. Amber when any of them is our or Moblin's fault."
          attention={problems() > 0}
        />
      </div>
      <ToolTable
        label="Tool"
        hint="Tool calls per tool since the backend started, with the ones that failed and the tool's share of all calls. A tool called by an old name counts as the tool that replaced it, and a name that is no tool as other. Open a tool to see why its calls failed."
        tools={toolRows(props.calls.tools)}
        emptyText="No tool calls yet."
      />
      <ToolTable
        label="Tool and kind"
        hint="The calls of the tools that take a kind, per kind, with each one's share of those calls. A call without a kind the tool knows is not here."
        tools={kindRows(props.calls.tools)}
        emptyText="No tool calls with a kind yet."
      />
      <ToolFailureTable calls={props.calls} />
    </div>
  );
}

function Section(props: { shown: boolean; title: string; hint?: string; children: JSX.Element }) {
  return (
    <section hidden={!props.shown} class="flex flex-col gap-6">
      <h2 class="font-display text-2xl font-bold">
        {props.title}
        <Show when={props.hint}>{(hint) => <Info>{hint()}</Info>}</Show>
      </h2>
      {props.children}
    </section>
  );
}

function Part(props: { title: string; hint?: string; aside?: JSX.Element; children: JSX.Element }) {
  return (
    <div class="flex flex-col gap-2">
      <div class="flex min-h-8 items-center justify-between gap-3">
        <h3 class="min-w-0 text-[17px] font-semibold text-ink-2">
          {props.title}
          <Show when={props.hint}>{(hint) => <Info>{hint()}</Info>}</Show>
        </h3>
        {props.aside}
      </div>
      {props.children}
    </div>
  );
}

function Tile(props: {
  label: string;
  value: string;
  limit?: string;
  hint: string;
  attention?: boolean;
}) {
  return (
    <div class={[cardClass, "gap-1! p-5!"]}>
      <span
        class={[
          "font-display text-[32px] leading-none font-bold",
          { "text-amber": props.attention },
        ]}
      >
        {props.value}
        <Show when={props.limit}>
          <span class="text-[17px] font-semibold whitespace-nowrap text-muted">{` of ${props.limit}`}</span>
        </Show>
      </span>
      <span class="self-start text-[15px] font-semibold text-ink-2">
        {props.label}
        <Info>{props.hint}</Info>
      </span>
    </div>
  );
}

function Status(props: { fine: string; detail: string; title: string; items: string[] }) {
  return (
    <Show
      when={props.items.length > 0}
      fallback={
        <div class="flex items-center gap-4 rounded-2xl border border-moss/40 bg-moss/10 px-6 py-5">
          <span class="flex size-11 shrink-0 items-center justify-center rounded-full bg-moss text-white">
            <Icon name="check" class="size-6" />
          </span>
          <div class="flex flex-col gap-0.5">
            <span class="font-display text-xl font-bold">{props.fine}</span>
            <span class="text-[15px] text-ink-2">{props.detail}</span>
          </div>
        </div>
      }
    >
      <div class="flex items-start gap-4 rounded-2xl border border-amber-line bg-amber-bg px-6 py-5 text-amber-ink">
        <span class="flex size-11 shrink-0 items-center justify-center rounded-full bg-amber text-page">
          <Icon name="warning" class="size-6" />
        </span>
        <div class="flex flex-col gap-1.5">
          <span class="font-display text-xl font-bold">{props.title}</span>
          <ul class="flex flex-col gap-0.5 text-[15px]">
            <For keyed={false} each={props.items}>
              {(item) => <li>{item()}</li>}
            </For>
          </ul>
        </div>
      </div>
    </Show>
  );
}

function Row(props: {
  name: string;
  avatar: string | null;
  detail: JSX.Element;
  badges?: JSX.Element;
  children?: JSX.Element;
}) {
  return (
    <li class="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
      <Avatar picked={{ name: props.name, avatar: props.avatar }} />
      <span class="flex min-w-0 flex-[1_1_10rem] flex-col">
        <span class="flex min-w-0 items-center gap-1.5">
          <span class="truncate font-semibold">{props.name}</span>
          {props.badges}
        </span>
        <span class="text-[13px] wrap-anywhere text-muted">{props.detail}</span>
      </span>
      <span class="flex gap-4">{props.children}</span>
    </li>
  );
}

function Rows<T>(props: {
  title: string;
  hint?: string;
  aside?: JSX.Element;
  empty: string;
  items: T[];
  children: (item: T) => JSX.Element;
}) {
  return (
    <Part title={props.title} hint={props.hint} aside={props.aside}>
      <Show when={props.items.length > 0} fallback={<p class="text-muted">{props.empty}</p>}>
        <ul class={[cardClass, "gap-0! divide-y divide-line p-0! sm:p-0!"]}>
          <For each={props.items}>{(item) => props.children(item)}</For>
        </ul>
      </Show>
    </Part>
  );
}

const identityText = (identity: { platform: SignInPlatform; userId: string; login?: string }) =>
  `${platformNames[identity.platform]} ${identity.login || identity.userId}`;

function People(props: {
  title: string;
  hint: string;
  empty: string;
  groups: SignInPerson[][];
  children: (person: SignInPerson) => JSX.Element;
}) {
  return (
    <Rows title={props.title} hint={props.hint} empty={props.empty} items={props.groups}>
      {([person, ...linked]) => (
        <Row
          name={person.name || person.login || person.userId}
          avatar={person.avatar}
          detail={`${[person, ...linked].map(identityText).join(", ")}, ${formatTime(person.at)}`}
        >
          {props.children(person)}
        </Row>
      )}
    </Rows>
  );
}

function createActions() {
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (error) {
      setError(
        error instanceof BackendError && error.message
          ? error.message
          : "The change could not be saved.",
      );
    }
    setBusy(false);
  };

  const confirmed = (question: string, label: string, task: () => Promise<void>) =>
    run(async () => {
      if (await ask(question, label)) {
        await task();
      }
    });

  const action = (label: string, danger: boolean, question: string, task: () => Promise<void>) => (
    <button
      type="button"
      class={[
        "text-[15px] font-semibold hover:underline disabled:opacity-60",
        danger ? "text-danger" : "text-leaf",
      ]}
      disabled={busy()}
      onClick={() => void confirmed(question, label, task)}
    >
      {label}
    </button>
  );

  const item = (label: string, danger: boolean, question: string, task: () => Promise<void>) => (
    <button
      type="button"
      role="menuitem"
      class={[menuItemClass, { "text-danger!": danger }]}
      onClick={() => void confirmed(question, label, task)}
    >
      {label}
    </button>
  );

  return { busy, error, run, confirmed, action, item };
}

function SignIn(props: {
  session: string;
  access: SignInAccess;
  onChange: (access: SignInAccess) => void;
}) {
  const { busy, error, confirmed, action } = createActions();
  const named = (person: SignInPerson) => person.name || person.login || person.userId;
  const change = (call: () => Promise<SignInAccess>) => async () => props.onChange(await call());

  return (
    <div class="flex flex-col gap-5">
      <div class={[cardClass, "flex-row! flex-wrap items-center justify-between gap-4! p-5!"]}>
        <div class="flex min-w-0 flex-1 basis-64 flex-col gap-1">
          <span class="font-display text-xl font-bold">
            {props.access.restricted ? "Only allowed accounts" : "Everyone"}
          </span>
          <span class="text-[15px] text-ink-2">
            {props.access.restricted
              ? "The allowed accounts and the admins can sign in. Anyone else is turned away and waits below until you allow them."
              : "Anyone with a Twitch, Kick or Google account can sign in and get a page. Limiting it the first time allows every account that exists then."}
          </span>
        </div>
        <button
          type="button"
          class={ghostButtonClass}
          disabled={busy()}
          onClick={() =>
            void confirmed(
              props.access.restricted
                ? "Let anyone with a Twitch, Kick or Google account sign in?"
                : "Only let the allowed accounts and the admins sign in?",
              props.access.restricted ? "Let everyone sign in" : "Only allowed accounts",
              change(() => restrictSignIn(props.session, !props.access.restricted)),
            )
          }
        >
          {props.access.restricted ? "Let everyone sign in" : "Only allowed accounts"}
        </button>
      </div>
      <Show when={error()}>{(error) => <Notice status>{error()}</Notice>}</Show>
      <Show when={props.access.restricted || props.access.requests.length > 0}>
        <People
          title="Waiting"
          hint="Who tried to sign in without being allowed, newest first. They get no account until you allow them, and then sign in again. Only the newest 100 are kept."
          empty="No one is waiting."
          groups={props.access.requests.map((person) => [person])}
        >
          {(person) => (
            <>
              {action(
                "Allow",
                false,
                `Let ${named(person)} sign in?`,
                change(() => allowSignIn(props.session, person)),
              )}
              {action(
                "Dismiss",
                true,
                `Dismiss ${named(person)} without allowing them?`,
                change(() => dismissSignIn(props.session, person)),
              )}
            </>
          )}
        </People>
      </Show>
      <Show when={props.access.restricted || props.access.allowed.length > 0}>
        <People
          title="Allowed"
          hint="Twitch, Kick and Google users who may sign in, with the identities linked to one account on one row. Removing one removes its linked identities too and signs its account out, while its page and Moblin keep working. Admins can always sign in."
          empty="No one is allowed but the admins."
          groups={props.access.allowed}
        >
          {(person) =>
            action(
              "Remove",
              true,
              `Stop ${named(person)} from signing in and sign them out?`,
              change(() => removeSignIn(props.session, person)),
            )
          }
        </People>
      </Show>
    </div>
  );
}

const tagClass = "shrink-0 rounded-full border px-2 text-[12px] leading-5 font-semibold";

function AccountBadges(props: { account: AccountSummary }) {
  return (
    <>
      <Show when={props.account.verified}>
        <VerifiedBadge />
      </Show>
      <Show when={props.account.premium}>
        <span class={[tagClass, "border-leaf/40 bg-leaf/10 text-leaf"]}>Premium</span>
      </Show>
      <Show when={props.account.banned}>
        <span class={[tagClass, "border-danger-line bg-danger-bg text-danger-ink"]}>Banned</span>
      </Show>
    </>
  );
}

const identityColors: Record<SignInPlatform, string> = {
  twitch: "text-twitch",
  kick: "text-kick",
  google: "",
};

function AccountRow(props: { account: AccountSummary; children?: JSX.Element }) {
  return (
    <Row
      name={props.account.name || props.account.id}
      avatar={props.account.avatar}
      badges={<AccountBadges account={props.account} />}
      detail={
        <>
          <Show when={props.account.handle !== props.account.name}>
            <span class="mr-2.5">{`@${props.account.handle}`}</span>
          </Show>
          <For each={props.account.identities}>
            {(identity) => (
              <span
                class="mr-2.5 inline-flex h-[1lh] items-center align-bottom"
                title={identityText(identity)}
              >
                <Icon
                  name={identity.platform}
                  class={`size-3.5 shrink-0 ${identityColors[identity.platform]}`}
                />
                <span class="sr-only">{identityText(identity)}</span>
              </span>
            )}
          </For>
          <span title={formatTime(props.account.signedUp)}>
            {`Joined ${formatAgo(props.account.signedUp, clock())}`}
          </span>
          <Show when={props.account.lastUsed > 0}>
            {", "}
            <span title={formatTime(props.account.lastUsed)}>
              {clock() / 1000 - props.account.lastUsed < 3_600
                ? "used in the last hour"
                : `used ${formatAgo(props.account.lastUsed, clock())}`}
            </span>
          </Show>
        </>
      }
    >
      {props.children}
    </Row>
  );
}

function ActionsMenu(props: { label: string; disabled: boolean; children: JSX.Element }) {
  const { open, setOpen, onKeyDown, menuRef, buttonRef, listRef } = createMenu();
  return (
    <div ref={menuRef} class="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        title={props.label}
        aria-label={props.label}
        aria-haspopup="menu"
        aria-expanded={open() ? "true" : "false"}
        disabled={props.disabled}
        class="flex size-[39px] items-center justify-center rounded-full text-muted transition-colors hover:bg-ghost hover:text-ink disabled:opacity-60 aria-expanded:bg-ghost aria-expanded:text-ink"
        onClick={() => setOpen(!open())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && !open()) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <Icon name="more" class="size-5" />
      </button>
      <Show when={open()}>
        <div
          ref={listRef}
          role="menu"
          aria-label={props.label}
          onKeyDown={onKeyDown}
          onClick={() => setOpen(false)}
          class={menuListClass}
        >
          {props.children}
        </div>
      </Show>
    </div>
  );
}

type AccountsShown = "all" | AccountFlag | "banned" | "found";

const accountLists: Record<AccountsShown, { label: string; hint: string; empty: string }> = {
  all: {
    label: "All",
    hint: "Every account, 10 at a time.",
    empty: "There are no accounts.",
  },
  premium: {
    label: "Premium",
    hint: "They can add a banner image, pick any color and choose a font. Removing one keeps the banner, color and font it has and only stops new choices. 10 at a time.",
    empty: "No one is premium.",
  },
  verified: {
    label: "Verified",
    hint: "Visitors see a blue check on their pages and by their name on the map of all streamers. It stays when they change their name, so remove it from an account that misuses it. 10 at a time.",
    empty: "No one is verified.",
  },
  banned: {
    label: "Banned",
    hint: "They can't sign in, their pages are not found, their places are off the map of all streamers, they take no payments and their Moblin can't connect. Everything they have is kept, so lifting the ban brings it back, but they have to sign in again.",
    empty: "No one is banned.",
  },
  found: {
    label: "Found",
    hint: "Accounts whose handle or display name contains the text. At most 20 are shown.",
    empty: "No account matches.",
  },
};

const accountOrders: [AccountOrder, string][] = [
  ["signedUp", "Newest"],
  ["lastUsed", "Last used"],
];

const chipClass =
  "inline-flex h-8 items-center gap-1.5 rounded-full border border-line px-3 text-[14px] font-semibold text-muted transition-colors hover:bg-ghost aria-pressed:border-leaf/50 aria-pressed:bg-ghost aria-pressed:text-ink";

function Accounts(props: {
  session: string;
  counts: AccountCounts;
  banned: AccountSummary[];
  onCounts: (counts: AccountCounts) => void;
  onBanned: (accounts: AccountSummary[]) => void;
}) {
  const [text, setText] = createSignal("");
  const [shown, setShown] = createSignal<AccountsShown>("all");
  const [offset, setOffset] = createSignal(0);
  const [order, setOrder] = createSignal<AccountOrder>("signedUp");
  const [searched, setSearched] = createSignal<string | null>(null);
  const [listed, setListed] = createSignal<AccountSummary[]>([]);
  const { busy, error, run, item } = createActions();

  const show = async (
    shown: AccountsShown,
    from: number,
    search = searched(),
    by = order(),
  ): Promise<void> => {
    if (shown === "found") {
      setListed(await searchAccounts(props.session, search ?? ""));
      setSearched(search);
    } else if (shown !== "banned") {
      const accounts = await listAccounts(
        props.session,
        from,
        by,
        shown === "all" ? undefined : shown,
      );
      if (accounts.length === 0 && from > 0) {
        return show(shown, Math.max(from - 10, 0), search, by);
      }
      setListed(accounts);
    }
    setOffset(from);
    setOrder(by);
    setShown(shown);
  };

  onSettled(() => {
    void run(() => show("all", 0));
  });

  const accounts = () => (shown() === "banned" ? props.banned : listed());

  const total = () => {
    const now = shown();
    return now === "all"
      ? props.counts.total
      : now === "premium" || now === "verified"
        ? props.counts[now]
        : 0;
  };

  const counted = (list: AccountsShown) =>
    list === "all"
      ? props.counts.total
      : list === "banned"
        ? props.banned.length
        : list === "found"
          ? null
          : props.counts[list];

  const lists = (): AccountsShown[] => [
    "all",
    "premium",
    "verified",
    "banned",
    ...(searched() !== null ? ["found" as const] : []),
  ];

  const setFlag = (account: AccountSummary, flag: AccountFlag, on: boolean) => async () => {
    props.onCounts(await setAccountFlag(props.session, account.id, flag, on));
    await show(shown(), offset());
  };

  const setBanned = (account: AccountSummary, banned: boolean) => async () => {
    props.onBanned(await setAccountBanned(props.session, account.id, banned));
    await show(shown(), offset());
  };

  const named = (account: AccountSummary) => account.name || account.id;

  return (
    <div class="flex flex-col gap-5">
      <form
        class="flex flex-wrap gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void run(() => show("found", 0, text().trim()));
        }}
      >
        <input
          type="search"
          value={text()}
          onInput={(event) => setText(event.currentTarget.value)}
          placeholder="Handle or display name"
          aria-label="Handle or display name"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          class={[inputClass, "min-w-0 flex-1"]}
        />
        <button type="submit" class={buttonClass} disabled={busy() || !text().trim()}>
          Search
        </button>
      </form>
      <div class="flex flex-wrap gap-2">
        <For each={lists()}>
          {(list) => (
            <button
              type="button"
              aria-pressed={shown() === list ? "true" : "false"}
              disabled={busy()}
              onClick={() => void run(() => show(list, 0))}
              class={chipClass}
            >
              {accountLists[list].label}
              <Show when={counted(list) !== null}>
                <span class="font-normal">{format(counted(list) ?? 0)}</span>
              </Show>
            </button>
          )}
        </For>
      </div>
      <Show when={error()}>{(error) => <Notice status>{error()}</Notice>}</Show>
      <Rows
        title={
          shown() === "found"
            ? `Found for ${searched()}`
            : `${accountLists[shown()].label} accounts`
        }
        hint={accountLists[shown()].hint}
        aside={
          <Show when={shown() !== "banned" && shown() !== "found"}>
            <div class="relative shrink-0 text-[14px] font-semibold text-muted">
              <select
                aria-label="Sort by"
                value={order()}
                disabled={busy()}
                class="h-8 cursor-pointer appearance-none rounded-full border border-line bg-transparent pr-8 pl-3 [field-sizing:content] transition-colors hover:bg-ghost focus:border-leaf focus:outline-none disabled:cursor-default"
                onChange={(event) => {
                  const select = event.currentTarget;
                  const by = select.value as AccountOrder;
                  void run(() => show(shown(), 0, searched(), by)).then(() => {
                    select.value = order();
                  });
                }}
              >
                <For each={accountOrders}>
                  {([by, label]) => <option value={by}>{label}</option>}
                </For>
              </select>
              <Icon
                name="chevron-down"
                class="pointer-events-none absolute top-1/2 right-3 size-3.5 -translate-y-1/2"
              />
            </div>
          </Show>
        }
        empty={accountLists[shown()].empty}
        items={accounts()}
      >
        {(account) => (
          <AccountRow account={account}>
            <ActionsMenu label={`Actions for ${named(account)}`} disabled={busy()}>
              {account.premium
                ? item(
                    "Remove premium",
                    true,
                    `Take the premium features from ${named(account)}?`,
                    setFlag(account, "premium", false),
                  )
                : item(
                    "Make premium",
                    false,
                    `Give ${named(account)} the premium features?`,
                    setFlag(account, "premium", true),
                  )}
              {account.verified
                ? item(
                    "Unverify",
                    true,
                    `Take the blue check from ${named(account)}?`,
                    setFlag(account, "verified", false),
                  )
                : item(
                    "Verify",
                    false,
                    `Show ${named(account)} with a blue check?`,
                    setFlag(account, "verified", true),
                  )}
              {account.banned
                ? item(
                    "Lift ban",
                    false,
                    `Lift the ban of ${named(account)}?`,
                    setBanned(account, false),
                  )
                : item(
                    "Ban",
                    true,
                    `Ban ${named(account)}? Their pages, payments and Moblin stop working until the ban is lifted.`,
                    setBanned(account, true),
                  )}
            </ActionsMenu>
          </AccountRow>
        )}
      </Rows>
      <Show when={total() > 10}>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            class={buttonClass}
            disabled={busy() || offset() === 0}
            onClick={() => void run(() => show(shown(), Math.max(offset() - 10, 0)))}
          >
            Previous
          </button>
          <span class="text-[15px] text-muted">
            {offset() + 1}–{offset() + accounts().length} of {total()}
          </span>
          <button
            type="button"
            class={buttonClass}
            disabled={busy() || offset() + 10 >= total()}
            onClick={() => void run(() => show(shown(), offset() + 10))}
          >
            Next
          </button>
        </div>
      </Show>
    </div>
  );
}

function Loaded(props: {
  stats: AdminStats;
  session: string;
  onSignIn: (access: SignInAccess) => void;
  onCounts: (counts: AccountCounts) => void;
  onBanned: (accounts: AccountSummary[]) => void;
}) {
  const counters = createMemo(() => new Counters(props.stats.counters));
  const signIn = createMemo(() => props.stats.signIn);
  const offered = () => providerRows.filter(({ slug }) => props.stats.server.integrations[slug]);
  const problems = createMemo((): Step[] =>
    problemsOf(offered()).map(({ label, hint, matches }) => ({
      label,
      hint,
      counts: counters().sum(matches),
      failures: [],
      problem: true,
    })),
  );
  const services = () => servicesText(offered());

  const flow = (kind: Kind): Step[] => {
    const paid = (event: string, hint: string, expected: string[]) =>
      counters().step(`${kind.kind}${event}`, event, hint, expected);
    return [
      paid("Orders", "Payments started at the provider, before the viewer approves.", kind.orders),
      paid(
        "Payments",
        "Completed captures, so the streamer got the money and the request was queued. One order can fail several times before it succeeds.",
        kind.payments,
      ),
      {
        label: "Refunded",
        hint: "Paid after the 30 minute deadline, so the money went back to the viewer instead of the request being queued.",
        counts: counters().get(`${kind.kind}Refunds`),
        failures: [],
      },
      ...(kind.subscribers
        ? [
            counters().step(
              kind.subscribers.event,
              "Subscribers",
              "Requests by subscribers, queued without a payment.",
              kind.subscribers.reasons,
            ),
          ]
        : []),
      paid(
        "Deliveries",
        "Paid and subscriber requests Moblin accepted. A stuck request is retried every 10 seconds and counts each time.",
        ["moblin-error"],
      ),
      {
        label: "Given up",
        hint: "Dropped after 7 days without reaching any device.",
        counts: counters().get(`${kind.kind}Expiries`),
        failures: [],
        problem: true,
      },
    ];
  };

  const tests = (kind: Kind): Step[] => [
    counters().step(
      `${kind.kind}Tests`,
      "Tests",
      "Free test sends by streamers from their dashboard.",
      kind.tests,
    ),
    counters().step(`${kind.kind}TestDeliveries`, "Deliveries", "Test sends Moblin accepted.", [
      "moblin-error",
    ]),
    {
      label: "Given up",
      hint: "Test sends dropped after 7 days without reaching any device.",
      counts: counters().get(`${kind.kind}TestExpiries`),
      failures: [],
    },
  ];

  const provider = ({ slug, label }: ProviderRow): Step[] => {
    const labels = {
      provider: `${label} failed`,
      declined: `${label} declined the payment`,
      pending: `${label} still reviewing the payment`,
      unknown: `${label} did not answer, settled later`,
    };
    return [
      counters().step(
        `${slug}Orders`,
        "Orders",
        `Payments started at ${label}, after the page's own checks passed.`,
        ["provider", "not-saved"],
        labels,
      ),
      counters().step(
        `${slug}Payments`,
        "Payments",
        `Payments ${label} completed, however they were found. Only what happened after ${label} was asked to capture counts as failed here.`,
        ["not-approved", "declined", "pending", "unknown", "expired"],
        labels,
      ),
      counters().step(
        `${slug}Refunds`,
        "Refunds",
        `Payments ${label} completed after the 30 minute deadline and refunded. A refund ${label} refused is delivered late instead, and one it did not answer is retried every minute and counts each time.`,
        ["provider", "unknown"],
        {
          provider: `${label} refused, delivered late`,
          unknown: `${label} did not answer, retried`,
        },
      ),
    ];
  };

  const problemsToday = () => problems().filter((problem) => problem.counts.today > 0);
  const today = (name: string) => counters().get(name).today;

  const server = () => props.stats.server;
  const limits = () => server().limits;

  const statuses = () =>
    Object.entries(server().requests.statuses)
      .map(([status, count]) => [Number(status), count] as const)
      .sort((a, b) => a[0] - b[0]);

  const serverErrors = () => statusesFrom(server().requests.statuses, 500);
  const backendErrors = () =>
    statuses().reduce(
      (sum, [status, count]) =>
        status >= 500 && status !== 502 && status !== 504 ? sum + count : sum,
      0,
    );

  const twitch = () => server().twitchRateLimit;
  const twitchShare = (points: number) => {
    const bucket = twitch().bucket;
    return bucket && bucket.limit > 0 ? (100 * points) / bucket.limit : null;
  };
  const twitchUsed = () => {
    const bucket = twitch().bucket;
    return bucket && twitchShare(bucket.limit - bucket.remaining);
  };
  const twitchPeak = () => twitchShare(twitch().peak);
  const percent = (share: number | null) => orElse(share, (share) => `${Math.round(share)}%`);

  const memoryHigh = () => (server().memory ?? 0) >= 0.8 * (limits().memoryLimit ?? Infinity);
  const openFilesHigh = () =>
    (limits().openFiles ?? 0) >= 0.8 * (limits().openFilesLimit ?? Infinity);
  const cpuHigh = () => (server().cpu ?? 0) >= 80;

  const healthIssues = () => [
    ...(backendErrors() > 0
      ? [`${plural(backendErrors(), "backend error", "backend errors")} since the restart`]
      : []),
    ...(cpuHigh() ? ["CPU use is over 80%"] : []),
    ...(memoryHigh() ? ["Memory use is over 80% of its limit"] : []),
    ...(openFilesHigh() ? ["Open files are over 80% of their limit"] : []),
    ...((twitchUsed() ?? 0) >= 80 ? ["Over 80% of the Twitch rate limit is used"] : []),
    ...(twitch().throttled > 0
      ? [
          `Twitch refused ${plural(twitch().throttled, "request", "requests")} over its rate limit since the restart`,
        ]
      : []),
  ];

  const cpuTile = () => (
    <Tile
      label="CPU"
      value={orElse(server().cpu, (cpu) => `${cpu.toFixed(1)}%`)}
      hint={`CPU use of the backend process over the last minute, as a share of all ${server().cores} cores. Amber from 80%.`}
      attention={cpuHigh()}
    />
  );

  const memoryTile = () => (
    <Tile
      label="Memory"
      value={orElse(server().memory, formatBytes)}
      limit={orElse(limits().memoryLimit, formatBytes, "")}
      hint="Resident memory of the backend process, of the most it may use before the operating system kills it: its container's limit, or all of the machine's memory when the container has none. The limit is unknown outside Linux. Amber from 80%."
      attention={memoryHigh()}
    />
  );

  const versionTile = () => (
    <Tile
      label="Version"
      value={server().version}
      hint="The release tag the backend image was built from, dev for local builds."
    />
  );

  const uptimeTile = () => (
    <Tile
      label="Uptime"
      value={formatDuration(Math.max(0, server().now - server().started))}
      hint={`Running since ${formatTime(server().started)}, the last deploy or restart.`}
    />
  );

  const integrations = () => [
    {
      label: "Twitch",
      hint: "Twitch credentials, for profiles, the live status and sign in.",
      on: server().integrations.twitch,
    },
    {
      label: "Kick",
      hint: "Kick credentials, for signing in with Kick.",
      on: server().integrations.kick,
    },
    {
      label: "Google",
      hint: "Google credentials, for signing in with Google.",
      on: server().integrations.google === true,
    },
    {
      label: "PayPal",
      hint: "PayPal partner credentials, for PayPal payments.",
      on: server().integrations.paypal,
    },
    {
      label: "Stripe",
      hint: "Stripe platform keys, for card payments.",
      on: server().integrations.stripe,
    },
  ];

  const sections: (MenuItem & { shown: () => boolean })[] = [
    {
      id: "overview",
      label: "Overview",
      icon: "chart-bar",
      shown: () => true,
      status: () =>
        healthIssues().length > 0
          ? {
              attention: true,
              text: plural(healthIssues().length, "warning", "warnings"),
            }
          : { on: true, text: "Healthy" },
    },
    {
      id: "accounts",
      label: "Accounts",
      icon: "users",
      shown: () => true,
      status: () =>
        props.stats.signIn.restricted && props.stats.signIn.requests.length > 0
          ? { attention: true, text: `${format(props.stats.signIn.requests.length)} waiting` }
          : { text: format(props.stats.accounts.total) },
    },
    {
      id: "server",
      label: "Server",
      icon: "server",
      shown: () => true,
      status: () => {
        if (backendErrors() > 0) {
          return { attention: true, text: plural(backendErrors(), "error", "errors") };
        }
        if (twitch().throttled > 0) {
          return { attention: true, text: "Twitch rate limited" };
        }
        const off = integrations().filter(({ on }) => !on).length;
        return off > 0
          ? { attention: true, text: `${format(off)} off` }
          : { text: server().version };
      },
    },
    {
      id: "problems",
      label: "Problems",
      icon: "warning",
      shown: () => true,
      status: () =>
        problemsToday().length > 0
          ? { attention: true, text: `${format(problemsToday().length)} today` }
          : { on: true, text: "None today" },
    },
    {
      id: "providers",
      label: "Providers",
      icon: "wallet",
      shown: () => offered().length > 0,
      status: () => ({
        text: `${format(offered().reduce((sum, { slug }) => sum + today(`${slug}Payments`), 0))} today`,
      }),
    },
    ...kinds.map((kind): MenuItem & { shown: () => boolean } => ({
      id: kind.kind,
      label: kind.label,
      icon: kind.icon,
      shown: () => true,
      status: () => ({ text: `${format(today(`${kind.kind}Payments`))} paid today` }),
    })),
    {
      id: "tests",
      label: "Tests",
      icon: "target",
      shown: () => true,
      status: () => ({
        text: `${format(kinds.reduce((sum, kind) => sum + today(`${kind.kind}Tests`), 0))} today`,
      }),
    },
  ];
  const visible = () => sections.filter((section) => section.shown());
  const { active, select } = createSectionChoice(visible);

  return (
    <div class="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start">
      <SectionMenu label="Admin" sections={visible()} active={active()} onSelect={select} />
      <div class="min-w-0">
        <Section shown={active() === "overview"} title="Overview">
          <div class="grid gap-4 sm:grid-cols-2">
            <Tile
              label="Accounts"
              value={format(props.stats.accounts.total)}
              hint="Everyone who has signed in to Moblin Cloud."
            />
            <Tile
              label="Connected devices"
              value={format(props.stats.moblin.connectedDevices)}
              hint="Moblin devices with an open Moblin Cloud connection."
            />
          </div>
          <Status
            fine="The server is healthy"
            detail="No backend errors since the restart, and CPU, memory, open files and the Twitch rate limit are fine."
            title="The server needs a look"
            items={healthIssues()}
          />
          <div class="grid gap-4 sm:grid-cols-3">
            {versionTile()}
            {uptimeTile()}
            {cpuTile()}
          </div>
          <div class="grid gap-4 sm:grid-cols-2">
            {memoryTile()}
            <Tile
              label="Backend errors"
              value={format(backendErrors())}
              hint="Requests the backend itself failed to answer since it started. Payment providers failing and Moblin not answering, 502 and 504, are not counted. All of them are under Server."
              attention={backendErrors() > 0}
            />
          </div>
        </Section>
        <Section
          shown={active() === "accounts"}
          title="Accounts"
          hint="The counts are right now, not per day."
        >
          <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Tile
              label="Accounts"
              value={format(props.stats.accounts.total)}
              hint="Everyone who has signed in to Moblin Cloud."
            />
            <Tile
              label="Premium"
              value={format(props.stats.accounts.premium)}
              hint="Signed in accounts with the premium features."
            />
            <Tile
              label="Verified"
              value={format(props.stats.accounts.verified)}
              hint="Accounts shown with a blue check."
            />
            <Show when={server().integrations.paypal}>
              <Tile
                label="PayPal connected"
                value={format(props.stats.accounts.paypal)}
                hint="A PayPal merchant that can take payments."
              />
            </Show>
            <Show when={server().integrations.stripe}>
              <Tile
                label="Stripe connected"
                value={format(props.stats.accounts.stripe)}
                hint="A Stripe account that takes card payments."
              />
            </Show>
            <Tile
              label="Most travel places"
              value={format(props.stats.places.most)}
              hint="The travel places of the account with the most. An account takes at most 500, or 2000 when premium, and turns amber from 1800."
              attention={props.stats.places.most >= 1800}
            />
          </div>
          <Part
            title="Sign in"
            hint="Who may sign in to the dashboard. Viewers signing in on a page are not affected."
          >
            <SignIn session={props.session} access={signIn()} onChange={props.onSignIn} />
          </Part>
          <Part
            title="Premium, verified and bans"
            hint="Find an account, or list the premium, verified or banned ones, to give it the premium features, to verify it or to ban it, or to take any of them away."
          >
            <Accounts
              session={props.session}
              counts={props.stats.accounts}
              banned={props.stats.banned}
              onCounts={props.onCounts}
              onBanned={props.onBanned}
            />
          </Part>
          <Rows
            title="Admins"
            hint="Who may open this page. They are set with the backend's ADMINS, so changing them takes a restart."
            empty="There are no admins."
            items={props.stats.admins}
          >
            {(admin) => (
              <Show
                when={admin.account}
                fallback={
                  <Row name={identityText(admin)} avatar={null} detail="Has not signed in." />
                }
              >
                {(account) => <AccountRow account={account()} />}
              </Show>
            )}
          </Rows>
        </Section>
        <Section shown={active() === "server"} title="Server" hint="The backend, right now.">
          <div class="flex flex-col gap-4">
            <div class="grid gap-4 sm:grid-cols-3">
              {versionTile()}
              {uptimeTile()}
              {cpuTile()}
            </div>
            <div class="grid gap-4 sm:grid-cols-2">
              {memoryTile()}
              <Tile
                label="Open files"
                value={orElse(limits().openFiles, format)}
                limit={orElse(limits().openFilesLimit, format, "")}
                hint={`Files the backend process has open right now, of the most the operating system lets it have. Every connection is one: each viewer's and dashboard's event stream, each Moblin and the requests in flight, besides the database's files. A connection over the limit is refused. This is the soft limit, and the hard limit it can be raised to is ${orElse(limits().openFilesHardLimit, format, "unlimited")}. Amber from 80%.`}
                attention={openFilesHigh()}
              />
            </div>
          </div>
          <div
            class={[
              cardClass,
              "flex-row! flex-wrap gap-x-6! gap-y-2! px-5! py-3! sm:px-5! sm:py-3!",
            ]}
          >
            <For keyed={false} each={integrations()}>
              {(integration) => (
                <span class="flex items-center gap-2 text-[15px] font-semibold text-ink-2">
                  <span
                    class={["size-2 rounded-full", integration().on ? "bg-leaf" : "bg-amber"]}
                    aria-hidden="true"
                  />
                  {integration().label}
                  <span
                    class={[
                      "font-mono text-[13px]",
                      integration().on ? "text-muted" : "text-amber-ink",
                    ]}
                  >
                    {integration().on ? "On" : "Off"}
                  </span>
                  <Info>{integration().hint}</Info>
                </span>
              )}
            </For>
          </div>
          <Show when={server().integrations.twitch}>
            <Part
              title="Twitch rate limit"
              hint="Twitch's bucket for the requests the backend makes with its own credentials: looking up assistants and clips. Signing in and subscriber checks use the viewer's own bucket. Counted in memory since the backend started, so a restart starts over."
            >
              <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Tile
                  label="Used now"
                  value={percent(twitchUsed())}
                  hint={(() => {
                    const bucket = twitch().bucket;
                    return bucket
                      ? `${format(bucket.limit - bucket.remaining)} of the ${format(bucket.limit)} points Twitch allows, as of its last answer at ${formatTime(bucket.seen)}. The bucket is full again at ${formatTime(bucket.reset)}. Amber from 80%.`
                      : "Twitch has not answered a request since the backend started.";
                  })()}
                  attention={(twitchUsed() ?? 0) >= 80}
                />
                <Tile
                  label="Peak"
                  value={percent(twitchPeak())}
                  hint={`The most points in use at once since the backend started, ${format(twitch().peak)}. Amber from 80%.`}
                  attention={(twitchPeak() ?? 0) >= 80}
                />
                <Tile
                  label="Requests"
                  value={format(twitch().requests)}
                  hint="Requests to Twitch with the backend's own credentials since the backend started."
                />
                <Tile
                  label="Rate limited"
                  value={format(twitch().throttled)}
                  hint="Requests Twitch refused with 429 Too Many Requests since the backend started."
                  attention={twitch().throttled > 0}
                />
              </div>
            </Part>
          </Show>
          <DatabaseTable database={props.stats.database} />
          <DatabaseTablesTable tables={props.stats.database.tables} />
          <Part
            title="Requests"
            hint="Counted in memory since the backend started, so a restart starts over."
          >
            <div class="flex flex-col gap-4">
              <div class="grid gap-4 sm:grid-cols-2">
                <Tile
                  label="Requests"
                  value={format(server().requests.total)}
                  hint="HTTP requests answered since the backend started, Moblin's WebSocket connections included."
                />
                <Tile
                  label="Server errors"
                  value={format(serverErrors())}
                  hint="Requests answered with a 5xx status since the backend started."
                  attention={serverErrors() > 0}
                />
              </div>
              <StatusTable statuses={statuses()} total={server().requests.total} />
              <EndpointTable endpoints={server().requests.endpoints} />
            </div>
          </Part>
          <Part title="Moblin">
            <div class="flex flex-col gap-4">
              <ConnectedTable connected={props.stats.moblin.connected} now={server().now} />
              <div class="grid gap-4 xl:grid-cols-2">
                <MessageTable
                  title="Sent to Moblin"
                  hint="Remote control messages sent on Moblin's WebSocket connections since the backend started, per request: tips, status and settings requests for the device page, controls and so on. Counted in memory, so a restart starts over."
                  kinds={props.stats.moblin.messages.sent}
                />
                <MessageTable
                  title="Received from Moblin"
                  hint="Remote control messages Moblin sent since the backend started, per event, with responses split by their result and messages that could not be read as invalid. Counted in memory, so a restart starts over."
                  kinds={props.stats.moblin.messages.received}
                />
              </div>
            </div>
          </Part>
          <Part title="AI apps">
            <AiApps apps={props.stats.apps} calls={props.stats.toolCalls} />
          </Part>
          <Part title="Rick Roll">
            <StepTable
              steps={[
                {
                  label: "Played",
                  hint: "The Moblin icon on a device page, in the dashboard and the Monitor, clicked by a signed in streamer or assistant. Counted when the video opens, whether or not they watched it.",
                  counts: counters().get("rickRolls"),
                  failures: [],
                },
              ]}
            />
          </Part>
        </Section>
        <Section shown={active() === "problems"} title="Problems">
          <Status
            fine="No problems today"
            detail={`Nothing failed on our side or at ${services()} since midnight UTC.`}
            title={`${plural(problemsToday().length, "problem", "problems")} today`}
            items={problemsToday().map(
              ({ label, counts }) => `${label}: ${plural(counts.today, "time", "times")} today`,
            )}
          />
          <div class="grid gap-4 sm:grid-cols-2">
            <Tile
              label="Unfinished payments"
              value={format(props.stats.pending.orders)}
              hint="Orders started in the last 3 hours whose payment has not completed."
            />
            <Tile
              label="Waiting for a device"
              value={format(props.stats.pending.deliveries)}
              hint="Messages and spins no device has received yet. A message one of several devices got is not counted. Kept for 7 days."
              attention={props.stats.pending.deliveries > 0}
            />
          </div>
          <Part
            title="By cause"
            hint={`Failures on our side or at ${services()}, across all kinds of tips. Viewer mistakes and streamers being offline are not counted here.`}
          >
            <StepTable steps={problems()} />
          </Part>
        </Section>
        <Section
          shown={active() === "providers"}
          title="Providers"
          hint="Payments by provider, across all kinds of tips. The failures before a provider is involved are under Messages, Wheel spins, Effects and Media share."
        >
          <For each={offered()}>
            {(item) => (
              <Part title={item.label}>
                <StepTable steps={provider(item)} />
              </Part>
            )}
          </For>
        </Section>
        <For each={kinds}>
          {(kind) => (
            <Section
              shown={active() === kind.kind}
              title={kind.label}
              hint={`Every step shows its count, then how often it failed and why. Amber reasons are failures on our side or at ${services()}; grey ones are viewer mistakes or offline streamers.`}
            >
              <StepTable steps={flow(kind)} />
            </Section>
          )}
        </For>
        <Section
          shown={active() === "tests"}
          title="Tests"
          hint="Free tests streamers send themselves from the dashboard. Not counted as problems."
        >
          <For each={kinds}>
            {(kind) => (
              <Part title={kind.label}>
                <StepTable steps={tests(kind)} />
              </Part>
            )}
          </For>
        </Section>
      </div>
    </div>
  );
}

export default function AdminView(props: { session: string; onSignOut: () => void }) {
  const [stats, setStats] = createSignal<AdminStats | null>(null);
  const [error, setError] = createSignal<string | null>(null);

  onSettled(() => {
    void (async () => {
      try {
        setStats(await fetchAdminOverview(props.session));
      } catch (error) {
        if (isSignedOut(error)) {
          props.onSignOut();
          return;
        }
        setError(
          isForbidden(error)
            ? "This account is not an admin."
            : "The statistics could not be loaded.",
        );
      }
    })();
  });

  return (
    <Show
      when={error()}
      fallback={
        <Show when={stats()} fallback={<Spinner />}>
          {(stats) => (
            <Loaded
              stats={stats()}
              session={props.session}
              onSignIn={(signIn) => setStats((stats) => stats && { ...stats, signIn })}
              onCounts={(accounts) => setStats((stats) => stats && { ...stats, accounts })}
              onBanned={(banned) => setStats((stats) => stats && { ...stats, banned })}
            />
          )}
        </Show>
      }
    >
      {(error) => <Notice status>{error()}</Notice>}
    </Show>
  );
}
