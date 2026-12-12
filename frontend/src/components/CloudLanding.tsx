import { For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { asset } from "../asset";
import {
  noSignInPlatforms,
  paymentProviders,
  paymentProvidersText,
  signInPlatforms,
  type SignInFailure,
} from "../data/account";
import { isCompactLanding, pages } from "../data/links";
import Icon, { kindIcons, type IconName } from "./Icon";
import { Notice, PlatformSignIn, SignInNotices } from "./PageParts";
import { platformNames } from "../data/remoteControl";
import { t } from "../i18n";
import CompactLanding from "./CompactLanding";

function SignInButtons(props: { notSetUp?: string }) {
  return (
    <div class="flex min-h-13 flex-wrap gap-3">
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
    <span class="font-display text-[15px] font-semibold tracking-[0.08em] text-leaf uppercase">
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
    <div class="rounded-[28px] border-[1.5px] border-line bg-page p-3 shadow-2xl">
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
                "flex items-center gap-3 rounded-2xl border-[1.5px] px-3 py-2.5",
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
              <span class="font-display text-[16px] font-semibold">{way.title}</span>
            </div>
          )}
        </For>
      </div>
    </div>
  );
}

function PlaceCard() {
  return (
    <div class="w-52 overflow-hidden rounded-2xl border-[1.5px] border-line bg-card shadow-xl">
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
    <div class="flex w-56 flex-col gap-2.5 rounded-2xl border-[1.5px] border-line bg-card px-3.5 py-3 shadow-xl">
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
      title: t("A page your viewers play with."),
      text:
        paymentProviders().length > 0
          ? t(
              "Viewers send messages, spin your wheel of luck and play effects, paid straight to you through {providers}.",
              { providers: paymentProvidersText() },
            )
          : t("Viewers send messages, spin your wheel of luck and play effects on your stream."),
      points: [
        t("Alerts and the wheel show up in Moblin while you stream"),
        t("Subscribers can get a monthly allowance of effects"),
        t("Viewers can share videos with a recent Moblin"),
      ],
    },
    {
      icon: "location",
      eyebrow: t("Travels"),
      title: t("A map of where you have been."),
      text: t(
        "Pin the places you streamed from, with clips, pictures and spots, and show where you are going next.",
      ),
      points: [
        t("Your own map to share with your viewers"),
        t("Your places also show on the map of all streamers"),
        t("Viewers can filter your places by tag and date"),
      ],
    },
    {
      icon: "remote",
      eyebrow: t("Remote control"),
      title: t("Your Moblin, from any browser."),
      text: t(
        "Watch your stream's status and preview, and change scenes and settings without touching the phone.",
      ),
      points: [
        t("The Monitor shows all your devices side by side"),
        t("Edit scenes, stream, chat and macros settings"),
        t("Let a friend help as your assistant"),
      ],
    },
  ];
}

function FeatureCard(props: { feature: Feature }) {
  return (
    <li class="flex flex-col gap-4 rounded-3xl border-[1.5px] border-line bg-card p-6 sm:p-7">
      <span class="flex size-11 items-center justify-center rounded-full bg-moss text-white">
        <Icon name={props.feature.icon} class="size-5" />
      </span>
      <div class="flex flex-col gap-2">
        <Eyebrow>{props.feature.eyebrow}</Eyebrow>
        <h3 class="text-[26px] leading-tight font-bold text-balance">{props.feature.title}</h3>
      </div>
      <p class="text-base text-ink-2 text-pretty">{props.feature.text}</p>
      <ul class="mt-auto flex flex-col gap-2.5 border-t-[1.5px] border-line pt-4">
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

export default function CloudLanding(props: { failed: SignInFailure | null; connecting: boolean }) {
  if (isCompactLanding()) {
    return (
      <CompactLanding {...props}>
        <SignInButtons
          notSetUp={t(
            "Sign-in setup is required. Ask the server administrator to configure Twitch or Kick.",
          )}
        />
      </CompactLanding>
    );
  }

  return (
    <>
      <section class="mx-auto grid max-w-[1120px] items-center gap-14 px-5 pt-10 pb-20 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16 lg:pt-16 lg:pb-28">
        <div class="flex flex-col gap-6">
          <SignInNotices failed={props.failed} connecting={props.connecting} />
          <Eyebrow>Moblin Cloud</Eyebrow>
          <h1 class="text-[40px] leading-[1.05] font-bold text-balance sm:text-6xl">
            {t("Everything around your stream.")}
          </h1>
          <p class="text-lg text-ink-2 text-pretty sm:text-[21px]">
            {t(
              "A tip page your viewers play with, a map of your travels and your Moblin within reach from any browser, all from one account.",
            )}
          </p>
          <SignInButtons />
        </div>
        <HeroMockup />
      </section>
      <section class="bg-band py-16 lg:py-20">
        <div class="mx-auto flex max-w-[1120px] flex-col gap-10 px-5 sm:px-8">
          <div class="flex max-w-[640px] flex-col gap-2.5">
            <Eyebrow>{t("What you get")}</Eyebrow>
            <h2 class="text-4xl font-bold text-balance sm:text-[46px]">
              {t("One account, three things your stream needs.")}
            </h2>
          </div>
          <ul class="grid gap-5 lg:grid-cols-3">
            <For each={features()}>{(feature) => <FeatureCard feature={feature} />}</For>
          </ul>
        </div>
      </section>
      <section class="mx-auto flex max-w-[1120px] flex-col gap-6 px-5 py-16 sm:px-8 lg:flex-row lg:items-center lg:gap-16 lg:py-20">
        <div class="flex flex-col gap-2.5 lg:flex-1">
          <Eyebrow>{t("Your own page")}</Eyebrow>
          <h2 class="text-4xl font-bold text-balance sm:text-[46px]">
            {t("One link for everything.")}
          </h2>
        </div>
        <div class="flex flex-col items-start gap-5 lg:flex-1">
          <p class="text-lg text-ink-2 text-pretty">
            {t(
              "Your page gathers your tips and your travels in one place, so it is the only link you need in your chat, panels or bio.",
            )}
          </p>
          <a
            href={asset(pages.travels)}
            class="inline-flex items-center gap-2 rounded-full border-[1.5px] border-line px-4 py-2 text-[15px] font-semibold transition-colors hover:bg-ghost"
          >
            <Icon name="globe" class="size-4 text-leaf" />
            {t("See the map of all streamers")}
          </a>
        </div>
      </section>
    </>
  );
}
