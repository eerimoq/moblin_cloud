import { idOf, makeUniqueName, mergedList, newUuid } from "./moblinSettings";
import { asset } from "../asset";
import { t } from "../i18n";

export type MacroActionFunction =
  | "Scene"
  | "Zoom"
  | "Filters"
  | "Reaction"
  | "Enable/disable scenes"
  | "Record"
  | "Snapshot"
  | "Mute"
  | "Torch"
  | "Auto scene switcher"
  | "DJI devices"
  | "Move to gimbal preset"
  | "Send chat message"
  | "Notification"
  | "Play sound"
  | "Send Twitch shoutout"
  | "Delay"
  | "Wait for event"
  | "If"
  | "Macro";

export const macroActionFunctions = (): { id: MacroActionFunction; name: string }[] => [
  { id: "Scene", name: t("Scene") },
  { id: "Zoom", name: t("Zoom") },
  { id: "Filters", name: t("Filters") },
  { id: "Reaction", name: t("Reaction") },
  { id: "Enable/disable scenes", name: t("Scenes") },
  { id: "Record", name: t("Record") },
  { id: "Snapshot", name: t("Snapshot") },
  { id: "Mute", name: t("Mute") },
  { id: "Torch", name: t("Torch") },
  { id: "Auto scene switcher", name: t("Auto scene switcher") },
  { id: "DJI devices", name: t("DJI devices") },
  { id: "Move to gimbal preset", name: t("Move to gimbal preset") },
  { id: "Send chat message", name: t("Send chat message") },
  { id: "Notification", name: t("Notification") },
  { id: "Play sound", name: t("Play sound") },
  { id: "Send Twitch shoutout", name: t("Send Twitch shoutout") },
  { id: "Delay", name: t("Delay") },
  { id: "Wait for event", name: t("Wait for event") },
  { id: "If", name: t("If") },
  { id: "Macro", name: t("Run macro") },
];

export type MacroEvent =
  | "Twitch follow"
  | "Twitch subscription"
  | "Twitch gift subscription"
  | "Twitch resubscription"
  | "Twitch reward"
  | "Twitch raid"
  | "Twitch cheer"
  | "Twitch watch streak"
  | "Kick subscription"
  | "Kick gift subscriptions"
  | "Kick reward"
  | "Kick raid"
  | "Kick kicks"
  | "Stream started"
  | "Stream stopped"
  | "Recording started"
  | "Recording stopped"
  | "Scene switched";

export const macroEvents = (): { id: MacroEvent; name: string }[] => [
  { id: "Twitch follow", name: t("Twitch follow") },
  { id: "Twitch subscription", name: t("Twitch subscription") },
  { id: "Twitch gift subscription", name: t("Twitch gift subscription") },
  { id: "Twitch resubscription", name: t("Twitch resubscription") },
  { id: "Twitch reward", name: t("Twitch reward") },
  { id: "Twitch raid", name: t("Twitch raid") },
  { id: "Twitch cheer", name: t("Twitch bits") },
  { id: "Twitch watch streak", name: t("Twitch watch streak") },
  { id: "Kick subscription", name: t("Kick subscription") },
  { id: "Kick gift subscriptions", name: t("Kick gift subscriptions") },
  { id: "Kick reward", name: t("Kick reward") },
  { id: "Kick raid", name: t("Kick raid") },
  { id: "Kick kicks", name: t("Kick kicks") },
  { id: "Stream started", name: t("Go live") },
  { id: "Stream stopped", name: t("End") },
  { id: "Recording started", name: t("Start recording") },
  { id: "Recording stopped", name: t("Stop recording") },
  { id: "Scene switched", name: t("Switch scene") },
];

export const macroEventMinimumAmountTitle = (event: MacroEvent): string | null => {
  switch (event) {
    case "Twitch gift subscription":
    case "Kick gift subscriptions":
      return t("Minimum subscriptions");
    case "Twitch resubscription":
    case "Kick subscription":
      return t("Minimum months");
    case "Twitch raid":
    case "Kick raid":
      return t("Minimum viewers");
    case "Twitch cheer":
      return t("Minimum bits");
    case "Twitch watch streak":
      return t("Minimum watch streak");
    case "Kick kicks":
      return t("Minimum kicks");
    default:
      return null;
  }
};

export const macroEventTextTitle = (event: MacroEvent): string | null =>
  event === "Twitch reward" || event === "Kick reward" ? t("Reward") : null;

export type MacroVariable = { name: string; description: string };

export const macroEventVariables = (event: MacroEvent): MacroVariable[] => {
  const variable = (name: string, description: string) => ({ name: `{${name}}`, description });
  switch (event) {
    case "Twitch follow":
      return [variable("twitchFollowUser", t("Name of the user who followed"))];
    case "Twitch subscription":
      return [variable("twitchSubscriptionUser", t("Name of the user who subscribed"))];
    case "Twitch gift subscription":
      return [
        variable("twitchGiftSubscriptionUser", t("Name of the user who gifted subscriptions")),
      ];
    case "Twitch resubscription":
      return [variable("twitchResubscriptionUser", t("Name of the user who resubscribed"))];
    case "Twitch reward":
      return [variable("twitchRewardUser", t("Name of the user who redeemed the reward"))];
    case "Twitch watch streak":
      return [variable("twitchWatchStreakUser", t("Name of the user who shared the watch streak"))];
    case "Twitch cheer":
      return [variable("twitchCheerUser", t("Name of the user who cheered"))];
    case "Twitch raid":
      return [
        variable("twitchRaidChannelId", t("Id of the raiding channel")),
        variable("twitchRaidChannelName", t("Name of the raiding channel")),
      ];
    default:
      return [];
  }
};

export type MacroIfComparison = "=" | "!=" | "<" | "<=" | ">" | ">=" | "Contains";

export const macroIfComparisons = (): { id: MacroIfComparison; name: string }[] => [
  { id: "=", name: "=" },
  { id: "!=", name: "!=" },
  { id: "<", name: "<" },
  { id: "<=", name: "<=" },
  { id: ">", name: ">" },
  { id: ">=", name: ">=" },
  { id: "Contains", name: t("Contains") },
];

export type MacroRepeatMode = "off" | "count" | "forever";

export const macroRepeatModes = (): { id: MacroRepeatMode; name: string }[] => [
  { id: "off", name: t("Off") },
  { id: "count", name: t("Count") },
  { id: "forever", name: t("Forever") },
];

export type MacroReaction =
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

export const macroReactions = (): { id: MacroReaction; name: string; image: string }[] => [
  { id: "fireworks", name: t("Fireworks"), image: "fireworks" },
  { id: "balloons", name: t("Balloons"), image: "balloons" },
  { id: "hearts", name: t("Hearts"), image: "hearts" },
  { id: "confetti", name: t("Confetti"), image: "confetti" },
  { id: "lasers", name: t("Lasers"), image: "lasers" },
  { id: "rain", name: t("Rain"), image: "rain" },
  { id: "glasses", name: t("Glasses"), image: "glasses" },
  { id: "sparkle", name: t("Sparkle"), image: "sparkle" },
  { id: "pope", name: t("Pope"), image: "pope" },
  { id: "pizzaChef", name: t("Pizza chef"), image: "pizza-chef" },
  { id: "clown", name: t("Clown"), image: "clown" },
  { id: "poop", name: t("Poop"), image: "poop" },
  { id: "dragon", name: t("Dragon"), image: "dragon" },
  { id: "megaCook", name: t("Mega cook"), image: "mega-cook" },
  { id: "swarmIt", name: t("Swarm it"), image: "swarm-it" },
];

export const appleReactions: MacroReaction[] = [
  "fireworks",
  "balloons",
  "hearts",
  "confetti",
  "lasers",
  "rain",
];

export const reactionImage = (image: string) => asset(`reactions/${image}.png`);

export const reactionOf = (reaction: Partial<Record<MacroReaction, object>>) =>
  (Object.keys(reaction)[0] ?? "fireworks") as MacroReaction;

export type MacroFilter =
  | "Movie"
  | "4:3"
  | "CRT"
  | "Gray scale"
  | "Sepia"
  | "Triple"
  | "Twin"
  | "Pixellate"
  | "Whirlpool"
  | "Pinch"
  | "Blur faces"
  | "Privacy"
  | "Moblin in mouth"
  | "Beauty filter"
  | "Camera man"
  | "Poll";

export const macroFilters = (): { id: MacroFilter; name: string }[] => [
  { id: "Movie", name: t("Movie") },
  { id: "4:3", name: t("4:3") },
  { id: "CRT", name: t("CRT") },
  { id: "Gray scale", name: t("Gray scale") },
  { id: "Sepia", name: t("Sepia") },
  { id: "Triple", name: t("Triple") },
  { id: "Twin", name: t("Twin") },
  { id: "Pixellate", name: t("Pixellate") },
  { id: "Whirlpool", name: t("Whirlpool") },
  { id: "Pinch", name: t("Pinch") },
  { id: "Blur faces", name: t("Blur faces") },
  { id: "Privacy", name: t("Blur background") },
  { id: "Moblin in mouth", name: t("Moblin in mouth") },
  { id: "Beauty filter", name: t("Beauty") },
  { id: "Camera man", name: t("Camera man") },
  { id: "Poll", name: t("Poll") },
];

export type SettingsMacroAction = {
  id: string;
  function: MacroActionFunction | null;
  sceneId: string | null;
  sceneIds: string[];
  autoSceneSwitcherId: string | null;
  zoomX: number;
  gimbalPresetId: string | null;
  chatMessage: string;
  notificationMessage: string;
  soundId: string | null;
  delay: number;
  macroId: string | null;
  djiDevices: string[];
  filters: MacroFilter[];
  record: boolean;
  mute: boolean;
  torch: boolean;
  reaction: Partial<Record<MacroReaction, object>>;
  ifValue: string;
  ifComparison: MacroIfComparison;
  ifOtherValue: string;
  ifRunCount: number;
  event: MacroEvent;
  eventMinimumAmount: number;
  eventText: string;
  eventSceneId: string | null;
};

export type SettingsMacro = {
  id: string;
  name: string;
  actions: SettingsMacroAction[];
  repeatMode: MacroRepeatMode;
  repeatCount: number;
  closePanelOnRun: boolean;
  runAtAppStart: boolean;
};

export const macroBaseName = () => t("My macro");

export const defaultMacroAction = (id: string): SettingsMacroAction => ({
  id,
  function: null,
  sceneId: null,
  sceneIds: [],
  autoSceneSwitcherId: null,
  zoomX: 1,
  gimbalPresetId: null,
  chatMessage: "",
  notificationMessage: "",
  soundId: null,
  delay: 3,
  macroId: null,
  djiDevices: [],
  filters: [],
  record: true,
  mute: true,
  torch: true,
  reaction: { fireworks: {} },
  ifValue: "",
  ifComparison: "=",
  ifOtherValue: "",
  ifRunCount: 1,
  event: "Twitch follow",
  eventMinimumAmount: 0,
  eventText: "",
  eventSceneId: null,
});

export const defaultMacro = (id: string): SettingsMacro => ({
  id,
  name: macroBaseName(),
  actions: [],
  repeatMode: "off",
  repeatCount: 5,
  closePanelOnRun: false,
  runAtAppStart: false,
});

export const normalizeMacros = (raw: unknown): SettingsMacro[] =>
  mergedList(raw, (item, index) => defaultMacro(idOf(item, `macro:${index}`))).map((macro) => ({
    ...macro,
    actions: mergedList(macro.actions, (action, index) =>
      defaultMacroAction(idOf(action, `${macro.id}:action:${index}`)),
    ),
  }));

export const newMacro = (macros: SettingsMacro[]): SettingsMacro => ({
  ...defaultMacro(newUuid()),
  name: makeUniqueName(
    macroBaseName(),
    macros.map((macro) => macro.name),
  ),
});

export const newMacroAction = () => defaultMacroAction(newUuid());

const macroActionFields: Record<MacroActionFunction, (keyof SettingsMacroAction)[]> = {
  Scene: ["sceneId"],
  Zoom: ["zoomX"],
  Filters: ["filters"],
  Reaction: ["reaction"],
  "Enable/disable scenes": ["sceneIds"],
  Record: ["record"],
  Snapshot: [],
  Mute: ["mute"],
  Torch: ["torch"],
  "Auto scene switcher": ["autoSceneSwitcherId"],
  "DJI devices": ["djiDevices"],
  "Move to gimbal preset": ["gimbalPresetId"],
  "Send chat message": ["chatMessage"],
  Notification: ["notificationMessage"],
  "Play sound": ["soundId"],
  "Send Twitch shoutout": [],
  Delay: ["delay"],
  "Wait for event": ["event", "eventMinimumAmount", "eventText", "eventSceneId"],
  If: ["ifValue", "ifComparison", "ifOtherValue", "ifRunCount"],
  Macro: ["macroId"],
};

const allMacroActionFields = new Set<string>(Object.values(macroActionFields).flat());

const encodeMacroAction = (action: SettingsMacroAction): Record<string, unknown> => {
  const kept: string[] = action.function ? (macroActionFields[action.function] ?? []) : [];
  return Object.fromEntries(
    Object.entries(action).filter(([key]) => !allMacroActionFields.has(key) || kept.includes(key)),
  );
};

export const encodeMacro = (macro: SettingsMacro): Record<string, unknown> => ({
  ...macro,
  actions: macro.actions.map(encodeMacroAction),
});

export type MacroIfBar = { level: number; isFirst: boolean; isLast: boolean };

export const macroActionIfBars = (actions: SettingsMacroAction[]): MacroIfBar[][] => {
  let blocks: { end: number; level: number }[] = [];
  return actions.map((action, index) => {
    blocks = blocks.filter((block) => block.end > index);
    let firstLevel: number | null = null;
    if (action.function === "If" && action.ifRunCount > 0) {
      let level = 0;
      while (blocks.some((block) => block.level === level)) {
        level += 1;
      }
      blocks.push({ end: Math.min(index + 1 + action.ifRunCount, actions.length), level });
      firstLevel = level;
    }
    return blocks.map((block) => ({
      level: block.level,
      isFirst: block.level === firstLevel,
      isLast: block.end === index + 1,
    }));
  });
};
