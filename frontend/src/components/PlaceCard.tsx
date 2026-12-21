import { createEffect, createMemo, createSignal, For, Match, Show, Switch } from "solid-js";
import {
  attachment,
  cardPicture,
  dateText,
  spotGroups,
  spotPicture,
  twitchChannelEmbedUrl,
  twitchClipEmbedUrl,
  twitchVideoEmbedUrl,
  youTubeEmbedUrl,
  type Attachment,
  type LiveStream,
  type PlaceDetails,
  type PlaceSpot,
} from "../data/places";
import { youTubeStart } from "../data/youtube";
import { language, t } from "../i18n";
import Icon from "./Icon";
import Markdown from "./Markdown";
import { spotName } from "./PlaceSpotsField";
import { LiveBadge } from "./PlaceTiles";
import PlaceTags from "./PlaceTags";

const linkClass = "font-semibold break-all text-leaf underline-offset-2 hover:underline";

const playerClass = "aspect-video w-full rounded-2xl bg-black";

function YouTubePlayer(props: { video: string; link: string; description?: string }) {
  return (
    <iframe
      src={youTubeEmbedUrl(props.video, youTubeStart(props.link))}
      title={props.description ?? t("Video")}
      loading="lazy"
      class={playerClass}
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
      referrerpolicy="strict-origin-when-cross-origin"
    />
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
  const [broken, setBroken] = createSignal<string | null>(null);

  return (
    <Show
      when={broken() !== props.link}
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
          class="w-full rounded-2xl border border-line bg-well"
          onError={() => setBroken(props.link)}
        />
      </a>
    </Show>
  );
}

function Thumbnail(props: { link: string; thumbnail: string; description?: string }) {
  const [broken, setBroken] = createSignal<string | null>(null);

  return (
    <Show
      when={broken() !== props.thumbnail}
      fallback={
        <a href={props.link} target="_blank" rel="noopener noreferrer" class={linkClass}>
          {props.description ?? props.link}
        </a>
      }
    >
      <figure class="flex flex-col gap-2">
        <a
          href={props.link}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={props.description ?? t("Clip")}
          class="group relative block"
        >
          <img
            src={props.thumbnail}
            alt=""
            loading="lazy"
            referrerpolicy="no-referrer"
            class="aspect-video w-full rounded-2xl bg-black object-cover"
            onError={() => setBroken(props.thumbnail)}
          />
          <span class="absolute inset-0 m-auto flex size-14 items-center justify-center rounded-full bg-black/60 text-white transition-colors group-hover:bg-black/80">
            <Icon name="play" class="size-6" />
          </span>
        </a>
        <Show when={props.description}>
          <figcaption class="text-[15px] text-muted">{props.description}</figcaption>
        </Show>
      </figure>
    </Show>
  );
}

export function PlaceAttachment(props: { link: string; description?: string; thumbnail?: string }) {
  const found = createMemo(() => attachment(props.link));
  const media = () => {
    const current = found();
    return current && current.kind !== "link" ? current : null;
  };

  return (
    <Show
      when={media()}
      fallback={
        <Show when={found()}>
          {(current) => (
            <Show
              when={props.thumbnail}
              fallback={
                <a
                  href={current().link}
                  target="_blank"
                  rel="noopener noreferrer"
                  class={linkClass}
                >
                  {props.description ?? (current() as Attachment & { kind: "link" }).host}
                </a>
              }
            >
              {(thumbnail) => (
                <Thumbnail
                  link={current().link}
                  thumbnail={thumbnail()}
                  description={props.description}
                />
              )}
            </Show>
          )}
        </Show>
      }
    >
      {(current) => (
        <figure class="flex flex-col gap-2">
          <Switch>
            <Match when={current().kind === "youtube"}>
              <YouTubePlayer
                video={(current() as Attachment & { kind: "youtube" }).id}
                link={current().link}
                description={props.description}
              />
            </Match>
            <Match when={current().kind === "twitch" || current().kind === "twitchVideo"}>
              <TwitchPlayer
                attachment={current() as Attachment & { kind: "twitch" | "twitchVideo" }}
                description={props.description}
              />
            </Match>
            <Match when={current().kind === "image"}>
              <Picture link={current().link} />
            </Match>
          </Switch>
          <Show when={props.description}>
            <figcaption class="text-[15px] text-muted">{props.description}</figcaption>
          </Show>
        </figure>
      )}
    </Show>
  );
}

function LivePlayer(props: { stream: LiveStream }) {
  return (
    <figure class="flex flex-col gap-2">
      <iframe
        src={twitchChannelEmbedUrl(props.stream.login, location.hostname)}
        title={props.stream.title || t("Live stream")}
        class={playerClass}
        allow="autoplay; fullscreen"
        referrerpolicy="strict-origin-when-cross-origin"
      />
      <figcaption class="flex min-w-0 items-center gap-2 text-[15px] text-muted">
        <LiveBadge />
        <span class="truncate font-semibold text-ink">{props.stream.title}</span>
        <span class="shrink-0">
          {t("{count} watching", { count: props.stream.viewers.toLocaleString(language) })}
        </span>
      </figcaption>
    </figure>
  );
}

export function BackButton(props: { onBack: () => void }) {
  return (
    <button
      type="button"
      class="inline-flex w-fit items-center gap-1.5 text-[15px] font-semibold text-ink-2 transition-colors hover:text-ink"
      onClick={() => props.onBack()}
    >
      <Icon name="arrow-left" class="size-4" />
      {t("All places")}
    </button>
  );
}

export default function PlaceCard(props: {
  place: PlaceDetails;
  onBack: () => void;
  onTag: (tag: string) => void;
  onSpot: (index: number, spot: PlaceSpot) => void;
  focused: { spot: number; scroll: boolean } | null;
  live?: LiveStream;
  onEdit?: () => void;
  opening?: boolean;
}) {
  const holders: HTMLElement[] = [];
  let article: HTMLElement | undefined;
  const groups = createMemo(() => spotGroups(props.place.links, props.place.spots));

  createEffect(
    () => props.focused,
    (focused) => {
      if (!article) {
        return;
      }
      const card = article;
      const holder = focused ? holders[focused.spot] : undefined;
      if (!holder) {
        card.style.minHeight = "";
        return;
      }
      if (!focused?.scroll) {
        return;
      }
      let pane = card.parentElement;
      while (pane && getComputedStyle(pane).overflowY !== "auto") {
        pane = pane.parentElement;
      }
      const room = pane?.clientHeight ?? 0;
      const align = (behavior: ScrollBehavior) => {
        const top = holder.getBoundingClientRect().top - card.getBoundingClientRect().top;
        card.style.minHeight = `${top + room}px`;
        holder.scrollIntoView({ behavior, block: "start" });
      };
      const events = ["wheel", "touchstart", "pointerdown"];
      let observed = false;
      const observer = new ResizeObserver(() => {
        if (observed) {
          align("instant");
        }
        observed = true;
      });
      const stop = () => {
        observer.disconnect();
        for (const event of events) {
          card.removeEventListener(event, stop);
        }
      };
      align("smooth");
      for (const child of card.children) {
        observer.observe(child);
      }
      for (const event of events) {
        card.addEventListener(event, stop, { passive: true });
      }
      return stop;
    },
  );

  return (
    <article ref={(element) => (article = element)} class="flex flex-col gap-4 px-5 pb-8 sm:px-6">
      <div class="flex items-center justify-between gap-3">
        <BackButton onBack={() => props.onBack()} />
        <Show when={props.onEdit}>
          <button
            type="button"
            class="inline-flex shrink-0 items-center gap-1.5 text-[15px] font-semibold text-ink-2 transition-colors hover:text-ink disabled:opacity-60"
            disabled={props.opening}
            onClick={() => props.onEdit?.()}
          >
            <Icon name="pencil" class="size-4" />
            {t("Edit")}
          </button>
        </Show>
      </div>
      <div>
        <h2 class="font-title text-[28px] leading-tight font-bold text-balance">
          {props.place.name}
        </h2>
        <Show when={props.place.date}>
          {(date) => (
            <p class="mt-1 text-[15px] text-muted">
              {dateText(date(), language, props.place.endDate)}
            </p>
          )}
        </Show>
      </div>
      <Show when={props.live}>{(stream) => <LivePlayer stream={stream()} />}</Show>
      <Show when={props.place.text}>
        {(text) => <Markdown text={text()} class="text-[17px] leading-relaxed text-ink-2" />}
      </Show>
      <Show when={cardPicture(props.place)}>{(link) => <Picture link={link()} />}</Show>
      <For each={groups().loose}>
        {(link) => (
          <PlaceAttachment
            link={link.url}
            description={link.description}
            thumbnail={link.thumbnail}
          />
        )}
      </For>
      <For each={groups().spots}>
        {(group) => (
          <section
            ref={(element) => (holders[group.index] = element)}
            class="flex scroll-mt-0 flex-col gap-4"
          >
            <div class="flex items-center justify-between gap-3 border-t border-line pt-4">
              <h3 class="flex min-w-0 items-center gap-1.5 text-lg font-bold">
                <Icon name="location" class="size-5 shrink-0 text-leaf" />
                <span class="truncate">{spotName(group.spot, group.index)}</span>
              </h3>
              <button
                type="button"
                class="inline-flex shrink-0 items-center gap-1.5 text-[15px] font-semibold whitespace-nowrap text-ink-2 transition-colors hover:text-ink"
                onClick={() => props.onSpot(group.index, group.spot)}
              >
                <Icon name="map" class="size-4" />
                {t("Show on the map")}
              </button>
            </div>
            <Show when={spotPicture(group.spot)}>{(link) => <Picture link={link()} />}</Show>
            <For each={group.links}>
              {(link) => (
                <PlaceAttachment
                  link={link.url}
                  description={link.description}
                  thumbnail={link.thumbnail}
                />
              )}
            </For>
          </section>
        )}
      </For>
      <Show when={props.place.tags.length > 0}>
        <PlaceTags tags={props.place.tags} onPick={(tag) => props.onTag(tag)} />
      </Show>
    </article>
  );
}
