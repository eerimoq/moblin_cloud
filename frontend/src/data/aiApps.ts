import type { IconName } from "../components/Icon";
import { t } from "../i18n";

export type AiNeed = "read" | "view" | "control" | "preview" | "goLive" | "editSettings";

export const aiNeedLabels: Record<AiNeed, string> = {
  read: t("Read"),
  view: t("View only"),
  control: t("View and control"),
  preview: t("Preview"),
  goLive: t("Go live"),
  editSettings: t("Edit settings"),
};

export type AiPrompt = { text: string; needs: AiNeed };

export type AiPromptGroup = { icon: IconName; title: string; prompts: AiPrompt[] };

export const aiPromptGroups: AiPromptGroup[] = [
  {
    icon: "broadcast",
    title: t("Your stream"),
    prompts: [
      { text: t("How is my stream doing?"), needs: "view" },
      { text: t("Switch to my BRB scene and mute me."), needs: "control" },
      { text: t("My connection is bad. Use a lower bitrate."), needs: "control" },
      { text: t("Start recording and play an instant replay."), needs: "control" },
      { text: t("Take a look at my stream. Is anything covering my face?"), needs: "preview" },
      { text: t("Start a poll on Twitch: pizza or tacos?"), needs: "control" },
      { text: t("End the stream."), needs: "control" },
    ],
  },
  {
    icon: "rectangle-group",
    title: t("Scenes and settings"),
    prompts: [
      {
        text: t("Make a new scene with my back camera and the chat in the bottom left corner."),
        needs: "control",
      },
      { text: t("Add a widget that shows the time to all my scenes."), needs: "control" },
      {
        text: t("Make a macro that switches to my BRB scene and mutes me."),
        needs: "control",
      },
      { text: t("Make the chat's text bigger."), needs: "control" },
    ],
  },
  {
    icon: "tip-jar",
    title: t("Tips"),
    prompts: [
      { text: t("What were my latest tips?"), needs: "read" },
      { text: t("Spin the wheel of luck."), needs: "control" },
      { text: t("Set the price of a wheel spin to 3."), needs: "editSettings" },
    ],
  },
  {
    icon: "map",
    title: t("Travels"),
    prompts: [
      { text: t("Which places are on my map?"), needs: "read" },
      { text: t("Add Tokyo to my map, from Monday to Friday next week."), needs: "editSettings" },
      { text: t("Which of my places are not published yet?"), needs: "editSettings" },
    ],
  },
];

export const firstAiPrompts: AiPrompt[] = [
  aiPromptGroups[0]!.prompts[0]!,
  aiPromptGroups[2]!.prompts[0]!,
  aiPromptGroups[3]!.prompts[0]!,
];

export const aiHintKey = (id: string) => `aiHint:${id}`;
