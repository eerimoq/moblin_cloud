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
import PlaceTags from "./PlaceTags";
import { Avatar } from "./StreamerParts";
import { VerifiedBadge } from "./VerifiedBadge";

export default function TravelsSearch(props: {
  shared: boolean;
  known: string[];
  picked: string[];
  when: When;
  verified: boolean;
  updated: boolean;
  onTag: (tag: string) => void;
  onVisit: (event: MouseEvent & { currentTarget: HTMLAnchorElement }, page: string) => boolean;
}) {
  const [query, setQuery] = createSignal("");
  const [matches, setMatches] = createSignal<string[]>([]);
  const [people, setPeople] = createSignal<FoundStreamer[]>([]);
  const [searched, setSearched] = createSignal("");

  const typed = createMemo(() => tagKey(query()));
  const row = createMemo<{ known: string[]; picked: string[]; kept: boolean; tags: string[] }>(
    (before) => {
      const known = props.known;
      const picked = props.picked;
      const found = known.slice(0, shownTagsLimit);
      const wanted = [...picked.filter((tag) => !found.includes(tag)), ...found];
      const kept = before !== undefined && (before.picked !== picked || before.kept);
      const tags = kept
        ? [
            ...before.tags.filter((tag) => wanted.includes(tag)),
            ...wanted.filter((tag) => !before.tags.includes(tag)),
          ]
        : wanted;
      return { known, picked, kept: kept && before.known === known, tags };
    },
  );
  const tags = createMemo(() => {
    const start = typed();
    if (start !== "") {
      return props.shared
        ? tagsStarting(matches(), start)
        : tagsStarting(props.known, start).slice(0, shownTagsLimit);
    }
    return row().tags;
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
