export type Version = {
  version: string;
  date: string;
  changes: { text: string; idea?: string }[];
};

export const versions: Version[] = [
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
