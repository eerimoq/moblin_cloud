import type { JSX } from "@solidjs/web";
import { createSignal, For, Match, Show, Switch } from "solid-js";
import {
  attachment,
  dateText,
  twitchClipEmbedUrl,
  twitchVideoEmbedUrl,
  youTubeEmbedUrl,
  type Attachment,
  type PlaceDetails,
} from "../data/places";
import { youTubeThumbnail } from "../data/youtube";
import { language, t } from "../i18n";
import Icon from "./Icon";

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

export default function PlaceCard(props: {
  place: PlaceDetails;
  onBack: () => void;
  children?: JSX.Element;
}) {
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
      {props.children}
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
