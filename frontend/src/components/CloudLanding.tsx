import { createSignal, For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { asset } from "../asset";
import {
  anyoneCanSignIn,
  noSignInPlatforms,
  paymentProviders,
  paymentProvidersText,
  signInPlatforms,
  type SignInFailure,
} from "../data/account";
import { isCompactLanding, pages } from "../data/links";
import { AiChat } from "./AiParts";
import Icon, { kindIcons, type IconName } from "./Icon";
import {
  buttonClass,
  Notice,
  PlatformSignIn,
  signInButtonsClass,
  SignInNotices,
} from "./PageParts";
import { platformNames } from "../data/remoteControl";
import { t } from "../i18n";
import CompactLanding from "./CompactLanding";

function SignInButtons(props: { notSetUp?: string }) {
  return (
    <div class={["min-h-12", signInButtonsClass]}>
      <For each={signInPlatforms()}>
        {(platform) => (
          <PlatformSignIn platform={platform} large>
            {t("Sign in with {platform}", { platform: platformNames[platform] })}
          </PlatformSignIn>
        )}
      </For>
      <Show when={noSignInPlatforms()}>
        <Notice status>{props.notSetUp ?? t("Signing in is not set up on this server.")}</Notice>
      </Show>
    </div>
  );
}

function Eyebrow(props: { children: JSX.Element }) {
  return (
    <span class="font-display text-[13px] font-black tracking-[0.08em] text-leaf uppercase">
      {props.children}
    </span>
  );
}

function TipCard() {
  const ways: { icon: IconName; title: string }[] = [
    { icon: kindIcons.tip, title: t("Message") },
    { icon: kindIcons.spin, title: t("Spin the wheel") },
    { icon: kindIcons.effect, title: t("Effect") },
  ];
  return (
    <div class="rounded-3xl border border-line bg-page p-3 shadow-2xl">
      <img
        src={asset("cloud-banner.svg")}
        alt=""
        class="aspect-[3/1] w-full rounded-2xl object-cover"
      />
      <div class="flex items-end gap-3 px-3">
        <img
          src={asset("cards/avatar-happy.png")}
          alt=""
          class="-mt-7 size-16 rounded-full border-4 border-page bg-ghost"
        />
        <span class="flex items-center gap-1.5 pb-1 text-[14px] text-ink-2">
          <Icon name="twitch" class="size-4 text-twitch" />
          twitch.tv/mobby
        </span>
      </div>
      <p class="px-3 pt-4 pb-3 font-display text-2xl font-bold">
        {t("Tip {name}", { name: "Mobby" })}
      </p>
      <div class="flex flex-col gap-2 px-1 pb-1">
        <For each={ways}>
          {(way, index) => (
            <div
              class={[
                "flex items-center gap-3 rounded-2xl border px-3 py-2.5",
                index() === 0 ? "border-moss bg-well" : "border-line bg-card",
              ]}
            >
              <span
                class={[
                  "flex size-9 items-center justify-center rounded-full",
                  index() === 0 ? "bg-moss text-white" : "bg-well text-leaf",
                ]}
              >
                <Icon name={way.icon} class="size-[18px]" />
              </span>
              <span class="font-display text-[16px] font-bold">{way.title}</span>
            </div>
          )}
        </For>
      </div>
    </div>
  );
}

function PlaceCard() {
  return (
    <div class="w-52 overflow-hidden rounded-2xl border border-line bg-card shadow-xl">
      <img src={asset("gamla-linkoping.jpg")} alt="" class="aspect-[16/10] w-full object-cover" />
      <div class="flex items-center gap-2.5 px-3.5 py-3">
        <span class="flex size-8 shrink-0 items-center justify-center rounded-full bg-moss text-white">
          <Icon name="location" class="size-4" />
        </span>
        <span class="flex min-w-0 flex-col">
          <span class="truncate text-[15px] font-semibold">Gamla Linköping</span>
          <span class="text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">
            {t("Sweden")}
          </span>
        </span>
      </div>
    </div>
  );
}

function DeviceCard() {
  return (
    <div class="flex w-56 flex-col gap-2.5 rounded-2xl border border-line bg-card px-3.5 py-3 shadow-xl">
      <div class="flex items-center gap-2.5">
        <span class="flex size-8 shrink-0 items-center justify-center rounded-full bg-moss text-white">
          <Icon name="smartphone" class="size-4" />
        </span>
        <span class="truncate text-[15px] font-semibold">iPhone</span>
        <span class="ml-auto rounded-md bg-live px-1.5 py-0.5 text-[11px] font-bold tracking-[0.06em] text-white uppercase">
          {t("Live")}
        </span>
      </div>
      <div class="grid grid-cols-2 gap-2 text-[13px]">
        <span class="flex items-center gap-1.5 text-ink-2">
          <Icon name="speedometer" class="size-3.5 text-leaf" />
          6.2 Mbps
        </span>
        <span class="flex items-center gap-1.5 text-ink-2">
          <Icon name="screen" class="size-3.5 text-leaf" />
          IRL
        </span>
      </div>
    </div>
  );
}

function HeroMockup() {
  return (
    <div inert aria-hidden="true" class="relative mx-auto w-full max-w-[340px] select-none">
      <TipCard />
      <div class="absolute -top-8 -left-8 -rotate-3 max-sm:hidden lg:-left-24">
        <DeviceCard />
      </div>
      <div class="absolute -right-6 -bottom-10 rotate-2 max-sm:hidden lg:-right-20">
        <PlaceCard />
      </div>
    </div>
  );
}

type Feature = { icon: IconName; eyebrow: string; title: string; text: string; points: string[] };

function features(): Feature[] {
  return [
    {
      icon: kindIcons.tip,
      eyebrow: t("Tips"),
      title: t("A tip page."),
      text:
        paymentProviders().length > 0
          ? t(
              "Viewers can send messages, spin your wheel of luck and play effects. Payments go through {providers}.",
              { providers: paymentProvidersText() },
            )
          : t(
              "Viewers can send messages, spin your wheel of luck and play effects on your stream.",
            ),
      points: [
        t("Tips show up in Moblin while you stream"),
        t("Subscribers can get a monthly allowance of effects"),
        t("Viewers can share videos"),
      ],
    },
    {
      icon: "location",
      eyebrow: t("Travels"),
      title: t("A map of your travels."),
      text: t(
        "Add the places you streamed from, with clips, pictures and spots, and the ones you plan to visit.",
      ),
      points: [
        t("A map of your own to share"),
        t("Your places are also on the map of all streamers"),
        t("Places can be filtered by tag and date"),
      ],
    },
    {
      icon: "remote",
      eyebrow: t("Remote control"),
      title: t("Remote control of Moblin."),
      text: t(
        "See your stream's status and preview, and change scenes and settings from a browser.",
      ),
      points: [
        t("The Monitor shows your devices side by side"),
        t("Edit scenes, stream, chat and macros settings"),
        t("Assistants can help you manage it"),
      ],
    },
    {
      icon: "sparkles",
      eyebrow: t("AI apps"),
      title: t("Your AI app, connected."),
      text: t(
        "Connect Claude, Mistral or another AI app and ask it about your stream, to switch scene or to build one.",
      ),
      points: [
        t("Works with any app that has MCP"),
        t("You pick what each app may do"),
        t("It never gets your keys or payment accounts"),
      ],
    },
  ];
}

function FeatureCard(props: { feature: Feature }) {
  return (
    <li class="flex flex-col gap-4 rounded-2xl border border-line bg-card p-6 sm:p-7">
      <span class="flex size-11 items-center justify-center rounded-full bg-moss text-white">
        <Icon name={props.feature.icon} class="size-5" />
      </span>
      <div class="flex flex-col gap-2">
        <Eyebrow>{props.feature.eyebrow}</Eyebrow>
        <h3 class="text-xl leading-tight font-bold text-balance">{props.feature.title}</h3>
      </div>
      <p class="text-base text-ink-2 text-pretty">{props.feature.text}</p>
      <ul class="mt-auto flex flex-col gap-2.5 border-t border-line pt-4">
        <For each={props.feature.points}>
          {(point) => (
            <li class="flex items-start gap-2.5 text-[15px]">
              <Icon name="check" class="mt-0.5 size-4 shrink-0 text-leaf" />
              {point}
            </li>
          )}
        </For>
      </ul>
    </li>
  );
}

export function LandingNav(props: { signIn: () => JSX.Element }) {
  const [open, setOpen] = createSignal(false);
  const items = () => [
    { href: asset(pages.travels), label: t("Travels") },
    { href: asset(pages.ai), label: t("AI apps") },
  ];
  return (
    <>
      <nav
        class="mr-auto flex items-center gap-5 max-sm:hidden lg:ml-14 lg:gap-8"
        aria-label={t("Sections")}
      >
        <For each={items()}>
          {(item) => (
            <a href={item.href} class="font-bold whitespace-nowrap text-ink-2 hover:text-ink">
              {item.label}
            </a>
          )}
        </For>
      </nav>
      <span class="ml-auto flex items-center gap-2">
        <span class="flex items-center gap-2 max-sm:hidden">{props.signIn()}</span>
        <button
          type="button"
          class="flex size-11 items-center justify-center rounded-full text-ink hover:bg-ghost sm:hidden"
          aria-label={open() ? t("Close menu") : t("Open menu")}
          aria-expanded={open() ? "true" : "false"}
          onClick={() => setOpen(!open())}
        >
          <Icon name={open() ? "close" : "menu"} class="size-6" />
        </button>
      </span>
      <Show when={open()}>
        <nav
          class="absolute inset-x-0 top-full border-y border-line bg-page px-5 py-3 sm:hidden"
          aria-label={t("Sections")}
        >
          <For each={items()}>
            {(item) => (
              <a
                href={item.href}
                class="block rounded-xl px-3 py-3 text-lg font-bold text-ink-2 hover:bg-card"
                onClick={() => setOpen(false)}
              >
                {item.label}
              </a>
            )}
          </For>
        </nav>
      </Show>
    </>
  );
}

export default function CloudLanding(props: { failed: SignInFailure | null }) {
  if (isCompactLanding()) {
    return (
      <CompactLanding {...props}>
        <SignInButtons
          notSetUp={t(
            "Sign-in setup is required. Ask the server administrator to configure Twitch, Kick or Google.",
          )}
        />
      </CompactLanding>
    );
  }

  return (
    <>
      <section class="mx-auto grid max-w-[1120px] items-center gap-14 px-5 pt-10 pb-20 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16 lg:pt-16 lg:pb-28">
        <div class="flex flex-col gap-6">
          <SignInNotices failed={props.failed} />
          <Eyebrow>{t("Moblin Cloud · Free · Open source")}</Eyebrow>
          <h1 class="text-[40px] leading-[1.08] font-bold text-balance sm:text-[52px]">
            {t("Moblin, beyond the phone.")}
          </h1>
          <p class="text-lg text-ink-2 text-pretty sm:text-xl">
            {t(
              "Viewers tip you from your page and follow your travels on a map, and you control your Moblin from a browser, or by asking your AI app.",
            )}
          </p>
          <SignInButtons />
          <Show when={anyoneCanSignIn()}>
            <p class="-mt-2 text-center text-ink-2 text-balance">
              {t("New here? Just sign in. Your account is created the first time.")}
            </p>
          </Show>
        </div>
        <HeroMockup />
      </section>
      <section class="bg-band py-16 lg:py-20">
        <div class="mx-auto flex max-w-[1120px] flex-col gap-10 px-5 sm:px-8">
          <div class="flex max-w-[640px] flex-col gap-2.5">
            <Eyebrow>{t("Features")}</Eyebrow>
            <h2 class="text-3xl font-bold text-balance sm:text-4xl">
              {t("What Moblin Cloud does.")}
            </h2>
          </div>
          <ul class="grid gap-5 md:grid-cols-2">
            <For each={features()}>{(feature) => <FeatureCard feature={feature} />}</For>
          </ul>
        </div>
      </section>
      <section class="mx-auto grid max-w-[1120px] items-center gap-12 px-5 py-16 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16 lg:py-24">
        <div class="flex flex-col items-start gap-5">
          <Eyebrow>{t("AI apps")}</Eyebrow>
          <h2 class="text-3xl font-bold text-balance sm:text-4xl">{t("Talk to Moblin.")}</h2>
          <p class="text-lg text-ink-2 text-pretty">
            {t(
              "Moblin Cloud works with the AI app you already have. Ask it how the stream is doing, to switch scene, to build a new one or to add a place to your map, and you decide what it may do.",
            )}
          </p>
          <a href={asset(pages.ai)} class={buttonClass}>
            {t("See what you can ask")}
          </a>
        </div>
        <AiChat />
      </section>
    </>
  );
}
