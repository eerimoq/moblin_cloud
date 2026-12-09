import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, For, Match, Show, Switch } from "solid-js";
import {
  attachment,
  cardPicture,
  dateText,
  twitchClipEmbedUrl,
  twitchVideoEmbedUrl,
  youTubeEmbedUrl,
  type Attachment,
  type PlaceDetails,
} from "../data/places";
import { youTubeStart } from "../data/youtube";
import { language, t } from "../i18n";
import Icon from "./Icon";
import Markdown from "./Markdown";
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
          class="w-full rounded-2xl border-[1.5px] border-line bg-well"
          onError={() => setBroken(props.link)}
        />
      </a>
    </Show>
  );
}

export function PlaceAttachment(props: { link: string; description?: string }) {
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
            <a href={current().link} target="_blank" rel="noopener noreferrer" class={linkClass}>
              {props.description ?? (current() as Attachment & { kind: "link" }).host}
            </a>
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

export default function PlaceCard(props: {
  place: PlaceDetails;
  onBack: () => void;
  onTag: (tag: string) => void;
  children?: JSX.Element;
}) {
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
      {props.children}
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
      <Show when={props.place.text}>
        {(text) => <Markdown text={text()} class="text-[17px] leading-relaxed text-ink-2" />}
      </Show>
      <Show when={cardPicture(props.place)}>{(link) => <Picture link={link()} />}</Show>
      <For each={props.place.links}>
        {(link) => <PlaceAttachment link={link.url} description={link.description} />}
      </For>
      <Show when={props.place.tags.length > 0}>
        <PlaceTags tags={props.place.tags} onPick={(tag) => props.onTag(tag)} />
      </Show>
    </article>
  );
}
