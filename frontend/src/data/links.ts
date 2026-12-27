import { asset } from "../asset";

declare global {
  interface Window {
    config: {
      backendUrl: string;
      landingPage?: "default" | "compact";
      instanceName?: string;
      mapTilesUrl?: string;
      mapTilesAttribution?: string;
      frontendUrl?: string;
    };
    Twitch?: {
      ext: { onAuthorized: (callback: (auth: { channelId: string }) => void) => void };
    };
  }
}

export const cloudTravelsUrl = (handle: string | null | undefined, login: string, place?: string) =>
  `${(window.config.frontendUrl?.trim() || "https://cloud.moblin.app").replace(/\/+$/, "")}/${
    handle ? encodeURIComponent(handle) : `twitch/${encodeURIComponent(login)}`
  }/travels${place ? `#${encodeURIComponent(place)}` : ""}`;

export const isCompactLanding = () => window.config.landingPage === "compact";

export const instanceName = () => window.config.instanceName?.trim();

export const mapTiles = () => ({
  url: window.config.mapTilesUrl?.trim() || "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  attribution: window.config.mapTilesAttribution?.trim() || null,
});

export const cloudName = () => {
  const name = instanceName();
  return name ? `Moblin Cloud — ${name}` : "Moblin Cloud";
};

export const links = {
  api: window.config.backendUrl,
  website: "https://moblin.app",
  docs: "https://moblin.app/docs/",
  discord: "https://discord.gg/kh3KMng4JV",
  discordPremium: "https://discord.gg/nt3UwHqbMM",
  github: "https://github.com/eerimoq/moblin",
  cloudGithub: "https://github.com/eerimoq/moblin_cloud",
  privacyPolicy: "https://eerimoq.github.io/moblin/privacy-policy/en.html",
  placeSearch: "https://nominatim.openstreetmap.org/search",
  placeCountry: "https://nominatim.openstreetmap.org/reverse",
  osmCopyright: "https://www.openstreetmap.org/copyright",
  rickRoll: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  rickRollEmbed: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1",
} as const;

/** Pages, relative to the site root. */
export const pages = {
  dashboard: "/",
  assisted: "/dashboard/",
  account: "/account/",
  connect: "/connect/",
  ai: "/ai/",
  device: "/device/",
  monitor: "/monitor/",
  travels: "/travels/",
  admin: "/admin/",
  terms: "/terms/",
  versions: "/versions/",
} as const;

export const deviceUrl = (page: string, device: string) =>
  `${asset(pages.device)}${encodeURIComponent(page)}/${encodeURIComponent(device)}`;

export const pagePath = (platform: string | null, name: string) =>
  asset(`/${platform ? `${platform}/` : ""}${encodeURIComponent(name)}`);

export const pageUrl = (path: string) => new URL(path, location.origin).href;

export const travelsPath = (platform: string | null, name: string) =>
  `${pagePath(platform, name)}/travels`;

export type StreamerPaths = { overview: string | null; tip: string; travels: string };

export function namedPaths(handle: string) {
  const overview = pagePath(null, handle);
  return { overview, tip: `${overview}/tip`, travels: travelsPath(null, handle) };
}

export function streamerPaths(
  handle: string | null | undefined,
  channel: { platform: string; login: string } | null,
): StreamerPaths | null {
  if (handle) {
    return namedPaths(handle);
  }
  return channel
    ? {
        overview: null,
        tip: pagePath(channel.platform, channel.login),
        travels: travelsPath(channel.platform, channel.login),
      }
    : null;
}

export const monitorUrl = (page: string) => `${asset(pages.monitor)}${encodeURIComponent(page)}`;
