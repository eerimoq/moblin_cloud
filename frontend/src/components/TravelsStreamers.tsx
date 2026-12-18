import { For } from "solid-js";
import { streamerPaths } from "../data/links";
import {
  dateText,
  liveFirst,
  updatedLately,
  updatedText,
  type Streamers,
  type Traveler,
} from "../data/places";
import { accentAttributes, shownStreamer } from "../data/remoteControl";
import { language, t } from "../i18n";
import { LiveBadge } from "./PlaceTiles";
import { Avatar } from "./StreamerParts";
import { VerifiedBadge } from "./VerifiedBadge";

export function travelsDetail(
  entry: { count: number; more?: boolean; updatedAt: number; date?: string },
  updated: boolean,
) {
  const count =
    entry.count === 1 && !entry.more
      ? t("1 place")
      : t("{count} places", { count: `${entry.count}${entry.more ? "+" : ""}` });
  const when = updated
    ? entry.updatedAt > 0 && t("Updated {time}", { time: updatedText(entry.updatedAt, language) })
    : entry.date && dateText(entry.date, language);
  return [count, when].filter(Boolean).join(" · ");
}

export default function TravelsStreamers(props: {
  travelers: Traveler[];
  streamers: Streamers;
  updated: boolean;
  search: string;
  live: Set<string>;
  onVisit: (event: MouseEvent & { currentTarget: HTMLAnchorElement }, page: string) => boolean;
}) {
  const rows = () =>
    liveFirst(props.travelers, (traveler) => props.live.has(traveler.page)).flatMap((traveler) => {
      const found = props.streamers[traveler.page];
      const streamer = found && shownStreamer(found, null);
      const paths = streamer && streamerPaths(found.handle, streamer);
      return streamer && paths
        ? [{ traveler, streamer, accent: found.accent, path: paths.travels }]
        : [];
    });
  return (
    <ul class="flex flex-col px-2 pb-8 sm:px-3" aria-label={t("Streamers")}>
      <For each={rows()} keyed={(row) => row.traveler.page}>
        {(row) => (
          <li {...accentAttributes(row().accent)}>
            <a
              href={`${row().path}${props.search}`}
              class="flex items-center gap-3 rounded-2xl px-3 py-2 transition-colors hover:bg-ghost"
              onClick={(event) => void props.onVisit(event, row().traveler.page)}
            >
              <span
                class={[
                  "relative shrink-0",
                  { "place-recent place-recent-avatar": updatedLately(row().traveler.updatedAt) },
                ]}
              >
                <Avatar
                  streamer={{ ...row().streamer, verified: false }}
                  class="m-1.5 size-10 text-lg"
                />
              </span>
              <span class="flex min-w-0 flex-col">
                <span class="flex min-w-0 items-center gap-1.5">
                  <span class="truncate text-[17px] font-semibold">{row().streamer.name}</span>
                  {row().streamer.verified && <VerifiedBadge class="size-[18px] shrink-0" />}
                  {props.live.has(row().traveler.page) && <LiveBadge />}
                </span>
                <span class="truncate text-[15px] text-muted">
                  {travelsDetail(row().traveler, props.updated)}
                </span>
              </span>
            </a>
          </li>
        )}
      </For>
    </ul>
  );
}
