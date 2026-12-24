import { createSignal, For, Show, onSettled } from "solid-js";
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
  setAccountFlag,
  type AccountSummary,
  type AdminStats,
  type SignInAccess,
  type SignInPerson,
} from "../data/account";
import { BackendError } from "../data/backend";
import { platformNames, type Provider } from "../data/remoteControl";
import { formatBytes } from "../format";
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

type ProviderRow = { slug: Provider; label: string };

const providerRows: ProviderRow[] = [
  { slug: "paypal", label: "PayPal" },
  { slug: "stripe", label: "Stripe" },
];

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
  deliveries: string[];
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
    deliveries: ["moblin-error"],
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
    deliveries: ["moblin-error"],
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
    deliveries: ["moblin-error"],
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
    deliveries: ["moblin-error"],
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

const formatDuration = (seconds: number) => {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  return days > 0 ? `${days}d ${hours}h` : hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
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

function StatusTable(props: { statuses: (readonly [number, number])[]; total: number }) {
  return (
    <div class={[cardClass, "gap-0! p-0! sm:p-0!"]}>
      <table class="w-full">
        <thead>
          <tr class="text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">
            <th class="px-4 pt-3 pb-2 text-left sm:px-5">Status</th>
            <th class="w-24 px-2 pt-3 pb-2 text-right sm:px-4">Requests</th>
            <th class="w-16 px-2 pt-3 pb-2 text-right sm:px-4">Share</th>
          </tr>
        </thead>
        <tbody class="border-t border-line [&>tr:first-child>td]:pt-3 [&>tr:last-child>td]:pb-3">
          <Show
            when={props.statuses.length > 0}
            fallback={
              <tr>
                <td class="px-4 py-3 text-[14px] text-muted sm:px-5" colspan={3}>
                  No requests yet.
                </td>
              </tr>
            }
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
          </Show>
        </tbody>
      </table>
    </div>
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
    <div class={[cardClass, "gap-0! p-0! sm:p-0!"]}>
      <table class="w-full">
        <thead>
          <tr class="text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">
            <th class="px-4 pt-3 pb-2 text-left sm:px-5">
              Endpoint
              <Info>
                The method and route each request matched, so every page id counts under the same
                row. Requests that match no route are the * rows.
              </Info>
            </th>
            <th class="w-20 px-2 pt-3 pb-2 text-right sm:w-24 sm:px-4">Requests</th>
            <th class="w-14 px-2 pt-3 pb-2 text-right sm:w-20 sm:px-4">4xx</th>
            <th class="w-14 px-2 pt-3 pb-2 text-right sm:w-20 sm:px-4">5xx</th>
          </tr>
        </thead>
        <tbody class="border-t border-line [&>tr:first-child>td]:pt-3 [&>tr:last-child>td]:pb-3">
          <Show
            when={props.endpoints.length > 0}
            fallback={
              <tr>
                <td class="px-4 py-3 text-[14px] text-muted sm:px-5" colspan={4}>
                  No requests yet.
                </td>
              </tr>
            }
          >
            <For keyed={false} each={props.endpoints}>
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
            </For>
          </Show>
        </tbody>
      </table>
    </div>
  );
}

function DatabaseTable(props: { database: AdminStats["database"] }) {
  return (
    <div class={[cardClass, "gap-0! p-0! sm:p-0!"]}>
      <table class="w-full">
        <thead>
          <tr class="text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">
            <th class="px-4 pt-3 pb-2 text-left sm:px-5">
              Database file
              <Info>
                The SQLite database and its write-ahead log and shared memory files, as they are on
                disk right now.
              </Info>
            </th>
            <th class="w-24 px-2 pt-3 pb-2 text-right sm:px-4">Size</th>
            <th class="w-32 px-2 pt-3 pb-2 text-right sm:px-4">Bytes</th>
          </tr>
        </thead>
        <tbody class="border-t border-line [&>tr:first-child>td]:pt-3 [&>tr:last-child>td]:pb-3">
          <Show
            when={props.database.files.length > 0}
            fallback={
              <tr>
                <td class="px-4 py-3 text-[14px] text-muted sm:px-5" colspan={3}>
                  In memory, no files on disk.
                </td>
              </tr>
            }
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
          </Show>
        </tbody>
      </table>
    </div>
  );
}

function MessageTable(props: {
  title: string;
  hint: string;
  kinds: AdminStats["moblin"]["messages"]["sent"];
}) {
  return (
    <div class={[cardClass, "gap-0! p-0! sm:p-0!"]}>
      <table class="w-full">
        <thead>
          <tr class="text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">
            <th class="px-4 pt-3 pb-2 text-left sm:px-5">
              {props.title}
              <Info>{props.hint}</Info>
            </th>
            <th class="w-24 px-2 pt-3 pb-2 text-right sm:px-4">Messages</th>
            <th class="w-24 px-2 pt-3 pb-2 text-right sm:px-4">Bytes</th>
          </tr>
        </thead>
        <tbody class="border-t border-line [&>tr:first-child>td]:pt-3 [&>tr:last-child>td]:pb-3">
          <Show
            when={props.kinds.length > 0}
            fallback={
              <tr>
                <td class="px-4 py-3 text-[14px] text-muted sm:px-5" colspan={3}>
                  No messages yet.
                </td>
              </tr>
            }
          >
            <For keyed={false} each={props.kinds}>
              {(kind) => (
                <tr
                  class={
                    kind().kind === "invalid" || kind().kind === "response:error"
                      ? "text-amber-ink"
                      : ""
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
            </For>
          </Show>
        </tbody>
      </table>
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

function Part(props: { title: string; hint?: string; children: JSX.Element }) {
  return (
    <div class="flex flex-col gap-2">
      <h3 class="text-[17px] font-semibold text-ink-2">
        {props.title}
        <Show when={props.hint}>{(hint) => <Info>{hint()}</Info>}</Show>
      </h3>
      {props.children}
    </div>
  );
}

function Tile(props: { label: string; value: string; hint: string; attention?: boolean }) {
  return (
    <div class={[cardClass, "gap-1! p-5!"]}>
      <span
        class={[
          "font-display text-[32px] leading-none font-bold",
          { "text-amber": props.attention },
        ]}
      >
        {props.value}
      </span>
      <span class="self-start text-[15px] font-semibold text-ink-2">
        {props.label}
        <Info>{props.hint}</Info>
      </span>
    </div>
  );
}

function Status(props: { counters: Counters; problems: Problem[]; services: string }) {
  const issues = () => {
    const issues: string[] = [];
    for (const problem of props.problems) {
      const today = props.counters.sum(problem.matches).today;
      if (today > 0) {
        issues.push(`${problem.label}: ${plural(today, "time", "times")} today`);
      }
    }
    return issues;
  };

  return (
    <Show
      when={issues().length > 0}
      fallback={
        <div class="flex items-center gap-4 rounded-2xl border border-moss/40 bg-moss/10 px-6 py-5">
          <span class="flex size-11 shrink-0 items-center justify-center rounded-full bg-moss text-white">
            <Icon name="check" class="size-6" />
          </span>
          <div class="flex flex-col gap-0.5">
            <span class="font-display text-xl font-bold">No problems today</span>
            <span class="text-[15px] text-ink-2">
              Nothing failed on our side or at {props.services} since midnight UTC.
            </span>
          </div>
        </div>
      }
    >
      <div class="flex items-start gap-4 rounded-2xl border border-amber-line bg-amber-bg px-6 py-5 text-amber-ink">
        <span class="flex size-11 shrink-0 items-center justify-center rounded-full bg-amber text-page">
          <Icon name="warning" class="size-6" />
        </span>
        <div class="flex flex-col gap-1.5">
          <span class="font-display text-xl font-bold">
            {plural(issues().length, "problem", "problems")} today
          </span>
          <ul class="flex flex-col gap-0.5 text-[15px]">
            <For keyed={false} each={issues()}>
              {(issue) => <li>{issue()}</li>}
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
  detail: string;
  children: JSX.Element;
}) {
  return (
    <li class="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
      <Avatar picked={{ name: props.name, avatar: props.avatar }} />
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="truncate font-semibold">{props.name}</span>
        <span class="truncate text-[13px] text-muted">{props.detail}</span>
      </span>
      <span class="flex gap-4">{props.children}</span>
    </li>
  );
}

function Rows<T>(props: {
  title: string;
  hint?: string;
  empty: string;
  items: T[];
  children: (item: T) => JSX.Element;
}) {
  return (
    <div class="flex flex-col gap-2">
      <h3 class="text-[17px] font-semibold text-ink-2">
        {props.title}
        <Show when={props.hint}>{(hint) => <Info>{hint()}</Info>}</Show>
      </h3>
      <Show when={props.items.length > 0} fallback={<p class="text-muted">{props.empty}</p>}>
        <ul class={[cardClass, "gap-0! divide-y divide-line p-0! sm:p-0!"]}>
          <For each={props.items}>{(item) => props.children(item)}</For>
        </ul>
      </Show>
    </div>
  );
}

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
          name={person.name || person.login}
          avatar={person.avatar}
          detail={`${[person, ...linked]
            .map((person) => `${platformNames[person.platform]} ${person.login || person.userId}`)
            .join(", ")}, ${new Date(person.at * 1000).toLocaleString("en")}`}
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

  const action = (label: string, danger: boolean, task: () => Promise<void>) => (
    <button
      type="button"
      class={[
        "text-[15px] font-semibold hover:underline disabled:opacity-60",
        danger ? "text-danger" : "text-leaf",
      ]}
      disabled={busy()}
      onClick={() => void run(task)}
    >
      {label}
    </button>
  );

  return { busy, error, run, action };
}

function SignIn(props: {
  session: string;
  access: SignInAccess;
  onChange: (access: SignInAccess) => void;
}) {
  const { busy, error, run, action } = createActions();
  const change = (call: () => Promise<SignInAccess>) => async () => props.onChange(await call());

  return (
    <div class="flex flex-col gap-5">
      <div class={[cardClass, "flex-row! flex-wrap items-center justify-between gap-4! p-5!"]}>
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <span class="font-display text-xl font-bold">
            {props.access.restricted ? "Only allowed accounts" : "Everyone"}
          </span>
          <span class="text-[15px] text-ink-2">
            {props.access.restricted
              ? "The allowed accounts and the admins can sign in. Anyone else is turned away and waits below until you allow them."
              : "Anyone with a Twitch or Kick account can sign in and get a page. Limiting it the first time allows every account that exists then."}
          </span>
        </div>
        <button
          type="button"
          class={ghostButtonClass}
          disabled={busy()}
          onClick={() =>
            void run(change(() => restrictSignIn(props.session, !props.access.restricted)))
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
                change(() => allowSignIn(props.session, person)),
              )}
              {action(
                "Dismiss",
                true,
                change(() => dismissSignIn(props.session, person)),
              )}
            </>
          )}
        </People>
      </Show>
      <Show when={props.access.restricted || props.access.allowed.length > 0}>
        <People
          title="Allowed"
          hint="Twitch and Kick users who may sign in, with the identities linked to one account on one row. Removing one removes its linked identities too and signs its account out, while its page and Moblin keep working. Admins can always sign in."
          empty="No one is allowed but the admins."
          groups={props.access.allowed}
        >
          {(person) =>
            action(
              "Remove",
              true,
              change(() => removeSignIn(props.session, person)),
            )
          }
        </People>
      </Show>
    </div>
  );
}

const identitiesText = (account: AccountSummary) =>
  [
    ...(account.handle && account.handle !== account.name ? [`@${account.handle}`] : []),
    ...account.identities.map(
      (identity) => `${platformNames[identity.platform]} ${identity.login || identity.userId}`,
    ),
  ].join(", ");

function AccountRow(props: { account: AccountSummary; children: JSX.Element }) {
  return (
    <Row
      name={props.account.name || props.account.id}
      avatar={props.account.avatar}
      detail={identitiesText(props.account)}
    >
      {props.children}
    </Row>
  );
}

function Accounts(props: {
  session: string;
  premium: AccountSummary[];
  banned: AccountSummary[];
  verified: AccountSummary[];
  onPremium: (accounts: AccountSummary[]) => void;
  onBanned: (accounts: AccountSummary[]) => void;
  onVerified: (accounts: AccountSummary[]) => void;
}) {
  const [text, setText] = createSignal("");
  const [searched, setSearched] = createSignal<string | null>(null);
  const [found, setFound] = createSignal<AccountSummary[]>([]);
  const { busy, error, run, action } = createActions();

  const search = async (search: string) => {
    setFound(await searchAccounts(props.session, search));
    setSearched(search);
  };

  const [banning, setBanning] = createSignal<string | null>(null);

  const again = async () => {
    const last = searched();
    if (last !== null) {
      await search(last);
    }
  };

  const change = (account: AccountSummary, premium: boolean) => async () => {
    props.onPremium(await setAccountFlag(props.session, account.id, "premium", premium));
    await again();
  };

  const verify = (account: AccountSummary, verified: boolean) => async () => {
    props.onVerified(await setAccountFlag(props.session, account.id, "verified", verified));
    await again();
  };

  const ban = (account: AccountSummary, banned: boolean) => async () => {
    setBanning(null);
    props.onBanned(await setAccountFlag(props.session, account.id, "banned", banned));
    await again();
  };

  return (
    <div class="flex flex-col gap-5">
      <form
        class="flex flex-wrap gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void run(() => search(text().trim()));
        }}
      >
        <input
          type="search"
          value={text()}
          onInput={(event) => setText(event.currentTarget.value)}
          placeholder="Handle"
          aria-label="Handle"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          class={[inputClass, "min-w-0 flex-1"]}
        />
        <button type="submit" class={buttonClass} disabled={busy() || !text().trim()}>
          Search
        </button>
      </form>
      <Show when={error()}>{(error) => <Notice status>{error()}</Notice>}</Show>
      <Show when={searched()}>
        {(searched) => (
          <Rows
            title="Found"
            hint="Accounts whose handle contains the text. At most 20 are shown."
            empty={`No account matches ${searched()}.`}
            items={found()}
          >
            {(account) => (
              <AccountRow account={account}>
                <Show
                  when={!account.premium}
                  fallback={<span class="text-[15px] font-semibold text-muted">Premium</span>}
                >
                  {action("Make premium", false, change(account, true))}
                </Show>
                <Show
                  when={!account.verified}
                  fallback={<span class="text-[15px] font-semibold text-verified">Verified</span>}
                >
                  {action("Verify", false, verify(account, true))}
                </Show>
                <Show
                  when={!account.banned}
                  fallback={<span class="text-[15px] font-semibold text-danger">Banned</span>}
                >
                  <Show
                    when={banning() === account.id}
                    fallback={action("Ban", true, async () => {
                      setBanning(account.id);
                    })}
                  >
                    {action("Yes, ban", true, ban(account, true))}
                    {action("Cancel", false, async () => {
                      setBanning(null);
                    })}
                  </Show>
                </Show>
              </AccountRow>
            )}
          </Rows>
        )}
      </Show>
      <Rows
        title="Premium accounts"
        hint="They can add a banner image, pick any color and choose a font. Removing one keeps the banner, color and font it has and only stops new choices."
        empty="No one is premium."
        items={props.premium}
      >
        {(account) => (
          <AccountRow account={account}>
            {action("Remove", true, change(account, false))}
          </AccountRow>
        )}
      </Rows>
      <Rows
        title="Verified accounts"
        hint="Visitors see a blue check on their pages and by their name on the map of all streamers. It stays when they change their name, so remove it from an account that misuses it."
        empty="No one is verified."
        items={props.verified}
      >
        {(account) => (
          <AccountRow account={account}>
            {action("Remove", true, verify(account, false))}
          </AccountRow>
        )}
      </Rows>
      <Rows
        title="Banned accounts"
        hint="They can't sign in, their pages are not found, their places are off the map of all streamers, they take no payments and their Moblin can't connect. Everything they have is kept, so lifting the ban brings it back, but they have to sign in again."
        empty="No one is banned."
        items={props.banned}
      >
        {(account) => (
          <AccountRow account={account}>
            {action("Lift ban", false, ban(account, false))}
          </AccountRow>
        )}
      </Rows>
    </div>
  );
}

function Loaded(props: {
  stats: AdminStats;
  session: string;
  onSignIn: (access: SignInAccess) => void;
  onPremium: (premium: AccountSummary[]) => void;
  onBanned: (banned: AccountSummary[]) => void;
  onVerified: (verified: AccountSummary[]) => void;
}) {
  const counters = () => new Counters(props.stats.counters);
  const offered = () => providerRows.filter(({ slug }) => props.stats.server.integrations[slug]);
  const problems = () => problemsOf(offered());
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
        kind.deliveries,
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
    counters().step(
      `${kind.kind}TestDeliveries`,
      "Deliveries",
      "Test sends Moblin accepted.",
      kind.deliveries,
    ),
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

  const problemsToday = () =>
    problems().filter((problem) => counters().sum(problem.matches).today > 0).length;
  const today = (name: string) => counters().get(name).today;

  const server = () => props.stats.server;
  const limits = () => server().limits;

  const statuses = () =>
    Object.entries(server().requests.statuses)
      .map(([status, count]) => [Number(status), count] as const)
      .sort((a, b) => a[0] - b[0]);

  const serverErrors = () =>
    statuses().reduce((sum, [status, count]) => (status >= 500 ? sum + count : sum), 0);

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
  const percent = (share: number | null) => (share === null ? "–" : `${Math.round(share)}%`);

  const integrations = () =>
    [
      [
        "Twitch",
        "Twitch credentials, for profiles, the live status and sign in.",
        server().integrations.twitch,
      ],
      ["Kick", "Kick credentials, for signing in with Kick.", server().integrations.kick],
      ["PayPal", "PayPal partner credentials, for PayPal payments.", server().integrations.paypal],
      ["Stripe", "Stripe platform keys, for card payments.", server().integrations.stripe],
    ] as const;

  const accounts = () =>
    [
      ["Accounts", "Twitch users who have signed in to Moblin Cloud.", props.stats.accounts.total],
      ["Premium", "Signed in accounts with the premium features.", props.stats.accounts.premium],
      ["Verified", "Accounts shown with a blue check.", props.stats.accounts.verified],
      ...(props.stats.server.integrations.paypal
        ? [
            [
              "PayPal connected",
              "A PayPal merchant that can take payments.",
              props.stats.accounts.paypal,
            ],
          ]
        : []),
      ...(props.stats.server.integrations.stripe
        ? [
            [
              "Stripe connected",
              "A Stripe account that takes card payments.",
              props.stats.accounts.stripe,
            ],
          ]
        : []),
      [
        "Most travel places",
        "The travel places of the account with the most. An account takes at most 500, or 2000 when premium, and turns amber from 1800.",
        props.stats.places.most,
        props.stats.places.most >= 1800,
      ],
    ] as [string, string, number, boolean?][];

  const sections: (MenuItem & { shown: () => boolean })[] = [
    {
      id: "overview",
      label: "Overview",
      icon: "chart-bar",
      shown: () => true,
      status: () =>
        problemsToday() > 0
          ? { attention: true, text: `${plural(problemsToday(), "problem", "problems")} today` }
          : { on: true, text: "No problems" },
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
        const off = integrations().filter(([, , on]) => !on).length;
        return serverErrors() > 0
          ? { attention: true, text: plural(serverErrors(), "error", "errors") }
          : twitch().throttled > 0
            ? { attention: true, text: "Twitch rate limited" }
            : off > 0
              ? { attention: true, text: `${format(off)} off` }
              : { text: server().version };
      },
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
          <Status counters={counters()} problems={problems()} services={services()} />
          <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Tile
              label="Connected devices"
              value={format(props.stats.moblin.connectedDevices)}
              hint="Moblin devices with an open Moblin Cloud connection."
            />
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
            <Tile
              label="Database"
              value={formatBytes(props.stats.database.bytes)}
              hint={`${format(props.stats.database.bytes)} bytes on disk for the SQLite database and its WAL files. Per file under Server.`}
            />
          </div>
          <Part
            title="Problems"
            hint={`Failures on our side or at ${services()}, across all kinds of tips. Viewer mistakes and streamers being offline are not counted here.`}
          >
            <StepTable
              steps={problems().map((problem) => ({
                label: problem.label,
                hint: problem.hint,
                counts: counters().sum(problem.matches),
                failures: [],
                problem: true,
              }))}
            />
          </Part>
        </Section>
        <Section
          shown={active() === "accounts"}
          title="Accounts"
          hint="The counts are right now, not per day."
        >
          <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <For keyed={false} each={accounts()}>
              {(account) => (
                <Tile
                  label={account()[0]}
                  value={format(account()[2])}
                  hint={account()[1]}
                  attention={account()[3]}
                />
              )}
            </For>
          </div>
          <Part
            title="Sign in"
            hint="Who may sign in to the dashboard. Viewers signing in on a page are not affected."
          >
            <SignIn session={props.session} access={props.stats.signIn} onChange={props.onSignIn} />
          </Part>
          <Part
            title="Premium, verified and bans"
            hint="Find an account to give it the premium features, to verify it or to ban it, or take any of them away below."
          >
            <Accounts
              session={props.session}
              premium={props.stats.premium}
              banned={props.stats.banned}
              verified={props.stats.verified}
              onPremium={props.onPremium}
              onBanned={props.onBanned}
              onVerified={props.onVerified}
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
                  <Row
                    name={`${platformNames[admin.platform]} ${admin.userId}`}
                    avatar={null}
                    detail="Has not signed in."
                  >
                    {null}
                  </Row>
                }
              >
                {(account) => <AccountRow account={account()}>{null}</AccountRow>}
              </Show>
            )}
          </Rows>
        </Section>
        <Section shown={active() === "server"} title="Server" hint="The backend, right now.">
          <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Tile
              label="Version"
              value={server().version}
              hint="The release tag the backend image was built from, dev for local builds."
            />
            <Tile
              label="Uptime"
              value={formatDuration(Math.max(0, server().now - server().started))}
              hint={`Running since ${new Date(server().started * 1000).toLocaleString("en")}, the last deploy or restart.`}
            />
            <Tile
              label="Memory"
              value={server().memory === null ? "–" : formatBytes(server().memory ?? 0)}
              hint="Resident memory of the backend process."
            />
            <Tile
              label="CPU"
              value={server().cpu === null ? "–" : `${(server().cpu ?? 0).toFixed(1)}%`}
              hint={`CPU use of the backend process over the last minute, as a share of all ${server().cores} cores.`}
            />
            <Tile
              label="Memory limit"
              value={limits().memoryLimit === null ? "–" : formatBytes(limits().memoryLimit ?? 0)}
              hint="The most memory the backend may use before the operating system kills it: its container's limit, or all of the machine's memory when the container has none. Unknown outside Linux."
            />
            <Tile
              label="Open files"
              value={limits().openFiles === null ? "–" : format(limits().openFiles ?? 0)}
              hint="Files the backend process has open right now. Every connection is one: each viewer's and dashboard's event stream, each Moblin and the requests in flight, besides the database's files. Amber from 80% of the limit."
              attention={(limits().openFiles ?? 0) >= 0.8 * (limits().openFilesLimit ?? Infinity)}
            />
            <Tile
              label="Open files limit"
              value={
                limits().openFilesLimit === null ? "No limit" : format(limits().openFilesLimit ?? 0)
              }
              hint={`The most files, and so connections, the operating system lets the backend process have open at once. A connection over it is refused. This is the soft limit, and the hard limit it can be raised to is ${limits().openFilesHardLimit === null ? "unlimited" : format(limits().openFilesHardLimit ?? 0)}.`}
            />
            <Tile
              label="Threads limit"
              value={limits().tasksLimit === null ? "–" : format(limits().tasksLimit ?? 0)}
              hint={`The most threads and processes the backend's container may run, – when it has no limit or outside Linux. ${limits().tasks === null ? "How many it runs now is unknown." : `It runs ${format(limits().tasks ?? 0)} now.`}`}
            />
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
                    class={["size-2 rounded-full", integration()[2] ? "bg-leaf" : "bg-amber"]}
                    aria-hidden="true"
                  />
                  {integration()[0]}
                  <span
                    class={[
                      "font-mono text-[13px]",
                      integration()[2] ? "text-muted" : "text-amber-ink",
                    ]}
                  >
                    {integration()[2] ? "On" : "Off"}
                  </span>
                  <Info>{integration()[1]}</Info>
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
                      ? `${format(bucket.limit - bucket.remaining)} of the ${format(bucket.limit)} points Twitch allows, as of its last answer at ${new Date(bucket.seen * 1000).toLocaleString("en")}. The bucket is full again at ${new Date(bucket.reset * 1000).toLocaleString("en")}. Amber from 80%.`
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
            <Rows
              title="Connected now"
              hint="The 10 devices that connected last of the ones connected right now."
              empty="No Moblin is connected."
              items={props.stats.moblin.connected}
            >
              {(moblin) => (
                <AccountRow account={moblin.account}>
                  <span class="text-[13px] text-muted">
                    {`${moblin.device}, since ${new Date(moblin.since * 1000).toLocaleString("en")}`}
                  </span>
                </AccountRow>
              )}
            </Rows>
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

function Stats(props: { session: string; onSignOut: () => void }) {
  const [stats, setStats] = createSignal<AdminStats | null>(null);
  const [error, setError] = createSignal<string | null>(null);

  onSettled(() => {
    void (async () => {
      try {
        setStats(await fetchAdminOverview(props.session));
      } catch (error) {
        if (error instanceof BackendError && error.status === 401) {
          props.onSignOut();
          return;
        }
        setError(
          error instanceof BackendError && error.status === 403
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
              onPremium={(premium) => setStats((stats) => stats && { ...stats, premium })}
              onBanned={(banned) => setStats((stats) => stats && { ...stats, banned })}
              onVerified={(verified) => setStats((stats) => stats && { ...stats, verified })}
            />
          )}
        </Show>
      }
    >
      {(error) => <Notice status>{error()}</Notice>}
    </Show>
  );
}

export default function AdminView(props: { session: string; onSignOut: () => void }) {
  return <Stats session={props.session} onSignOut={props.onSignOut} />;
}
