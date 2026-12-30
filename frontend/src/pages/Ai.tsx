import { For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { asset } from "../asset";
import { AiChat, AiPromptList, ConnectSteps } from "../components/AiParts";
import { accessText } from "../components/AppPermissionsField";
import Footer from "../components/Footer";
import Icon, { type IconName } from "../components/Icon";
import {
  buttonClass,
  cardClass,
  CloudHeader,
  Notice,
  PlatformSignIn,
  signInButtonsClass,
  TermsLink,
} from "../components/PageParts";
import {
  createAccountSession,
  keepSectionOverSignIn,
  noSignInPlatforms,
  signInPlatforms,
  signInUrl,
} from "../data/account";
import { aiPromptGroups } from "../data/aiApps";
import { mcpUrl } from "../data/apps";
import { pages } from "../data/links";
import { platformNames } from "../data/remoteControl";
import { t, tRich } from "../i18n";

const dashboardSection = "#ai";

function Eyebrow(props: { children: JSX.Element }) {
  return (
    <span class="font-display text-[13px] font-black tracking-[0.08em] text-leaf uppercase">
      {props.children}
    </span>
  );
}

function Heading(props: { eyebrow: string; title: string; text?: string }) {
  return (
    <div class="flex max-w-[640px] flex-col gap-2.5">
      <Eyebrow>{props.eyebrow}</Eyebrow>
      <h2 class="text-3xl font-bold text-balance sm:text-4xl">{props.title}</h2>
      <Show when={props.text}>
        <p class="text-lg text-ink-2 text-pretty">{props.text}</p>
      </Show>
    </div>
  );
}

function Start(props: { signedIn: boolean; loading: boolean }) {
  return (
    <div class={["min-h-12", props.signedIn ? "flex flex-wrap gap-3" : signInButtonsClass]}>
      <Show when={!props.loading}>
        <Show
          when={props.signedIn}
          fallback={
            <>
              <For each={signInPlatforms()}>
                {(platform) => (
                  <span class="grid" onClick={() => keepSectionOverSignIn(dashboardSection)}>
                    <PlatformSignIn platform={platform} href={signInUrl(platform)} large>
                      {t("Sign in with {platform}", { platform: platformNames[platform] })}
                    </PlatformSignIn>
                  </span>
                )}
              </For>
              <Show when={noSignInPlatforms()}>
                <Notice status>{t("Signing in is not set up on this server.")}</Notice>
              </Show>
            </>
          }
        >
          <a href={`${asset(pages.dashboard)}${dashboardSection}`} class={buttonClass}>
            {t("Connect an AI app")}
          </a>
        </Show>
      </Show>
    </div>
  );
}

type Permission = { icon: IconName; title: string; text: string; always?: boolean };

const permissions = (): Permission[] => [
  {
    icon: "eye",
    title: t("Read"),
    text: t("See your pages, tips, page settings and published places."),
    always: true,
  },
  {
    icon: "remote",
    title: t("Remote control"),
    text: `${accessText("view")} ${accessText("control")}`,
  },
  {
    icon: "pencil",
    title: t("Edit settings"),
    text: t("Change page settings and places, and see unpublished places."),
  },
  {
    icon: "camera",
    title: t("Preview"),
    text: t("See the stream preview, one picture at a time. It can show where you are."),
  },
  {
    icon: "broadcast",
    title: t("Go live"),
    text: t("Start the stream. Ending it is always allowed."),
  },
  {
    icon: "users",
    title: t("Moderate viewers"),
    text: t(
      "Ban, time out and unban viewers on your Twitch and Kick channels, and make them moderators and VIPs.",
    ),
  },
  {
    icon: "key",
    title: t("Secrets"),
    text: t(
      "See and change stream URLs, keys, passwords, webhooks and API keys in Moblin's settings.",
    ),
  },
];

const never = () => [
  t("Your Moblin Cloud key"),
  t("Your payment accounts"),
  t("Where you are, other than what a preview picture shows"),
  t("A way to pay, refund or change your account"),
];

export default function Ai() {
  const { session, loading } = createAccountSession();
  const start = () => <Start signedIn={session() !== null} loading={loading()} />;

  return (
    <>
      <CloudHeader />
      <main>
        <section class="mx-auto grid max-w-[1120px] items-center gap-12 px-5 pt-10 pb-16 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16 lg:pt-16 lg:pb-24">
          <div class="flex flex-col gap-6">
            <Eyebrow>{t("AI apps")}</Eyebrow>
            <h1 class="text-[40px] leading-[1.08] font-bold text-balance sm:text-[52px]">
              {t("Talk to Moblin.")}
            </h1>
            <p class="text-lg text-ink-2 text-pretty sm:text-xl">
              {t(
                "Connect Claude, Mistral or another AI app to Moblin Cloud. Then ask it how the stream is doing, to switch scene, to build a new one or to add a place to your map.",
              )}
            </p>
            {start()}
          </div>
          <AiChat />
        </section>
        <section class="bg-band py-16 lg:py-20">
          <div class="mx-auto flex max-w-[1120px] flex-col gap-10 px-5 sm:px-8">
            <Heading
              eyebrow={t("Things to ask")}
              title={t("Say it in your own words.")}
              text={t(
                "The app works out what to do in Moblin and Moblin Cloud. Each example says what the app has to be allowed.",
              )}
            />
            <ul class="grid gap-5 lg:grid-cols-2">
              <For each={aiPromptGroups}>
                {(group) => (
                  <li class={cardClass}>
                    <h3 class="flex items-center gap-3 text-xl font-bold">
                      <span class="flex size-10 shrink-0 items-center justify-center rounded-full bg-moss text-white">
                        <Icon name={group.icon} class="size-5" />
                      </span>
                      {group.title}
                    </h3>
                    <AiPromptList prompts={group.prompts} needs />
                  </li>
                )}
              </For>
            </ul>
          </div>
        </section>
        <section class="py-16 lg:py-20">
          <div class="mx-auto grid max-w-[1120px] gap-10 px-5 sm:px-8 lg:grid-cols-2 lg:gap-16">
            <Heading
              eyebrow={t("Connect")}
              title={t("Connected in a minute.")}
              text={t(
                "Moblin Cloud is an MCP server, which is how AI apps use other services. Nothing is installed, and Moblin only has to be connected to Moblin Cloud as usual.",
              )}
            />
            <div class="flex flex-col gap-5">
              <ConnectSteps url={mcpUrl()} />
              <p class="text-[15px] text-muted">
                {t(
                  "An app that can't sign in, like one running a model on your own computer, uses an app token you create in the dashboard.",
                )}
              </p>
            </div>
          </div>
        </section>
        <section class="bg-band py-16 lg:py-20">
          <div class="mx-auto flex max-w-[1120px] flex-col gap-10 px-5 sm:px-8">
            <Heading
              eyebrow={t("Permissions")}
              title={t("You decide what it may do.")}
              text={t(
                "An app can only read until you pick more, for each app on its own, and you can change it or disconnect the app at any time.",
              )}
            />
            <div class="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <ul class={cardClass}>
                <For each={permissions()}>
                  {(permission) => (
                    <li class="flex items-start gap-3">
                      <span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-well text-leaf">
                        <Icon name={permission.icon} class="size-[18px]" />
                      </span>
                      <span class="flex min-w-0 flex-col gap-0.5">
                        <span class="flex flex-wrap items-center gap-2 font-bold">
                          {permission.title}
                          <Show when={permission.always}>
                            <span class="rounded-md border border-line px-1.5 py-0.5 text-[11px] leading-none font-bold tracking-[0.06em] text-muted uppercase">
                              {t("Always")}
                            </span>
                          </Show>
                        </span>
                        <span class="text-[15px] text-ink-2 text-pretty">{permission.text}</span>
                      </span>
                    </li>
                  )}
                </For>
              </ul>
              <div class={cardClass}>
                <h3 class="text-xl font-bold">{t("What an AI app never gets")}</h3>
                <ul class="flex flex-col gap-2.5">
                  <For each={never()}>
                    {(item) => (
                      <li class="flex items-start gap-2.5 text-[15px]">
                        <Icon name="close" class="mt-0.5 size-4 shrink-0 text-danger" />
                        {item}
                      </li>
                    )}
                  </For>
                </ul>
                <p class="border-t border-line pt-4 text-[15px] text-muted text-pretty">
                  {t(
                    "What an AI reads is sent to whoever runs it. An AI can make mistakes, and may follow what a viewer wrote, so only let it do what you would let it get wrong.",
                  )}
                </p>
                <p class="text-[15px] text-muted text-pretty">
                  {tRich(
                    "The {terms} forbid AI generated text and pictures on your pages and places, so an app only writes your own words there.",
                    { terms: <TermsLink leaf /> },
                  )}
                </p>
              </div>
            </div>
          </div>
        </section>
        <section class="py-16 lg:py-20">
          <div class="mx-auto flex max-w-[1120px] flex-col items-start gap-6 px-5 sm:px-8">
            <h2 class="text-3xl font-bold text-balance sm:text-4xl">
              {t("Bring your own AI app.")}
            </h2>
            <p class="max-w-[640px] text-lg text-ink-2 text-pretty">
              {t(
                "Moblin Cloud has no AI of its own and is free. You use the AI app you already have.",
              )}
            </p>
            {start()}
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
