import { createMemo, createSignal, onSettled, Show } from "solid-js";
import { asset } from "../asset";
import Icon from "../components/Icon";
import { Spinner } from "../components/PageParts";
import MapSplit from "../components/MapSplit";
import { Avatar, ChannelLink } from "../components/StreamerParts";
import PlaceCard from "../components/PlaceCard";
import PlaceMap from "../components/PlaceMap";
import { LayoutSwitch, PlaceList, placesLayout } from "../components/PlaceTiles";
import { pages } from "../data/links";
import {
  dateText,
  placePicture,
  placesIn,
  streamerPlaces,
  type Place,
  type View,
} from "../data/places";
import {
  identityOf,
  idOfLogin,
  loadFonts,
  pageImageUrl,
  streamerProfile,
  type Platform,
  type Profile,
} from "../data/remoteControl";
import { language, t } from "../i18n";

export default function MapPage(props: { platform: Platform; login: string }) {
  const [unknown, setUnknown] = createSignal(false);
  const [profile, setProfile] = createSignal<Profile | null>(null);
  const [places, setPlaces] = createSignal<Place[] | null>(null);
  const [banner, setBanner] = createSignal<string | null>(null);
  const [selected, setSelected] = createSignal<string | null>(location.hash.slice(1) || null);
  const current = createMemo(() => places()?.find((place) => place.id === selected()) ?? null);
  const pictured = createMemo(
    () => places()?.some((place) => placePicture(place) !== null) ?? false,
  );
  const pins = createMemo(() =>
    (places() ?? []).map((place) => ({ ...place, picture: placePicture(place) ?? undefined })),
  );
  const [view, setView] = createSignal<View | null>(null);
  const seen = createMemo(() => {
    const bounds = view();
    return bounds ? placesIn(bounds, places() ?? []) : (places() ?? []);
  });
  const listed = createMemo(() =>
    seen().map((place) => ({
      id: place.id,
      name: place.name,
      detail: place.date && dateText(place.date, language),
      picture: placePicture(place),
    })),
  );
  const layout = () => placesLayout(pictured());
  const streamer = () => {
    const found = profile();
    return found && identityOf(found, props.platform);
  };
  const name = () => streamer()?.name ?? props.login;

  const select = (id: string | null) => {
    setSelected(id);
    history.replaceState(null, "", id ? `#${id}` : location.pathname + location.search);
  };

  onSettled(() => {
    let left = false;
    document.documentElement.style.scrollbarGutter = "auto";
    const followHash = () => setSelected(location.hash.slice(1) || null);
    addEventListener("hashchange", followHash);
    void (async () => {
      let id: string;
      try {
        id = await idOfLogin(props.platform, props.login);
      } catch {
        setUnknown(true);
        return;
      }
      if (left) {
        return;
      }
      streamerPlaces(id)
        .then(setPlaces)
        .catch(() => {});
      streamerProfile(id)
        .then((found) => {
          setProfile(found);
          setBanner(found.image ? pageImageUrl(id, found.image) : null);
          loadFonts(found.font ? [found.font] : []);
          document.title = `${t("Where {name} has been", { name: name() })} – Moblin`;
        })
        .catch(() => {});
    })();
    return () => {
      left = true;
      document.documentElement.style.scrollbarGutter = "";
      removeEventListener("hashchange", followHash);
    };
  });

  const links = () => (
    <Show when={streamer()}>{(found) => <ChannelLink streamer={found()} />}</Show>
  );

  return (
    <MapSplit
      accent={profile()?.accent}
      font={profile()?.font}
      map={
        <div class="relative size-full">
          <PlaceMap
            places={pins()}
            selected={current()?.id ?? null}
            onSelect={select}
            onPick={() => select(null)}
            onView={setView}
            label={t("Map")}
            class="size-full"
          />
          <a
            href={asset(pages.map)}
            class="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-line bg-card px-3 py-1.5 text-[15px] font-semibold text-ink shadow-md transition-colors hover:bg-ghost-hover"
          >
            <Icon name="globe" class="size-4 shrink-0 text-leaf" />
            {t("Show all streamers")}
          </a>
        </div>
      }
    >
      <header class="flex flex-col gap-4 px-5 pt-5 sm:px-6">
        <Show
          when={banner()}
          fallback={
            <div class="flex items-center gap-4">
              <Show when={streamer()}>
                {(found) => <Avatar streamer={found()} class="m-1.5 size-14 text-2xl" />}
              </Show>
              <div class="flex min-w-0">{links()}</div>
            </div>
          }
        >
          {(src) => (
            <div class="flex flex-col">
              <img
                src={src()}
                alt=""
                class="aspect-[3/1] w-full rounded-xl bg-ghost object-cover"
              />
              <div class="flex items-start justify-between gap-4 px-4 sm:px-6">
                <Show when={streamer()}>
                  {(found) => (
                    <Avatar
                      streamer={found()}
                      cutout
                      class="relative -mt-10 size-20 shrink-0 text-3xl sm:-mt-12 sm:size-24 sm:text-4xl"
                    />
                  )}
                </Show>
                <div class="mt-3 flex min-w-0 justify-end">{links()}</div>
              </div>
            </div>
          )}
        </Show>
        <Show when={!current()}>
          <div class="flex items-start justify-between gap-3">
            <h1 class="font-title text-[28px] leading-tight font-bold text-balance">
              {unknown() ? t("Page not found.") : t("Where {name} has been", { name: name() })}
            </h1>
            <Show when={pictured()}>
              <LayoutSwitch layout={layout()} />
            </Show>
          </div>
        </Show>
      </header>
      <Show
        when={!unknown()}
        fallback={<p class="px-5 text-ink-2 sm:px-6">{t("There is no page with this name.")}</p>}
      >
        <Show when={places()} fallback={<Spinner />}>
          {(list) => (
            <Show
              when={current()}
              fallback={
                <Show
                  when={seen().length > 0}
                  fallback={
                    <p class="px-5 text-ink-2 sm:px-6">
                      {list().length > 0 ? t("No places here.") : t("No places yet.")}
                    </p>
                  }
                >
                  <PlaceList
                    places={listed()}
                    layout={layout()}
                    onSelect={(place) => select(place.id)}
                  />
                </Show>
              }
            >
              {(place) => <PlaceCard place={place()} onBack={() => select(null)} />}
            </Show>
          )}
        </Show>
      </Show>
    </MapSplit>
  );
}
