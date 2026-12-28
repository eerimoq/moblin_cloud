import {
  type ChatDisplayStyle,
  idOf,
  merged,
  mergedList,
  newUuid,
  rgb,
  type RgbColor,
  type SettingsVoice,
} from "./moblinSettings";
import { t } from "../i18n";

export type ChatBotSnapshotSource = "This device" | "Web remote control";
export type ChatBotSnapshotMode = "fallbackWhenNotLive" | "always";

export type ChatBotPermissions = {
  moderatorsEnabled: boolean;
  subscribersEnabled: boolean;
  minimumSubscriberTier: number;
  othersEnabled: boolean;
  sendChatMessages: boolean;
  cooldown: number | null;
};

export const chatBotCommandKeys = [
  "ai",
  "alert",
  "fax",
  "filter",
  "fix",
  "gimbal",
  "location",
  "macro",
  "map",
  "audio",
  "reaction",
  "scene",
  "snapshot",
  "stream",
  "tesla",
  "torch",
  "vibrate",
  "send",
  "music",
  "tts",
  "widget",
  "twitch",
  "zoom",
] as const;

export type ChatBotCommandKey = (typeof chatBotCommandKeys)[number];

export type ChatFilter = {
  id: string;
  enabled: boolean;
  value: string;
  messageWords: string[];
  showOnScreen: boolean;
  showInActivityFeed: boolean;
  textToSpeech: boolean;
  chatBot: boolean;
  poll: boolean;
  print: boolean;
};

export type ChatNickname = { id: string; user: string; nickname: string };

export type ChatBotAlias = { id: string; alias: string; replacement: string };

export type ChatBotCustomCommand = {
  id: string;
  name: string;
  formatString: string;
  permissions: ChatBotPermissions;
};

export type SettingsChat = {
  fontSize: number;
  fontFamily: string | null;
  fontStyle: string;
  usernameColor: RgbColor;
  sameUsernameColor: boolean;
  messageColor: RgbColor;
  backgroundColor: RgbColor;
  backgroundColorEnabled: boolean;
  shadowColor: RgbColor;
  shadowColorEnabled: boolean;
  boldUsername: boolean;
  boldMessage: boolean;
  animatedEmotes: boolean;
  timestampColor: RgbColor;
  timestampColorEnabled: boolean;
  height: number;
  width: number;
  activityFeed: boolean;
  maximumAge: number;
  maximumAgeEnabled: boolean;
  meInUsernameColor: boolean;
  enabled: boolean;
  usernamesToIgnore: ChatFilter[];
  textToSpeechEnabled: boolean;
  textToSpeechDefaultLanguage: string | null;
  textToSpeechDetectLanguagePerMessage: boolean;
  textToSpeechSayUsername: boolean;
  textToSpeechSayEmotes: boolean;
  textToSpeechRate: number;
  textToSpeechSayVolume: number;
  textToSpeechLanguageVoices: Record<string, SettingsVoice>;
  textToSpeechSubscribersOnly: boolean;
  textToSpeechSharedChat: boolean;
  textToSpeechFilter: boolean;
  textToSpeechFilterMentions: boolean;
  textToSpeechFilterMentionsOnlyAtStart: boolean;
  textToSpeechBluetoothSpeakerOnly: boolean;
  textToSpeechPauseBetweenMessages: number;
  ttsMonster: { apiToken: string };
  elevenLabs: { apiKey: string };
  mirrored: boolean;
  botEnabled: boolean;
  botCommandPermissions: Record<ChatBotCommandKey, ChatBotPermissions>;
  botSendLowBatteryWarning: boolean;
  botCommandAi: { baseUrl: string; apiKey: string; model: string; role: string };
  botCommandSnapshot: {
    source: ChatBotSnapshotSource;
    webRemoteControlUrl: string;
    webRemoteControlMode: ChatBotSnapshotMode;
  };
  badges: boolean;
  bottomPoints: number;
  newMessagesAtTop: boolean;
  showDeletedMessages: boolean;
  aliases: ChatBotAlias[];
  customCommands: ChatBotCustomCommand[];
  nicknames: { nicknames: ChatNickname[] };
  displayStyle: ChatDisplayStyle;
  background: boolean;
  sharedChatIcons: boolean;
  bigGifScale: number;
  compactEvents: boolean;
};

export const defaultChatBotPermissions = (moderatorsEnabled = true): ChatBotPermissions => ({
  moderatorsEnabled,
  subscribersEnabled: false,
  minimumSubscriberTier: 1,
  othersEnabled: false,
  sendChatMessages: false,
  cooldown: null,
});

export const defaultChatFilter = (id: string, enabled: boolean): ChatFilter => ({
  id,
  enabled,
  value: "",
  messageWords: [],
  showOnScreen: true,
  showInActivityFeed: false,
  textToSpeech: true,
  chatBot: true,
  poll: true,
  print: true,
});

export const newChatFilter = () => defaultChatFilter(newUuid(), false);

export const newChatNickname = (): ChatNickname => ({ id: newUuid(), user: "", nickname: "" });

export const newChatBotAlias = (): ChatBotAlias => ({
  id: newUuid(),
  alias: "!myalias",
  replacement: "!moblin",
});

export const newChatBotCustomCommand = (): ChatBotCustomCommand => ({
  id: newUuid(),
  name: "myCommand",
  formatString: "",
  permissions: defaultChatBotPermissions(),
});

export const defaultChat = (): SettingsChat => ({
  fontSize: 19,
  fontFamily: null,
  fontStyle: "",
  usernameColor: rgb(255, 163, 0),
  sameUsernameColor: false,
  messageColor: rgb(255, 255, 255),
  backgroundColor: rgb(0, 0, 0),
  backgroundColorEnabled: false,
  shadowColor: rgb(0, 0, 0),
  shadowColorEnabled: true,
  boldUsername: true,
  boldMessage: true,
  animatedEmotes: false,
  timestampColor: rgb(180, 180, 180),
  timestampColorEnabled: false,
  height: 0.7,
  width: 1,
  activityFeed: true,
  maximumAge: 30,
  maximumAgeEnabled: false,
  meInUsernameColor: true,
  enabled: true,
  usernamesToIgnore: [],
  textToSpeechEnabled: false,
  textToSpeechDefaultLanguage: null,
  textToSpeechDetectLanguagePerMessage: false,
  textToSpeechSayUsername: true,
  textToSpeechSayEmotes: false,
  textToSpeechRate: 0.4,
  textToSpeechSayVolume: 0.6,
  textToSpeechLanguageVoices: {},
  textToSpeechSubscribersOnly: false,
  textToSpeechSharedChat: true,
  textToSpeechFilter: true,
  textToSpeechFilterMentions: true,
  textToSpeechFilterMentionsOnlyAtStart: false,
  textToSpeechBluetoothSpeakerOnly: false,
  textToSpeechPauseBetweenMessages: 1,
  ttsMonster: { apiToken: "" },
  elevenLabs: { apiKey: "" },
  mirrored: false,
  botEnabled: false,
  botCommandPermissions: Object.fromEntries(
    chatBotCommandKeys.map((key) => [key, defaultChatBotPermissions(key !== "macro")]),
  ) as Record<ChatBotCommandKey, ChatBotPermissions>,
  botSendLowBatteryWarning: false,
  botCommandAi: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    apiKey: "",
    model: "gemini-3.5-flash-lite",
    role: "You give fast and short answers.",
  },
  botCommandSnapshot: {
    source: "This device",
    webRemoteControlUrl: "",
    webRemoteControlMode: "fallbackWhenNotLive",
  },
  badges: true,
  bottomPoints: 80,
  newMessagesAtTop: false,
  showDeletedMessages: false,
  aliases: [],
  customCommands: [],
  nicknames: { nicknames: [] },
  displayStyle: "internationalName",
  background: false,
  sharedChatIcons: true,
  bigGifScale: 2,
  compactEvents: true,
});

export const normalizeChat = (raw: Record<string, unknown>): SettingsChat => {
  const chat = merged(defaultChat(), raw);
  chat.usernamesToIgnore = mergedList(raw.usernamesToIgnore, (item, index) =>
    defaultChatFilter(idOf(item, `chat:filter:${index}`), true),
  );
  chat.nicknames.nicknames = mergedList(chat.nicknames.nicknames, (item, index) => ({
    id: idOf(item, `chat:nickname:${index}`),
    user: "",
    nickname: "",
  }));
  chat.aliases = mergedList(raw.aliases, (item, index) => ({
    id: idOf(item, `chat:alias:${index}`),
    alias: "",
    replacement: "",
  }));
  chat.customCommands = mergedList(raw.customCommands, (item, index) => ({
    id: idOf(item, `chat:command:${index}`),
    name: "",
    formatString: "",
    permissions: defaultChatBotPermissions(),
  }));
  return chat;
};

export const chatFilterMessage = (filter: ChatFilter) => filter.messageWords.join(" ");

export const chatFilterWords = (message: string) => (message === "" ? [] : message.split(" "));

export const chatBotAliasError = (value: string) => {
  if (value === "") {
    return t("The alias must not be empty.");
  }
  if (!value.startsWith("!")) {
    return t("The alias must start with !.");
  }
  if (value.length < 2) {
    return t("The alias is too short.");
  }
  if (value.startsWith("!moblin")) {
    return t("The alias must not start with !moblin.");
  }
  if (value.split(" ").filter((word) => word !== "").length !== 1 || value.includes(" ")) {
    return t("The alias must be exactly one word.");
  }
  return null;
};

export const chatBotReplacementError = (value: string) => {
  if (value === "") {
    return t("The replacement must not be empty.");
  }
  if (!value.startsWith("!moblin")) {
    return t("The replacement must start with !moblin.");
  }
  if (value.split(" ").filter((word) => word !== "").length < 2) {
    return t("The replacement must be more than one word.");
  }
  return null;
};

export const chatBotCooldowns = [1, 2, 3, 5, 10, 15, 30, 60];

export type ChatBotCommand = { key: ChatBotCommandKey; title: string; footers: string[] };

export const chatBotCommands = (): ChatBotCommand[] => [
  { key: "ai", title: t("!moblin ai ask <question>"), footers: [t("Ask an AI a question.")] },
  {
    key: "alert",
    title: t("!moblin alert <name>"),
    footers: [t("Trigger alerts. Configure alert names in alert widgets.")],
  },
  { key: "fax", title: t("!moblin fax <url>"), footers: [t("Fax the streamer images.")] },
  {
    key: "filter",
    title: t("!moblin filter <filter> <on/off>"),
    footers: [
      t("Turn a filter on or off."),
      "",
      t("<filter> is movie, grayscale, sepia, triple, pixellate or 4:3."),
      "",
      t("<on/off> is on or off."),
    ],
  },
  { key: "fix", title: "!moblin obs fix", footers: [t("Fix OBS input.")] },
  {
    key: "gimbal",
    title: t("!moblin gimbal preset <name>"),
    footers: [t("Move to given gimbal preset.")],
  },
  {
    key: "location",
    title: "!moblin location ...",
    footers: [
      "!moblin location on",
      t("Enables location tracking."),
      "",
      "!moblin location off",
      t("Disables location tracking."),
      "",
      "!moblin location data reset",
      t("Resets distances, average speed and slope."),
      "",
      "!moblin location data split",
      t("Reset split distance."),
    ],
  },
  {
    key: "macro",
    title: t("!moblin macro <run/cancel> <name>"),
    footers: [
      t("!moblin macro run <name>"),
      t("Run given macro."),
      "",
      t("!moblin macro cancel <name>"),
      t("Cancel given macro."),
    ],
  },
  {
    key: "map",
    title: "!moblin map zoom out",
    footers: [t("Zoom out map widget temporarily.")],
  },
  {
    key: "audio",
    title: "!moblin mute/unmute",
    footers: ["!moblin mute", t("Mute audio."), "", "!moblin unmute", t("Unmute audio.")],
  },
  {
    key: "reaction",
    title: t("!moblin reaction <reaction>"),
    footers: [
      t("Perform reaction."),
      "",
      t(
        "<reaction> is hearts, fireworks, balloons, confetti, lasers, glasses, sparkle, pope, pizzachef, clown, poop, dragon, megacook or swarmit.",
      ),
    ],
  },
  { key: "scene", title: t("!moblin scene <name>"), footers: [t("Switch to given scene.")] },
  {
    key: "snapshot",
    title: t("!moblin snapshot <optional message>"),
    footers: [t("Take snapshot.")],
  },
  {
    key: "stream",
    title: "!moblin stream ...",
    footers: [
      "!moblin stream start",
      t("Start the stream."),
      "",
      "!moblin stream stop",
      t("Stop the stream."),
      "",
      t("!moblin stream title <title>"),
      t("Set stream title."),
      "",
      t("!moblin stream category <category name>"),
      t("Set stream category."),
    ],
  },
  {
    key: "tesla",
    title: "!moblin tesla ...",
    footers: [
      "!moblin tesla trunk open",
      t("Open the trunk."),
      "",
      "!moblin tesla trunk close",
      t("Close the trunk."),
      "",
      "!moblin tesla media next",
      t("Next track."),
      "",
      "!moblin tesla media previous",
      t("Previous track."),
      "",
      "!moblin tesla media toggle-playback",
      t("Toggle playback."),
    ],
  },
  {
    key: "torch",
    title: "!moblin torch ...",
    footers: [
      "!moblin torch on",
      t("Turn the torch on."),
      "",
      "!moblin torch off",
      t("Turn the torch off."),
      "",
      "!moblin torch level <level>",
      t("Set torch level, from 1 to 100."),
    ],
  },
  {
    key: "vibrate",
    title: "!moblin vibrate ...",
    footers: [
      "!moblin vibrate on [<seconds>] [<intensity>] [<sharpness>]",
      t("Vibrate the phone. Until turned off if no seconds is given."),
      t("Intensity and sharpness from 1 to 100, default 100 and 50."),
      "",
      "!moblin vibrate off",
      t("Stop vibrating the phone."),
    ],
  },
  {
    key: "send",
    title: t("!moblin send <message>"),
    footers: [t("!moblin send <message>"), t("Send given message.")],
  },
  {
    key: "music",
    title: "!moblin music ...",
    footers: [
      t("!moblin music add <song>"),
      t("Add given song to the queue."),
      t("<song> is either a share link or text search."),
      "",
      "!moblin music play",
      t("Play."),
      "",
      "!moblin music pause",
      t("Pause."),
      "",
      "!moblin music next",
      t("Next song."),
      "",
      "!moblin music previous",
      t("Previous song."),
      "",
      "!moblin music status",
      t("Show status."),
      "",
      "!moblin music clear",
      t("Clear the queue."),
    ],
  },
  {
    key: "tts",
    title: "!moblin tts/say ...",
    footers: [
      "!moblin tts on",
      t("Turn on chat text to speech."),
      "",
      "!moblin tts off",
      t("Turn off chat text to speech."),
      "",
      t("!moblin say <message>"),
      t("Say given message."),
    ],
  },
  {
    key: "widget",
    title: t("!moblin widget ..."),
    footers: [
      t("!moblin widget <name> enable"),
      t("Enable given widget."),
      "",
      t("!moblin widget <name> disable"),
      t("Disable given widget."),
      "",
      t("!moblin widget <name> wheelofluck options <option 1> <option 2> ..."),
      t("Set options for given wheel of luck."),
      "",
      t("!moblin widget <name> wheelofluck spin"),
      t("Spin given wheel of luck."),
      "",
      t("!moblin widget <name> timer <number> add <seconds>"),
      t("Change timer value."),
    ],
  },
  {
    key: "twitch",
    title: "!moblin twitch ...",
    footers: ["!moblin twitch raid <channel>", t("Raid given channel.")],
  },
  { key: "zoom", title: "!moblin zoom <x>", footers: [t("Set zoom for the current camera.")] },
];
