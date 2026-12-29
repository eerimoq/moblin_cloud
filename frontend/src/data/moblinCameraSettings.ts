import { idOf, merged, mergedList, rgb, type RgbColor } from "./moblinSettings";
import type { DeviceState } from "./account";
import { t } from "../i18n";

export type VideoStabilizationMode =
  | "Off"
  | "Standard"
  | "Cinematic"
  | "Cinematic extended enhanced";

export type MirrorFrontCamera = "Stream and screen" | "Screen only" | "Off";

export type ColorSpace = "Standard RGB" | "P3 D65" | "HLG BT2020" | "Apple Log" | "Apple Log 2";

export type CameraPosition = "back" | "front";

export type ZoomPreset = { id: string; name: string; x: number };

export type ZoomSwitchTo = { enabled: boolean; x: number };

export type ColorLut = { id: string; type: string; name: string };

export type SettingsCamera = {
  zoom: {
    speed: number;
    back: ZoomPreset[];
    front: ZoomPreset[];
    switchToBack: ZoomSwitchTo;
    switchToFront: ZoomSwitchTo;
    backgroundColor: RgbColor;
  };
  tapToFocus: boolean;
  videoStabilizationMode: VideoStabilizationMode;
  color: {
    space: ColorSpace;
    lutEnabled: boolean;
    lut: string;
    bundledLuts: ColorLut[];
    diskLutsCube: ColorLut[];
    diskLutsPng: ColorLut[];
  };
  mirrorFrontCamera: MirrorFrontCamera;
  alwaysAttachCameraPreview: boolean;
  alwaysAttachPhotoShoot: boolean;
  controlsEnabled: boolean;
  fixedHorizon: boolean;
};

export const minimumZoomPresetX = 0.5;

export const defaultZoomBackgroundColor = (): RgbColor => rgb(142, 142, 147, 0.6);

export const zoomPresetName = (x: number) => `${x.toFixed(1).replace(".0", "")}x`;

export const newZoomPreset = (id: string): ZoomPreset => ({ id, name: zoomPresetName(1), x: 1 });

export const defaultCamera = (): SettingsCamera => ({
  zoom: {
    speed: 5,
    back: [],
    front: [],
    switchToBack: { enabled: false, x: 1 },
    switchToFront: { enabled: false, x: 1 },
    backgroundColor: defaultZoomBackgroundColor(),
  },
  tapToFocus: false,
  videoStabilizationMode: "Off",
  color: {
    space: "Standard RGB",
    lutEnabled: true,
    lut: "",
    bundledLuts: [],
    diskLutsCube: [],
    diskLutsPng: [],
  },
  mirrorFrontCamera: "Stream and screen",
  alwaysAttachCameraPreview: false,
  alwaysAttachPhotoShoot: false,
  controlsEnabled: false,
  fixedHorizon: false,
});

const zoomPresets = (raw: unknown) =>
  mergedList(raw, (preset, index) => newZoomPreset(idOf(preset, `zoomPreset:${index}`)));

const colorLuts = (raw: unknown, type: string) =>
  mergedList(raw, (lut, index) => ({ id: idOf(lut, `lut:${type}:${index}`), type, name: "" }));

const member = (raw: Record<string, unknown>, ...path: string[]) =>
  path.reduce<unknown>(
    (value, key) =>
      typeof value === "object" && value !== null
        ? (value as Record<string, unknown>)[key]
        : undefined,
    raw,
  );

export const normalizeCamera = (raw: Record<string, unknown>): SettingsCamera => {
  const camera = merged(defaultCamera(), raw);
  return {
    ...camera,
    zoom: {
      ...camera.zoom,
      back: zoomPresets(member(raw, "zoom", "back")),
      front: zoomPresets(member(raw, "zoom", "front")),
    },
    color: {
      ...camera.color,
      bundledLuts: colorLuts(member(raw, "color", "bundledLuts"), "bundled"),
      diskLutsCube: colorLuts(member(raw, "color", "diskLutsCube"), "diskCube"),
      diskLutsPng: colorLuts(member(raw, "color", "diskLutsPng"), "disk"),
    },
  };
};

export const videoStabilizationModes: { id: VideoStabilizationMode; name: string }[] = [
  { id: "Off", name: t("Off") },
  { id: "Standard", name: t("Standard") },
  { id: "Cinematic", name: t("Cinematic") },
  { id: "Cinematic extended enhanced", name: t("Cinematic extended enhanced") },
];

export const mirrorFrontCameras: { id: MirrorFrontCamera; name: string }[] = [
  { id: "Stream and screen", name: t("Stream and screen") },
  { id: "Screen only", name: t("Screen only") },
  { id: "Off", name: t("Off") },
];

export const colorSpaces: { id: ColorSpace; name: string }[] = [
  { id: "Standard RGB", name: "Standard RGB" },
  { id: "P3 D65", name: "P3 D65" },
  { id: "HLG BT2020", name: "HLG BT2020" },
  { id: "Apple Log", name: "Apple Log" },
  { id: "Apple Log 2", name: "Apple Log 2" },
];

export const allLuts = (color: SettingsCamera["color"]): ColorLut[] => [
  ...color.bundledLuts,
  ...color.diskLutsCube,
  ...color.diskLutsPng,
];

export const zoomXRange = (
  position: CameraPosition,
  state: Pick<DeviceState, "zoomCamera">,
): { minimum: number; maximum: number } | undefined =>
  state.zoomCamera?.position === position
    ? { minimum: state.zoomCamera.minX, maximum: state.zoomCamera.maxX }
    : undefined;

export const isColorSpaceLocked = (state: Pick<DeviceState, "streaming" | "recording">) =>
  Boolean(state.streaming) || Boolean(state.recording);
