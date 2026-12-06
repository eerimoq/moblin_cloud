export type Version = {
  version: string;
  date: string;
  changes: { text: string; idea?: string }[];
};

export const versions: Version[] = [
  {
    version: "0.185.0",
    date: "2026-12-06",
    changes: [
      { text: "Phone replica follows Moblin 41.0.0." },
      { text: "Widget controls in the scene editor, like in Moblin app." },
      { text: "Chat, Pomodoro timer and wheel of luck sizes per scene in the scene editor." },
      { text: "A widget may be both in a scene and in a scene it shows in the scene editor." },
    ],
  },
  {
    version: "0.184.0",
    date: "2026-12-02",
    changes: [
      { text: "Moblin's YouTube shorts and Help and support in the phone replica's settings." },
      { text: "Effect sounds are part of the frontend instead of served by the backend." },
    ],
  },
  {
    version: "0.183.0",
    date: "2026-12-02",
    changes: [
      { text: "Clown reaction.", idea: "Crozbo" },
      { text: "Scene editor's lists scroll instead of running off the screen." },
    ],
  },
  {
    version: "0.182.0",
    date: "2026-12-02",
    changes: [
      { text: "Nested scene widgets and undo in the scene editor." },
      { text: "Reactions quick button in the phone replica." },
    ],
  },
  {
    version: "0.181.0",
    date: "2026-11-30",
    changes: [{ text: "Macros settings in the phone replica's settings.", idea: "Crozbo" }],
  },
  {
    version: "0.180.0",
    date: "2026-11-30",
    changes: [
      { text: "Tally pane in the Monitor and mobtop." },
      { text: "Crop widgets with edge handles in the scene editor, like in Moblin app." },
      { text: "Self-host the fonts." },
    ],
  },
  {
    version: "0.179.0",
    date: "2026-11-29",
    changes: [{ text: "Version history.", idea: "Crozbo" }],
  },
  {
    version: "0.178.0",
    date: "2026-11-29",
    changes: [{ text: "Chat settings in the phone replica's settings." }],
  },
  {
    version: "0.177.0",
    date: "2026-11-28",
    changes: [
      { text: "Media share end at optional.", idea: "Crozbo" },
      { text: "Bump various dependencies. Major changes to code because of that." },
      { text: "Make alignment in scene editor behave like in Moblin app." },
    ],
  },
  {
    version: "0.171.0",
    date: "2026-11-27",
    changes: [{ text: "More sounds in effect tip and toybox.", idea: "Crozbo" }],
  },
];
