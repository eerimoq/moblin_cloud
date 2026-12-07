import { Show } from "solid-js";
import { channelText, channelUrl, type Identity, type Platform } from "../data/remoteControl";
import Icon from "./Icon";

export type Streamer = Identity & { platform: Platform };

export function Avatar(props: { streamer: Streamer; class: string; cutout?: boolean }) {
  const ring = () =>
    props.cutout ? "ring-4 ring-page" : "ring-2 ring-moss ring-offset-4 ring-offset-page";
  return (
    <Show
      when={props.streamer.avatar}
      fallback={
        <span
          class={[
            "flex shrink-0 items-center justify-center rounded-full bg-moss font-display font-semibold text-white",
            ring(),
            props.class,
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
          class={["shrink-0 rounded-full bg-ghost object-cover", ring(), props.class]}
        />
      )}
    </Show>
  );
}

export function ChannelLink(props: { streamer: Streamer }) {
  return (
    <a
      href={channelUrl(props.streamer.platform, props.streamer.login)}
      target="_blank"
      rel="noopener"
      class="inline-flex max-w-full min-w-0 items-center gap-1.5 text-[17px] font-semibold text-ink-2 transition-colors hover:text-ink"
    >
      <Icon
        name={props.streamer.platform}
        class={`size-5 shrink-0 ${props.streamer.platform === "twitch" ? "text-twitch" : "text-kick"}`}
      />
      <span class="truncate">{channelText(props.streamer.platform, props.streamer.login)}</span>
    </a>
  );
}
