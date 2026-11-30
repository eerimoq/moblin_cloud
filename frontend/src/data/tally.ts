import { rgb, type RgbColor } from "./moblinSettings";

export type Tally = { message: string; background: RgbColor; foreground: RgbColor };

export const tallyPresets: Tally[] = [
  { message: "LIVE", background: rgb(255, 0, 0), foreground: rgb(255, 255, 255) },
  { message: "PREVIEW", background: rgb(0, 160, 0), foreground: rgb(255, 255, 255) },
  { message: "STANDBY", background: rgb(255, 200, 0), foreground: rgb(0, 0, 0) },
];

const sameColor = (first: RgbColor, second: RgbColor) =>
  first.red === second.red && first.green === second.green && first.blue === second.blue;

export const shownPreset = (tally: Tally | null) =>
  tally === null
    ? undefined
    : tallyPresets.find(
        (preset) =>
          preset.message === tally.message &&
          sameColor(preset.background, tally.background) &&
          sameColor(preset.foreground, tally.foreground),
      );

export const cssColor = (color: RgbColor) => `rgb(${color.red} ${color.green} ${color.blue})`;
