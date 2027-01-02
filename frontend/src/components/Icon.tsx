import type { JSX } from "@solidjs/web";
import type { RecentKind } from "../data/account";

export type IconName =
  | "chat"
  | "remote"
  | "smartphone"
  | "star"
  | "discord"
  | "discord-filled"
  | "github"
  | "warning"
  | "heart"
  | "sparkles"
  | "wheel"
  | "twitch"
  | "youtube"
  | "kick"
  | "google"
  | "facebook"
  | "x"
  | "whatsapp"
  | "reddit"
  | "link"
  | "share"
  | "obs"
  | "menu"
  | "close"
  | "copy"
  | "check"
  | "failed"
  | "clock"
  | "info"
  | "eye"
  | "eye-off"
  | "key"
  | "pencil"
  | "tip-jar"
  | "wallet"
  | "globe"
  | "image"
  | "chevron-down"
  | "play"
  | "pause"
  | "skip-back"
  | "skip-forward"
  | "trash"
  | "users"
  | "person-2"
  | "person-3"
  | "user"
  | "sign-out"
  | "chart"
  | "screen"
  | "broadcast"
  | "cloud"
  | "refresh"
  | "camera"
  | "mic"
  | "mic-off"
  | "music-mic"
  | "speaker-bubble"
  | "search"
  | "hand-pinch"
  | "phone-connection"
  | "chart-bar"
  | "face-dashed"
  | "privacy"
  | "tv"
  | "split-2x2"
  | "moonphase"
  | "mouth"
  | "face-smiling"
  | "wand-stars"
  | "memories"
  | "autostartstop"
  | "increase-indent"
  | "gimbal"
  | "video-circle"
  | "tornado"
  | "server"
  | "megaphone"
  | "speedometer"
  | "connection"
  | "record"
  | "location"
  | "gamepad"
  | "cpu"
  | "moblink"
  | "flashlight"
  | "stealth"
  | "reload"
  | "undo"
  | "gear"
  | "flame"
  | "bolt"
  | "waveform"
  | "chevron-left"
  | "chevron-right"
  | "film"
  | "moon"
  | "grid"
  | "square"
  | "shuffle"
  | "list"
  | "target"
  | "video"
  | "layout"
  | "maximize"
  | "minimize"
  | "more"
  | "rectangle-group"
  | "plus"
  | "photo-on-rectangle"
  | "sliders"
  | "layers-up"
  | "layers-down"
  | "square-fill"
  | "square-split-diagonal"
  | "arrow-left"
  | "arrow-right"
  | "arrow-down"
  | "arrow-up"
  | "minus-circle"
  | "plus-circle"
  | "zoom-out"
  | "zoom-in"
  | "arrow-left-circle"
  | "arrow-right-circle"
  | "arrow-up-circle"
  | "arrow-down-circle"
  | "textformat"
  | "map"
  | "camera-aperture"
  | "hands-clap"
  | "play-rectangle"
  | "person-circle-dashed"
  | "qrcode"
  | "rectangle-split"
  | "timer"
  | "resize-up"
  | "resize-down"
  | "person-circle"
  | "cable-slash"
  | "question-circle"
  | "arrow-up"
  | "arrow-down"
  | "flag"
  | "sort"
  | "calendar";

export const kindIcons: Record<RecentKind, IconName> = {
  tip: "heart",
  spin: "wheel",
  effect: "sparkles",
  media: "play-rectangle",
};

type Props = {
  name: IconName;
  class?: string;
  style?: JSX.CSSProperties;
};

const drawings: Record<IconName, () => JSX.Element> = {
  play: () => (
    <>
      <path d="M7 5v14l11-7L7 5Z" />
    </>
  ),
  pause: () => (
    <>
      <path d="M8 5v14M16 5v14" />
    </>
  ),
  "skip-back": () => (
    <>
      <path d="M18 5v14L8 12l10-7ZM6 5v14" />
    </>
  ),
  "skip-forward": () => (
    <>
      <path d="M6 5v14l10-7L6 5ZM18 5v14" />
    </>
  ),
  trash: () => (
    <>
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
    </>
  ),
  chart: () => (
    <>
      <path d="M4 20h16M7 17v-7M12 17V5M17 17v-4" />
    </>
  ),
  "sign-out": () => (
    <>
      <path d="M10 4H5v16h5M15 8l5 4-5 4M20 12H9" />
    </>
  ),
  user: () => (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 3.5-6.5 8-6.5s8 2.5 8 6.5" />
    </>
  ),
  users: () => (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5" />
      <path d="M15 4.7a3.5 3.5 0 0 1 0 6.6M18 14.8c2.4.6 4 2.3 4 5.2" />
    </>
  ),
  "person-2": () => (
    <>
      <circle cx="15.5" cy="7.5" r="3.3" />
      <path d="M9 19.5a6.5 6.5 0 0 1 13 0Z" />
      <circle cx="7" cy="8.5" r="2.6" />
      <path d="M6.5 19.5H2c0-3.5 2.2-5.8 5-5.8 1.2 0 2.2.3 3 .9" />
    </>
  ),
  "person-3": () => (
    <>
      <circle cx="12" cy="8" r="3" />
      <path d="M6.5 19.5a5.5 5.5 0 0 1 11 0Z" />
      <circle cx="5" cy="9.5" r="2" />
      <circle cx="19" cy="9.5" r="2" />
      <path d="M4.5 19.5h-3c0-2.6 1.5-4.3 3.5-4.3M19.5 19.5h3c0-2.6-1.5-4.3-3.5-4.3" />
    </>
  ),
  failed: () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9 9l6 6M15 9l-6 6" />
    </>
  ),
  chat: () => (
    <>
      <path d="M4 5h16v11H9l-5 4V5Z" />
      <path d="M8 9h8M8 12h5" />
    </>
  ),
  remote: () => (
    <>
      <rect x="3" y="5" width="18" height="12" rx="2" />
      <path d="M8 21h8M12 17v4" />
      <circle cx="12" cy="11" r="2.5" />
    </>
  ),
  smartphone: () => (
    <>
      <rect x="6" y="2" width="12" height="20" rx="2.5" />
      <path d="M11 18h2" />
    </>
  ),
  "tip-jar": () => (
    <>
      <path d="M4 10h16M5 10v8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3v-8" />
      <path d="M7 10a3 3 0 0 1 6 0" />
      <circle cx="15.5" cy="5" r="2" />
    </>
  ),
  "chevron-down": () => (
    <>
      <path d="M6 9l6 6 6-6" />
    </>
  ),
  globe: () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </>
  ),
  image: () => (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" />
    </>
  ),
  wallet: () => (
    <>
      <path d="M17 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2H5a2 2 0 0 1-2-2" />
      <path d="M16.5 13.5h.01" />
    </>
  ),
  discord: () => (
    <>
      <path d="M4 6.5c2-1 4-1.5 4-1.5l.6 1.3a12 12 0 0 1 6.8 0L16 5s2 .5 4 1.5c1.5 4 2 8 1.5 11-1.6 1.3-4 2.2-4 2.2l-.9-1.6c-2.8 1.2-6.4 1.2-9.2 0L6.5 19.7s-2.4-.9-4-2.2C2 14.5 2.5 10.5 4 6.5Z" />
      <circle cx="9" cy="12.5" r="1.3" />
      <circle cx="15" cy="12.5" r="1.3" />
    </>
  ),
  "discord-filled": () => (
    <>
      <path
        fill="currentColor"
        stroke="none"
        d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z"
      />
    </>
  ),
  github: () => (
    <>
      <path d="M9 19c-4 1.5-4-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1-.3-3.4 1.3a11.7 11.7 0 0 0-6.2 0C6.5 2.8 5.5 3.1 5.5 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21" />
    </>
  ),
  warning: () => (
    <>
      <path d="M12 3l10 18H2L12 3Z" />
      <path d="M12 10v5M12 18h.01" />
    </>
  ),
  sparkles: () => (
    <>
      <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z" />
    </>
  ),
  heart: () => (
    <>
      <path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10Z" />
    </>
  ),
  wheel: () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4" />
    </>
  ),
  twitch: () => (
    <>
      <path
        fill="currentColor"
        stroke="none"
        d="M11.571 4.714h1.715v5.143H11.571zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z"
      />
    </>
  ),
  youtube: () => (
    <>
      <path
        fill="currentColor"
        stroke="none"
        d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"
      />
    </>
  ),
  kick: () => (
    <>
      <path
        fill="currentColor"
        stroke="none"
        d="M1.333 0h8v5.333H12V2.667h2.667V0h8v8H20v2.667h-2.667v2.666H20V16h2.667v8h-8v-2.667H12v-2.666H9.333V24h-8Z"
      />
    </>
  ),
  google: () => (
    <>
      <path
        fill="#4285f4"
        stroke="none"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34a853"
        stroke="none"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#fbbc05"
        stroke="none"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#ea4335"
        stroke="none"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </>
  ),
  facebook: () => (
    <>
      <path
        fill="currentColor"
        stroke="none"
        d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"
      />
    </>
  ),
  x: () => (
    <>
      <path
        fill="currentColor"
        stroke="none"
        d="M14.234 10.162 22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299-.929-1.329L3.076 1.56h3.182l5.965 8.532.929 1.329 7.754 11.09h-3.182z"
      />
    </>
  ),
  whatsapp: () => (
    <>
      <path
        fill="currentColor"
        stroke="none"
        d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"
      />
    </>
  ),
  reddit: () => (
    <>
      <path
        fill="currentColor"
        stroke="none"
        d="M12 0C5.373 0 0 5.373 0 12c0 3.314 1.343 6.314 3.515 8.485l-2.286 2.286C.775 23.225 1.097 24 1.738 24H12c6.627 0 12-5.373 12-12S18.627 0 12 0Zm4.388 3.199c1.104 0 1.999.895 1.999 1.999 0 1.105-.895 2-1.999 2-.946 0-1.739-.657-1.947-1.539v.002c-1.147.162-2.032 1.15-2.032 2.341v.007c1.776.067 3.4.567 4.686 1.363.473-.363 1.064-.58 1.707-.58 1.547 0 2.802 1.254 2.802 2.802 0 1.117-.655 2.081-1.601 2.531-.088 3.256-3.637 5.876-7.997 5.876-4.361 0-7.905-2.617-7.998-5.87-.954-.447-1.614-1.415-1.614-2.538 0-1.548 1.255-2.802 2.803-2.802.645 0 1.239.218 1.712.585 1.275-.79 2.881-1.291 4.64-1.365v-.01c0-1.663 1.263-3.034 2.88-3.207.188-.911.993-1.595 1.959-1.595Zm-8.085 8.376c-.784 0-1.459.78-1.506 1.797-.047 1.016.64 1.429 1.426 1.429.786 0 1.371-.369 1.418-1.385.047-1.017-.553-1.841-1.338-1.841Zm7.406 0c-.786 0-1.385.824-1.338 1.841.047 1.017.634 1.385 1.418 1.385.785 0 1.473-.413 1.426-1.429-.046-1.017-.721-1.797-1.506-1.797Zm-3.703 4.013c-.974 0-1.907.048-2.77.135-.147.015-.241.168-.183.305.483 1.154 1.622 1.964 2.953 1.964 1.33 0 2.47-.81 2.953-1.964.057-.137-.037-.29-.184-.305-.863-.087-1.795-.135-2.769-.135Z"
      />
    </>
  ),
  link: () => (
    <>
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </>
  ),
  share: () => (
    <>
      <path d="M12 3v12M8 7l4-4 4 4" />
      <path d="M8 10H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-2" />
    </>
  ),
  obs: () => (
    <>
      <circle cx="12" cy="12" r="10" stroke-width="2.2" />
      <circle cx="12" cy="7.5" r="2" fill="currentColor" stroke="none" />
      <circle cx="8" cy="14.5" r="2" fill="currentColor" stroke="none" />
      <circle cx="16" cy="14.5" r="2" fill="currentColor" stroke="none" />
    </>
  ),
  star: () => (
    <>
      <path
        fill="currentColor"
        stroke="none"
        d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8L12 2.5Z"
      />
    </>
  ),
  menu: () => (
    <>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </>
  ),
  close: () => (
    <>
      <path d="M6 6l12 12M18 6L6 18" />
    </>
  ),
  copy: () => (
    <>
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
    </>
  ),
  clock: () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  info: () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  check: () => (
    <>
      <path d="M5 12.5l4.5 4.5L19 7" />
    </>
  ),
  eye: () => (
    <>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  "eye-off": () => (
    <>
      <path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-2.4 3.4M6.6 6.6C3.7 8.5 2 12 2 12s3.5 7 10 7c1.9 0 3.5-.6 4.9-1.4M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" />
    </>
  ),
  key: () => (
    <>
      <circle cx="8" cy="15" r="4.5" />
      <path d="M11.2 11.8L20 3M16.5 6.5l3 3" />
    </>
  ),
  pencil: () => (
    <>
      <path d="M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4" />
    </>
  ),
  screen: () => (
    <>
      <rect x="2" y="6" width="20" height="12" rx="3" />
      <path d="M5.5 10v4" />
    </>
  ),
  refresh: () => (
    <>
      <path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5" />
    </>
  ),
  cloud: () => (
    <>
      <path d="M7 18a4 4 0 0 1-.6-7.95A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9H7z" />
    </>
  ),
  broadcast: () => (
    <>
      <circle cx="12" cy="12" r="1.5" />
      <path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8" />
    </>
  ),
  camera: () => (
    <>
      <path d="M3 8h4l2-3h6l2 3h4v11H3V8Z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  mic: () => (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6" />
    </>
  ),
  "speaker-bubble": () => (
    <>
      <path d="M4.5 4h15A2 2 0 0 1 21.5 6v9.5a2 2 0 0 1-2 2H11l-4.5 3.5v-3.5h-2a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" />
      <path d="M7 9.7h1.8l2.2-1.9v6l-2.2-1.9H7ZM13.7 9.3a2.3 2.3 0 0 1 0 3M15.7 7.8a4.6 4.6 0 0 1 0 6" />
    </>
  ),
  "music-mic": () => (
    <>
      <circle cx="15" cy="9" r="5" />
      <path d="M10.8 7.6 16.4 13.2M10.5 11.2 4.5 18.3a.9.9 0 0 0 1.2 1.2l7.1-6" />
    </>
  ),
  "mic-off": () => (
    <>
      <path d="M15 10V6a3 3 0 0 0-5.7-1.3M9 9v2a3 3 0 0 0 4.6 2.5M5 11a7 7 0 0 0 11.5 5.4M19 11a7 7 0 0 1-.6 2.8M12 18v3M9 21h6M3 3l18 18" />
    </>
  ),
  search: () => (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="m20 20-4.5-4.5" />
    </>
  ),
  "phone-connection": () => (
    <>
      <path d="M4 6h2.5l1.5 4-2 1.5a10 10 0 0 0 5 5l1.5-2 4 1.5v2.5a2 2 0 0 1-2 2A14 14 0 0 1 2 8a2 2 0 0 1 2-2Z" />
      <path d="M13 11h.01M16 8h.01M18.5 5.5 21 3" />
    </>
  ),
  "chart-bar": () => (
    <>
      <g fill="currentColor" stroke="none">
        <rect x="3.5" y="10" width="3.5" height="8" rx="1" />
        <rect x="8" y="4.5" width="3.5" height="13.5" rx="1" />
        <rect x="12.5" y="6.5" width="3.5" height="11.5" rx="1" />
        <rect x="17" y="11" width="3.5" height="7" rx="1" />
      </g>
      <path d="M3 21h18" />
    </>
  ),
  "face-dashed": () => (
    <>
      <circle cx="12" cy="12" r="9" stroke-dasharray="4.1 2.97" />
      <path d="M9 10h.01M15 10h.01" stroke-width="2.6" />
      <path d="M8.5 14.5a4 4 0 0 0 7 0" />
    </>
  ),
  privacy: () => (
    <>
      <path d="M3 8.5V6a1 1 0 0 1 1-1h2.5M17.5 5H20a1 1 0 0 1 1 1v2.5M21 15.5V18a1 1 0 0 1-1 1h-2.5M6.5 19H4a1 1 0 0 1-1-1v-2.5M10 5h4M10 19h4M3 11v2M21 11v2" />
      <circle cx="12" cy="12" r="3.5" />
    </>
  ),
  tv: () => (
    <>
      <rect x="2" y="3.5" width="20" height="14" rx="2" />
      <path d="M7 21h10" />
    </>
  ),
  "split-2x2": () => (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M12 3v18M3 12h18" />
    </>
  ),
  moonphase: () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3a9 9 0 0 0 0 18 3.5 9 0 0 1 0-18Z" fill="currentColor" />
    </>
  ),
  mouth: () => (
    <>
      <path d="M2 12c2-2.5 4.5-5 7-5 1.3 0 2.2.7 3 1.5.8-.8 1.7-1.5 3-1.5 2.5 0 5 2.5 7 5-2.5 3.5-6 6-10 6S4.5 15.5 2 12Z" />
      <path d="M2 12c3 1.2 6.5 1.8 10 1.8s7-.6 10-1.8" />
    </>
  ),
  "face-smiling": () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9 10h.01M15 10h.01" stroke-width="2.6" />
      <path d="M8 14a4.5 4.5 0 0 0 8 0" />
    </>
  ),
  "wand-stars": () => (
    <>
      <path d="M12.8 10.8 20.5 20M10.3 7.8l.9 1.1" />
      <g fill="currentColor" stroke="none">
        <path d="M16 1.5Q16 5 19.5 5 16 5 16 8.5 16 5 12.5 5 16 5 16 1.5Z" />
        <path d="M6 8Q6 10.5 8.5 10.5 6 10.5 6 13 6 10.5 3.5 10.5 6 10.5 6 8Z" />
        <path d="M4.5 15Q4.5 17 6.5 17 4.5 17 4.5 19 4.5 17 2.5 17 4.5 17 4.5 15Z" />
      </g>
    </>
  ),
  memories: () => (
    <>
      <path d="M5.6 6.4A8.5 8.5 0 1 1 3.5 12M1.5 9.8 3.5 12l2.2-2" />
      <path d="M10 8.5v7l5.5-3.5Z" fill="currentColor" />
    </>
  ),
  autostartstop: () => (
    <>
      <path d="M19.8 16.5A9 9 0 1 0 13.5 20.9M11.2 18.6l2.3 2.3-2.3 2" />
      <path d="M8.5 16 12 7l3.5 9M9.7 13h4.6" />
    </>
  ),
  "increase-indent": () => (
    <>
      <path d="M9 5h12M13 9.7h8M13 14.3h8M9 19h12" />
      <path d="M3.5 9.5v5l4-2.5Z" fill="currentColor" />
    </>
  ),
  gimbal: () => (
    <>
      <path d="M3 7V5a1.5 1.5 0 0 1 1.5-1.5h2M17.5 3.5h2A1.5 1.5 0 0 1 21 5v2M21 12v2a1.5 1.5 0 0 1-1.5 1.5h-2M6.5 15.5h-2A1.5 1.5 0 0 1 3 14v-2" />
      <circle cx="12" cy="9" r="3" />
      <path d="M12 12v6" />
      <rect x="8.5" y="18" width="7" height="3.5" rx="1" />
    </>
  ),
  "video-circle": () => (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <rect x="6.5" y="9" width="7.5" height="6" rx="1.2" fill="currentColor" />
      <path d="M14 11.5 17.5 9.5v5L14 12.5Z" fill="currentColor" />
    </>
  ),
  "hand-pinch": () => (
    <>
      <path d="M8 7.2c1.6-1.6 4-2.3 6.8-2.1 3 .2 5.3 1 6.3 2.7.8 1.4 1 3.4 1 5.3 0 4.4-3 7.4-7 7.4-3 0-5.4-1.9-7.4-4.4L6.3 14a1.3 1.3 0 0 1 2-1.6l2.4 2.1c1.5 1.3 3.4 1 3.9-.9.4-1.5-.1-3.4-1.6-3.9-1.4-.4-3.2 0-4.7.2A1.5 1.5 0 0 1 8 7.2Z" />
      <path d="M15.7 5.4c.6.6 1 1.4 1.1 2.4M18.8 6.3c.4.4.6.9.7 1.5M4.8 4.6A10 10 0 0 0 2.4 8.7M2.4 14a10 10 0 0 0 2.4 4.4" />
    </>
  ),
  tornado: () => (
    <>
      <path d="M8.5 3.3C5.9 3.8 4 4.8 4 6c0 1.7 3.6 3 8 3s8-1.3 8-3c0-1.5-2.7-2.7-6.4-3-2.4-.2-4.5.2-5.3.8" />
      <path d="M5.5 12.5c4.5.6 9.5.5 14-.7M9.5 15.8c3 .2 6.5 0 9.5-.8M11.5 18.8h5.5M11 21.6h2.5" />
    </>
  ),
  server: () => (
    <>
      <rect x="4" y="4" width="16" height="7" rx="1.5" />
      <rect x="4" y="13" width="16" height="7" rx="1.5" />
      <path d="M8 7.5h.01M8 16.5h.01" />
    </>
  ),
  megaphone: () => (
    <>
      <path d="M4 10v4h3l8 4V6l-8 4H4Z" />
      <path d="M18.5 9a4 4 0 0 1 0 6" />
    </>
  ),
  speedometer: () => (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 12 9 8M12 5.5v1.3M16.6 7.4l-.9.9M18.5 12h-1.3M5.5 12h1.3M7.4 7.4l.9.9" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  connection: () => (
    <>
      <path d="M5 19v-3M10 19v-6M15 19V9M20 19V5" />
    </>
  ),
  record: () => (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4" fill="currentColor" />
    </>
  ),
  location: () => (
    <>
      <path d="M12 21s-6.5-5.5-6.5-11a6.5 6.5 0 0 1 13 0c0 5.5-6.5 11-6.5 11Z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  gamepad: () => (
    <>
      <path d="M7 8h10a4 4 0 0 1 4 4v2.5a2.5 2.5 0 0 1-4.6 1.4L15 14H9l-1.4 1.9A2.5 2.5 0 0 1 3 14.5V12a4 4 0 0 1 4-4Z" />
      <path d="M8 10.5v3M6.5 12h3M15.5 11h.01M17.5 13h.01" />
    </>
  ),
  cpu: () => (
    <>
      <rect x="6" y="6" width="12" height="12" rx="2" />
      <path d="M10 10h4v4h-4zM9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" />
    </>
  ),
  moblink: () => (
    <>
      <rect x="3" y="3" width="11" height="7" rx="1.5" />
      <rect x="10" y="14" width="11" height="7" rx="1.5" />
      <path d="M8.5 10v7.5H10" />
    </>
  ),
  flashlight: () => (
    <>
      <path d="M8 2.5h8v3l-1.5 3.5v11.5a1.5 1.5 0 0 1-1.5 1.5h-2a1.5 1.5 0 0 1-1.5-1.5V9L8 5.5Z" />
      <path d="M8.5 6h7" />
      <circle cx="12" cy="13" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  stealth: () => (
    <>
      <path d="M2 19h20M7 19a5 5 0 0 1 10 0M3 15.5h2M19 15.5h2M5.5 10.5l1.3 1.3M18.5 10.5l-1.3 1.3M12 3v6M9.5 6.5 12 9l2.5-2.5" />
    </>
  ),
  undo: () => (
    <>
      <path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </>
  ),
  reload: () => (
    <>
      <path d="M20 12a8 8 0 1 1-2.3-5.7M20 3.5V8h-4.5" />
    </>
  ),
  gear: () => (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
    </>
  ),
  flame: () => (
    <>
      <path d="M12 21.5a6.5 6.5 0 0 0 6.5-6.5c0-4.5-3.5-7-4.5-12-2.5 2-4 4.5-4 7-1-.8-1.8-2-2-3-2 2-2.5 5-2.5 8a6.5 6.5 0 0 0 6.5 6.5Z" />
    </>
  ),
  bolt: () => (
    <>
      <path d="M13 2.5 4.5 14H11l-1 7.5L18.5 10H12l1-7.5Z" fill="currentColor" />
    </>
  ),
  waveform: () => (
    <>
      <path d="M3 10.5v3M7 7v10M11 3.5v17M15 7.5v9M19 10v4" />
    </>
  ),
  "chevron-left": () => (
    <>
      <path d="m15 5-7 7 7 7" />
    </>
  ),
  "chevron-right": () => (
    <>
      <path d="m9 5 7 7-7 7" />
    </>
  ),
  film: () => (
    <>
      <rect x="2" y="4.5" width="20" height="15" rx="2" />
      <path d="M6.5 4.5v15M17.5 4.5v15M2 9.5h4.5M2 14.5h4.5M17.5 9.5H22M17.5 14.5H22M6.5 12h11" />
    </>
  ),
  moon: () => (
    <>
      <path d="M20 15A8.5 8.5 0 1 1 9 4a8.5 8.5 0 0 0 11 11Z" />
    </>
  ),
  layout: () => (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M12 4v16M12 12h9" />
    </>
  ),
  maximize: () => (
    <>
      <path d="M14 4h6v6M10 20H4v-6M20 4l-6 6M4 20l6-6" />
    </>
  ),
  minimize: () => (
    <>
      <path d="M4 14h6v6M20 10h-6V4M10 14l-6 6M14 10l6-6" />
    </>
  ),
  more: () => (
    <>
      <circle cx="5" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
    </>
  ),
  grid: () => (
    <>
      <rect x="4" y="4" width="16" height="16" rx="1.5" />
      <path d="M9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16" />
    </>
  ),
  square: () => (
    <>
      <rect x="5" y="5" width="14" height="14" rx="1.5" />
    </>
  ),
  shuffle: () => (
    <>
      <path d="M3 7h3.5c4 0 6 10 10 10H21M18 14l3 3-3 3M3 17h3.5c1.5 0 2.7-1.4 3.7-3.2M13.8 10.2c1-1.8 2.2-3.2 3.7-3.2H21M18 4l3 3-3 3" />
    </>
  ),
  list: () => (
    <>
      <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />
    </>
  ),
  target: () => (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3" />
      <path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3" />
    </>
  ),
  video: () => (
    <>
      <rect x="3" y="6" width="13" height="12" rx="2" />
      <path d="m16 10.5 5-3v9l-5-3" />
    </>
  ),
  "rectangle-group": () => (
    <>
      <rect x="2" y="5" width="10" height="6" rx="1.5" />
      <rect x="3.5" y="13" width="8.5" height="6" rx="1.5" />
      <rect x="14" y="5" width="8" height="14" rx="1.5" />
    </>
  ),
  plus: () => (
    <>
      <path d="M12 5v14M5 12h14" />
    </>
  ),
  "photo-on-rectangle": () => (
    <>
      <rect x="3" y="7" width="14" height="12" rx="2" />
      <path d="M8 7V5.5A1.5 1.5 0 0 1 9.5 4h10A1.5 1.5 0 0 1 21 5.5v10a1.5 1.5 0 0 1-1.5 1.5H19M3 16l4-4 3 3 2-2 5 5" />
    </>
  ),
  sliders: () => (
    <>
      <path d="M4 7h16M4 12h16M4 17h16" />
      <circle cx="9" cy="7" r="2" fill="currentColor" />
      <circle cx="15" cy="12" r="2" fill="currentColor" />
      <circle cx="7" cy="17" r="2" fill="currentColor" />
    </>
  ),
  "layers-up": () => (
    <>
      <path d="M12 3.5 20.5 8 12 12.5 3.5 8Z" fill="currentColor" />
      <path d="M3.5 13 12 17.5 20.5 13" />
    </>
  ),
  "layers-down": () => (
    <>
      <path d="M12 3.5 20.5 8 12 12.5 3.5 8Z" />
      <path d="M3.5 13.5 12 18l8.5-4.5L12 9.3Z" fill="currentColor" />
    </>
  ),
  "square-fill": () => (
    <>
      <rect x="5" y="5" width="14" height="14" rx="1.5" fill="currentColor" />
    </>
  ),
  "square-split-diagonal": () => (
    <>
      <rect x="5" y="5" width="14" height="14" rx="1.5" />
      <path d="m5 5 14 14M19 5 5 19" />
    </>
  ),
  "arrow-left": () => (
    <>
      <path d="M19 12H5m6-6-6 6 6 6" />
    </>
  ),
  "arrow-right": () => (
    <>
      <path d="M5 12h14m-6-6 6 6-6 6" />
    </>
  ),
  "arrow-down": () => (
    <>
      <path d="M12 5v14m-6-6 6 6 6-6" />
    </>
  ),
  "arrow-up": () => (
    <>
      <path d="M12 19V5m-6 6 6-6 6 6" />
    </>
  ),
  "minus-circle": () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12h8" />
    </>
  ),
  "plus-circle": () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v8M8 12h8" />
    </>
  ),
  "zoom-out": () => (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="m20 20-4.5-4.5M8 11h6" />
    </>
  ),
  "zoom-in": () => (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="m20 20-4.5-4.5M8 11h6m-3-3v6" />
    </>
  ),
  "arrow-left-circle": () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M16 12H8m3.5-3.5L8 12l3.5 3.5" />
    </>
  ),
  "arrow-right-circle": () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12h8m-3.5-3.5L16 12l-3.5 3.5" />
    </>
  ),
  "arrow-up-circle": () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 16V8m-3.5 3.5L12 8l3.5 3.5" />
    </>
  ),
  "arrow-down-circle": () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v8m-3.5-3.5L12 16l3.5-3.5" />
    </>
  ),
  textformat: () => (
    <>
      <path d="M3 17l4.5-11L12 17M4.7 13h5.6" />
      <circle cx="17.5" cy="14" r="3" />
      <path d="M20.5 11v6" />
    </>
  ),
  map: () => (
    <>
      <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2ZM9 4v14M15 6v14" />
    </>
  ),
  "camera-aperture": () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3v9l7.8 4.5M12 12l-7.8 4.5M4.2 7.5 12 12M19.8 7.5 12 12" />
    </>
  ),
  "hands-clap": () => (
    <>
      <path d="M8 11 4.5 7.5 6 6l3.5 3.5M12 9 9 5l1.5-1.5L14 7M16 11l3.5-3.5L18 6l-3.5 3.5M7 13.5 12 20l5-6.5" />
    </>
  ),
  "play-rectangle": () => (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M10 9v6l5-3-5-3Z" fill="currentColor" />
    </>
  ),
  "person-circle": () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="10" r="3" />
      <path d="M6.5 18.5a6 6 0 0 1 11 0" />
    </>
  ),
  "person-circle-dashed": () => (
    <>
      <circle cx="12" cy="12" r="9" stroke-dasharray="3 2.5" />
      <circle cx="12" cy="10" r="3" />
      <path d="M6.5 18.5a6 6 0 0 1 11 0" />
    </>
  ),
  qrcode: () => (
    <>
      <rect x="4" y="4" width="6" height="6" rx="1" />
      <rect x="14" y="4" width="6" height="6" rx="1" />
      <rect x="4" y="14" width="6" height="6" rx="1" />
      <path d="M14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z" fill="currentColor" />
    </>
  ),
  "rectangle-split": () => (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M12 5v14" />
    </>
  ),
  timer: () => (
    <>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2.5 2.5M9.5 2h5" />
    </>
  ),
  "resize-up": () => (
    <>
      <rect x="4" y="4" width="16" height="16" rx="1.5" />
      <path d="M9 15l6-6M10.5 9H15v4.5" />
    </>
  ),
  "resize-down": () => (
    <>
      <rect x="4" y="4" width="16" height="16" rx="1.5" />
      <path d="M15 9l-6 6M13.5 15H9v-4.5" />
    </>
  ),
  "cable-slash": () => (
    <>
      <path d="M4 20 20 4M9 10V5h6v5M9 10h6a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2ZM12 12v8" />
    </>
  ),
  "question-circle": () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.7M12 16.5h.01" />
    </>
  ),
  flag: () => (
    <>
      <path d="M5 20V5c2.2-1.7 4.8-1.7 7 0s4.8 1.7 7 0v9c-2.2 1.7-4.8 1.7-7 0s-4.8-1.7-7 0" />
    </>
  ),
  sort: () => (
    <>
      <path d="M7 20V4M3 8l4-4 4 4M17 4v16M13 16l4 4 4-4" />
    </>
  ),
  calendar: () => (
    <>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M8 3v4M16 3v4M4 10h16" />
    </>
  ),
};

/** Stroke-based icons on a 24px grid. Color comes from `currentColor`. */
export default function Icon(props: Props) {
  return (
    <svg
      viewBox="0 0 24 24"
      class={props.class ?? "size-7"}
      style={props.style}
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {drawings[props.name]()}
    </svg>
  );
}
