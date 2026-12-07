import { createMemo, createSignal, For, Match, onSettled, Show, Switch } from "solid-js";
import { asset } from "../asset";
import Icon from "../components/Icon";
import { Spinner } from "../components/PageParts";
import { Avatar, ChannelLink } from "../components/StreamerParts";
import PlaceMap from "../components/PlaceMap";
import {
  attachment,
  dateText,
  streamerPlaces,
  twitchClipEmbedUrl,
  twitchVideoEmbedUrl,
  youTubeEmbedUrl,
  type Attachment,
  type Place,
} from "../data/places";
import {
  accentAttributes,
  identityOf,
  idOfLogin,
  loadFonts,
  pageEventsUrl,
  streamerProfile,
  type Platform,
  type Profile,
} from "../data/remoteControl";
import { youTubeThumbnail } from "../data/youtube";
import { language, t } from "../i18n";
import { sameData } from "../same";
import { subscribeChanges } from "../sse";

const linkClass = "font-semibold break-all text-leaf underline-offset-2 hover:underline";

const playerClass = "aspect-video w-full rounded-2xl bg-black";

function YouTubePlayer(props: { video: string; description?: string }) {
  const [playing, setPlaying] = createSignal(false);

  return (
    <Show
      when={playing()}
      fallback={
        <button
          type="button"
          aria-label={props.description ?? t("Play video")}
          class="group relative grid aspect-video w-full place-items-center overflow-hidden rounded-2xl border-[1.5px] border-line bg-well"
          onClick={() => setPlaying(true)}
        >
          <img
            src={youTubeThumbnail(props.video)}
            alt=""
            loading="lazy"
            referrerpolicy="no-referrer"
            class="absolute inset-0 size-full object-cover"
          />
          <span class="relative grid size-14 place-items-center rounded-full bg-black/70 text-white transition-transform group-hover:scale-110">
            <Icon name="play" class="size-6" />
          </span>
        </button>
      }
    >
      <iframe
        src={youTubeEmbedUrl(props.video)}
        title={props.description ?? t("Video")}
        class={playerClass}
        allow="autoplay; fullscreen"
        referrerpolicy="strict-origin-when-cross-origin"
      />
    </Show>
  );
}

function TwitchPlayer(props: {
  attachment: Attachment & { kind: "twitch" | "twitchVideo" };
  description?: string;
}) {
  const source = () => {
    const found = props.attachment;
    return found.kind === "twitch"
      ? twitchClipEmbedUrl(found.id, location.hostname)
      : twitchVideoEmbedUrl(found.id, found.start, location.hostname);
  };

  return (
    <iframe
      src={source()}
      title={props.description ?? (props.attachment.kind === "twitch" ? t("Clip") : t("Video"))}
      loading="lazy"
      class={playerClass}
      allow="autoplay; fullscreen"
      referrerpolicy="strict-origin-when-cross-origin"
    />
  );
}

function Picture(props: { link: string }) {
  const [broken, setBroken] = createSignal(false);

  return (
    <Show
      when={!broken()}
      fallback={
        <a href={props.link} target="_blank" rel="noopener noreferrer" class={linkClass}>
          {props.link}
        </a>
      }
    >
      <a href={props.link} target="_blank" rel="noopener noreferrer">
        <img
          src={props.link}
          alt=""
          loading="lazy"
          referrerpolicy="no-referrer"
          class="w-full rounded-2xl border-[1.5px] border-line bg-well"
          onError={() => setBroken(true)}
        />
      </a>
    </Show>
  );
}

function PlaceCard(props: { place: Place; onBack: () => void }) {
  const attachments = () =>
    props.place.links.flatMap(({ url, description }) => {
      const found = attachment(url);
      return found ? [{ found, description }] : [];
    });

  return (
    <article class="flex flex-col gap-4 px-5 pb-8 sm:px-6">
      <button
        type="button"
        class="inline-flex w-fit items-center gap-1.5 text-[15px] font-semibold text-ink-2 transition-colors hover:text-ink"
        onClick={() => props.onBack()}
      >
        <Icon name="arrow-left" class="size-4" />
        {t("All places")}
      </button>
      <div>
        <h2 class="font-title text-[28px] leading-tight font-bold text-balance">
          {props.place.name}
        </h2>
        <Show when={props.place.date}>
          {(date) => <p class="mt-1 text-[15px] text-muted">{dateText(date(), language)}</p>}
        </Show>
      </div>
      <Show when={props.place.text}>
        {(text) => (
          <p class="text-[17px] leading-relaxed whitespace-pre-line text-ink-2">{text()}</p>
        )}
      </Show>
      <For each={attachments()}>
        {({ found, description }) => (
          <Show
            when={found.kind !== "link"}
            fallback={
              <a href={found.link} target="_blank" rel="noopener noreferrer" class={linkClass}>
                {description ?? (found.kind === "link" ? found.host : found.link)}
              </a>
            }
          >
            <figure class="flex flex-col gap-2">
              <Switch>
                <Match when={found.kind === "youtube"}>
                  <YouTubePlayer
                    video={(found as Attachment & { kind: "youtube" }).id}
                    description={description}
                  />
                </Match>
                <Match when={found.kind === "twitch" || found.kind === "twitchVideo"}>
                  <TwitchPlayer
                    attachment={found as Attachment & { kind: "twitch" | "twitchVideo" }}
                    description={description}
                  />
                </Match>
                <Match when={found.kind === "image"}>
                  <Picture link={found.link} />
                </Match>
              </Switch>
              <Show when={description}>
                <figcaption class="text-[15px] text-muted">{description}</figcaption>
              </Show>
            </figure>
          </Show>
        )}
      </For>
    </article>
  );
}

export default function MapPage(props: { platform: Platform; login: string }) {
  const [unknown, setUnknown] = createSignal(false);
  const [profile, setProfile] = createSignal<Profile | null>(null);
  const [places, setPlaces] = createSignal<Place[] | null>(null, { equals: sameData });
  const [selected, setSelected] = createSignal<string | null>(location.hash.slice(1) || null);
  const current = createMemo(() => places()?.find((place) => place.id === selected()) ?? null);
  const streamer = () => {
    const found = profile();
    return found && identityOf(found, props.platform);
  };
  const name = () => streamer()?.name ?? props.login;

  const select = (id: string | null) => {
    setSelected(id);
    history.replaceState(null, "", id ? `#${id}` : location.pathname + location.search);
  };

  onSettled(() => {
    let stop: (() => void) | undefined;
    let left = false;
    document.documentElement.style.scrollbarGutter = "auto";
    const followHash = () => setSelected(location.hash.slice(1) || null);
    addEventListener("hashchange", followHash);
    void (async () => {
      let id: string;
      try {
        id = await idOfLogin(props.platform, props.login);
      } catch {
        setUnknown(true);
        return;
      }
      if (left) {
        return;
      }
      const refresh = () =>
        streamerPlaces(id)
          .then(setPlaces)
          .catch(() => {});
      streamerProfile(id)
        .then((found) => {
          setProfile(found);
          loadFonts(found.font ? [found.font] : []);
          document.title = `${t("Where {name} has been", { name: name() })} – Moblin`;
        })
        .catch(() => {});
      void refresh();
      stop = subscribeChanges(pageEventsUrl(id), null, { page: () => void refresh() });
    })();
    return () => {
      left = true;
      document.documentElement.style.scrollbarGutter = "";
      removeEventListener("hashchange", followHash);
      stop?.();
    };
  });

  return (
    <div
      {...accentAttributes(profile()?.accent)}
      data-font={profile()?.font ?? undefined}
      class="flex h-dvh flex-col lg:flex-row"
    >
      <PlaceMap
        places={places() ?? []}
        selected={current()?.id ?? null}
        onSelect={select}
        onPick={() => select(null)}
        label={t("Map")}
        class="h-[45dvh] shrink-0 lg:h-auto lg:flex-1"
      />
      <aside class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto border-t-[1.5px] border-line bg-page lg:order-first lg:w-[420px] lg:flex-none lg:border-t-0 lg:border-r-[1.5px]">
        <header class="flex flex-col gap-4 px-5 pt-5 sm:px-6">
          <div class="flex items-center gap-4">
            <Show when={streamer()}>
              {(found) => <Avatar streamer={found()} class="m-1.5 size-14 text-2xl" />}
            </Show>
            <div class="flex min-w-0 flex-col gap-1">
              <Show when={streamer()}>{(found) => <ChannelLink streamer={found()} />}</Show>
              <a
                href={asset(`/${props.platform}/${encodeURIComponent(props.login)}`)}
                class="inline-flex max-w-full min-w-0 items-center gap-1.5 text-[17px] font-semibold text-ink-2 transition-colors hover:text-ink"
              >
                <Icon name="tip-jar" class="size-5 shrink-0 text-leaf" />
                <span class="truncate">{t("Tip page")}</span>
              </a>
            </div>
          </div>
          <Show when={!current()}>
            <h1 class="font-title text-[28px] leading-tight font-bold text-balance">
              {unknown() ? t("Page not found.") : t("Where {name} has been", { name: name() })}
            </h1>
          </Show>
        </header>
        <Show
          when={!unknown()}
          fallback={<p class="px-5 text-ink-2 sm:px-6">{t("There is no page with this name.")}</p>}
        >
          <Show when={places()} fallback={<Spinner />}>
            {(list) => (
              <Show
                when={current()}
                fallback={
                  <Show
                    when={list().length > 0}
                    fallback={<p class="px-5 text-ink-2 sm:px-6">{t("No places yet.")}</p>}
                  >
                    <ul class="flex flex-col px-2 pb-8 sm:px-3">
                      <For each={list()}>
                        {(place) => (
                          <li>
                            <button
                              type="button"
                              class="flex w-full items-start gap-3 rounded-2xl px-3 py-3 text-left transition-colors hover:bg-ghost"
                              onClick={() => select(place.id)}
                            >
                              <Icon name="location" class="mt-0.5 size-5 shrink-0 text-leaf" />
                              <span class="flex min-w-0 flex-col">
                                <span class="truncate text-[17px] font-semibold">{place.name}</span>
                                <Show when={place.date}>
                                  {(date) => (
                                    <span class="text-[15px] text-muted">
                                      {dateText(date(), language)}
                                    </span>
                                  )}
                                </Show>
                              </span>
                            </button>
                          </li>
                        )}
                      </For>
                    </ul>
                  </Show>
                }
              >
                {(place) => <PlaceCard place={place()} onBack={() => select(null)} />}
              </Show>
            )}
          </Show>
        </Show>
      </aside>
    </div>
  );
}
