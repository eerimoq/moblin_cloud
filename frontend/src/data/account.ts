import type { ToolCount } from "./toolCalls";
import { createSignal, onSettled } from "solid-js";
import { asset } from "../asset";
import { takeAppRequest } from "./apps";
import { BackendError, backendUrl, call, isSignedOut, post } from "./backend";
import { pages } from "./links";
import {
  type Identity,
  type Page,
  type Platform,
  type SignInPlatform,
  everySignInPlatform,
  type Provider,
  providerName,
  providers,
  type Settings,
} from "./remoteControl";
import { t } from "../i18n";
import type { Tally } from "./tally";
import { readStored, store } from "../storage";

export type Device = {
  id: string;
  name: string;
  connected: boolean;
  reconnecting: boolean;
  wheel: boolean;
  media: boolean;
  lastSeen: number | null;
  watchers: { name: string; avatar: string | null }[];
  tally: Tally | null;
};

export type Account = {
  name: string;
  handle: string;
  displayName: string | null;
  avatar: string | null;
  twitch: Identity | null;
  kick: Identity | null;
  google?: Identity | null;
  key: string | null;
  devices: Device[];
  settings: Settings;
  admin: boolean;
  premium: boolean;
  verified: boolean;
  autoClips: boolean;
  preview: boolean;
  goLive: boolean;
  editSettings: boolean;
  remoteControl: Access;
  secrets: boolean;
  assisting: Assisting[];
  twitchAssistants: Assistant[];
  kickAssistants: Assistant[];
};

export type Access = "none" | "view" | "control";

export type Assistant = {
  id: string;
  login: string;
  name: string;
  avatar: string | null;
  preview: boolean;
  goLive: boolean;
  editSettings: boolean;
  remoteControl: Access;
  secrets: boolean;
  aiApps: boolean;
  lastActive: number | null;
  lastRemoteControl: number | null;
};

export type Assisting = {
  id: string;
  platform: Platform;
  name: string;
  login: string;
  avatar: string | null;
  twitch: Identity | null;
  kick: Identity | null;
};

export type StatusItem = { message: string; ok?: boolean };

export type AudioLevel = { muted: object } | { unknown: object } | { value: { _0: number } };

export type TopLeftItem =
  | "stream"
  | "camera"
  | "mic"
  | "zoom"
  | "obs"
  | "events"
  | "chat"
  | "viewers";

export type TopRightItem =
  | "audioLevel"
  | "rtmpServer"
  | "remoteControl"
  | "gameController"
  | "bitrate"
  | "uptime"
  | "location"
  | "srtla"
  | "srtlaRtts"
  | "recording"
  | "replay"
  | "browserWidgets"
  | "moblink"
  | "djiDevices"
  | "systemMonitor";

type StatusGeneral = {
  batteryCharging?: boolean;
  batteryLevel?: number;
  flame?: "White" | "Yellow" | "Red";
  wiFiSsid?: string;
  isLive?: boolean;
  isRecording?: boolean;
  isMuted?: boolean;
};

type StatusTopRight = {
  audioInfo?: { audioLevel: AudioLevel; numberOfAudioChannels: number };
  bitrateInfo?: { bitsPerSecond: number; totalBytes: number };
  bondingInfo?: { name: string; bytesPerSecond: number; rtt?: number }[];
} & Partial<Record<TopRightItem, StatusItem>>;

export type DeviceStatus = {
  general: StatusGeneral;
  topLeft: Partial<Record<TopLeftItem, StatusItem>>;
  topRight: StatusTopRight;
};

export type Named = { id: string; name: string };

export type DeviceSettings = {
  streams: Named[];
  currentStreamId?: string;
  scenes: Named[];
  autoSceneSwitchers?: Named[];
  bitratePresets: { id: string; bitrate: number }[];
  mics: Named[];
  srt: {
    connectionPrioritiesEnabled: boolean;
    connectionPriorities: { id: string; name: string; priority: number; enabled: boolean }[];
  };
  moblinCloud?: {
    alertsWidgetId?: string;
    wheelOfLuckWidgetId?: string;
    mediaShareWidgetId?: string;
  };
  tips?: DeviceSettings["moblinCloud"];
  zoomPresets?: { front: ZoomPreset[]; back: ZoomPreset[] };
};

type ZoomPreset = Named & { x: number };

export type DeviceState = {
  scene?: string;
  autoSceneSwitcher?: { id?: string };
  mic?: string;
  bitrate?: string;
  zoom?: number;
  zoomPreset?: string;
  zoomCamera?: { position: "front" | "back" | "other"; minX: number; maxX: number };
  streaming?: boolean;
  recording?: boolean;
  previewStream?: boolean;
  muted?: boolean;
  stealthMode?: boolean;
  torchOn?: boolean;
  torchLevel?: number;
  batteryCharging?: boolean;
  gimbalTracking?: boolean;
  filters?: unknown[];
  macros?: { id: string; name: string; running: boolean }[];
  gimbalPresets?: Named[];
};

export type Sample = {
  at: number;
  bitrate: number | null;
  totalBytes: number | null;
  bonding: { name: string; bytesPerSecond: number; rtt: number | null }[];
};

export type TrafficDirection = { messages: number; bytes: number };

export type DeviceTraffic = { sent: TrafficDirection; received: TrafficDirection };

export type DeviceSnapshot = {
  name: string;
  connected: boolean;
  status: DeviceStatus;
  state: DeviceState;
  settings: DeviceSettings | null;
  traffic: DeviceTraffic | null;
};

export type StatusUpdate = {
  general: StatusGeneral | null;
  topLeft: DeviceStatus["topLeft"] | null;
  topRight: StatusTopRight | null;
  sample: Sample | null;
  traffic: DeviceTraffic;
};

export type Control =
  | { setRecord: { on: boolean } }
  | { setLive: { on: boolean } }
  | { setMute: { on: boolean } }
  | { setStealthMode: { on: boolean } }
  | { setTorch: { on: boolean; level?: number } }
  | { setZoom: { x: number } }
  | { setZoomPreset: { id: string } }
  | { setStream: { id: string } }
  | { setScene: { id: string } }
  | { setBitratePreset: { id: string } }
  | { setMic: { id: string } }
  | { setSrtConnectionPriority: { id: string; priority: number; enabled: boolean } }
  | { setSrtConnectionPrioritiesEnabled: { enabled: boolean } }
  | { reloadBrowserWidgets: object }
  | { instantReplay: object }
  | { setAutoSceneSwitcher: { id?: string } }
  | { setPreviewStream: { on: boolean } }
  | { setFilter: { filter: Record<MoblinFilter, object>; on: boolean } }
  | { triggerReaction: { reaction: Record<MoblinReaction, object> } }
  | { startMacro: { id: string } }
  | { stopMacro: { id: string } }
  | { setGimbalTracking: { on: boolean } }
  | { sendMessage: { text: string } }
  | { setMoblinCloudAlertsWidget: { id?: string } }
  | { setMoblinCloudWheelOfLuckWidget: { id?: string } }
  | { setTipsMediaShareWidget: { id?: string } }
  | { skipMediaShare: object }
  | { showTally: Tally }
  | { hideTally: object }
  | EditorControl;

type EditorControl =
  | { getScenes: object }
  | { getWidgets: object }
  | { getVideoSources: object }
  | { getAlertsMediaGallery: object }
  | { getEditorOptions: object }
  | { createScene: { scene: object } }
  | { updateScene: { scene: object } }
  | { deleteScene: { id: string } }
  | { createWidget: { widget: object; sceneIds: string[] } }
  | { updateWidget: { widget: object } }
  | { deleteWidget: { id: string } }
  | { setScoreboardPlayers: { players: object[] } }
  | { getVideoSourceSnapshot: { id: string } }
  | { getStream: { id: string } }
  | { createStream: { stream: object } }
  | { updateStream: { stream: object } }
  | { deleteStream: { id: string } }
  | { getChat: object }
  | { updateChat: { chat: object } }
  | { getAudio: object }
  | { updateAudio: { audio: object } }
  | { getDisplay: object }
  | { updateDisplay: { display: object } }
  | { getCamera: object }
  | { updateCamera: { camera: object } }
  | { getLocation: object }
  | { updateLocation: { location: object } }
  | { resetLocationData: { split: boolean } }
  | { getIngests: object }
  | { updateIngests: { ingests: object } }
  | { getMacros: object }
  | { createMacro: { macro: object } }
  | { updateMacro: { macro: object } }
  | { deleteMacro: { id: string } }
  | { setMacrosOrder: { ids: string[] } };

export type MoblinFilter =
  | "pixellate"
  | "movie"
  | "grayScale"
  | "sepia"
  | "triple"
  | "twin"
  | "fourThree"
  | "crt"
  | "pinch"
  | "whirlpool"
  | "poll"
  | "blurFaces"
  | "privacy"
  | "beauty"
  | "moblinInMouth"
  | "cameraMan";

export type MoblinReaction =
  | "fireworks"
  | "balloons"
  | "hearts"
  | "confetti"
  | "lasers"
  | "rain"
  | "glasses"
  | "sparkle"
  | "pope"
  | "pizzaChef"
  | "clown"
  | "poop"
  | "dragon"
  | "megaCook"
  | "swarmIt";

export type Recent = {
  id: string;
  at: number;
  user: string;
  amount: number;
  currency: string;
  message?: string;
  spins?: number;
  effect?: string;
  video?: string;
  title?: string;
  link?: string;
  tier?: number;
  kickSubscriber?: boolean;
  provider?: "paypal" | "stripe";
  status: "delivered" | "waiting" | "held";
  outcome?: "finished" | "skipped" | "failedToStart" | "timedOut";
  devices?: { name: string; received: boolean }[];
};

export type RecentKind = "tip" | "spin" | "effect" | "media";

export const recentKinds: RecentKind[] = ["tip", "spin", "effect", "media"];

export type QueuedMedia = {
  id: string;
  at: number;
  user: string;
  message?: string;
  video: string;
  start: number;
  seconds: number;
  title: string;
  platform: "youtube" | "twitch";
  link?: string;
  thumbnail?: string;
  amount?: number;
  currency?: string;
  tier?: number;
  kickSubscriber?: boolean;
};

export type MediaQueue = {
  device: string | null;
  paused: boolean;
  playing: QueuedMedia | null;
  queued: QueuedMedia[];
  held: QueuedMedia[];
};

export type RecentList = { items: Recent[]; more: boolean };

export type SignInPerson = {
  platform: SignInPlatform;
  userId: string;
  login: string;
  name: string;
  avatar: string | null;
  at: number;
};

export type SignInAccess = {
  restricted: boolean;
  allowed: SignInPerson[][];
  requests: SignInPerson[];
};

export type AccountSummary = {
  id: string;
  name: string;
  handle: string;
  avatar: string | null;
  identities: { platform: SignInPlatform; userId: string; login: string }[];
  premium: boolean;
  banned: boolean;
  verified: boolean;
  signedUp: number;
  lastUsed: number;
};

export type AccountCounts = {
  total: number;
  paypal: number;
  stripe: number;
  premium: number;
  verified: number;
};

export type AdminStats = {
  server: {
    version: string;
    started: number;
    now: number;
    memory: number | null;
    cpu: number | null;
    cores: number;
    limits: {
      openFiles: number | null;
      openFilesLimit: number | null;
      openFilesHardLimit: number | null;
      memoryLimit: number | null;
    };
    integrations: {
      twitch: boolean;
      kick: boolean;
      google?: boolean;
      paypal: boolean;
      stripe: boolean;
    };
    requests: {
      total: number;
      statuses: Record<string, number>;
      endpoints: {
        method: string;
        path: string;
        total: number;
        statuses: Record<string, number>;
      }[];
    };
    twitchRateLimit: {
      bucket: { limit: number; remaining: number; reset: number; seen: number } | null;
      peak: number;
      requests: number;
      throttled: number;
    };
  };
  accounts: AccountCounts;
  places: { most: number };
  moblin: {
    connectedDevices: number;
    messages: Record<"sent" | "received", { kind: string; messages: number; bytes: number }[]>;
    connected: { account: AccountSummary; device: string; since: number }[];
  };
  pending: { orders: number; deliveries: number };
  database: {
    bytes: number;
    files: { name: string; bytes: number }[];
    tables: { name: string; rows: number }[];
  };
  counters: { name: string; today: number; week: number; total: number }[];
  toolCalls: { done: number; failed: Record<string, number>; tools: ToolCount[] };
  apps: { total: number; accounts: number; recent: number };
  signIn: SignInAccess;
  banned: AccountSummary[];
  admins: { platform: SignInPlatform; userId: string; account: AccountSummary | null }[];
};

const sessionKey = "session";

export const readSession = () => readStored(sessionKey);

const saveSession = (session: string | null) => store(sessionKey, session);

export type SignInFailure = "failed" | "refused" | "banned";

const signInFailures = new Map<string, SignInFailure>([
  ["signInFailed", "failed"],
  ["signInRefused", "refused"],
  ["signInBanned", "banned"],
]);

const signInSectionKey = "signInSection";

export function keepSectionOverSignIn(section = location.hash) {
  try {
    sessionStorage.setItem(signInSectionKey, section);
  } catch {}
}

function takeSignInSection() {
  try {
    const section = sessionStorage.getItem(signInSectionKey) ?? "";
    sessionStorage.removeItem(signInSectionKey);
    return /^#[a-z]+$/.test(section) ? section : "";
  } catch {
    return "";
  }
}

const replaceHash = (hash: string) =>
  history.replaceState(null, "", `${location.pathname}${location.search}${hash}`);

function takeSignInResult() {
  const hash = location.hash.slice(1);
  const params = new URLSearchParams(hash);
  const session = params.get("session");
  const link = params.get("link");
  const failed = signInFailures.get(hash) ?? null;
  const linkFailed = hash === "linkFailed";
  const section = takeSignInSection();
  if (link || linkFailed) {
    replaceHash("#linked");
  } else if (session) {
    replaceHash(section);
  } else if (failed) {
    replaceHash("");
  }
  return { session, failed, link, linkFailed };
}

type ServerConfig = {
  signIn: Record<SignInPlatform, boolean>;
  signInRestricted?: boolean;
  payments: Record<Provider, boolean>;
};

const everything: ServerConfig = {
  signIn: { twitch: true, kick: true, google: true },
  payments: { paypal: true, stripe: true },
};

const [answeredConfig, setAnsweredConfig] = createSignal<ServerConfig | null>(null);
let configAsked = false;

function serverConfig() {
  if (!configAsked) {
    configAsked = true;
    call<ServerConfig>("/config").then(setAnsweredConfig, () => setAnsweredConfig(everything));
  }
  return answeredConfig();
}

export const signInPlatforms = () =>
  everySignInPlatform.filter((platform) => serverConfig()?.signIn[platform]);

export const noSignInPlatforms = () => serverConfig() !== null && signInPlatforms().length === 0;

export const anyoneCanSignIn = () =>
  signInPlatforms().length > 0 && !serverConfig()?.signInRestricted;

export const paymentProviders = () =>
  providers.filter((provider) => (serverConfig() ?? everything).payments[provider]);

export function paymentProvidersText() {
  const offered = paymentProviders();
  return offered.length === 1 ? providerName(offered[0]) : t("PayPal or Stripe");
}

export const signInUrl = (platform: SignInPlatform) => `${backendUrl}/auth/${platform}/login`;

const linkVerifierKey = "linkVerifier";

const base64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

export async function startLink(platform: SignInPlatform) {
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64Url(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))),
  );
  sessionStorage.setItem(linkVerifierKey, verifier);
  location.assign(`${signInUrl(platform)}?${new URLSearchParams({ link: challenge })}`);
}

function takeLinkVerifier() {
  const verifier = sessionStorage.getItem(linkVerifierKey);
  sessionStorage.removeItem(linkVerifierKey);
  return verifier;
}

export type LinkResult = { linked: true } | { linked: false; error: string | null };

export function createAccountSession() {
  serverConfig();
  const [session, setSession] = createSignal<{ session: string; account: Account } | null>(null);
  const [loading, setLoading] = createSignal(true);
  const [signInFailed, setSignInFailed] = createSignal<SignInFailure | null>(null);
  const [linkResult, setLinkResult] = createSignal<LinkResult | null>(null);

  onSettled(() => {
    void (async () => {
      const result = takeSignInResult();
      if (result.session) {
        saveSession(result.session);
        const request = takeAppRequest();
        if (request) {
          location.replace(`${asset(pages.connect)}#request=${request}`);
          return;
        }
      }
      setSignInFailed(result.failed);
      const verifier = result.link || result.linkFailed ? takeLinkVerifier() : null;
      if (result.linkFailed || (result.link && verifier === null)) {
        setLinkResult({ linked: false, error: null });
      }
      const stored = readSession();
      if (stored) {
        try {
          let account = await fetchAccount(stored);
          if (result.link && verifier !== null) {
            try {
              account = await linkAccount(stored, result.link, verifier);
              setLinkResult({ linked: true });
            } catch (error) {
              setLinkResult({
                linked: false,
                error: error instanceof BackendError && error.message ? error.message : null,
              });
            }
          }
          setSession({ session: stored, account });
        } catch (error) {
          if (isSignedOut(error)) {
            saveSession(null);
          }
        }
      }
      setLoading(false);
    })();
  });

  const signOut = () => {
    saveSession(null);
    setSession(null);
  };

  const signOutAll = async () => {
    const current = session();
    if (current) {
      try {
        await signOutEverywhere(current.session);
      } catch {}
    }
    signOut();
  };

  return { session, loading, signInFailed, linkResult, signOut, signOutAll };
}

const accountPath = (page?: string) =>
  page === undefined ? "/account" : `/account/pages/${encodeURIComponent(page)}`;

export const postRickRoll = (session: string, page: string) =>
  call<void>(`${accountPath(page)}/rick-rolls`, session, post());

export const fetchAccount = (session: string, page?: string) =>
  call<Account>(accountPath(page), session);

export const fetchAdminOverview = (session: string) => call<AdminStats>("/admin/overview", session);

export const restrictSignIn = (session: string, restricted: boolean) =>
  call<SignInAccess>("/admin/sign-in", session, post({ restricted }));

const personPath = (person: SignInPerson) =>
  `${person.platform}/${encodeURIComponent(person.userId)}`;

export const allowSignIn = (session: string, person: SignInPerson) =>
  call<SignInAccess>(`/admin/sign-in/allowed/${personPath(person)}`, session, post());

export const removeSignIn = (session: string, person: SignInPerson) =>
  call<SignInAccess>(`/admin/sign-in/allowed/${personPath(person)}/remove`, session, post());

export const dismissSignIn = (session: string, person: SignInPerson) =>
  call<SignInAccess>(`/admin/sign-in/requests/${personPath(person)}/remove`, session, post());

export const searchAccounts = (session: string, search: string) =>
  call<AccountSummary[]>(`/admin/accounts?${new URLSearchParams({ search })}`, session);

export type AccountFlag = "premium" | "verified";

export type AccountOrder = "signedUp" | "lastUsed";

export const listAccounts = (
  session: string,
  offset: number,
  order: AccountOrder,
  only?: AccountFlag,
) =>
  call<AccountSummary[]>(
    `/admin/accounts?${new URLSearchParams({ offset: `${offset}`, order, ...(only && { only }) })}`,
    session,
  );

export const setAccountFlag = (session: string, id: string, flag: AccountFlag, on: boolean) =>
  call<AccountCounts>(
    `/admin/accounts/${encodeURIComponent(id)}/${flag}`,
    session,
    post({ [flag]: on }),
  );

export const setAccountBanned = (session: string, id: string, banned: boolean) =>
  call<AccountSummary[]>(
    `/admin/accounts/${encodeURIComponent(id)}/banned`,
    session,
    post({ banned }),
  );

export const pageEventsUrl = (page: string) => `${backendUrl}${accountPath(page)}/events`;

export const fetchRecent = (session: string, page: string, limit: number) =>
  call<Record<RecentKind, RecentList>>(
    `${accountPath(page)}/recent?${new URLSearchParams({ limit: String(limit) })}`,
    session,
  );

export const fetchMoreRecent = (
  session: string,
  page: string,
  kind: RecentKind,
  limit: number,
  before?: string,
) =>
  call<RecentList>(
    `${accountPath(page)}/recent?${new URLSearchParams({ kind, limit: String(limit), ...(before ? { before } : {}) })}`,
    session,
  );

export const resendRecent = (session: string, id: string, page: string) =>
  call<object>(`${accountPath(page)}/recent/${encodeURIComponent(id)}/resend`, session, post());

export const fetchMediaQueue = (session: string, page: string) =>
  call<MediaQueue>(`${accountPath(page)}/media`, session);

export const pauseMedia = (session: string, on: boolean, page: string) =>
  call<object>(`${accountPath(page)}/media/pause`, session, post({ on }));

export const decideMedia = (session: string, id: string, approve: boolean, page: string) =>
  call<object>(
    `${accountPath(page)}/media/${encodeURIComponent(id)}/${approve ? "approve" : "reject"}`,
    session,
    post(),
  );

export const fetchMonitorLayout = (session: string, page: string) =>
  call<{ layout: unknown }>(`${accountPath(page)}/monitor`, session);

export const saveMonitorLayout = (session: string, page: string, layout: object) =>
  call<void>(`${accountPath(page)}/monitor`, session, { ...post({ layout }), keepalive: true });

export const addAssistant = (session: string, platform: Platform, username: string) =>
  call<Account>(`/account/assistants/${platform}`, session, post({ username }));

const assistantCall = (
  session: string,
  platform: Platform,
  assistant: string,
  action: string,
  body?: object,
) =>
  call<Account>(
    `/account/assistants/${platform}/${encodeURIComponent(assistant)}/${action}`,
    session,
    post(body),
  );

export const removeAssistant = (session: string, platform: Platform, assistant: string) =>
  assistantCall(session, platform, assistant, "remove");

export const setAssistantPermission = (
  session: string,
  platform: Platform,
  assistant: string,
  permission: "preview" | "go-live" | "edit-settings" | "secrets" | "ai-apps",
  on: boolean,
) => assistantCall(session, platform, assistant, permission, { on });

export const setAssistantRemoteControl = (
  session: string,
  platform: Platform,
  assistant: string,
  access: Access,
) => assistantCall(session, platform, assistant, "remote-control", { access });

const linkAccount = (session: string, token: string, verifier: string) =>
  call<Account>("/account/link", session, post({ token, verifier }));

export const unlinkAccount = (session: string, platform: SignInPlatform) =>
  call<Account>(`/account/unlink/${platform}`, session, post());

export const saveNames = (session: string, handle: string, displayName: string) =>
  call<Account>("/account/names", session, post({ handle, displayName }));

const signOutEverywhere = (session: string) => call<void>("/account/sign-out", session, post());

export const deleteAccount = (session: string) => call<void>("/account/delete", session, post());

export const newMoblinKey = (session: string) => call<Account>("/account/key", session, post());

export const renameDevice = (session: string, device: string, name: string) =>
  call<Account>(`/account/devices/${encodeURIComponent(device)}/name`, session, post({ name }));

export const removeDevice = (session: string, device: string) =>
  call<Account>(`/account/devices/${encodeURIComponent(device)}/remove`, session, post());

const devicePath = (page: string, device: string) =>
  `${accountPath(page)}/devices/${encodeURIComponent(device)}`;

export const deviceEventsUrl = (page: string, device: string) =>
  `${backendUrl}${devicePath(page, device)}/events`;

export const devicePreviewUrl = (page: string, device: string) =>
  `${backendUrl}${devicePath(page, device)}/preview`;

export const controlDevice = <T = object>(
  session: string,
  page: string,
  device: string,
  control: Control,
) => call<T>(`${devicePath(page, device)}/control`, session, post(control));

export const connectPayPal = async (session: string) =>
  (await call<{ url: string }>("/account/paypal/connect", session, post())).url;

export const checkPayPal = (session: string) =>
  call<Settings>("/account/paypal/check", session, post());

export const disconnectPayPal = (session: string) =>
  call<Settings>("/account/paypal/disconnect", session, post());

export const stripeCountries = [
  "AE",
  "AT",
  "AU",
  "BE",
  "BG",
  "BR",
  "CA",
  "CH",
  "CY",
  "CZ",
  "DE",
  "DK",
  "EE",
  "ES",
  "FI",
  "FR",
  "GB",
  "GI",
  "GR",
  "HK",
  "HR",
  "HU",
  "IE",
  "IT",
  "JP",
  "LI",
  "LT",
  "LU",
  "LV",
  "MT",
  "MX",
  "MY",
  "NL",
  "NO",
  "NZ",
  "PL",
  "PT",
  "RO",
  "SE",
  "SG",
  "SI",
  "SK",
  "TH",
  "US",
];

export const connectStripe = async (session: string, country: string) =>
  (await call<{ url: string }>("/account/stripe/connect", session, post({ country }))).url;

export const checkStripe = (session: string) =>
  call<Settings>("/account/stripe/check", session, post());

export const disconnectStripe = (session: string) =>
  call<Settings>("/account/stripe/disconnect", session, post());

export const uploadImage = (session: string, image: File, page: string) =>
  call<Settings>(`${accountPath(page)}/image`, session, {
    method: "POST",
    headers: { "content-type": image.type || "application/octet-stream" },
    body: image,
  });

export const removeImage = (session: string, page: string) =>
  call<Settings>(`${accountPath(page)}/image/remove`, session, post());

export type SettingsChanges = Page &
  Pick<
    Settings,
    "currency" | "tips" | "spin" | "effects" | "subSpins" | "subEffects" | "media" | "subMedia"
  >;

export const sendTest = (
  session: string,
  kind: RecentKind,
  body: { message?: string; effect?: string; url?: string; start?: number; seconds?: number },
  page: string,
) => call<object>(`${accountPath(page)}/test/${kind}`, session, post(body));

export const saveAccountSettings = (session: string, settings: SettingsChanges, page: string) =>
  call<Settings>(
    `${accountPath(page)}/settings`,
    session,
    post({
      currency: settings.currency,
      tips: settings.tips,
      spin: settings.spin,
      effects: settings.effects,
      subSpins: settings.subSpins,
      subEffects: settings.subEffects,
      media: settings.media,
      subMedia: settings.subMedia,
      message: settings.message,
      accent: settings.accent,
      font: settings.font,
    }),
  );
