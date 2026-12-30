import { BackendError, backendUrl, call as callBackend, post } from "./backend";
import { t } from "../i18n";

export type Tips = {
  amounts: number[];
};

type SpinOption = {
  spins: number;
  price: number;
};

export type Spin = {
  options: SpinOption[];
};

export type Effects = {
  price: number;
};

export type Media = {
  price: number;
  seconds: number;
  moderated: boolean;
};

export type Tiers = {
  tier1: number;
  tier2: number;
  tier3: number;
};

export type Feature<T> = T & { enabled: boolean };

export const isOn = <T>(feature: Feature<T> | null) => feature?.enabled === true;

export const tierNumbers = [1, 2, 3] as const;

export const tierCount = (tiers: Tiers, tier: number) =>
  tier === 1 ? tiers.tier1 : tier === 2 ? tiers.tier2 : tiers.tier3;

export type Page = {
  message: string | null;
  accent: string | null;
  font: string | null;
};

export type Settings = Page & {
  id: string;
  connected: boolean;
  currency: string;
  tips: Feature<Tips> | null;
  spin: Feature<Spin> | null;
  effects: Feature<Effects> | null;
  subSpins: Feature<Tiers> | null;
  subEffects: Feature<Tiers> | null;
  media: Feature<Media> | null;
  subMedia: Feature<Tiers> | null;
  paypal: boolean;
  merchantId: string | null;
  paypalPending: boolean;
  paypalSandbox: boolean;
  stripe: boolean;
  stripeAccountId: string | null;
  stripePending: boolean;
  stripeTest: boolean;
  payable: boolean;
  image: string | null;
};

export const accents = ["blue", "purple", "pink", "red", "orange", "green"];

export const isColor = (accent: string | null | undefined) =>
  accent != null && /^#[0-9a-f]{6}$/i.test(accent);

export const accentAttributes = (accent: string | null | undefined) =>
  isColor(accent)
    ? { "data-accent": "custom", style: { "--accent": accent! } }
    : { "data-accent": accent ?? undefined };

const fontFamilies: Record<string, () => Promise<unknown>[]> = {
  rounded: () => [],
  modern: () => [
    import("@fontsource/poppins/500.css"),
    import("@fontsource/poppins/600.css"),
    import("@fontsource/poppins/700.css"),
  ],
  serif: () => [
    import("@fontsource/playfair-display/500.css"),
    import("@fontsource/playfair-display/600.css"),
    import("@fontsource/playfair-display/700.css"),
  ],
  mono: () => [
    import("@fontsource/jetbrains-mono/500.css"),
    import("@fontsource/jetbrains-mono/600.css"),
    import("@fontsource/jetbrains-mono/700.css"),
  ],
  handwritten: () => [
    import("@fontsource/caveat/500.css"),
    import("@fontsource/caveat/600.css"),
    import("@fontsource/caveat/700.css"),
  ],
  pixel: () => [
    import("@fontsource/pixelify-sans/500.css"),
    import("@fontsource/pixelify-sans/600.css"),
    import("@fontsource/pixelify-sans/700.css"),
  ],
};

export const fonts = Object.keys(fontFamilies);

const loadedFonts = new Set<string>();

export const loadFonts = (names: string[]) => {
  for (const name of names) {
    if (!loadedFonts.has(name)) {
      loadedFonts.add(name);
      fontFamilies[name]?.();
    }
  }
};

export const titleFont = async (name: string | null | undefined) => {
  if (!name) {
    return;
  }
  loadedFonts.add(name);
  const loading = Promise.all(fontFamilies[name]?.() ?? []).then(() => {
    const sample = document.createElement("span");
    sample.dataset.font = name;
    sample.hidden = true;
    document.body.append(sample);
    const family = getComputedStyle(sample).getPropertyValue("--font-title");
    sample.remove();
    return document.fonts.load(`700 28px ${family}`);
  });
  await Promise.race([loading.catch(() => {}), new Promise((resolve) => setTimeout(resolve, 300))]);
};

export type Price = {
  price: number;
  currency: string;
};

export type PayPalConfig = {
  clientId: string;
  merchantId: string;
  environment: "production" | "sandbox";
};

export type StripeConfig = {
  publishableKey: string;
  accountId: string;
};

export type Provider = "paypal" | "stripe";

export type PublicPayment = {
  clientId: string | null;
  merchantId: string | null;
  environment: "production" | "sandbox" | null;
  stripe: StripeConfig | null;
};

export type PublicTips = PublicPayment & {
  amounts: number[];
  currency: string;
};

export type PublicEffects = PublicPayment & Price;

export type EffectOption = { id: string; kind: "sound" };

export type PublicMedia = PublicPayment & Price;

export type MediaOffer = {
  media: PublicMedia | null;
  subMedia: Tiers | null;
  seconds: number | null;
  moderated: boolean;
  available: boolean;
  connected: boolean;
};

export type VideoRequest = { url: string; start?: number; seconds?: number };

export type PublicSpin = PublicPayment & {
  options: SpinOption[];
  currency: string;
};

export type Order = {
  orderId: string;
  clientSecret?: string;
  price?: number;
  currency?: string;
};

export const currencies = [
  "AUD",
  "BRL",
  "CAD",
  "CHF",
  "CZK",
  "DKK",
  "EUR",
  "GBP",
  "HKD",
  "MXN",
  "NOK",
  "NZD",
  "PLN",
  "SEK",
  "SGD",
  "USD",
];

export const providers: Provider[] = ["paypal", "stripe"];

export const providerName = (provider: Provider) => (provider === "paypal" ? "PayPal" : "Stripe");

export const spinsText = (spins: number) =>
  spins === 1 ? t("1 spin") : t("{count} spins", { count: spins });

export const formatPrice = (price: Price, dropCents = false) =>
  new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: price.currency,
    minimumFractionDigits: dropCents && price.price % 100 === 0 ? 0 : 2,
  }).format(price.price / 100);

export const hundredths = (amount: string) =>
  Math.round(Number.parseFloat(amount.trim().replace(",", ".")) * 100);

export const amountText = (hundredths: number) => (hundredths / 100).toFixed(2);

const call = <T>(path: string, init?: RequestInit, viewer?: string) =>
  callBackend<T>(`/pages${path}`, viewer, init);

const pagePath = (id: string, rest = "") => `/${encodeURIComponent(id)}${rest}`;

const segments = { tip: "tips", spin: "spin", effect: "effects", media: "media" } as const;

export const captureOrder = async (kind: keyof typeof segments, id: string, orderId: string) => {
  const path = pagePath(id, `/${segments[kind]}/orders/${encodeURIComponent(orderId)}/capture`);
  for (let attempt = 1; ; attempt++) {
    try {
      return await call<object>(path, post());
    } catch (error) {
      if ((error instanceof BackendError && error.status < 500) || attempt === 4) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    }
  }
};

export type Platform = "twitch" | "kick";

export const platforms: Platform[] = ["twitch", "kick"];

export const platformNames: Record<Platform, string> = { twitch: "Twitch", kick: "Kick" };

export const channelUrl = (platform: Platform, login: string) =>
  platform === "twitch"
    ? `https://www.twitch.tv/${encodeURIComponent(login)}`
    : `https://kick.com/${encodeURIComponent(login)}`;

export const channelText = (platform: Platform, login: string) =>
  platform === "twitch" ? `twitch.tv/${login}` : `kick.com/${login}`;

export type Identity = {
  login: string;
  name: string;
  avatar: string | null;
};

type Identities = { twitch: Identity | null; kick: Identity | null };

export type Profile = Page &
  Identities & {
    handle: string;
    name: string;
    accent: string;
    image: string | null;
    icon: string | null;
    map: boolean;
    verified: boolean;
  };

export const identityOf = (
  profile: Identities,
  platform: Platform | null,
): (Identity & { platform: Platform }) | null => {
  for (const name of platform ? [platform] : platforms) {
    const identity = profile[name];
    if (identity) {
      return { ...identity, platform: name };
    }
  }
  return null;
};

export const shownStreamer = (
  profile: Identities & { name: string; verified: boolean },
  platform: Platform | null,
): (Identity & { platform: Platform; verified: boolean }) | null => {
  const identity = identityOf(profile, platform);
  return identity && { ...identity, name: profile.name, verified: profile.verified };
};

export const identitiesOf = (
  profile: Identities,
  platform: Platform | null,
): (Identity & { platform: Platform })[] =>
  [...platforms]
    .sort((first, second) => Number(second === platform) - Number(first === platform))
    .flatMap((name) => {
      const identity = profile[name];
      return identity ? [{ ...identity, platform: name }] : [];
    });

export const pageImageUrl = (id: string, version: string) =>
  `${backendUrl}/pages${pagePath(id, `/image?v=${encodeURIComponent(version)}`)}`;

export const streamerProfile = (id: string) => call<Profile>(pagePath(id));

export type Allowance = {
  platform: Platform;
  name: string;
  tier: number | null;
  allowance: number;
  left: number;
};

export const viewerSignInUrl = (platform: Platform, id: string) =>
  `${backendUrl}/auth/${platform}/login?${new URLSearchParams({ page: id })}`;

export type Perk = "spin" | "effect" | "media";

export const fetchAllowance = (id: string, perk: Perk, viewer: string) =>
  call<Allowance>(pagePath(id, `/${segments[perk]}/subscriber`), undefined, viewer);

const buyer = (user: string, message: string, provider: Provider) => ({
  user: user || null,
  message: message || null,
  provider,
});

export const streamerTips = async (id: string) =>
  (await call<{ tips: PublicTips | null }>(pagePath(id, "/tips"))).tips;

export const orderTip = (
  id: string,
  amount: number,
  user: string,
  message: string,
  provider: Provider,
) => call<Order>(pagePath(id, "/tips/orders"), post({ amount, ...buyer(user, message, provider) }));

export const streamerEffects = (id: string) =>
  call<{
    effects: PublicEffects | null;
    subEffects: Tiers | null;
    options: EffectOption[];
  }>(pagePath(id, "/effects"));

export const requestSubscriberEffect = (
  id: string,
  viewer: string,
  effect: string,
  message: string,
) =>
  call<{ left: number }>(
    pagePath(id, "/effects/subscriber"),
    post({ effect, message: message || null }),
    viewer,
  );

export const orderEffect = (
  id: string,
  effect: string,
  price: number,
  user: string,
  message: string,
  provider: Provider,
) =>
  call<Order>(
    pagePath(id, "/effects/orders"),
    post({ effect, price, ...buyer(user, message, provider) }),
  );

export const streamerMedia = (id: string) => call<MediaOffer>(pagePath(id, "/media"));

export const requestSubscriberMedia = (
  id: string,
  viewer: string,
  video: VideoRequest,
  message: string,
) =>
  call<{ left: number }>(
    pagePath(id, "/media/subscriber"),
    post({ ...video, message: message || null }),
    viewer,
  );

export const orderMedia = (
  id: string,
  video: VideoRequest,
  price: number,
  user: string,
  message: string,
  provider: Provider,
) =>
  call<Order>(
    pagePath(id, "/media/orders"),
    post({ ...video, price, ...buyer(user, message, provider) }),
  );

export type Wheel = {
  options: { text: string; weight: number }[];
};

export const pageEventsUrl = (id: string) => `${backendUrl}/pages${pagePath(id, "/events")}`;

export const streamerSpin = (id: string) =>
  call<{
    spin: PublicSpin | null;
    subSpins: Tiers | null;
    wheel: Wheel | null;
    connected: boolean;
  }>(pagePath(id, "/spin"));

export const requestSubscriberSpin = (id: string, viewer: string, message: string) =>
  call<{ left: number }>(
    pagePath(id, "/spin/subscriber"),
    post({ message: message || null }),
    viewer,
  );

export const orderSpin = (
  id: string,
  option: SpinOption,
  user: string,
  message: string,
  provider: Provider,
) =>
  call<Order>(
    pagePath(id, "/spin/orders"),
    post({ spins: option.spins, price: option.price, ...buyer(user, message, provider) }),
  );

export const idOfTwitchId = async (userId: string) =>
  (await call<{ id: string }>(`/twitch-id/${encodeURIComponent(userId)}`)).id;

export const idOfAddress = async (platform: Platform | null, name: string) =>
  (await call<{ id: string }>(`/${platform ?? "named"}/${encodeURIComponent(name)}`)).id;
