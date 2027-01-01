import { createSignal } from "solid-js";
import { asset } from "../asset";
import { t } from "../i18n";

const effectNames: Record<string, string> = {
  fart: t("Fart"),
  "fart-2": t("Fart 2"),
  "bad-chili-fart": t("Bad chili fart"),
  "perfect-fart": t("Perfect fart"),
  "notification-2": t("Notification 2"),
  boing: t("Boing"),
  "cash-register": t("Cash register"),
  dingaling: t("Dingaling"),
  "level-up": t("Level up"),
  notification: t("Notification"),
  "sfx-magic": t("SFX magic"),
  whoosh: t("Whoosh"),
  "coin-dropping": t("Coin dropping"),
  applause: t("Applause"),
  cheering: t("Cheering"),
  "crowd-cheer": t("Crowd cheer"),
  "crowd-gasp": t("Crowd gasp"),
  aww: t("Aww"),
  boo: t("Boo"),
  tada: t("Tada"),
  fanfare: t("Fanfare"),
  "sad-trombone": t("Sad trombone"),
  "drum-roll": t("Drum roll"),
  rimshot: t("Rimshot"),
  airhorn: t("Airhorn"),
  "referee-whistle": t("Referee whistle"),
  "wolf-whistle": t("Wolf whistle"),
  "boxing-bell": t("Boxing bell"),
  crickets: t("Crickets"),
  heartbeat: t("Heartbeat"),
  "glass-shattering": t("Glass shattering"),
  splash: t("Splash"),
  burp: t("Burp"),
  rooster: t("Rooster"),
  "cow-moo": t("Cow moo"),
  sheep: t("Sheep"),
};

export const effects = Object.keys(effectNames);

const effectCredits: Record<string, { title: string; author: string; url: string }> = {
  fart: { title: "FART.aif", author: "Manicciola", url: "https://freesound.org/s/121783/" },
  "fart-2": {
    title: "Fart sound.wav",
    author: "aditwayer",
    url: "https://freesound.org/s/520671/",
  },
  "bad-chili-fart": {
    title: "Bad Chili Fart.wav",
    author: "deleted_user_1391979",
    url: "https://freesound.org/s/94989/",
  },
  "perfect-fart": {
    title: "perfect-fart.mp3",
    author: "TV_LING",
    url: "https://freesound.org/s/523467/",
  },
  "notification-2": {
    title: "notification2-freesound.wav",
    author: "Thoribass",
    url: "https://freesound.org/s/254819/",
  },
  boing: { title: "Boing.wav", author: "juskiddink", url: "https://freesound.org/s/140867/" },
  "cash-register": {
    title: "Cash Register",
    author: "kiddpark",
    url: "https://freesound.org/s/201159/",
  },
  dingaling: { title: "dingaling", author: "morrisjm", url: "https://freesound.org/s/268756/" },
  "level-up": {
    title: "320655__rhodesmas__level-up-01.mp3",
    author: "shinephoenixstormcrow",
    url: "https://freesound.org/s/337049/",
  },
  notification: {
    title: "Message Notification 4",
    author: "AnthonyRox",
    url: "https://freesound.org/s/740423/",
  },
  "sfx-magic": { title: "SFX Magic", author: "renatalmar", url: "https://freesound.org/s/264981/" },
  whoosh: { title: "Whoosh", author: "qubodup", url: "https://freesound.org/s/60013/" },
  "coin-dropping": {
    title: "Coin dropping.wav",
    author: "Jace",
    url: "https://freesound.org/s/17502/",
  },
  applause: {
    title: "Applause #1",
    author: "Joseph Sardin",
    url: "https://bigsoundbank.com/applause-1-s2363.html",
  },
  cheering: {
    title: "Teenagers cheering and clapping #2",
    author: "Joseph Sardin",
    url: "https://bigsoundbank.com/shouts-and-applauses-of-teens-2-s0237.html",
  },
  "crowd-cheer": {
    title: "smallcrowd.wav",
    author: "moxobna",
    url: "https://freesound.org/s/32260/",
  },
  "crowd-gasp": {
    title: "Crowd shock.wav",
    author: "deleted_user_2104797",
    url: "https://freesound.org/s/324898/",
  },
  aww: { title: "aww.wav", author: "phmiller42", url: "https://freesound.org/s/124996/" },
  boo: { title: "boooh.wav", author: "valeriebbb96", url: "https://freesound.org/s/403060/" },
  tada: { title: "TaDa!.wav", author: "jimhancock", url: "https://freesound.org/s/376318/" },
  fanfare: {
    title: "Success Fanfare Trumpets.mp3",
    author: "FunWithSound",
    url: "https://freesound.org/s/456966/",
  },
  "sad-trombone": {
    title: "horn_fail_wahwah_1.wav",
    author: "TaranP",
    url: "https://freesound.org/s/362206/",
  },
  "drum-roll": {
    title: "Drum roll 3 M",
    author: "Joseph Sardin",
    url: "https://bigsoundbank.com/drum-roll-3-m-s2407.html",
  },
  rimshot: {
    title: "Rimshot (ba dum tss) #1",
    author: "Joseph Sardin",
    url: "https://bigsoundbank.com/battery-joke-s0433.html",
  },
  airhorn: {
    title: "DJ airhorn sound",
    author: "pfranzen",
    url: "https://freesound.org/s/528807/",
  },
  "referee-whistle": {
    title: "Referee whistle blow, gymnasium.wav",
    author: "SpliceSound",
    url: "https://freesound.org/s/218318/",
  },
  "wolf-whistle": {
    title: "Wolf whistle",
    author: "Joseph Sardin",
    url: "https://bigsoundbank.com/whistling-dredge-s1172.html",
  },
  "boxing-bell": {
    title: "Boxing bell #1",
    author: "Joseph Sardin",
    url: "https://bigsoundbank.com/boxing-bell-1-s1926.html",
  },
  crickets: {
    title: "Lone cricket with other background crickets",
    author: "ellie.vanderlip",
    url: "https://freesound.org/s/704380/",
  },
  heartbeat: {
    title: "Heartbeat",
    author: "Joseph Sardin",
    url: "https://bigsoundbank.com/heart-beat-s0218.html",
  },
  "glass-shattering": {
    title: "Glass shattering",
    author: "Joseph Sardin",
    url: "https://bigsoundbank.com/glass-burst-s0148.html",
  },
  splash: {
    title: "Splash, Big #1",
    author: "Joseph Sardin",
    url: "https://bigsoundbank.com/splash-big-1-s1519.html",
  },
  burp: {
    title: "Burp #1",
    author: "Joseph Sardin",
    url: "https://bigsoundbank.com/burp-1-s1707.html",
  },
  rooster: {
    title: "Crowing rooster",
    author: "Joseph Sardin",
    url: "https://bigsoundbank.com/song-of-rooster-s0283.html",
  },
  "cow-moo": {
    title: "Cow moos #3",
    author: "Joseph Sardin",
    url: "https://bigsoundbank.com/cow-moos-3-s2383.html",
  },
  sheep: {
    title: "Sheep #1",
    author: "Joseph Sardin",
    url: "https://bigsoundbank.com/sheep-1-s2343.html",
  },
};

export const effectCredit = (id: string): (typeof effectCredits)[string] | undefined =>
  effectCredits[id];

export const effectName = (id: string) => effectNames[id] ?? id;

export const effectImage = (id: string) => asset(`effects/${id}.png`);

export const soundBoardGroups = [
  {
    name: t("Farts and burps"),
    effects: ["fart", "fart-2", "bad-chili-fart", "perfect-fart", "burp"],
  },
  {
    name: t("Crowd"),
    effects: ["applause", "cheering", "crowd-cheer", "crowd-gasp", "aww", "boo"],
  },
  { name: t("Animals"), effects: ["crickets", "rooster", "cow-moo", "sheep"] },
  {
    name: t("Moments"),
    effects: ["level-up", "sfx-magic", "tada", "fanfare", "sad-trombone", "drum-roll", "rimshot"],
  },
  {
    name: t("Signals"),
    effects: [
      "notification-2",
      "cash-register",
      "dingaling",
      "notification",
      "coin-dropping",
      "airhorn",
      "referee-whistle",
      "wolf-whistle",
      "boxing-bell",
    ],
  },
  { name: t("Effects"), effects: ["boing", "whoosh", "heartbeat", "glass-shattering", "splash"] },
];

let playing: HTMLAudioElement | null = null;

const [playingEffect, setPlayingEffect] = createSignal<string | null>(null);

export { playingEffect };

export const stopEffect = () => {
  playing?.pause();
  playing = null;
  setPlayingEffect(null);
};

export const playEffect = (id: string) => {
  stopEffect();
  const audio = new Audio(asset(`effects/${id}.mp3`));
  const ended = () => {
    if (playing === audio) {
      stopEffect();
    }
  };
  audio.addEventListener("ended", ended);
  audio.addEventListener("error", ended);
  playing = audio;
  setPlayingEffect(id);
  audio.play().catch(ended);
};
