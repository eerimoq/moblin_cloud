import { For, Show } from "solid-js";
import { asset } from "../asset";
import { fetchAccount, readSession, type Account } from "../data/account";
import { moblinIconUrl } from "../data/backend";
import { pages, streamerPaths, type StreamerPaths } from "../data/links";
import {
  channelText,
  channelUrl,
  identitiesOf,
  identityOf,
  pageImageUrl,
  shownStreamer,
  type Identity,
  type Platform,
  type Profile,
} from "../data/remoteControl";
import { t } from "../i18n";
import Icon from "./Icon";
import { VerifiedBadge } from "./VerifiedBadge";

export type Streamer = Identity & { platform: Platform; verified?: boolean };

export function Avatar(props: {
  streamer: Streamer;
  class: string;
  cutout?: boolean;
  href?: string | null;
}) {
  const ring = () =>
    props.cutout ? "ring-4 ring-page" : "ring-2 ring-moss ring-offset-4 ring-offset-page";
  const picture = (size: () => string) => (
    <Show
      when={props.streamer.avatar}
      fallback={
        <span
          class={[
            "flex shrink-0 items-center justify-center rounded-full bg-moss font-display font-semibold text-white",
            ring(),
            size(),
          ]}
        >
          {props.streamer.name.slice(0, 1).toUpperCase()}
        </span>
      }
    >
      {(avatar) => (
        <img
          src={avatar()}
          alt=""
          class={["shrink-0 rounded-full bg-ghost object-cover", ring(), size()]}
        />
      )}
    </Show>
  );
  const badge = () => (
    <Show when={props.streamer.verified}>
      <VerifiedBadge class="absolute right-0 bottom-0 size-[28%] min-h-4 min-w-4 rounded-full bg-page ring-2 ring-page" />
    </Show>
  );
  return (
    <Show
      when={props.href}
      fallback={
        <Show when={props.streamer.verified} fallback={picture(() => props.class)}>
          <span class={["relative block shrink-0 rounded-full", props.class]}>
            {picture(() => "size-full")}
            {badge()}
          </span>
        </Show>
      }
    >
      {(href) => (
        <a
          href={href()}
          aria-label={props.streamer.name}
          class={["relative block shrink-0 rounded-full", props.class]}
        >
          {picture(() => "size-full")}
          {badge()}
        </a>
      )}
    </Show>
  );
}

function ChannelLink(props: { streamer: Streamer }) {
  return (
    <a
      href={channelUrl(props.streamer.platform, props.streamer.login)}
      target="_blank"
      rel="noopener"
      class="inline-flex max-w-full min-w-0 items-center gap-1.5 text-[17px] font-semibold text-ink-2 transition-colors hover:text-ink"
    >
      <Icon
        name={props.streamer.platform}
        class={`size-5 shrink-0 ${props.streamer.platform === "twitch" ? "text-twitch" : "scale-85 text-kick"}`}
      />
      <span class="truncate">{channelText(props.streamer.platform, props.streamer.login)}</span>
    </a>
  );
}

export function ChannelLinks(props: { profile: Profile; platform: Platform | null }) {
  return (
    <For each={identitiesOf(props.profile, props.platform)} keyed={false}>
      {(streamer) => <ChannelLink streamer={streamer()} />}
    </For>
  );
}

function MoblinIcon(props: { icon: string | null; class: string }) {
  return (
    <Show when={props.icon}>
      {(icon) => (
        <img src={moblinIconUrl(icon())} alt="" class={["w-auto shrink-0", props.class]} />
      )}
    </Show>
  );
}

function Greeting(props: { profile: Profile }) {
  return (
    <Show when={props.profile.message}>
      {(message) => (
        <p class="mx-auto max-w-[560px] text-center text-lg leading-relaxed whitespace-pre-line text-ink-2 text-pretty sm:text-xl">
          {message()}
        </p>
      )}
    </Show>
  );
}

export type DashboardLink = { href: string; own: boolean };

function DashboardLink(props: { link: DashboardLink }) {
  return (
    <a
      href={props.link.href}
      class="inline-flex max-w-full min-w-0 items-center gap-1.5 text-[17px] font-semibold text-ink-2 transition-colors hover:text-ink"
    >
      <img src={asset("logos/logo-cloud.png")} alt="" class="h-5 w-auto shrink-0" />
      <span class="truncate">
        {props.link.own ? t("Open your dashboard") : t("Assist on the dashboard")}
      </span>
    </a>
  );
}

export async function signedInAccount(): Promise<Account | null> {
  const session = readSession();
  if (!session) {
    return null;
  }
  try {
    return await fetchAccount(session);
  } catch {
    return null;
  }
}

export function dashboardLink(
  id: string,
  platform: Platform | null,
  account: Account | null,
): DashboardLink | null {
  if (!account) {
    return null;
  }
  if (account.settings.id === id) {
    return { href: asset(pages.dashboard), own: true };
  }
  const channel = account.assisting.find((channel) => channel.id === id);
  if (!channel) {
    return null;
  }
  const address = identityOf(channel, platform) ?? channel;
  return {
    href: asset(`${pages.assisted}${address.platform}/${encodeURIComponent(address.login)}`),
    own: false,
  };
}

export function StreamerHeader(props: {
  id: string | null;
  profile: Profile | null;
  platform: Platform | null;
  unknown: boolean;
  dashboard: DashboardLink | null;
}) {
  const home = () => pathsOf(props.profile, props.platform)?.overview;
  const shown = () => {
    const profile = props.profile;
    const streamer = profile && shownStreamer(profile, props.platform);
    return profile && streamer ? { profile, streamer } : null;
  };
  const banner = () => {
    const current = shown();
    return props.id && current?.profile.image
      ? { ...current, src: pageImageUrl(props.id, current.profile.image) }
      : null;
  };

  return (
    <header>
      <Show when={props.dashboard}>
        {(link) => (
          <div class="mx-auto flex max-w-[720px] justify-center px-5 pt-5 sm:px-8">
            <DashboardLink link={link()} />
          </div>
        )}
      </Show>
      <Show
        when={banner()}
        fallback={
          <div class="mx-auto flex max-w-[720px] flex-col items-center gap-4 px-5 pt-8 pb-4 text-center sm:px-8 lg:pt-12">
            <Show
              when={shown()}
              fallback={
                <Show when={props.unknown}>
                  <h1 class="text-[40px] leading-[1.05] font-bold sm:text-6xl">
                    {t("Page not found.")}
                  </h1>
                </Show>
              }
            >
              {(current) => (
                <>
                  <Avatar
                    streamer={current().streamer}
                    class="size-29 text-5xl sm:size-33"
                    href={home()}
                  />
                  <div class="flex max-w-full flex-wrap justify-center gap-x-4 gap-y-1">
                    <ChannelLinks profile={current().profile} platform={props.platform} />
                  </div>
                  <MoblinIcon icon={current().profile.icon} class="h-8" />
                  <Greeting profile={current().profile} />
                </>
              )}
            </Show>
          </div>
        }
      >
        {(banner) => (
          <div class="mx-auto flex max-w-[720px] flex-col px-5 pt-6 pb-2 sm:px-8 lg:pt-10">
            <img
              src={banner().src}
              alt=""
              class="aspect-[3/1] w-full rounded-xl bg-ghost object-cover"
            />
            <div class="flex items-start justify-between gap-4 px-4 sm:px-6">
              <div class="flex shrink-0 items-start gap-1">
                <Avatar
                  streamer={banner().streamer}
                  cutout
                  href={home()}
                  class="relative -mt-10 size-20 text-3xl sm:-mt-12 sm:size-24 sm:text-4xl"
                />
                <MoblinIcon
                  icon={banner().profile.icon}
                  class="relative -mt-3.5 ml-3 h-7 cutout sm:-mt-4 sm:h-8"
                />
              </div>
              <div class="mt-3 flex min-w-0 flex-col items-end gap-1">
                <ChannelLinks profile={banner().profile} platform={props.platform} />
              </div>
            </div>
            <Show when={banner().profile.message}>
              <div class="mt-2 px-4 sm:px-6">
                <Greeting profile={banner().profile} />
              </div>
            </Show>
          </div>
        )}
      </Show>
    </header>
  );
}

export function PoweredBy() {
  return (
    <footer class="py-10">
      <a
        href={asset(pages.dashboard)}
        class="mx-auto flex w-fit items-center gap-2 text-[15px] font-semibold text-muted transition-colors hover:text-ink"
      >
        <img src={asset("logos/logo-cloud.png")} alt="" class="h-5 w-auto" />
        Moblin Cloud
      </a>
    </footer>
  );
}

export const pathsOf = (profile: Profile | null, platform: Platform | null): StreamerPaths | null =>
  profile && streamerPaths(profile.handle, identityOf(profile, platform));
