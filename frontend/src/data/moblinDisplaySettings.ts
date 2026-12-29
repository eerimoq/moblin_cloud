import { idOf, merged, mergedList, rgb, type RgbColor } from "./moblinSettings";
import type { DeviceState } from "./account";
import { t } from "../i18n";

export type ZoomAndSceneButtonsLayout =
  | "Stacked"
  | "One row"
  | "Vertical zoom"
  | "Vertical scenes"
  | "Vertical";

export type ExternalDisplayContent = "Stream" | "Clean stream" | "Chat" | "Mirror";

export type QuickButton = {
  id: string;
  type: string;
  enabled: boolean;
  backgroundColor: RgbColor;
  page: number;
};

export type NetworkInterfaceName = { id: string; interfaceName: string; name: string };

export type SettingsShow = {
  stream: boolean;
  cameras: boolean;
  microphone: boolean;
  zoom: boolean;
  obsStatus: boolean;
  events: boolean;
  chat: boolean;
  viewers: boolean;
  audioLevel: boolean;
  cpu: boolean;
  location: boolean;
  rtmpSpeed: boolean;
  moblink: boolean;
  remoteControl: boolean;
  moblinCloud: boolean;
  djiDevices: boolean;
  gameController: boolean;
  speed: boolean;
  uptime: boolean;
  bonding: boolean;
  bondingRtts: boolean;
  catPrinter: boolean;
  heartRateDevice: boolean;
  zoomPresets: boolean;
  zoomSlider: boolean;
};

export type SettingsDisplay = {
  quickButtons: {
    enableScroll: boolean;
    twoColumns: boolean;
    bigButtons: boolean;
    showName: boolean;
  };
  buttons: QuickButton[];
  streamButtonColor: RgbColor;
  show: SettingsShow;
  bigAudioLevelMeter: boolean;
  zoomAndSceneButtonsLayout: ZoomAndSceneButtonsLayout;
  zoomAndSceneBigButtons: boolean;
  externalDisplayContent: ExternalDisplayContent;
  networkInterfaceNames: NetworkInterfaceName[];
  lowBitrateWarning: boolean;
  startStopRecordingConfirmations: boolean;
  vibrate: boolean;
  autoRotateToPortrait: boolean;
  portrait: boolean;
  portraitVideoOffsetFromTop: number;
};

export const controlBarPages = 5;

export const defaultQuickButtonColor = (): RgbColor => rgb(63, 63, 63);

export const defaultStreamButtonColor = (): RgbColor => rgb(255, 59, 48);

const defaultQuickButton = (id: string): QuickButton => ({
  id,
  type: "Unknown",
  enabled: true,
  backgroundColor: defaultQuickButtonColor(),
  page: 1,
});

export const defaultDisplay = (): SettingsDisplay => ({
  quickButtons: { enableScroll: true, twoColumns: true, bigButtons: false, showName: true },
  buttons: [],
  streamButtonColor: defaultStreamButtonColor(),
  show: {
    stream: false,
    cameras: false,
    microphone: false,
    zoom: false,
    obsStatus: true,
    events: true,
    chat: true,
    viewers: true,
    audioLevel: true,
    cpu: false,
    location: false,
    rtmpSpeed: true,
    moblink: true,
    remoteControl: true,
    moblinCloud: true,
    djiDevices: true,
    gameController: true,
    speed: true,
    uptime: true,
    bonding: true,
    bondingRtts: false,
    catPrinter: true,
    heartRateDevice: true,
    zoomPresets: true,
    zoomSlider: false,
  },
  bigAudioLevelMeter: false,
  zoomAndSceneButtonsLayout: "Stacked",
  zoomAndSceneBigButtons: false,
  externalDisplayContent: "Stream",
  networkInterfaceNames: [],
  lowBitrateWarning: true,
  startStopRecordingConfirmations: true,
  vibrate: false,
  autoRotateToPortrait: false,
  portrait: false,
  portraitVideoOffsetFromTop: 0,
});

export const normalizeDisplay = (raw: Record<string, unknown>): SettingsDisplay => ({
  ...merged(defaultDisplay(), raw),
  buttons: mergedList(raw.buttons, (button, index) =>
    defaultQuickButton(idOf(button, `button:${index}`)),
  ),
  networkInterfaceNames: mergedList(raw.networkInterfaceNames, (name, index) => ({
    id: idOf(name, `networkInterfaceName:${index}`),
    interfaceName: "",
    name: "",
  })),
});

export const zoomAndSceneButtonsLayouts: { id: ZoomAndSceneButtonsLayout; name: string }[] = [
  { id: "Stacked", name: t("Stacked") },
  { id: "One row", name: t("One row") },
  { id: "Vertical zoom", name: t("Vertical zoom") },
  { id: "Vertical scenes", name: t("Vertical scenes") },
  { id: "Vertical", name: t("Vertical") },
];

export const externalDisplayContents: { id: ExternalDisplayContent; name: string }[] = [
  { id: "Stream", name: t("Stream") },
  { id: "Clean stream", name: t("Clean stream") },
  { id: "Chat", name: t("Chat") },
  { id: "Mirror", name: t("Mirror") },
];

const quickButtonNames: Record<string, string> = {
  Unknown: t("Unknown"),
  Torch: t("Torch"),
  Mute: t("Mute"),
  Live: t("Stream"),
  Mic: t("Mic"),
  Record: t("Record"),
  Snapshot: t("Snapshot"),
  Widgets: t("Scene widgets"),
  "Widget controls": t("Widget controls"),
  "Local overlays": t("Local overlays"),
  "Black screen": t("Stealth mode"),
  Chat: t("Chat"),
  Bitrate: t("Bitrate"),
  Browser: t("Browser"),
  Draw: t("Draw"),
  Poll: t("Poll"),
  Pinch: t("Pinch"),
  Whirlpool: t("Whirlpool"),
  "Blur faces": t("Blur faces"),
  Privacy: t("Blur background"),
  "Blur text": t("Blur text"),
  Movie: t("Movie"),
  "4:3": t("4:3"),
  CRT: t("CRT"),
  Pixellate: t("Pixellate"),
  "Gray scale": t("Gray scale"),
  Sepia: t("Sepia"),
  Triple: t("Triple"),
  Twin: t("Twin"),
  "Moblin in mouth": t("Moblin in mouth"),
  "Camera man": t("Camera man"),
  "Beauty filter": t("Beauty"),
  LUTs: t("LUTs"),
  OBS: t("OBS"),
  Remote: t("Remote"),
  Replay: t("Replay"),
  "Instant replay": t("Instant replay"),
  "DJI devices": t("DJI devices"),
  GoPro: t("GoPro"),
  "Interactive chat": t("Scrollable chat"),
  "Auto scene switcher": t("Auto scene switcher"),
  "Lock screen": t("Lock screen"),
  Image: t("Camera"),
  "Camera preview": t("Camera preview"),
  Stream: t("Switch stream"),
  Grid: t("Grid"),
  "Camera level": t("Camera level"),
  Workout: t("Workout"),
  "Skip current TTS": t("Skip current TTS"),
  "Pause TTS": t("Pause TTS"),
  Moderation: t("Moderation"),
  "Predefined messages": t("Predefined messages"),
  "Stream marker": t("Stream marker"),
  Navigation: t("Navigation"),
  "Reload browser widgets": t("Reload browser widgets"),
  Portrait: t("Portrait"),
  "Connection priorities": t("Connection priorities"),
  "Video preview": t("Video preview"),
  "Interactive browser widgets": t("Interactive browser widgets"),
  Macros: t("Macros"),
  "Gimbal tracking": t("Gimbal tracking"),
  "Preview stream": t("Preview stream"),
  "Photo shoot": t("Photo shoot"),
  "Scene editor": t("Scene editor"),
  "Sound board": t("Sound board"),
  Reactions: t("Reactions"),
};

export const quickButtonName = (type: string) => quickButtonNames[type] ?? type;

const quickButtonStates: Record<string, keyof DeviceState> = {
  Torch: "torchOn",
  Mute: "muted",
  Record: "recording",
  "Black screen": "stealthMode",
  "Preview stream": "previewStream",
  "Gimbal tracking": "gimbalTracking",
};

export const quickButtonIsOn = (type: string, state: DeviceState) => {
  const key = quickButtonStates[type];
  return key !== undefined && state[key] === true;
};

export const quickButtonsOnPage = (buttons: QuickButton[], page: number) =>
  buttons.filter((button) => button.page === page).reverse();
