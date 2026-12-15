import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { streamerPaths } from "../data/links";
import {
  filterSearch,
  findStreamers,
  findTags,
  shownTagsLimit,
  tagKey,
  tagLength,
  tagsStarting,
  type FoundStreamer,
  type When,
} from "../data/places";
import { accentAttributes, shownStreamer } from "../data/remoteControl";
import { t } from "../i18n";
import Icon from "./Icon";
import PlaceDays from "./PlaceDays";
import PlaceTags from "./PlaceTags";
import { Avatar } from "./StreamerParts";
import { VerifiedBadge } from "./VerifiedBadge";

export default function TravelsSearch(props: {
  shared: boolean;
  known: string[];
  picked: string[];
  when: When;
  planned: boolean;
  verified: boolean;
  updated: boolean;
  onVerified: (verified: boolean) => void;
  onUpdated: (updated: boolean) => void;
  onTag: (tag: string) => void;
  onWhen: (when: When) => void;
  onVisit: (event: MouseEvent & { currentTarget: HTMLAnchorElement }, page: string) => boolean;
}) {
  const [query, setQuery] = createSignal("");
  const [matches, setMatches] = createSignal<string[]>([]);
  const [people, setPeople] = createSignal<FoundStreamer[]>([]);
  const [searched, setSearched] = createSignal("");

  const typed = createMemo(() => tagKey(query()));
  const tags = createMemo(() => {
    const start = typed();
    if (start !== "") {
      return props.shared
        ? tagsStarting(matches(), start)
        : tagsStarting(props.known, start).slice(0, shownTagsLimit);
    }
    const found = props.known.slice(0, shownTagsLimit);
    return [...props.picked, ...found.filter((tag) => !props.picked.includes(tag))];
  });
  const searchable = () => query() !== "" || props.shared || props.known.length > shownTagsLimit;
  const found = createMemo(() => {
    const start = typed();
    if (start === "" || !props.shared) {
      return [];
    }
    return people().flatMap((person) => {
      const streamer = shownStreamer(person, null);
      const paths = streamerPaths(person.handle, streamer);
      const starts = [
        person.handle,
        person.name?.toLowerCase(),
        person.twitch?.login,
        person.kick?.login,
      ].some((name) => name?.startsWith(start));
      return streamer && paths && starts
        ? [{ page: person.page, streamer, path: paths.travels, accent: person.accent }]
        : [];
    });
  });

  createEffect(
    () => (props.shared ? typed() : ""),
    (start) => {
      if (start === "") {
        return;
      }
      let current = true;
      const timer = setTimeout(
        () =>
          void Promise.all([
            findTags(start).catch(() => []),
            findStreamers(start).catch(() => []),
          ]).then(([tags, streamers]) => {
            if (current) {
              setMatches(tags);
              setPeople(streamers);
              setSearched(start);
            }
          }),
        250,
      );
      return () => {
        current = false;
        clearTimeout(timer);
      };
    },
  );

  return (
    <>
      <PlaceDays when={props.when} planned={props.planned} onPick={props.onWhen}>
        <Show when={props.shared}>
          <button
            type="button"
            aria-pressed={props.verified ? "true" : "false"}
            title={t("Only show verified streamers")}
            aria-label={t("Verified")}
            class="flex size-10 items-center justify-center rounded-full border-[1.5px] border-line transition-colors aria-pressed:border-leaf aria-pressed:bg-ghost"
            onClick={() => props.onVerified(!props.verified)}
          >
            <VerifiedBadge class="size-[18px]" decorative />
          </button>
        </Show>
        <div
          title={t("Order")}
          data-changed={props.updated ? "" : undefined}
          class="relative size-10 rounded-full border-[1.5px] border-line text-ink-2 transition-colors hover:text-ink has-focus-visible:border-leaf data-changed:border-leaf data-changed:bg-ghost data-changed:text-ink"
        >
          <Icon name="sort" class="pointer-events-none absolute inset-0 m-auto size-[18px]" />
          <select
            aria-label={t("Order")}
            value={props.updated ? "updated" : "date"}
            class="absolute inset-0 size-full cursor-pointer appearance-none rounded-full text-base opacity-0"
            onChange={(event) => props.onUpdated(event.currentTarget.value === "updated")}
          >
            <option value="date">{t("By date")}</option>
            <option value="updated">{t("Recently updated")}</option>
          </select>
        </div>
      </PlaceDays>
      <Show when={searchable()}>
        <label class="flex h-10 items-center gap-2 rounded-full border-[1.5px] border-line bg-well px-3 text-muted focus-within:border-leaf">
          <Icon name="search" class="size-4 shrink-0" />
          <input
            type="search"
            value={query()}
            onInput={(event) => setQuery(event.currentTarget.value)}
            placeholder={props.shared ? t("Search streamers and tags") : t("Search tags")}
            aria-label={props.shared ? t("Search streamers and tags") : t("Search tags")}
            autocomplete="off"
            maxlength={tagLength}
            class="min-w-0 flex-1 bg-transparent text-base text-ink placeholder:text-muted focus:outline-none"
          />
        </label>
      </Show>
      <Show when={found().length > 0}>
        <ul class="-mx-2 flex flex-col" aria-label={t("Streamers")}>
          <For each={found()} keyed={(person) => person.page}>
            {(person) => (
              <li {...accentAttributes(person().accent)}>
                <a
                  href={`${person().path}${filterSearch(props.picked, props.when, props.verified, props.updated)}`}
                  class="flex items-center gap-3 rounded-2xl px-2 py-1.5 transition-colors hover:bg-ghost"
                  onClick={(event) => {
                    if (props.onVisit(event, person().page)) {
                      setQuery("");
                    }
                  }}
                >
                  <Avatar
                    streamer={{ ...person().streamer, verified: false }}
                    class="m-1.5 size-8 text-base"
                  />
                  <span class="truncate text-[17px] font-semibold">{person().streamer.name}</span>
                  <Show when={person().streamer.verified}>
                    <VerifiedBadge class="-ml-1.5 size-[18px]" />
                  </Show>
                </a>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show
        when={tags().length > 0}
        fallback={
          <Show
            when={
              typed() !== "" && found().length === 0 && (!props.shared || searched() === typed())
            }
          >
            <p class="text-[15px] text-muted">
              {props.shared ? t("Nothing found.") : t("No tags found.")}
            </p>
          </Show>
        }
      >
        <PlaceTags
          tags={tags()}
          selected={props.picked}
          row
          onPick={(tag) => {
            setQuery("");
            props.onTag(tag);
          }}
        />
      </Show>
    </>
  );
}
