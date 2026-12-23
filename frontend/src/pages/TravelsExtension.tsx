import { createMemo, createSignal, onSettled, Show } from "solid-js";
import Icon from "../components/Icon";
import { followLive } from "../components/liveStreams";
import MapToggles, { fogShown } from "../components/MapToggles";
import Markdown from "../components/Markdown";
import PlaceMap from "../components/PlaceMap";
import { PlaceList } from "../components/PlaceTiles";
import { cloudTravelsUrl } from "../data/links";
import {
  byDays,
  dateText,
  listedPlace,
  streamerPlaces,
  today,
  updatedLately,
  currentPlaces,
  visitedCountries,
  layerShows,
  type LiveLayer,
  type LiveStream,
  type Place,
} from "../data/places";
import {
  accentAttributes,
  idOfTwitchId,
  pageEventsUrl,
  shownStreamer,
  streamerProfile,
  type Profile,
} from "../data/remoteControl";
import { language, t } from "../i18n";
import { subscribeChanges } from "../sse";

const linkClass =
  "inline-flex items-center gap-1.5 text-[15px] font-semibold text-leaf underline-offset-2 hover:underline";

export default function TravelsExtension() {
  const [profile, setProfile] = createSignal<Profile | null>(null);
  const [places, setPlaces] = createSignal<Place[]>([]);
  const [page, setPage] = createSignal<string | null>(null);
  const [streams, setStreams] = createSignal<LiveStream[]>([]);
  const [layer, setLayer] = createSignal<LiveLayer>("all");
  const livePlace = () => streams().find((stream) => stream.page === page())?.place;
  const mapped = () => places().filter((place) => layerShows(layer(), place.id === livePlace()));
  const current = createMemo(() => currentPlaces(mapped()));
  const visited = () => visitedCountries(mapped());
  const [loaded, setLoaded] = createSignal(false);
  const [selected, setSelected] = createSignal<string | null>(null);
  const opened = () => places().find((place) => place.id === selected()) ?? null;
  const streamer = () => {
    const current = profile();
    return current && shownStreamer(current, "twitch");
  };
  const address = (place?: string) => {
    const login = profile()?.twitch?.login;
    return login ? cloudTravelsUrl(profile()?.handle, login, place) : null;
  };
  let channel: string | null = null;
  let stop: (() => void) | undefined;

  const show = async (wanted: string) => {
    if (channel === wanted) {
      return;
    }
    channel = wanted;
    stop?.();
    stop = undefined;
    let page: string;
    try {
      page = await idOfTwitchId(wanted);
    } catch {
      setLoaded(true);
      return;
    }
    if (channel !== wanted) {
      return;
    }
    setPage(page);
    const refresh = async () => {
      try {
        const [current, every] = await Promise.all([streamerProfile(page), streamerPlaces(page)]);
        if (channel === wanted) {
          setProfile(current);
          setPlaces(byDays(every, { to: today() }));
        }
      } catch {
        return;
      } finally {
        setLoaded(true);
      }
    };
    void refresh();
    stop = subscribeChanges(pageEventsUrl(page), null, { page: () => void refresh() });
  };

  onSettled(() => {
    document.documentElement.style.scrollbarGutter = "auto";
    const asked = new URLSearchParams(location.search).get("channel");
    if (asked) {
      void show(asked);
    } else {
      window.Twitch?.ext.onAuthorized(({ channelId }) => void show(channelId));
    }
    const stopLive = followLive((answer) => setStreams(answer.streams));
    return () => {
      stop?.();
      stopLive();
    };
  });

  return (
    <div {...accentAttributes(profile()?.accent)} class="flex h-dvh flex-col bg-page text-ink">
      <Show
        when={places().length > 0}
        fallback={
          <Show when={loaded()}>
            <p class="m-auto px-6 text-center text-[17px] text-ink-2 text-pretty">
              {t("This streamer has no travels on Moblin Cloud yet.")}
            </p>
          </Show>
        }
      >
        <PlaceMap
          places={mapped().map((place) => ({
            ...place,
            picture: undefined,
            recent: updatedLately(place.updatedAt),
            small: !current().has(place.id),
            accent: profile()?.accent ?? "green",
            live: place.id === livePlace(),
          }))}
          selected={selected()}
          onSelect={setSelected}
          refit
          visited={fogShown() ? visited() : []}
          label={t("Map")}
          class="h-[45%] w-full shrink-0"
        >
          <MapToggles live={layer()} onPick={setLayer} />
        </PlaceMap>
        <div class="min-h-0 flex-1 overflow-y-auto">
          <Show
            when={opened()}
            fallback={
              <>
                <div class="flex items-center justify-between gap-3 px-5 pt-3 pb-1">
                  <h1 class="truncate text-[17px] font-semibold">
                    {t("{name}'s travels", { name: streamer()?.name ?? "" })}
                  </h1>
                  <Show when={address()}>
                    {(href) => (
                      <a
                        href={href()}
                        target="_blank"
                        rel="noopener"
                        class={[linkClass, "shrink-0"]}
                      >
                        <Icon name="map" class="size-4" />
                        {t("Open the map")}
                      </a>
                    )}
                  </Show>
                </div>
                <div class="pt-2">
                  <PlaceList
                    places={places().map((place) => ({
                      ...listedPlace(place, language),
                      picture: null,
                    }))}
                    onSelect={(place) => setSelected(place.id)}
                  />
                </div>
              </>
            }
          >
            {(place) => (
              <article class="flex flex-col gap-3 px-5 py-3">
                <button type="button" class={linkClass} onClick={() => setSelected(null)}>
                  <Icon name="arrow-left" class="size-4" />
                  {t("All places")}
                </button>
                <div>
                  <h1 class="font-title text-[23px] leading-tight font-bold text-balance">
                    {place().name}
                  </h1>
                  <Show when={place().date}>
                    {(date) => (
                      <p class="mt-1 text-[15px] text-muted">
                        {dateText(date(), language, place().endDate)}
                      </p>
                    )}
                  </Show>
                </div>
                <Show when={place().text}>
                  {(text) => (
                    <Markdown text={text()} class="text-[15px] leading-relaxed text-ink-2" />
                  )}
                </Show>
                <Show when={place().tags.length > 0}>
                  <ul class="flex flex-wrap gap-1.5" aria-label={t("Tags")}>
                    {place().tags.map((tag) => (
                      <li class="max-w-full truncate rounded-full border border-line px-3 py-1 text-[15px] font-semibold text-ink-2">
                        {tag}
                      </li>
                    ))}
                  </ul>
                </Show>
                <Show when={address(place().id)}>
                  {(href) => (
                    <a href={href()} target="_blank" rel="noopener" class={linkClass}>
                      <Icon name="arrow-right" class="size-4" />
                      {t("Open on Moblin Cloud")}
                    </a>
                  )}
                </Show>
              </article>
            )}
          </Show>
        </div>
      </Show>
    </div>
  );
}
