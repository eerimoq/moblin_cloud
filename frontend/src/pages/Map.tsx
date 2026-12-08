import { createMemo, createSignal, For, onSettled, Show } from "solid-js";
import { asset } from "../asset";
import Icon from "../components/Icon";
import { Spinner } from "../components/PageParts";
import MapSplit from "../components/MapSplit";
import { Avatar, ChannelLink } from "../components/StreamerParts";
import PlaceCard from "../components/PlaceCard";
import PlaceMap from "../components/PlaceMap";
import { LayoutSwitch, PlaceTile, placesLayout, tilesClass } from "../components/PlaceTiles";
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
  streamerProfile,
  type Platform,
  type Profile,
} from "../data/remoteControl";
import { language, t } from "../i18n";

export default function MapPage(props: { platform: Platform; login: string }) {
  const [unknown, setUnknown] = createSignal(false);
  const [profile, setProfile] = createSignal<Profile | null>(null);
  const [places, setPlaces] = createSignal<Place[] | null>(null);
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

  return (
    <MapSplit
      accent={profile()?.accent}
      font={profile()?.font}
      map={
        <PlaceMap
          places={pins()}
          selected={current()?.id ?? null}
          onSelect={select}
          onPick={() => select(null)}
          onView={setView}
          label={t("Map")}
          class="size-full"
        />
      }
    >
      <header class="flex flex-col gap-4 px-5 pt-5 sm:px-6">
        <div class="flex items-center gap-4">
          <Show when={streamer()}>
            {(found) => <Avatar streamer={found()} class="m-1.5 size-14 text-2xl" />}
          </Show>
          <div class="flex min-w-0 flex-col gap-1">
            <Show when={streamer()}>{(found) => <ChannelLink streamer={found()} />}</Show>
            <a
              href={asset(`/${props.platform}/${encodeURIComponent(props.login)}`)}
              class="inline-flex max-w-full min-w-0 items-center gap-1.5 text-[17px] font-semibold text-ink-2 transition-colors hover:text-ink"
            >
              <Icon name="tip-jar" class="size-5 shrink-0 text-leaf" />
              <span class="truncate">{t("Tip page")}</span>
            </a>
            <a
              href={asset(pages.map)}
              class="inline-flex max-w-full min-w-0 items-center gap-1.5 text-[17px] font-semibold text-ink-2 transition-colors hover:text-ink"
            >
              <Icon name="globe" class="size-5 shrink-0 text-leaf" />
              <span class="truncate">{t("All streamers")}</span>
            </a>
          </div>
        </div>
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
                  <Show
                    when={layout() === "list"}
                    fallback={
                      <ul class={tilesClass}>
                        <For each={seen()}>
                          {(place) => (
                            <PlaceTile
                              name={place.name}
                              detail={place.date && dateText(place.date, language)}
                              picture={placePicture(place)}
                              onSelect={() => select(place.id)}
                            />
                          )}
                        </For>
                      </ul>
                    }
                  >
                    <ul class="flex flex-col px-2 pb-8 sm:px-3">
                      <For each={seen()}>
                        {(place) => (
                          <li>
                            <button
                              type="button"
                              class="flex w-full items-start gap-3 rounded-2xl px-3 py-3 text-left transition-colors hover:bg-ghost"
                              onClick={() => select(place.id)}
                            >
                              <Icon name="location" class="mt-0.5 size-5 shrink-0 text-leaf" />
                              <span class="flex min-w-0 flex-col">
                                <span class="truncate text-[17px] font-semibold">{place.name}</span>
                                <Show when={place.date}>
                                  {(date) => (
                                    <span class="text-[15px] text-muted">
                                      {dateText(date(), language)}
                                    </span>
                                  )}
                                </Show>
                              </span>
                            </button>
                          </li>
                        )}
                      </For>
                    </ul>
                  </Show>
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
