import { createMemo, createSignal, For, lazy, Loading, onSettled, Show } from "solid-js";
import Icon, { kindIcons, type IconName } from "../components/Icon";
import MapToggles, { fogShown } from "../components/MapToggles";
import { cardClass, ghostButtonClass, Spinner } from "../components/PageParts";
import PlaceTags from "../components/PlaceTags";
import { LiveBadge, PlaceList } from "../components/PlaceTiles";
import {
  dashboardLink,
  pathsOf,
  PoweredBy,
  signedInAccount,
  StreamerHeader,
  type DashboardLink,
} from "../components/StreamerParts";
import {
  byDays,
  filterSearch,
  hasTags,
  listedPlace,
  liveStreams,
  streamerPlaces,
  tagsOf,
  toggledTag,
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
  shownStreamer,
  idOfAddress,
  loadFonts,
  streamerEffects,
  streamerMedia,
  streamerProfile,
  streamerSpin,
  streamerTips,
  type Platform,
  type Profile,
} from "../data/remoteControl";
import { language, t } from "../i18n";

type Way = { section: "tip" | "spin" | "effect" | "media"; title: string; text: string };

async function waysOf(id: string): Promise<Way[]> {
  const [tips, spin, effects, media] = await Promise.all([
    streamerTips(id).catch(() => null),
    streamerSpin(id).catch(() => null),
    streamerEffects(id).catch(() => null),
    streamerMedia(id).catch(() => null),
  ]);
  const ways: Way[] = [];
  if (tips) {
    ways.push({
      section: "tip",
      title: t("Message"),
      text: t("Send a tip with a message if you like."),
    });
  }
  if (spin?.spin || spin?.subSpins) {
    ways.push({
      section: "spin",
      title: t("Spin the wheel"),
      text: spin.spin
        ? t("Your tip spins the wheel live on stream.")
        : t("Subscribers spin the wheel live on stream."),
    });
  }
  if (effects && effects.options.length > 0 && (effects.effects || effects.subEffects)) {
    ways.push({
      section: "effect",
      title: t("Effect"),
      text: effects.effects
        ? t("Your tip plays a sound live on stream.")
        : t("Subscribers play a sound live on stream."),
    });
  }
  if (media?.media || media?.subMedia) {
    ways.push({
      section: "media",
      title: t("Media share"),
      text: media.media
        ? t("Your tip plays a video or clip live on stream.")
        : t("Subscribers play a video or clip live on stream."),
    });
  }
  return ways;
}

function LinkCard(props: { href: string; icon: IconName; title: string; text: string }) {
  return (
    <a
      href={props.href}
      class="flex min-w-0 items-center gap-4 rounded-2xl border border-line bg-card p-4 transition-colors hover:border-leaf"
    >
      <span class="flex size-12 shrink-0 items-center justify-center rounded-full bg-well text-leaf">
        <Icon name={props.icon} class="size-6" />
      </span>
      <span class="flex min-w-0 flex-col">
        <span class="font-title text-lg leading-tight font-bold text-ink">{props.title}</span>
        <span class="text-[15px] text-ink-2 text-pretty">{props.text}</span>
      </span>
    </a>
  );
}

const PlaceMap = lazy(() => import("../components/PlaceMap"));

export default function Streamer(props: { platform?: Platform; login: string }) {
  const [id, setId] = createSignal<string | null>(null);
  const [unknown, setUnknown] = createSignal(false);
  const [profile, setProfile] = createSignal<Profile | null>(null);
  const [dashboard, setDashboard] = createSignal<DashboardLink | null>(null);
  const [ways, setWays] = createSignal<Way[] | null>(null);
  const [places, setPlaces] = createSignal<Place[]>([]);
  const [picked, setPicked] = createSignal<string[]>([]);
  const [mapNear, setMapNear] = createSignal(false);
  const [live, setLive] = createSignal<LiveStream | null>(null);
  const livePlace = () => places().find((place) => place.id === live()?.place);
  const tagged = () => places().filter((place) => hasTags(place, picked()));
  const [layer, setLayer] = createSignal<LiveLayer>("all");
  const mapped = () => tagged().filter((place) => layerShows(layer(), place.id === live()?.place));
  const current = createMemo(() => currentPlaces(mapped()));
  const visited = () => visitedCountries(mapped());
  const platform = () => props.platform ?? null;
  const openPlace = (place: string) => {
    location.href = `${paths()?.travels}${filterSearch({ tags: picked(), when: { kind: "visited" } })}#${encodeURIComponent(place)}`;
  };
  const streamer = () => {
    const current = profile();
    return current && shownStreamer(current, platform());
  };
  const paths = () => pathsOf(profile(), platform());
  onSettled(() => {
    void (async () => {
      let found: string;
      try {
        found = await idOfAddress(platform(), props.login);
      } catch {
        setUnknown(true);
        return;
      }
      setId(found);
      void waysOf(found).then(setWays);
      try {
        const [current, account] = await Promise.all([streamerProfile(found), signedInAccount()]);
        setDashboard(dashboardLink(found, platform(), account));
        loadFonts(current.font ? [current.font] : []);
        setProfile(current);
        const name = shownStreamer(current, platform())?.name;
        if (name) {
          document.title = `${name} – Moblin`;
        }
        if (current.map) {
          const [every, streams] = await Promise.all([
            streamerPlaces(found).catch(() => []),
            liveStreams()
              .then((answer) => answer.streams)
              .catch(() => []),
          ]);
          setPlaces(byDays(every, { to: today() }));
          setLive(streams.find((stream) => stream.page === found) ?? null);
        }
      } catch {
        setUnknown(true);
      }
    })();
  });

  return (
    <div
      {...accentAttributes(profile()?.accent)}
      data-font={profile()?.font ?? undefined}
      class="isolate flex min-h-svh flex-col"
    >
      <main class="flex-1">
        <StreamerHeader
          id={id()}
          profile={profile()}
          platform={platform()}
          unknown={unknown()}
          dashboard={dashboard()}
        />
        <Show
          when={!unknown()}
          fallback={
            <p class="mx-auto max-w-[720px] px-5 text-center text-lg text-ink-2 sm:px-8">
              {t("There is no page with this name.")}
            </p>
          }
        >
          <Show when={streamer() && paths()} fallback={<Spinner />}>
            <div class="mx-auto flex max-w-[720px] flex-col gap-6 px-5 pt-4 sm:px-8">
              <h1 class="text-center text-3xl leading-[1.08] font-bold text-balance sm:text-4xl">
                {streamer()?.name}
              </h1>
              <section class={cardClass}>
                <h2 class="text-xl font-bold">
                  {t("Tip {name}", { name: streamer()?.name ?? "" })}
                </h2>
                <Show when={ways()} fallback={<Spinner />}>
                  {(found) => (
                    <Show
                      when={found().length > 0}
                      fallback={
                        <p class="text-ink-2">
                          {t("{name} isn't taking tips right now.", {
                            name: streamer()?.name ?? "",
                          })}
                        </p>
                      }
                    >
                      <p class="text-ink-2">
                        {t("Every tip goes straight to {name}.", { name: streamer()?.name ?? "" })}
                      </p>
                      <div class="grid gap-3 sm:grid-cols-2">
                        <For each={found()}>
                          {(way) => (
                            <LinkCard
                              href={`${paths()?.tip}#${way.section}`}
                              icon={kindIcons[way.section]}
                              title={way.title}
                              text={way.text}
                            />
                          )}
                        </For>
                      </div>
                    </Show>
                  )}
                </Show>
              </section>
              <Show when={places().length > 0}>
                <section class={cardClass}>
                  <div class="flex flex-wrap items-center justify-between gap-3">
                    <h2 class="text-xl font-bold">
                      {t("{name}'s travels", { name: streamer()?.name ?? "" })}
                    </h2>
                    <a
                      href={`${paths()?.travels}${filterSearch({ tags: picked(), when: { kind: "visited" } })}`}
                      class={[ghostButtonClass, "h-10! px-4! text-[15px]!"]}
                    >
                      <Icon name="map" class="size-4 text-leaf" />
                      {t("Open the map")}
                    </a>
                  </div>
                  <Show when={livePlace()}>
                    {(place) => (
                      <a
                        href={`${paths()?.travels}#${encodeURIComponent(place().id)}`}
                        class="flex min-w-0 items-center gap-2.5 rounded-2xl border border-line bg-well px-4 py-3 transition-colors hover:border-leaf/50"
                      >
                        <LiveBadge />
                        <span class="truncate text-[15px] font-semibold">
                          {t("Streaming from {place} now", { place: place().name })}
                        </span>
                        <Icon name="map" class="ml-auto size-4 shrink-0 text-leaf" />
                      </a>
                    )}
                  </Show>
                  <Show when={tagsOf(places()).length > 0}>
                    <PlaceTags
                      tags={tagsOf(places()).slice(0, 8)}
                      selected={picked()}
                      onPick={(tag) => setPicked((now) => toggledTag(now, tag))}
                    />
                  </Show>
                  <div
                    ref={(element) => {
                      const observer = new IntersectionObserver(
                        (entries) => {
                          if (entries.some((entry) => entry.isIntersecting)) {
                            setMapNear(true);
                            observer.disconnect();
                          }
                        },
                        { rootMargin: "300px" },
                      );
                      observer.observe(element);
                    }}
                    class="h-[260px] overflow-hidden rounded-2xl border border-line"
                  >
                    <Show when={mapNear()}>
                      <Loading>
                        <PlaceMap
                          places={mapped().map((place) => ({
                            ...place,
                            picture: undefined,
                            recent: updatedLately(place.updatedAt),
                            small: !current().has(place.id),
                            accent: profile()?.accent ?? "green",
                            live: place.id === live()?.place,
                            owner: streamer()?.name,
                            avatar: streamer()?.avatar ?? undefined,
                          }))}
                          selected={null}
                          onSelect={(id) => {
                            openPlace(id);
                          }}
                          refit
                          embedded
                          visited={fogShown() ? visited() : []}
                          label={t("Map")}
                          class="size-full"
                        >
                          <MapToggles live={layer()} onPick={setLayer} />
                        </PlaceMap>
                      </Loading>
                    </Show>
                  </div>
                  <h3 class="text-[15px] font-semibold text-muted">{t("Visited places")}</h3>
                  <div class="-mx-1">
                    <Show
                      when={tagged().length > 0}
                      fallback={
                        <div class="flex flex-col items-start gap-3 px-1">
                          <p class="text-ink-2">{t("No places have all these tags.")}</p>
                          <button
                            type="button"
                            class={[ghostButtonClass, "h-10! px-4! text-[15px]!"]}
                            onClick={() => setPicked([])}
                          >
                            <Icon name="close" class="size-4 text-leaf" />
                            {t("Clear tags")}
                          </button>
                        </div>
                      }
                    >
                      <PlaceList
                        places={tagged()
                          .slice(0, 6)
                          .map((place) => listedPlace(place, language))}
                        onSelect={(place) => {
                          openPlace(place.id);
                        }}
                      />
                    </Show>
                  </div>
                </section>
              </Show>
            </div>
          </Show>
        </Show>
      </main>
      <PoweredBy />
    </div>
  );
}
