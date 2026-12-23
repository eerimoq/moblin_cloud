import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { streamerPaths } from "../data/links";
import {
  findStreamers,
  findTags,
  pickedStreamersLimit,
  shownTagsLimit,
  tagKey,
  tagLength,
  tagsStarting,
  type FoundStreamer,
} from "../data/places";
import { accentAttributes, shownStreamer } from "../data/remoteControl";
import { t } from "../i18n";
import Icon from "./Icon";
import PlaceTags from "./PlaceTags";
import { Avatar } from "./StreamerParts";
import { VerifiedBadge } from "./VerifiedBadge";

const [unfolded, setUnfolded] = createSignal(false);

export default function TravelsSearch(props: {
  shared: boolean;
  known: string[];
  picked: string[];
  search: string;
  streamers: string[];
  onPick: (page: string) => void;
  onTag: (tag: string) => void;
  onVisit: (event: MouseEvent & { currentTarget: HTMLAnchorElement }, page: string) => boolean;
}) {
  const [query, setQuery] = createSignal("");
  const [matches, setMatches] = createSignal<string[]>([]);
  const [people, setPeople] = createSignal<FoundStreamer[]>([]);
  const [searched, setSearched] = createSignal("");
  const [marked, setMarked] = createSignal<string | null>(null);
  let field: HTMLDivElement | undefined;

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
    return unfolded() ? row().tags : row().tags.filter((tag) => props.picked.includes(tag));
  });
  const searchable = () => query() !== "" || props.shared || props.known.length > 0;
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
        ? [
            {
              page: person.page,
              streamer,
              path: paths.travels,
              accent: person.accent,
              picked: props.streamers.includes(person.page),
            },
          ]
        : [];
    });
  });

  const full = () => props.streamers.length >= pickedStreamersLimit;
  const pickTitle = (person: { picked: boolean; streamer: { name: string } }) =>
    person.picked
      ? t("Remove {name}", { name: person.streamer.name })
      : full()
        ? t("At most {count} streamers can be picked", { count: pickedStreamersLimit })
        : t("Show {name} with the picked streamers", { name: person.streamer.name });
  const results = createMemo(() =>
    typed() === ""
      ? []
      : [
          ...found().map((person) => `streamer:${person.page}`),
          ...tags().map((tag) => `tag:${tag}`),
        ],
  );
  const active = () => {
    const key = marked();
    return key !== null && results().includes(key) ? key : null;
  };
  const activeTag = () => {
    const key = active();
    return key?.startsWith("tag:") ? key.slice(4) : undefined;
  };
  const step = (event: KeyboardEvent) => {
    const keys = results();
    if (event.isComposing || keys.length === 0) {
      return;
    }
    const key = active();
    if (event.key === "Enter") {
      if (key !== null) {
        event.preventDefault();
        field?.parentElement?.querySelector<HTMLElement>("[data-active]")?.click();
      }
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
      return;
    }
    event.preventDefault();
    const at = key === null ? -1 : keys.indexOf(key);
    const next =
      event.key === "ArrowDown" ? (at + 1) % keys.length : (at <= 0 ? keys.length : at) - 1;
    setMarked(keys[next]);
  };

  createEffect(active, (key) => {
    if (key !== null) {
      field?.parentElement
        ?.querySelector("[data-active]")
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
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
        <div ref={(element) => (field = element)} class="flex gap-2">
          <label class="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-line bg-well px-3 text-muted focus-within:border-leaf">
            <Icon name="search" class="size-4 shrink-0" />
            <input
              type="search"
              value={query()}
              onInput={(event) => {
                setQuery(event.currentTarget.value);
                setMarked(null);
              }}
              onKeyDown={step}
              placeholder={props.shared ? t("Search streamers and tags") : t("Search tags")}
              aria-label={props.shared ? t("Search streamers and tags") : t("Search tags")}
              autocomplete="off"
              maxlength={tagLength}
              class="min-w-0 flex-1 bg-transparent text-base text-ink placeholder:text-muted focus:outline-none"
            />
          </label>
          <Show when={row().tags.length > 0}>
            <button
              type="button"
              aria-expanded={unfolded() ? "true" : "false"}
              class="flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-line px-3 text-[15px] font-semibold text-ink-2 transition-colors hover:text-ink aria-expanded:bg-ghost aria-expanded:text-ink"
              onClick={() => setUnfolded(!unfolded())}
            >
              {t("Tags")}
              <Icon name="chevron-down" class={unfolded() ? "size-4 rotate-180" : "size-4"} />
            </button>
          </Show>
        </div>
      </Show>
      <Show when={found().length > 0}>
        <ul class="-mx-2 flex flex-col" aria-label={t("Streamers")}>
          <For each={found()} keyed={(person) => person.page}>
            {(person) => (
              <li {...accentAttributes(person().accent)} class="flex items-center gap-1">
                <a
                  href={`${person().path}${props.search}`}
                  class="flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 py-1.5 transition-colors hover:bg-ghost data-active:bg-ghost"
                  data-active={active() === `streamer:${person().page}` ? "" : undefined}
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
                <button
                  type="button"
                  title={pickTitle(person())}
                  aria-label={pickTitle(person())}
                  aria-pressed={person().picked ? "true" : "false"}
                  disabled={!person().picked && full()}
                  class="flex size-[39px] shrink-0 items-center justify-center rounded-full border border-line text-muted transition-colors enabled:hover:text-ink disabled:opacity-40 aria-pressed:border-leaf aria-pressed:bg-ghost aria-pressed:text-ink"
                  onClick={() => {
                    setQuery("");
                    props.onPick(person().page);
                  }}
                >
                  <Icon name={person().picked ? "check" : "plus"} class="size-4" />
                </button>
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
          active={activeTag()}
          onPick={(tag) => {
            setQuery("");
            props.onTag(tag);
          }}
        />
      </Show>
    </>
  );
}
