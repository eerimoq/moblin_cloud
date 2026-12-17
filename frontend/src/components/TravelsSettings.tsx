import { createSignal, createUniqueId, For, onSettled, Show } from "solid-js";
import { asset } from "../asset";
import { BackendError, isSignedOut } from "../data/backend";
import { kmlPlaces, kmlText, newPlaces, placesKml } from "../data/kml";
import {
  addPlace,
  cleanTags,
  dateText,
  importPlaces,
  isPublished,
  lastDay,
  ownPlaces,
  placeCountry,
  placesLimit,
  placeTagsLimit,
  publishPlaces,
  removePlace,
  removePlaces,
  setAutoClips,
  spotId,
  spotIndex,
  planned,
  tagsOf,
  today,
  updatePlace,
  type Found,
  type Place,
  type PlaceDetails,
  movedSpot,
  withoutSpot,
} from "../data/places";
import { pageEventsUrl } from "../data/remoteControl";
import { pages } from "../data/links";
import { language, t, tRich } from "../i18n";
import { download } from "../download";
import { sameData } from "../same";
import { subscribeChanges } from "../sse";
import { keepInWindow } from "../tooltip";
import Icon from "./Icon";
import { ask } from "./Modal";
import {
  buttonClass,
  cardClass,
  ghostButtonClass,
  inputClass,
  labelClass,
  Notice,
  Spinner,
} from "./PageParts";
import PlaceMap, { type MapControls } from "./PlaceMap";
import PlaceMediaFields from "./PlaceMediaFields";
import PlaceSearch from "./PlaceSearch";
import PlaceSpotPicker from "./PlaceSpotPicker";
import PlaceSpotsField, { spotName, type Locating } from "./PlaceSpotsField";
import PlaceTagsField from "./PlaceTagsField";

const newPlace = "new";

type Importing = {
  file: string;
  places: PlaceDetails[];
  duplicates: number;
  shapes: number;
  unnamed: number;
};

type Editing = {
  id: string | null;
  form: PlaceDetails;
  foundName: string;
  tag: string;
  country: string | null;
  saved: PlaceDetails | null;
  locating: Locating;
};

function inCountry(current: Editing, country: string | null): Editing {
  const kept = current.country === null || current.form.tags.includes(current.country);
  const tags = current.form.tags.filter((tag) => tag !== current.country);
  return {
    ...current,
    country,
    form: {
      ...current.form,
      tags: kept && country ? cleanTags([...tags, country]).slice(0, placeTagsLimit) : tags,
    },
  };
}

const editingOf = (id: string | null, form: PlaceDetails, country: string | null): Editing => ({
  id,
  form,
  foundName: form.name,
  tag: "",
  country,
  saved: id === null ? null : form,
  locating: null,
});

const cleaned = (form: PlaceDetails): PlaceDetails => ({
  latitude: form.latitude,
  longitude: form.longitude,
  name: form.name,
  date: form.date || undefined,
  endDate: lastDay(form.date, form.endDate),
  text: form.text?.trim() || undefined,
  picture: form.picture?.trim() || null,
  links: form.links
    .map((link) => ({
      url: link.url.trim(),
      description: link.description?.trim() || undefined,
      spot: form.spots[link.spot ?? -1] === undefined ? undefined : link.spot,
    }))
    .filter((link) => link.url !== ""),
  spots: form.spots.map((spot) => ({
    latitude: spot.latitude,
    longitude: spot.longitude,
    name: spot.name?.trim() || undefined,
    picture: spot.picture?.trim() || undefined,
  })),
  tags: cleanTags(form.tags).slice(0, placeTagsLimit),
});

const formOf = (current: Editing) =>
  cleaned({ ...current.form, tags: [...current.form.tags, current.tag] });

const changed = (current: Editing) =>
  current.saved === null || !sameData(formOf(current), cleaned(current.saved));

function PlaceLabel(props: { place: Place }) {
  const notes = () => {
    const place = props.place;
    return [
      place.date ? dateText(place.date, language, place.endDate) : null,
      place.date && planned(place, today()) ? t("Planned") : null,
    ].filter((note) => note !== null);
  };
  return (
    <span class="flex min-w-0 flex-col">
      <span class="truncate font-semibold">{props.place.name}</span>
      <Show when={notes().length > 0}>
        <span class="text-[15px] text-muted">{notes().join(" · ")}</span>
      </Show>
    </span>
  );
}

const publishedChipClass = (published: boolean) => [
  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-[15px] font-semibold whitespace-nowrap",
  published ? "border-line text-leaf" : "border-amber-line bg-amber-bg text-amber-ink",
];

function PublishedChip(props: { published: boolean }) {
  return (
    <>
      <Icon name={props.published ? "eye" : "eye-off"} class="size-4" />
      {props.published ? t("Published") : t("Not published")}
    </>
  );
}

export default function TravelsSettings(props: {
  session: string;
  page: string;
  readOnly: boolean;
  premium: boolean;
  autoClips: boolean;
  twitch: boolean;
  streamer: string | null;
  owner: { name: string; avatar: string | null; accent: string | null };
  address: string;
  onSignOut: () => void;
}) {
  const [places, setPlaces] = createSignal<Place[] | null>(null, { equals: sameData });
  const [editing, setEditing] = createSignal<Editing | null>(null);
  const [importing, setImporting] = createSignal<Importing | null>(null);
  const [working, setWorking] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [filter, setFilter] = createSignal("");
  const [picked, setPicked] = createSignal<Set<string> | null>(null);

  const listed = () => {
    const text = filter().trim().toLowerCase();
    return (places() ?? []).filter(
      (place) =>
        text === "" ||
        place.name.toLowerCase().includes(text) ||
        place.tags.some((tag) => tag.includes(text)),
    );
  };

  const pickedListed = () => {
    const set = picked();
    return set ? listed().filter((place) => set.has(place.id)) : [];
  };

  const allPicked = () => listed().length > 0 && pickedListed().length === listed().length;

  const togglePicked = (id: string) =>
    setPicked((current) => {
      const set = new Set(current);
      if (!set.delete(id)) {
        set.add(id);
      }
      return set;
    });

  const pickAll = () =>
    setPicked((current) => {
      const set = new Set(current);
      const all = allPicked();
      for (const place of listed()) {
        if (all) {
          set.delete(place.id);
        } else {
          set.add(place.id);
        }
      }
      return set;
    });

  const autoClipsHelp = createUniqueId();
  let autoClipsTooltip: HTMLSpanElement | undefined;
  const [autoClips, setAutoClipsShown] = createSignal<boolean | null>(null);
  const autoClipsOn = () => autoClips() ?? props.autoClips;

  const toggleAutoClips = async (enabled: boolean) => {
    setError(null);
    setAutoClipsShown(enabled);
    try {
      setAutoClipsShown((await setAutoClips(props.session, props.page, enabled)).autoClips);
    } catch (error) {
      setAutoClipsShown(null);
      if (isSignedOut(error)) {
        props.onSignOut();
      }
      setError(
        error instanceof BackendError && [403, 422, 503].includes(error.status)
          ? error.message
          : t("Something went wrong. Try again."),
      );
    }
  };

  const refresh = () =>
    ownPlaces(props.session, props.page)
      .then((found) => {
        setPlaces(found);
        return found;
      })
      .catch(() => null);

  onSettled(() => {
    void refresh();
    return subscribeChanges(pageEventsUrl(props.page), null, { page: () => void refresh() });
  });

  const change = (changes: Partial<PlaceDetails>) =>
    setEditing((current) => current && { ...current, form: { ...current.form, ...changes } });

  const suggested = () => {
    const taken = editing()?.form.tags ?? [];
    return tagsOf(places() ?? []).filter((tag) => !taken.includes(tag));
  };

  let countryTimer: ReturnType<typeof setTimeout> | undefined;
  let countryAsked = 0;
  let countryLookup = 0;

  const forgetCountry = () => {
    countryLookup++;
    clearTimeout(countryTimer);
  };

  const findCountry = (latitude: number, longitude: number) => {
    forgetCountry();
    const lookup = countryLookup;
    countryTimer = setTimeout(
      () => {
        countryAsked = Date.now();
        placeCountry(latitude, longitude)
          .then((country) => {
            if (lookup === countryLookup) {
              setEditing(
                (current) =>
                  current && (current.id === null ? inCountry(current, country) : current),
              );
            }
          })
          .catch(() => {});
      },
      Math.max(0, countryAsked + 1100 - Date.now()),
    );
  };

  const left = () => {
    const list = places();
    return list === null ? null : Math.max(0, placesLimit(props.premium) - list.length);
  };

  const full = () => left() === 0;

  const tight = () => (left() ?? Infinity) * 10 <= placesLimit(props.premium);

  const start = (latitude: number, longitude: number, name = "", country: string | null = null) => {
    if (full()) {
      return;
    }
    setError(null);
    setPicked(null);
    setEditing(
      editingOf(
        null,
        { latitude, longitude, name, links: [], spots: [], tags: country ? [country] : [] },
        country,
      ),
    );
  };

  let controls: MapControls | undefined;

  const edit = ({ id, ...form }: Place) => {
    forgetCountry();
    setPicked(null);
    setEditing(editingOf(id, form, null));
  };

  const close = (fitted: Place[]) => {
    forgetCountry();
    setEditing(null);
    controls?.show(fitted);
  };

  const open = (id: string) => {
    const place = places()?.find((place) => place.id === id);
    if (place && editing()?.id !== id && !importing()) {
      setError(null);
      edit(place);
      controls?.zoomInTo([place, ...place.spots]);
    }
  };

  const locate = (locating: Locating) =>
    setEditing((current) => current && { ...current, locating });

  const put = (index: number | "new", latitude: number, longitude: number) =>
    setEditing(
      (current) =>
        current && {
          ...current,
          locating: null,
          form: {
            ...current.form,
            spots:
              index === "new"
                ? [...current.form.spots, { latitude, longitude }]
                : current.form.spots.map((spot, at) =>
                    at === index ? { ...spot, latitude, longitude } : spot,
                  ),
          },
        },
    );

  const pick = (latitude: number, longitude: number) => {
    const current = editing();
    if (props.readOnly || working() || importing() || picked()) {
      return;
    }
    if (!current) {
      start(latitude, longitude);
      findCountry(latitude, longitude);
    } else if (current.id === null) {
      change({ latitude, longitude });
      findCountry(latitude, longitude);
    }
  };

  const pickFound = ({ name, latitude, longitude, country }: Found) => {
    if (importing()) {
      return;
    }
    forgetCountry();
    const current = editing();
    if (current && current.id === null) {
      const typed = current.form.name.trim();
      const replaced = typed === "" || typed === current.foundName.trim();
      setEditing(
        inCountry(
          {
            ...current,
            foundName: replaced ? name : current.foundName,
            form: {
              ...current.form,
              latitude,
              longitude,
              name: replaced ? name : current.form.name,
            },
          },
          country ?? null,
        ),
      );
    } else {
      start(latitude, longitude, name, country ?? null);
    }
  };

  const run = async (action: () => Promise<string | null>) => {
    setError(null);
    setWorking(true);
    try {
      const id = await action();
      const found = (await refresh()) ?? [];
      const place = found.find((place) => place.id === id);
      if (place) {
        edit(place);
      } else {
        close(found);
      }
    } catch (error) {
      if (isSignedOut(error)) {
        props.onSignOut();
      }
      setError(
        error instanceof BackendError && [403, 404, 409, 422, 503].includes(error.status)
          ? error.message
          : t("Something went wrong. Try again."),
      );
    } finally {
      setWorking(false);
    }
  };

  const save = (current: Editing) => {
    const form = formOf(current);
    return run(async () => {
      const place = await (current.id === null
        ? addPlace(props.session, props.page, form)
        : updatePlace(props.session, props.page, current.id, form));
      return place.id;
    });
  };

  const remove = async (id: string, name: string) => {
    if (!working() && (await ask(t("Remove {name} from the map?", { name }), t("Remove")))) {
      await run(async () => {
        await removePlace(props.session, props.page, id);
        return null;
      });
    }
  };

  const publish = (ids: string[], published: boolean, opened: string | null) =>
    run(async () => {
      await publishPlaces(props.session, props.page, ids, published);
      return opened;
    });

  const pickedToPublish = (published: boolean) =>
    pickedListed()
      .filter((place) => isPublished(place) !== published)
      .map((place) => place.id);

  const unpublished = () => (places() ?? []).filter((place) => !isPublished(place)).length;

  const editedPlace = () => {
    const id = editing()?.id;
    return places()?.find((place) => place.id === id);
  };

  const removePicked = async () => {
    const ids = pickedListed().map((place) => place.id);
    const text =
      ids.length === 1
        ? t("Remove 1 place from the map?")
        : t("Remove {count} places from the map?", { count: ids.length });
    if (!working() && ids.length > 0 && (await ask(text, t("Remove")))) {
      await run(async () => {
        await removePlaces(props.session, props.page, ids);
        setPicked(null);
        return null;
      });
    }
  };

  const read = async (file: File) => {
    setError(null);
    try {
      const found = kmlPlaces(await kmlText(new Uint8Array(await file.arrayBuffer())));
      const fresh = newPlaces(found.places, places() ?? []);
      setImporting({
        file: file.name,
        places: fresh.places,
        duplicates: fresh.duplicates,
        shapes: found.shapes,
        unnamed: found.unnamed,
      });
      if (fresh.places.length > 0) {
        controls?.show(fresh.places);
      }
    } catch {
      setError(t("This file is not a KML or KMZ file."));
    }
  };

  const exported = (list: Place[]) =>
    download(
      `${props.owner.name.replace(/[\\/:*?"<>|]/g, "").trim() || "travels"}.kml`,
      "application/vnd.google-earth.kml+xml",
      placesKml(t("Travels of {name}", { name: props.owner.name }), list),
    );

  const fits = (current: Importing) =>
    (places()?.length ?? 0) + current.places.length <= placesLimit(props.premium);

  const add = (current: Importing) =>
    run(async () => {
      await importPlaces(props.session, props.page, current.places);
      setImporting(null);
      return null;
    });

  const shown = () => {
    const form = editing()?.form;
    const imported = importing()?.places;
    if (form) {
      return { places: [form, ...form.spots], title: t("Show the place"), close: true };
    }
    return imported?.length
      ? { places: imported, title: t("Show the places to import") }
      : { places: places() ?? [], title: t("Show all places") };
  };

  const selected = () => {
    const current = editing();
    return current && (current.id ?? newPlace);
  };

  const pins = () => {
    const current = editing();
    const saved = (places() ?? []).map((place) =>
      current?.id === place.id ? { ...place, ...current.form } : place,
    );
    const pinned = (
      current && current.id === null
        ? [...saved, { id: newPlace, ...current.form, name: current.form.name || t("New place") }]
        : saved
    ).map((place) => ({
      id: place.id,
      latitude: place.latitude,
      longitude: place.longitude,
      name: place.name,
      spot: false,
      owner: props.owner.name,
      avatar: props.owner.avatar ?? undefined,
      accent: props.owner.accent ?? undefined,
    }));
    const imported = (importing()?.places ?? []).map((place, index) => ({
      id: `import:${index}`,
      latitude: place.latitude,
      longitude: place.longitude,
      name: place.name,
      spot: true,
      fixed: true,
    }));
    return [
      ...pinned,
      ...imported,
      ...(current?.form.spots ?? []).map((spot, index) => ({
        id: spotId(index),
        latitude: spot.latitude,
        longitude: spot.longitude,
        name: spotName(spot, index),
        spot: true,
      })),
    ];
  };

  return (
    <div class={cardClass}>
      <div class="flex flex-col gap-2">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 class="text-xl font-bold">
            {props.streamer
              ? t("The travel page of {name}", { name: props.streamer })
              : t("Your travel page")}
          </h2>
          <a
            href={props.address}
            target="_blank"
            rel="noopener"
            class={[ghostButtonClass, "h-10! shrink-0 px-4! text-[15px]!"]}
          >
            {t("Open travels")}
          </a>
        </div>
        <Show
          when={full()}
          fallback={<p class="text-ink-2">{t("Click the map or search to add a place.")}</p>}
        >
          <Notice status>
            {t("This map is full, since it holds at most {count} places.", {
              count: placesLimit(props.premium),
            })}{" "}
            {props.premium
              ? t("Remove a place to add another.")
              : t("Remove a place to add another, or go premium to add up to {count}.", {
                  count: placesLimit(true),
                })}
          </Notice>
        </Show>
        <p class="text-sm text-muted">
          {tRich(
            "A new place is not on any map until you publish it. Your published places are also part of {link}.",
            {
              link: (
                <a
                  href={asset(pages.travels)}
                  target="_blank"
                  rel="noopener"
                  class="underline hover:text-ink"
                >
                  {t("all streamers' travels")}
                </a>
              ),
            },
          )}
        </p>
      </div>
      <fieldset disabled={props.readOnly} class="contents">
        <div class="flex flex-col gap-1">
          <div class="flex items-center gap-1">
            <label class="flex items-center gap-3 text-ink-2 has-[:disabled]:opacity-60">
              <input
                type="checkbox"
                checked={autoClipsOn()}
                disabled={!autoClipsOn() && !(props.premium && props.twitch)}
                aria-describedby={autoClipsHelp}
                onChange={(event) => void toggleAutoClips(event.currentTarget.checked)}
                class="size-5 accent-moss"
              />
              {t("Add Twitch clips to places automatically")}
            </label>
            <span
              class="group relative flex"
              onPointerEnter={() => keepInWindow(autoClipsTooltip)}
              onFocusIn={() => keepInWindow(autoClipsTooltip)}
            >
              <button
                type="button"
                aria-label={t("How clips are added")}
                aria-describedby={autoClipsHelp}
                class="flex size-8 items-center justify-center rounded-full text-muted hover:text-ink focus-visible:text-ink"
              >
                <Icon name="info" class="size-5" />
              </button>
              <span
                ref={(element) => (autoClipsTooltip = element)}
                id={autoClipsHelp}
                role="tooltip"
                class="pointer-events-none invisible absolute bottom-full left-0 z-10 mb-1 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-band px-3 py-2 text-[14px] text-ink-2 opacity-0 shadow-lg transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100"
              >
                {t(
                  "Featured clips come first, then the most viewed, as long as a place has free links. A place gets clips from the day before it starts until a week after it ends, so older places are left as they are. A clip removed from a place is not added again.",
                )}
              </span>
            </span>
          </div>
          <Show when={!props.premium || !props.twitch}>
            <p class="pl-8 text-sm text-muted">
              {!props.premium ? t("Only for premium accounts.") : t("Only for a Twitch channel.")}
            </p>
          </Show>
        </div>
        <fieldset disabled={full()} class="contents">
          <PlaceSearch onPick={pickFound} />
        </fieldset>
        <PlaceMap
          places={pins()}
          selected={selected()}
          onSelect={(id) => {
            if (spotIndex(id) !== null) {
              return;
            } else if (picked() && id !== newPlace) {
              togglePicked(id);
            } else if (id !== newPlace && !working()) {
              open(id);
            }
          }}
          onPick={pick}
          onMove={(id, latitude, longitude) => {
            const spot = spotIndex(id);
            if (spot !== null) {
              put(spot, latitude, longitude);
              return;
            }
            change({ latitude, longitude });
            if (editing()?.id === null) {
              findCountry(latitude, longitude);
            }
          }}
          onControls={(given) => (controls = given)}
          showable={shown()}
          movable={!props.readOnly}
          label={t("Map")}
          class="h-[420px] overflow-hidden rounded-2xl border border-line"
        />
        <Show when={error()}>
          {(text) => (
            <Notice status onClose={() => setError(null)}>
              {text()}
            </Notice>
          )}
        </Show>
        <Show
          when={editing()}
          fallback={
            <Show
              when={importing()}
              fallback={
                <>
                  <div class="flex flex-wrap items-center gap-3">
                    <label
                      title={t(
                        "Export a map from Google My Maps or Google Earth as KML or KMZ to add its places here. Its folders become tags.",
                      )}
                      class={[
                        ghostButtonClass,
                        "cursor-pointer has-[:disabled]:cursor-default has-[:disabled]:opacity-60 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink",
                      ]}
                    >
                      <input
                        type="file"
                        accept=".kml,.kmz,application/vnd.google-earth.kml+xml,application/vnd.google-earth.kmz"
                        disabled={working() || places() === null}
                        class="sr-only"
                        onChange={(event) => {
                          const file = event.currentTarget.files?.[0] ?? null;
                          event.currentTarget.value = "";
                          if (file) {
                            void read(file);
                          }
                        }}
                      />
                      {t("Import KML or KMZ")}
                    </label>
                    <button
                      type="button"
                      title={t(
                        "Export KML saves your places with everything they have, for Google Earth, Google My Maps or importing here again.",
                      )}
                      class={ghostButtonClass}
                      disabled={!places()?.length}
                      onClick={() => exported(places() ?? [])}
                    >
                      {t("Export KML")}
                    </button>
                    <Show when={places()}>
                      {(list) => (
                        <p class="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
                          <Show when={!full() && tight()}>
                            <span class="rounded-full border border-amber-line bg-amber-bg px-3 py-0.5 text-[15px] text-amber-ink">
                              {left() === 1
                                ? t("1 more fits.")
                                : t("{count} more fit.", { count: left() ?? 0 })}
                            </span>
                          </Show>
                          {t("{count} of {limit} places.", {
                            count: list().length,
                            limit: placesLimit(props.premium),
                          })}
                          <Show when={unpublished() > 0}>
                            <span class="text-muted">
                              {t("{count} not published.", { count: unpublished() })}
                            </span>
                          </Show>
                        </p>
                      )}
                    </Show>
                  </div>
                  <Show when={places()} fallback={<Spinner />}>
                    {(list) => (
                      <Show
                        when={list().length > 0}
                        fallback={<p class="text-muted">{t("No places yet.")}</p>}
                      >
                        <div class="flex flex-wrap items-center gap-3">
                          <input
                            type="search"
                            value={filter()}
                            onInput={(event) => setFilter(event.currentTarget.value)}
                            placeholder={t("Filter by name or tag")}
                            aria-label={t("Filter places")}
                            autocomplete="off"
                            class={[inputClass, "w-auto! min-w-0 flex-1"]}
                          />
                          <button
                            type="button"
                            class={ghostButtonClass}
                            onClick={() => setPicked((current) => (current ? null : new Set()))}
                          >
                            {picked() ? t("Done") : t("Select")}
                          </button>
                        </div>
                        <Show when={picked()}>
                          <div class="flex flex-wrap items-center justify-between gap-3">
                            <label class="flex items-center gap-3 px-2 text-ink-2">
                              <input
                                type="checkbox"
                                checked={allPicked()}
                                disabled={listed().length === 0}
                                onChange={pickAll}
                                class="size-5 accent-moss"
                              />
                              {t("Select all")}
                            </label>
                            <div class="flex flex-wrap items-center gap-3">
                              <button
                                type="button"
                                class={ghostButtonClass}
                                disabled={working() || pickedToPublish(true).length === 0}
                                onClick={() => void publish(pickedToPublish(true), true, null)}
                              >
                                <Icon name="eye" class="size-5" />
                                {t("Publish")}
                              </button>
                              <button
                                type="button"
                                class={ghostButtonClass}
                                disabled={working() || pickedToPublish(false).length === 0}
                                onClick={() => void publish(pickedToPublish(false), false, null)}
                              >
                                <Icon name="eye-off" class="size-5" />
                                {t("Unpublish")}
                              </button>
                              <button
                                type="button"
                                class={ghostButtonClass}
                                disabled={working() || pickedListed().length === 0}
                                onClick={() => void removePicked()}
                              >
                                <Icon name="trash" class="size-5" />
                                {pickedListed().length === 0
                                  ? t("Remove")
                                  : pickedListed().length === 1
                                    ? t("Remove 1 place")
                                    : t("Remove {count} places", { count: pickedListed().length })}
                              </button>
                            </div>
                          </div>
                        </Show>
                        <Show
                          when={listed().length > 0}
                          fallback={<p class="text-muted">{t("No places match.")}</p>}
                        >
                          <ul class="flex flex-col divide-y divide-line">
                            <For each={listed()} keyed={(place) => place.id}>
                              {(place) => (
                                <li class="flex items-center gap-2 py-2">
                                  <Show
                                    when={picked()}
                                    fallback={
                                      <>
                                        <button
                                          type="button"
                                          class="flex min-w-0 flex-1 items-start gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-ghost"
                                          onClick={() => open(place().id)}
                                        >
                                          <Icon
                                            name="location"
                                            class={`mt-0.5 size-5 shrink-0 ${isPublished(place()) ? "text-leaf" : "text-muted"}`}
                                          />
                                          <PlaceLabel place={place()} />
                                        </button>
                                        <Show when={!isPublished(place())}>
                                          <button
                                            type="button"
                                            class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-ghost-line bg-ghost px-3 text-[15px] font-semibold whitespace-nowrap text-ink transition-colors hover:bg-ghost-hover disabled:opacity-60"
                                            title={t("Publish {name}", { name: place().name })}
                                            disabled={working()}
                                            onClick={() => void publish([place().id], true, null)}
                                          >
                                            <Icon name="eye" class="size-4" />
                                            {t("Publish")}
                                          </button>
                                        </Show>
                                        <button
                                          type="button"
                                          class="flex size-10 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-ghost hover:text-ink disabled:opacity-60"
                                          aria-label={t("Remove {name}", { name: place().name })}
                                          disabled={working()}
                                          onClick={() => void remove(place().id, place().name)}
                                        >
                                          <Icon name="trash" class="size-5" />
                                        </button>
                                      </>
                                    }
                                  >
                                    {(set) => (
                                      <label class="flex min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-xl px-2 py-1.5 hover:bg-ghost">
                                        <input
                                          type="checkbox"
                                          checked={set().has(place().id)}
                                          onChange={() => togglePicked(place().id)}
                                          class="mt-0.5 size-5 shrink-0 accent-moss"
                                        />
                                        <PlaceLabel place={place()} />
                                        <span
                                          class={[
                                            publishedChipClass(isPublished(place())),
                                            "ml-auto",
                                          ]}
                                        >
                                          <PublishedChip published={isPublished(place())} />
                                        </span>
                                      </label>
                                    )}
                                  </Show>
                                </li>
                              )}
                            </For>
                          </ul>
                        </Show>
                      </Show>
                    )}
                  </Show>
                </>
              }
            >
              {(current) => (
                <div class="flex flex-col gap-4">
                  <p class="font-semibold">
                    {current().places.length === 0
                      ? t("There are no new places in {file}.", { file: current().file })
                      : current().places.length === 1
                        ? t("1 place will be added from {file}.", { file: current().file })
                        : t("{count} places will be added from {file}.", {
                            count: current().places.length,
                            file: current().file,
                          })}
                  </p>
                  <Show when={current().duplicates > 0}>
                    <p class="text-[15px] text-muted">
                      {current().duplicates === 1
                        ? t("1 place already on the map is left out.")
                        : t("{count} places already on the map are left out.", {
                            count: current().duplicates,
                          })}
                    </p>
                  </Show>
                  <Show when={current().shapes > 0}>
                    <p class="text-[15px] text-muted">
                      {current().shapes === 1
                        ? t("1 line or shape is left out, since the map only has places.")
                        : t(
                            "{count} lines and shapes are left out, since the map only has places.",
                            {
                              count: current().shapes,
                            },
                          )}
                    </p>
                  </Show>
                  <Show when={current().unnamed > 0}>
                    <p class="text-[15px] text-muted">
                      {current().unnamed === 1
                        ? t("1 place without a name is left out.")
                        : t("{count} places without a name are left out.", {
                            count: current().unnamed,
                          })}
                    </p>
                  </Show>
                  <Show when={!fits(current())}>
                    <Notice status>
                      {t("A map holds at most {count} places, so these don't fit.", {
                        count: placesLimit(props.premium),
                      })}
                    </Notice>
                  </Show>
                  <Show when={current().places.length > 0}>
                    <ul class="flex max-h-80 flex-col divide-y divide-line overflow-y-auto">
                      <For each={current().places}>
                        {(place) => (
                          <li class="flex min-w-0 items-start gap-3 px-2 py-2">
                            <Icon name="location" class="mt-0.5 size-5 shrink-0 text-muted" />
                            <span class="flex min-w-0 flex-col">
                              <span class="truncate font-semibold">{place.name}</span>
                              <Show when={place.date || place.tags.length > 0}>
                                <span class="truncate text-[15px] text-muted">
                                  {[
                                    place.date && dateText(place.date, language, place.endDate),
                                    ...place.tags,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </span>
                              </Show>
                            </span>
                          </li>
                        )}
                      </For>
                    </ul>
                  </Show>
                  <div class="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      class={buttonClass}
                      disabled={working() || current().places.length === 0 || !fits(current())}
                      onClick={() => void add(current())}
                    >
                      {t("Import")}
                    </button>
                    <button
                      type="button"
                      class={ghostButtonClass}
                      onClick={() => {
                        if (!working()) {
                          setImporting(null);
                          controls?.show(places() ?? []);
                        }
                      }}
                    >
                      {t("Cancel")}
                    </button>
                  </div>
                </div>
              )}
            </Show>
          }
        >
          {(current) => (
            <form
              class="flex flex-col gap-5"
              onSubmit={(event) => {
                event.preventDefault();
                void save(current());
              }}
            >
              <p class="text-[15px] text-muted">
                {current().id === null
                  ? t("Click the map or drag the pin to move the place.")
                  : t("Drag the pin to move the place.")}
              </p>
              <label class="flex flex-col gap-2">
                <span class={labelClass}>{t("Name (required)")}</span>
                <input
                  type="text"
                  required
                  maxlength={100}
                  value={current().form.name}
                  onInput={(event) => change({ name: event.currentTarget.value })}
                  class={inputClass}
                />
              </label>
              <div class="flex flex-col gap-5 sm:flex-row">
                <label class="flex flex-col gap-2">
                  <span class={labelClass}>{t("Date")}</span>
                  <input
                    type="date"
                    min="1900-01-01"
                    max="9999-12-31"
                    value={current().form.date ?? ""}
                    onInput={(event) => change({ date: event.currentTarget.value })}
                    class={[inputClass, "sm:w-60"]}
                  />
                </label>
                <label class="flex flex-col gap-2">
                  <span class={labelClass}>{t("End date")}</span>
                  <input
                    type="date"
                    min={current().form.date || "1900-01-01"}
                    max="9999-12-31"
                    disabled={!current().form.date}
                    value={current().form.endDate ?? ""}
                    onInput={(event) => change({ endDate: event.currentTarget.value })}
                    class={[inputClass, "sm:w-60"]}
                  />
                </label>
              </div>
              <label class="flex flex-col gap-2">
                <span class={labelClass}>{t("Description")}</span>
                <textarea
                  maxlength={1000}
                  rows={4}
                  value={current().form.text ?? ""}
                  onInput={(event) => change({ text: event.currentTarget.value })}
                  class={[inputClass, "h-auto resize-y py-3"]}
                />
                <span class="text-sm text-muted">
                  {t(
                    "Markdown works: **bold**, *italic*, # headings, - lists and [named](links). Web addresses become links.",
                  )}
                </span>
              </label>
              <PlaceMediaFields
                suggest={!props.readOnly}
                session={props.session}
                page={props.page}
                date={current().form.date}
                endDate={current().form.endDate}
                links={current().form.links}
                picture={current().form.picture ?? ""}
                spots={current().form.spots}
                onLinks={(links) => change({ links })}
                onPicture={(picture) => change({ picture })}
              >
                {(clips, picture) => (
                  <>
                    <PlaceSpotsField
                      spots={current().form.spots}
                      links={current().form.links}
                      onLinks={(links) => change({ links })}
                      clips={clips}
                      picture={picture}
                      onChange={(spots) => change({ spots })}
                      onRemove={(index) => {
                        locate(null);
                        change(withoutSpot(current().form, index));
                      }}
                      onMove={(from, to) => change(movedSpot(current().form, from, to))}
                      onLocate={locate}
                    />
                    <PlaceSpotPicker
                      place={{
                        latitude: current().form.latitude,
                        longitude: current().form.longitude,
                        name: current().form.name || t("New place"),
                      }}
                      spots={current().form.spots}
                      locating={current().locating}
                      onPut={put}
                      onClose={() => locate(null)}
                    />
                  </>
                )}
              </PlaceMediaFields>
              <PlaceTagsField
                tags={current().form.tags}
                typed={current().tag}
                suggested={suggested()}
                onChange={(tags, tag) =>
                  setEditing((now) => now && { ...now, tag, form: { ...now.form, tags } })
                }
              />
              <div class="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 border-t border-line bg-card py-4">
                <button
                  type="submit"
                  class={buttonClass}
                  disabled={working() || !changed(current())}
                >
                  {t("Save")}
                </button>
                <button
                  type="button"
                  class={ghostButtonClass}
                  onClick={() => {
                    if (working()) {
                      return;
                    }
                    setError(null);
                    close(places() ?? []);
                  }}
                >
                  {t("Cancel")}
                </button>
                <Show when={editedPlace()}>
                  {(place) => (
                    <button
                      type="button"
                      class={ghostButtonClass}
                      title={
                        isPublished(place())
                          ? t("Unpublish takes the place off your map and the shared map.")
                          : t("Publish puts the place on your map and the shared map.")
                      }
                      disabled={working() || changed(current())}
                      onClick={() => void publish([place().id], !isPublished(place()), place().id)}
                    >
                      <Icon name={isPublished(place()) ? "eye-off" : "eye"} class="size-5" />
                      {isPublished(place()) ? t("Unpublish") : t("Publish")}
                    </button>
                  )}
                </Show>
                <Show when={current().id}>
                  {(id) => (
                    <button
                      type="button"
                      class={ghostButtonClass}
                      onClick={() => void remove(id(), current().form.name)}
                    >
                      {t("Remove")}
                    </button>
                  )}
                </Show>
              </div>
            </form>
          )}
        </Show>
      </fieldset>
    </div>
  );
}
