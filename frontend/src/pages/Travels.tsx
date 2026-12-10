import { createEffect, createMemo, createSignal, For, onSettled, Show } from "solid-js";
import { asset } from "../asset";
import Icon from "../components/Icon";
import MapSplit from "../components/MapSplit";
import { Spinner } from "../components/PageParts";
import PlaceCard from "../components/PlaceCard";
import PlaceMap from "../components/PlaceMap";
import PlaceTags from "../components/PlaceTags";
import type { Pin } from "../components/placePins";
import { LayoutSwitch, PlaceList, placesLayout } from "../components/PlaceTiles";
import { Avatar, ChannelLinks, pathsOf } from "../components/StreamerParts";
import { cloudName, pages, streamerPaths } from "../data/links";
import {
  commonTags,
  findStreamers,
  findTags,
  groupBox,
  dateText,
  latestIn,
  placePicture,
  placesIn,
  placeTile,
  streamerPlaces,
  pickedTags,
  tagKey,
  tagSearch,
  tagsOf as usedTags,
  tagsStarting,
  tilesIn,
  type FoundStreamer,
  type Place,
  type SharedPlace,
  type Streamers,
  type TagCount,
  type TileEntry,
  type View,
} from "../data/places";
import {
  accentAttributes,
  shownStreamer,
  idOfAddress,
  loadFonts,
  pageImageUrl,
  streamerProfile,
  type Platform,
  type Profile,
} from "../data/remoteControl";
import { language, t } from "../i18n";
import { sameData } from "../same";

type Opened = { page: string; id: string };

type StreamerMap = { places: Place[]; profile: Profile | null; banner: string | null };

const whereOf = () =>
  location.pathname
    .slice(import.meta.env.BASE_URL.length)
    .match(/^((twitch|kick)\/[^/]+|[A-Za-z0-9_]{3,25})\/travels\/?$/)?.[1] ?? null;

const tagsOf = () => pickedTags(location.search);

const markOf = (own: boolean, place: Opened | null) =>
  !place
    ? ""
    : own
      ? `#${place.id}`
      : `#${encodeURIComponent(place.page)}/${encodeURIComponent(place.id)}`;

const linkClass =
  "absolute top-3 left-3 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-full border-[1.5px] border-line bg-card px-3 py-1.5 text-[15px] font-semibold text-ink shadow-md transition-colors hover:bg-ghost-hover";

export default function Travels() {
  const [where, setWhere] = createSignal(whereOf());
  const [mark, setMark] = createSignal(location.hash.slice(1));
  const [landing, setLanding] = createSignal(true);
  const [ids, setIds] = createSignal<Record<string, string | null>>({});
  const [maps, setMaps] = createSignal<Record<string, StreamerMap | null>>({});
  const [latest, setLatest] = createSignal<SharedPlace[] | null>(null);
  const [failed, setFailed] = createSignal(false);
  const [pins, setPins] = createSignal<Pin[]>([]);
  const [bounds, setBounds] = createSignal<View | null>(null);
  const [zoomedOut, setZoomedOut] = createSignal(true);
  const [picked, setPicked] = createSignal<string[]>(tagsOf(), { equals: sameData });
  const [used, setUsed] = createSignal<string[]>([]);
  const [query, setQuery] = createSignal("");
  const [matches, setMatches] = createSignal<string[]>([]);
  const [people, setPeople] = createSignal<FoundStreamer[]>([]);
  const [searched, setSearched] = createSignal("");
  const tiles = new Map<string, { places: TileEntry[]; latest: SharedPlace[]; tags: TagCount[] }>();
  const asked = new Set<string>();
  const owners = new Map<string, string>();
  const streamers: Streamers = {};
  const resolved = new Set<string>();
  const loaded = new Set<string>();
  let needed: string[] = [];
  let rest: { view: View; zoom: number } | null = null;
  let zoomOutFully = () => {};
  let showPlaces = (_places: { latitude: number; longitude: number }[]) => {};

  const route = createMemo(() => {
    const at = where();
    if (at === null) {
      return null;
    }
    const [platform, login] = at.split("/");
    if (login === undefined) {
      return { platform: null, login: platform };
    }
    try {
      return { platform: platform as Platform, login: decodeURIComponent(login) };
    } catch {
      return { platform: platform as Platform, login };
    }
  });
  const only = createMemo(() => {
    const at = where();
    return at === null ? undefined : ids()[at];
  });
  const unknown = () => only() === null;
  const opened = createMemo((): Opened | null => {
    const hash = mark();
    if (where() !== null) {
      const page = only();
      return page && hash ? { page, id: hash } : null;
    }
    const [page, id] = hash.split("/");
    try {
      return page && id ? { page: decodeURIComponent(page), id: decodeURIComponent(id) } : null;
    } catch {
      return null;
    }
  });
  const own = () => {
    const page = only();
    return page ? maps()[page] : undefined;
  };
  const shownMap = () => (route() ? own() : openedMap());
  const openedMap = () => {
    const wanted = opened();
    return wanted ? maps()[wanted.page] : undefined;
  };
  const current = createMemo(
    () => openedMap()?.places.find((place) => place.id === opened()?.id) ?? null,
  );
  const streamer = () => {
    const profile = shownMap()?.profile;
    return profile ? shownStreamer(profile, route()?.platform ?? null) : null;
  };
  const name = () => streamer()?.name ?? route()?.login ?? "";
  const overview = () => pathsOf(shownMap()?.profile ?? null, route()?.platform ?? null)?.overview;
  const home = () => {
    const found = streamer();
    const paths = pathsOf(shownMap()?.profile ?? null, route()?.platform ?? null);
    return found && paths && { name: found.name, path: paths.travels };
  };
  const tagged = createMemo(() => {
    const places = own()?.places ?? [];
    const wanted = picked();
    return places.filter((place) => wanted.every((tag) => place.tags.includes(tag)));
  });
  const every = createMemo(() => usedTags(own()?.places ?? []));
  const typed = createMemo(() => tagKey(query()));
  const tags = createMemo(() => {
    const start = typed();
    if (start !== "") {
      return route() ? tagsStarting(every(), start).slice(0, 20) : tagsStarting(matches(), start);
    }
    const found = route() ? every().slice(0, 20) : used();
    return [...picked().filter((tag) => !found.includes(tag)), ...found];
  });
  const searchable = () => query() !== "" || !route() || every().length > 20;
  const found = createMemo(() => {
    const start = typed();
    if (start === "" || route()) {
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
  const seen = createMemo(() => {
    const places = tagged();
    const view = bounds();
    return view ? placesIn(view, places) : places;
  });
  const listed = createMemo(() =>
    seen().map((place) => ({
      id: place.id,
      name: place.name,
      detail: place.date && dateText(place.date, language, place.endDate),
      picture: placePicture(place),
    })),
  );
  const shown = createMemo((): Pin[] => {
    if (route()) {
      return tagged().map((place) => ({
        ...place,
        picture: placePicture(place) ?? undefined,
      }));
    }
    const place = current();
    return place && !pins().some((pin) => pin.id === place.id)
      ? [
          ...pins(),
          {
            ...place,
            picture: placePicture(place) ?? undefined,
            accent: openedMap()?.profile?.accent ?? undefined,
          },
        ]
      : pins();
  });

  const load = (page: string) => {
    if (loaded.has(page)) {
      return;
    }
    loaded.add(page);
    Promise.all([streamerPlaces(page), streamerProfile(page).catch(() => null)])
      .then(([places, profile]) => {
        loadFonts(profile?.font ? [profile.font] : []);
        setMaps((known) => ({
          ...known,
          [page]: {
            places,
            profile,
            banner: profile?.image ? pageImageUrl(page, profile.image) : null,
          },
        }));
      })
      .catch(() => setMaps((known) => ({ ...known, [page]: null })));
  };

  const select = (wanted: Opened | null) => {
    setLanding(false);
    const hash = markOf(where() !== null, wanted);
    setMark(hash.slice(1));
    history.replaceState(null, "", hash || location.pathname + location.search);
  };

  const follow = () => {
    const at = whereOf();
    setWhere(at);
    setMark(location.hash.slice(1));
    setPicked(tagsOf());
    if (at === null) {
      ask();
    }
  };

  const filter = (wanted: string[]) => {
    setPicked(wanted);
    history.replaceState(null, "", location.pathname + tagSearch(wanted) + location.hash);
    if (whereOf() === null) {
      ask();
    }
  };

  const tagRow = () => (
    <>
      <Show when={searchable()}>
        <label class="flex h-10 items-center gap-2 rounded-full border-[1.5px] border-line bg-well px-3 text-muted focus-within:border-leaf">
          <Icon name="search" class="size-4 shrink-0" />
          <input
            type="search"
            value={query()}
            onInput={(event) => setQuery(event.currentTarget.value)}
            placeholder={route() ? t("Search tags") : t("Search streamers and tags")}
            aria-label={route() ? t("Search tags") : t("Search streamers and tags")}
            autocomplete="off"
            maxlength={30}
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
                  href={`${person().path}${tagSearch(picked())}`}
                  class="flex items-center gap-3 rounded-2xl px-2 py-1.5 transition-colors hover:bg-ghost"
                  onClick={(event) => {
                    if (visit(event, person().page)) {
                      setQuery("");
                    }
                  }}
                >
                  <Avatar streamer={person().streamer} class="m-1.5 size-8 text-base" />
                  <span class="truncate text-[17px] font-semibold">{person().streamer.name}</span>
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
            when={typed() !== "" && found().length === 0 && (route() || searched() === typed())}
          >
            <p class="text-[15px] text-muted">
              {route() ? t("No tags found.") : t("Nothing found.")}
            </p>
          </Show>
        }
      >
        <PlaceTags
          tags={tags()}
          selected={picked()}
          onPick={(tag) => {
            const now = tagsOf();
            setQuery("");
            filter(
              now.includes(tag) ? now.filter((other) => other !== tag) : [...now, tag].slice(-5),
            );
          }}
        />
      </Show>
    </>
  );

  const listHead = () => (
    <div class="flex items-center gap-2 px-5 sm:px-6">
      <h2 class="flex-1 text-[15px] font-semibold text-muted">{t("Latest places")}</h2>
      <Show when={!zoomedOut() && (!route() || seen().length < tagged().length)}>
        <button
          type="button"
          title={t("Zoom out fully")}
          aria-label={t("Zoom out fully")}
          class="flex size-[39px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-line text-muted transition-colors hover:text-ink"
          onClick={() => zoomOutFully()}
        >
          <Icon name="globe" class="size-4" />
        </button>
      </Show>
      <Show when={route() ? tagged().length > 0 : latest()?.length}>
        <button
          type="button"
          title={route() ? t("Show all places") : t("Show the listed places")}
          aria-label={route() ? t("Show all places") : t("Show the listed places")}
          class="flex size-[39px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-line text-muted transition-colors hover:text-ink"
          onClick={() => showPlaces(route() ? tagged() : (latest() ?? []))}
        >
          <Icon name="maximize" class="size-4" />
        </button>
      </Show>
      <LayoutSwitch layout={placesLayout()} />
    </div>
  );

  const noneHere = () => (
    <section class="flex flex-col gap-3">
      {listHead()}
      <p class="px-5 text-ink-2 sm:px-6">{t("No places here.")}</p>
    </section>
  );

  const visit = (event: MouseEvent & { currentTarget: HTMLAnchorElement }, page?: string) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return false;
    }
    event.preventDefault();
    history.pushState(null, "", event.currentTarget.href);
    const at = whereOf();
    if (at !== null && page) {
      resolved.add(at);
      setIds((known) => ({ ...known, [at]: page }));
    }
    follow();
    return true;
  };

  const go = (event: MouseEvent & { currentTarget: HTMLAnchorElement }) =>
    void visit(event, opened()?.page);

  const draw = () => {
    if (!rest || !needed.every((key) => tiles.has(key))) {
      return;
    }
    owners.clear();
    setFailed(false);
    setUsed(commonTags(needed.flatMap((key) => tiles.get(key)?.tags ?? [])).slice(0, 20));
    setLatest(
      latestIn(
        rest.view,
        needed.flatMap((key) => tiles.get(key)?.latest ?? []),
      ),
    );
    setPins(
      needed.flatMap((key) =>
        (tiles.get(key)?.places ?? []).map((entry, index): Pin => {
          if ("count" in entry) {
            return {
              id: `${key}/${index}`,
              latitude: entry.latitude,
              longitude: entry.longitude,
              name: t("{count} places", { count: entry.count < 100 ? entry.count : "100+" }),
              count: entry.count,
              box: groupBox(entry),
            };
          }
          owners.set(entry.id, entry.page);
          const found = streamers[entry.page];
          const streamer = found && shownStreamer(found, null);
          return {
            ...entry,
            detail: streamer?.name,
            avatar: streamer?.avatar ?? undefined,
            accent: found?.accent ?? undefined,
          };
        }),
      ),
    );
  };

  const ask = () => {
    if (!rest) {
      return;
    }
    const wanted = tilesIn(rest.view, rest.zoom);
    const only = tagsOf();
    needed = wanted.map(({ z, x, y }) => `${z}/${x}/${y}${tagSearch(only)}`);
    for (const [index, tile] of wanted.entries()) {
      const key = needed[index];
      if (tiles.has(key) || asked.has(key)) {
        continue;
      }
      asked.add(key);
      placeTile(tile, only)
        .then((answer) => {
          Object.assign(streamers, answer.streamers);
          tiles.set(key, {
            places: answer.places,
            latest: answer.latest ?? [],
            tags: answer.tags ?? [],
          });
          draw();
        })
        .catch(() => {
          if (needed.includes(key)) {
            setFailed(true);
          }
        })
        .finally(() => asked.delete(key));
    }
    draw();
  };

  const view = (seenNow: View, zoom: number, out: boolean) => {
    rest = { view: seenNow, zoom };
    setBounds(seenNow);
    setZoomedOut(out);
    if (whereOf() === null) {
      ask();
    }
  };

  createEffect(
    () => ({ at: where(), found: route() }),
    ({ at, found }) => {
      if (at === null || !found || resolved.has(at)) {
        return;
      }
      resolved.add(at);
      idOfAddress(found.platform, found.login)
        .then((id) => setIds((known) => ({ ...known, [at]: id })))
        .catch(() => setIds((known) => ({ ...known, [at]: null })));
    },
  );

  createEffect(
    () => (route() ? "" : typed()),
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

  createEffect(
    () => [only(), opened()?.page],
    (wanted) => {
      for (const page of wanted) {
        if (page) {
          load(page);
        }
      }
    },
  );

  createEffect(
    () =>
      !route()
        ? t("All streamers' travels – Moblin")
        : own()?.profile
          ? `${t("{name}'s travels", { name: name() })} – Moblin`
          : "Moblin",
    (title) => {
      document.title = title;
    },
  );

  onSettled(() => {
    document.documentElement.style.scrollbarGutter = "auto";
    addEventListener("hashchange", follow);
    addEventListener("popstate", follow);
    return () => {
      document.documentElement.style.scrollbarGutter = "";
      removeEventListener("hashchange", follow);
      removeEventListener("popstate", follow);
    };
  });

  const detailOf = (place: SharedPlace) =>
    [
      streamers[place.page] && shownStreamer(streamers[place.page], null)?.name,
      place.date && dateText(place.date, language, place.endDate),
    ]
      .filter(Boolean)
      .join(" · ");

  const links = () => (
    <Show when={shownMap()?.profile}>
      {(profile) => <ChannelLinks profile={profile()} platform={route()?.platform ?? null} />}
    </Show>
  );

  const head = (titled: boolean) => (
    <header class="flex flex-col gap-3 px-5 pt-4 sm:px-6 lg:gap-4 lg:pt-5">
      <Show
        when={shownMap()?.banner}
        fallback={
          <div class="flex items-center gap-4">
            <Show when={streamer()}>
              {(found) => (
                <Avatar streamer={found()} class="m-1.5 size-14 text-2xl" href={overview()} />
              )}
            </Show>
            <div class="flex min-w-0 flex-col gap-1">{links()}</div>
          </div>
        }
      >
        {(src) => (
          <div class="relative flex flex-col">
            <img src={src()} alt="" class="aspect-[3/1] w-full rounded-xl bg-ghost object-cover" />
            <div class="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 lg:static lg:items-start lg:px-6">
              <Show when={streamer()}>
                {(found) => (
                  <>
                    <div class="absolute bottom-0 left-0 size-7 bg-page lg:hidden" />
                    <Avatar
                      streamer={found()}
                      cutout
                      href={overview()}
                      class="relative size-14 shrink-0 text-2xl lg:-mt-12 lg:size-24 lg:text-4xl"
                    />
                  </>
                )}
              </Show>
              <div class="flex min-w-0 flex-col rounded-lg bg-page px-1.5 empty:hidden lg:mt-3 lg:items-end lg:gap-1 lg:rounded-none lg:bg-transparent lg:p-0">
                {links()}
              </div>
            </div>
          </div>
        )}
      </Show>
      <Show when={titled}>
        <h1 class="font-title text-2xl leading-tight font-bold text-balance lg:text-[28px]">
          {unknown() ? t("Page not found.") : t("{name}'s travels", { name: name() })}
        </h1>
        {tagRow()}
      </Show>
    </header>
  );

  const ownSide = () => (
    <>
      {head(true)}
      {places()}
    </>
  );

  const placeSide = () => (
    <div
      {...accentAttributes(shownMap()?.profile?.accent)}
      data-font={shownMap()?.profile?.font ?? undefined}
      class="contents"
    >
      {head(false)}
      <Show when={current()} fallback={missing()}>
        {(place) => (
          <PlaceCard
            place={place()}
            onBack={() => select(null)}
            onTag={(tag) => {
              select(null);
              filter([tag]);
            }}
          />
        )}
      </Show>
    </div>
  );

  const places = () => (
    <Show
      when={!unknown()}
      fallback={<p class="px-5 text-ink-2 sm:px-6">{t("There is no page with this name.")}</p>}
    >
      <Show
        when={own()}
        fallback={
          <Show when={own() === null} fallback={<Spinner />}>
            <p class="px-5 text-ink-2 sm:px-6">
              {t("The places are unavailable right now. Try again later.")}
            </p>
          </Show>
        }
      >
        {(found) => (
          <Show
            when={seen().length > 0}
            fallback={
              <Show
                when={found().places.length > 0}
                fallback={<p class="px-5 text-ink-2 sm:px-6">{t("No places yet.")}</p>}
              >
                {noneHere()}
              </Show>
            }
          >
            <section class="flex flex-col gap-1">
              {listHead()}
              <div class={{ "pt-2": placesLayout() === "grid" }}>
                <PlaceList
                  places={listed()}
                  layout={placesLayout()}
                  onSelect={(place) => select({ page: only() ?? "", id: place.id })}
                />
              </div>
            </section>
          </Show>
        )}
      </Show>
    </Show>
  );

  const missing = () => (
    <Show when={openedMap() !== undefined} fallback={<Spinner />}>
      <div class="flex flex-col gap-4 px-5 sm:px-6">
        <button
          type="button"
          class="inline-flex w-fit items-center gap-1.5 text-[15px] font-semibold text-ink-2 transition-colors hover:text-ink"
          onClick={() => select(null)}
        >
          <Icon name="arrow-left" class="size-4" />
          {t("All places")}
        </button>
        <p class="text-ink-2">{t("This place is no longer on the map.")}</p>
      </div>
    </Show>
  );

  const latestSide = () => (
    <>
      <header class="flex flex-col gap-2 px-5 pt-5 sm:px-6">
        <div class="flex items-center gap-4">
          <a
            href={asset(pages.dashboard)}
            class="shrink-0 transition-opacity hover:opacity-80"
            aria-label={cloudName()}
          >
            <img src={asset("logos/logo-cloud.png")} alt="" class="h-14 w-auto" />
          </a>
          <h1 class="min-w-0 font-title text-[28px] leading-tight font-bold text-balance">
            {t("All streamers' travels")}
          </h1>
        </div>
        <p class="text-ink-2">
          {t("The places streamers have travelled to, with their videos and images.")}
        </p>
        {tagRow()}
      </header>
      <Show
        when={latest()}
        fallback={
          <Show when={failed()} fallback={<Spinner />}>
            <p class="px-5 text-ink-2 sm:px-6">
              {t("The places are unavailable right now. Try again later.")}
            </p>
          </Show>
        }
      >
        {(found) => (
          <Show when={found().length > 0} fallback={noneHere()}>
            <section class="flex flex-col gap-1">
              {listHead()}
              <div class={{ "pt-2": placesLayout() === "grid" }}>
                <PlaceList
                  places={found().map((place) => ({
                    ...place,
                    detail: detailOf(place),
                    picture: place.picture ?? null,
                    accent: streamers[place.page]?.accent,
                  }))}
                  layout={placesLayout()}
                  onSelect={(place) => select({ page: place.page, id: place.id })}
                />
              </div>
            </section>
          </Show>
        )}
      </Show>
    </>
  );

  return (
    <MapSplit
      accent={route() ? own()?.profile?.accent : undefined}
      font={route() ? own()?.profile?.font : undefined}
      covered={(route() ? current() : opened()) !== null}
      over={placeSide()}
      map={
        <div class="relative size-full">
          <PlaceMap
            places={shown()}
            selected={current()?.id ?? null}
            onSelect={(id) => {
              const page = where() !== null ? only() : owners.get(id);
              if (page) {
                select({ page, id });
              }
            }}
            onPick={() => select(null)}
            onView={view}
            onZoomer={(zoomer, shower) => {
              zoomOutFully = zoomer;
              showPlaces = shower;
            }}
            showable={
              route()
                ? { places: tagged(), title: t("Show all places") }
                : { places: latest() ?? [], title: t("Show the listed places") }
            }
            fit={route() !== null}
            follow={landing()}
            label={t("Map")}
            class="size-full"
          />
          <Show
            when={route()}
            fallback={
              <Show when={current() && home()}>
                {(found) => (
                  <a
                    href={`${found().path}${tagSearch(picked())}${markOf(true, opened())}`}
                    class={linkClass}
                    onClick={go}
                  >
                    <Icon name="map" class="size-4 shrink-0 text-leaf" />
                    <span class="truncate">{t("Show only {name}", { name: found().name })}</span>
                  </a>
                )}
              </Show>
            }
          >
            <a
              href={`${asset(pages.travels)}${tagSearch(picked())}${markOf(false, current() && opened())}`}
              class={linkClass}
              onClick={go}
            >
              <Icon name="globe" class="size-4 shrink-0 text-leaf" />
              {t("Show all streamers")}
            </a>
          </Show>
        </div>
      }
    >
      <Show when={route()} fallback={latestSide()}>
        {ownSide()}
      </Show>
    </MapSplit>
  );
}
