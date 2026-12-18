import {
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  For,
  onSettled,
  Show,
} from "solid-js";
import { asset } from "../asset";
import { BackendError, isSignedOut } from "../data/backend";
import { kmlPlaces, kmlText, newPlaces, placesKml } from "../data/kml";
import {
  addPlace,
  cleanTags,
  countryCode,
  countryFlag,
  countryNamed,
  dateText,
  importPlaces,
  isPublished,
  lastDay,
  namedCountries,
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
  type MapView,
  type Place,
  type PlaceDetails,
  type Spot,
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
import Modal, { ask } from "./Modal";
import {
  buttonClass,
  cardClass,
  ghostButtonClass,
  inputClass,
  labelClass,
  Notice,
  Spinner,
  leaveOnEnter,
} from "./PageParts";
import PlaceMap, { type MapControls } from "./PlaceMap";
import PlaceMediaFields from "./PlaceMediaFields";
import PlaceSearch from "./PlaceSearch";
import PlaceSpotPicker from "./PlaceSpotPicker";
import PlaceSpotsField, { spotName, type Locating } from "./PlaceSpotsField";
import PlaceTagsField from "./PlaceTagsField";
import type { Pin } from "../data/places";

const editedPin = "place";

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
  typedCountry: string;
  country: string | null;
  saved: PlaceDetails | null;
  locating: Locating;
  located: boolean;
  view: MapView | null;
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
  typedCountry: "",
  country,
  saved: id === null ? null : form,
  locating: null,
  located: true,
  view: null,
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

const isCountry = (tag: string) => countryCode(tag) !== null;

const asCountry = (text: string) => countryNamed(text, language);

const asTag = (text: string) => (asCountry(text) === null ? text : null);

const withPart = (tags: string[], inPart: (tag: string) => boolean, part: string[]) => {
  const kept = tags.filter((tag) => !inPart(tag) || part.includes(tag));
  return cleanTags([...kept, ...part]).slice(0, placeTagsLimit);
};

const formOf = (current: Editing) =>
  cleaned({
    ...current.form,
    tags: [
      ...current.form.tags,
      ...[asCountry(current.typedCountry), asTag(current.tag)].filter((tag) => tag !== null),
    ],
  });

const changed = (current: Editing) =>
  current.saved === null || !sameData(formOf(current), cleaned(current.saved));

const unnamed = (current: Editing) => current.form.name.trim() === "";

const entered = (current: Editing) => {
  if (current.saved !== null) {
    return changed(current);
  }
  const form = formOf(current);
  return (
    form.name !== "" ||
    form.date !== undefined ||
    form.text !== undefined ||
    form.picture !== null ||
    form.links.length > 0 ||
    form.spots.length > 0
  );
};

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

function PublishedChip(props: { published: boolean; compact?: boolean }) {
  return (
    <>
      <Icon name={props.published ? "eye" : "eye-off"} class="size-4" />
      <span class={props.compact ? "max-sm:sr-only" : undefined}>
        {props.published ? t("Published") : t("Not published")}
      </span>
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
  const autoClipsLabel = createUniqueId();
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

  const confirmAutoClips = async (enabled: boolean) => {
    if (
      await ask(
        enabled
          ? t("Add Twitch clips to places automatically?")
          : t("Stop adding Twitch clips to places automatically?"),
        enabled ? t("Turn on") : t("Turn off"),
      )
    ) {
      await toggleAutoClips(enabled);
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

  const taken = () => editing()?.form.tags ?? [];

  const suggested = () =>
    tagsOf(places() ?? []).filter((tag) => !isCountry(tag) && !taken().includes(tag));

  const countries = createMemo(() => namedCountries(language));

  const countryNames = createMemo(
    () => new Map(countries().map((country) => [country.tag, country])),
  );

  const shownCountry = (tag: string) => {
    const country = countryNames().get(tag);
    return country ? `${countryFlag(country.code)} ${country.name}` : tag;
  };

  const suggestedCountries = () => {
    const used = tagsOf(places() ?? []).filter(isCountry);
    return [
      ...used.flatMap((tag) => countryNames().get(tag) ?? []),
      ...countries().filter((country) => !used.includes(country.tag)),
    ]
      .filter((country) => !taken().includes(country.tag))
      .map((country) => country.name);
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

  let controls: MapControls | undefined;
  let editorControls: MapControls | undefined;
  let mainView: MapView | undefined;

  const start = (at: Spot | null) => {
    if (full() || props.readOnly || working() || importing() || editing()) {
      return;
    }
    setError(null);
    setPicked(null);
    setEditing({
      ...editingOf(
        null,
        {
          latitude: at?.latitude ?? 0,
          longitude: at?.longitude ?? 0,
          name: "",
          links: [],
          spots: [],
          tags: [],
        },
        null,
      ),
      located: at !== null,
      view: mainView ? { ...mainView, ...at } : null,
    });
    if (at) {
      findCountry(at.latitude, at.longitude);
    }
  };

  const edit = ({ id, ...form }: Place) => {
    forgetCountry();
    setPicked(null);
    setEditing((current) => ({
      ...editingOf(id, form, null),
      view: current?.view ?? null,
    }));
  };

  const close = () => {
    forgetCountry();
    setEditing(null);
  };

  const dismiss = async () => {
    const current = editing();
    if (
      current === null ||
      working() ||
      (entered(current) &&
        !props.readOnly &&
        !(await ask(t("Discard the changes to this place?"), t("Discard"))))
    ) {
      return;
    }
    setError(null);
    close();
  };

  const open = (id: string) => {
    const place = places()?.find((place) => place.id === id);
    if (place && editing() === null && !importing()) {
      setError(null);
      edit(place);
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
    if (!picked()) {
      start({ latitude, longitude });
    }
  };

  const relocate = (latitude: number, longitude: number) => {
    const current = editing();
    if (props.readOnly || working() || !current) {
      return;
    }
    setEditing({ ...current, located: true, form: { ...current.form, latitude, longitude } });
    if (current.id === null) {
      findCountry(latitude, longitude);
    }
  };

  const pickFound = ({ name, latitude, longitude, country }: Found) => {
    const current = editing();
    if (props.readOnly || working() || !current || current.id !== null) {
      return;
    }
    forgetCountry();
    const typed = current.form.name.trim();
    const replaced = typed === "" || typed === current.foundName.trim();
    setEditing(
      inCountry(
        {
          ...current,
          located: true,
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
    editorControls?.zoomInTo([{ latitude, longitude }]);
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
        close();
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

  const editedPublished = () => {
    const place = editedPlace();
    return place !== undefined && isPublished(place);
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
    const imported = importing()?.places;
    return imported?.length
      ? { places: imported, title: t("Show the places to import") }
      : { places: places() ?? [], title: t("Show all places") };
  };

  const ownerPin = (place: Spot & { id: string; name: string }): Pin => ({
    id: place.id,
    latitude: place.latitude,
    longitude: place.longitude,
    name: place.name,
    spot: false,
    owner: props.owner.name,
    avatar: props.owner.avatar ?? undefined,
    accent: props.owner.accent ?? undefined,
  });

  const pins = (): Pin[] => [
    ...(places() ?? []).map(ownerPin),
    ...(importing()?.places ?? []).map((place, index) => ({
      id: `import:${index}`,
      latitude: place.latitude,
      longitude: place.longitude,
      name: place.name,
      spot: true,
      fixed: true,
    })),
  ];

  const editorPins = (): Pin[] => {
    const current = editing();
    if (!current) {
      return [];
    }
    return [
      ...(current.located
        ? [
            ownerPin({
              ...current.form,
              id: editedPin,
              name: current.form.name || t("New place"),
            }),
          ]
        : []),
      ...current.form.spots.map((spot, index) => ({
        id: spotId(index),
        latitude: spot.latitude,
        longitude: spot.longitude,
        name: spotName(spot, index),
        spot: true,
      })),
    ];
  };

  const editorShown = () => {
    const current = editing();
    return {
      places: current?.located ? [current.form, ...current.form.spots] : [],
      title: t("Show the place"),
      close: true,
    };
  };

  const formId = createUniqueId();
  let dialog: HTMLDialogElement | undefined;
  const [dialogOpen, setDialogOpen] = createSignal(false);
  const [tried, setTried] = createSignal(false);
  const [headerHidden, setHeaderHidden] = createSignal(false);
  let scrollMark = 0;

  const scrolled = (area: HTMLElement) => {
    const top = area.scrollTop;
    if (!matchMedia("(max-width: 639.98px)").matches || top <= 0) {
      scrollMark = top;
      setHeaderHidden(false);
      return;
    }
    if (top >= area.scrollHeight - area.clientHeight - 8) {
      scrollMark = top;
      return;
    }
    if (top - scrollMark > 24) {
      setHeaderHidden(true);
    } else if (scrollMark - top > 24) {
      setHeaderHidden(false);
    } else {
      return;
    }
    scrollMark = top;
  };
  let nameInput: HTMLInputElement | undefined;
  let mapArea: HTMLDivElement | undefined;

  const trySave = (current: Editing) => {
    if (current.located && !unnamed(current)) {
      void save(current);
      return;
    }
    setTried(true);
    (current.located ? nameInput : mapArea)?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  };

  createEffect(
    () => editing() !== null,
    (shown) => {
      if (!shown) {
        dialog?.close();
      } else if (dialog && !dialog.open) {
        setTried(false);
        setHeaderHidden(false);
        scrollMark = 0;
        dialog.showModal();
        setDialogOpen(true);
      }
    },
  );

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
      </div>
      <fieldset disabled={props.readOnly} class="contents">
        <div class="flex flex-col gap-1">
          <div class="flex items-center gap-1">
            <div class="flex items-center gap-3 text-ink-2 has-[:disabled]:opacity-60">
              <input
                type="checkbox"
                checked={autoClipsOn()}
                disabled={!autoClipsOn() && !(props.premium && props.twitch)}
                aria-labelledby={autoClipsLabel}
                aria-describedby={autoClipsHelp}
                onClick={(event) => {
                  event.preventDefault();
                  void confirmAutoClips(!autoClipsOn());
                }}
                class="size-5 accent-moss"
              />
              <span id={autoClipsLabel}>{t("Add Twitch clips to places automatically")}</span>
            </div>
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
                class="pointer-events-none absolute bottom-full left-0 z-10 mb-1 hidden w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-band px-3 py-2 text-[14px] text-ink-2 shadow-lg group-focus-within:block group-hover:block"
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
        <Show when={full()}>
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
        <div class="flex flex-wrap items-center gap-3">
          <button
            type="button"
            class={buttonClass}
            disabled={full() || working() || places() === null || importing() !== null}
            onClick={() => start(null)}
          >
            <Icon name="plus" class="size-5" />
            {t("Add place")}
          </button>
          <label
            title={t(
              "Export a map from Google My Maps or Google Earth as KML or KMZ to add its places here. Its folders become tags.",
            )}
            class={[
              ghostButtonClass,
              "cursor-pointer max-sm:hidden has-[:disabled]:cursor-default has-[:disabled]:opacity-60 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink",
            ]}
          >
            <input
              type="file"
              accept=".kml,.kmz,application/vnd.google-earth.kml+xml,application/vnd.google-earth.kmz"
              disabled={working() || places() === null || importing() !== null}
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
            class={[ghostButtonClass, "max-sm:hidden"]}
            disabled={!places()?.length}
            onClick={() => exported(places() ?? [])}
          >
            {t("Export KML")}
          </button>
        </div>
        <PlaceMap
          places={pins()}
          selected={null}
          onSelect={(id) => {
            if (picked()) {
              togglePicked(id);
            } else if (!working()) {
              open(id);
            }
          }}
          onPick={pick}
          onView={(_, zoom, __, centre) => (mainView = { zoom, ...centre })}
          onControls={(given) => (controls = given)}
          showable={shown()}
          label={t("Map")}
          class="h-[420px] overflow-hidden rounded-2xl border border-line"
        />
        <Show when={error() !== null && editing() === null}>
          <Notice status onClose={() => setError(null)}>
            {error()}
          </Notice>
        </Show>
        <Show
          when={importing()}
          fallback={
            <Show when={places()} fallback={<Spinner />}>
              {(list) => (
                <Show
                  when={list().length > 0}
                  fallback={<p class="text-muted">{t("No places yet.")}</p>}
                >
                  <p class="flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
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
                          class={[ghostButtonClass, "max-sm:px-3.5"]}
                          disabled={working() || pickedToPublish(true).length === 0}
                          onClick={() => void publish(pickedToPublish(true), true, null)}
                        >
                          <Icon name="eye" class="size-5" />
                          <span class="max-sm:sr-only">{t("Publish")}</span>
                        </button>
                        <button
                          type="button"
                          class={[ghostButtonClass, "max-sm:px-3.5"]}
                          disabled={working() || pickedToPublish(false).length === 0}
                          onClick={() => void publish(pickedToPublish(false), false, null)}
                        >
                          <Icon name="eye-off" class="size-5" />
                          <span class="max-sm:sr-only">{t("Unpublish")}</span>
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
                                      class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-ghost-line bg-ghost px-3 text-[15px] max-sm:px-2 font-semibold whitespace-nowrap text-ink transition-colors hover:bg-ghost-hover disabled:opacity-60"
                                      title={t("Publish {name}", { name: place().name })}
                                      disabled={working()}
                                      onClick={() => void publish([place().id], true, null)}
                                    >
                                      <Icon name="eye" class="size-4" />
                                      <span class="max-sm:sr-only">{t("Publish")}</span>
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
                                      "ml-auto max-sm:px-2",
                                    ]}
                                  >
                                    <PublishedChip published={isPublished(place())} compact />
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
                    : t("{count} lines and shapes are left out, since the map only has places.", {
                        count: current().shapes,
                      })}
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
      </fieldset>
      <Modal
        ref={(element) => (dialog = element)}
        class="max-w-3xl overflow-hidden p-0"
        onCancel={() => void dismiss()}
        onClose={() => {
          setDialogOpen(false);
          if (editing() !== null) {
            setError(null);
            close();
          }
        }}
      >
        <Show when={editing()}>
          {(current) => (
            <div class="flex max-h-[calc(100dvh-1rem)] flex-col sm:max-h-[calc(100dvh-2rem)]">
              <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden">
                <div
                  inert={headerHidden()}
                  class={[
                    "absolute inset-x-0 top-0 z-10 flex h-16 items-center gap-3 border-b border-line bg-card pr-2 pl-4 transition-transform duration-200 sm:pr-3 sm:pl-6",
                    headerHidden() && "-translate-y-full",
                  ]}
                >
                  <h2 class="min-w-0 flex-1 truncate text-lg font-bold">
                    {current().saved?.name ?? t("New place")}
                  </h2>
                  <Show when={editedPlace()}>
                    {(place) => (
                      <span class={publishedChipClass(isPublished(place()))}>
                        <PublishedChip published={isPublished(place())} />
                      </span>
                    )}
                  </Show>
                  <button
                    type="button"
                    aria-label={t("Close")}
                    class="flex size-10 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-ghost hover:text-ink"
                    onClick={() => void dismiss()}
                  >
                    <Icon name="close" class="size-5" />
                  </button>
                </div>
                <div
                  class="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain pt-16"
                  onScroll={(event) => scrolled(event.currentTarget)}
                >
                  <fieldset
                    disabled={props.readOnly}
                    class="flex min-w-0 flex-col gap-5 px-4 py-5 sm:px-6"
                  >
                    <Show when={current().id === null}>
                      <PlaceSearch onPick={pickFound} />
                    </Show>
                    <div
                      ref={(element) => (mapArea = element)}
                      class="flex scroll-mt-20 flex-col gap-2"
                    >
                      <Show when={dialogOpen()}>
                        <PlaceMap
                          places={editorPins()}
                          selected={editedPin}
                          onSelect={() => {}}
                          onPick={(latitude, longitude) => {
                            if (current().id === null) {
                              relocate(latitude, longitude);
                            }
                          }}
                          onMove={(id, latitude, longitude) => {
                            const spot = spotIndex(id);
                            if (spot !== null) {
                              put(spot, latitude, longitude);
                            } else {
                              relocate(latitude, longitude);
                            }
                          }}
                          onControls={(given) => (editorControls = given)}
                          view={current().view ?? undefined}
                          follow={false}
                          fitZoom={12}
                          showable={editorShown()}
                          movable={!props.readOnly}
                          label={t("Map")}
                          class={`h-64 shrink-0 overflow-hidden rounded-2xl border sm:h-80 ${
                            tried() && !current().located ? "border-danger" : "border-line"
                          }`}
                        />
                      </Show>
                      <p
                        class={[
                          "flex items-start gap-2 text-[15px]",
                          tried() && !current().located
                            ? "font-semibold text-danger"
                            : "text-muted",
                        ]}
                        aria-live="polite"
                      >
                        <Show when={tried() && !current().located}>
                          <Icon name="warning" class="mt-0.5 size-5 shrink-0" />
                        </Show>
                        {current().id !== null
                          ? t("Drag the pin to move the place.")
                          : current().located
                            ? t("Click the map or drag the pin to move the place.")
                            : t("Search for the place or click the map to put it there.")}
                      </p>
                    </div>
                    <form
                      id={formId}
                      class="flex flex-col gap-5"
                      onKeyDown={leaveOnEnter}
                      onSubmit={(event) => {
                        event.preventDefault();
                        trySave(current());
                      }}
                    >
                      <label class="flex flex-col gap-2">
                        <span class={labelClass}>{t("Name (required)")}</span>
                        <input
                          ref={(element) => (nameInput = element)}
                          type="text"
                          maxlength={100}
                          value={current().form.name}
                          aria-invalid={tried() && unnamed(current()) ? "true" : "false"}
                          onInput={(event) => change({ name: event.currentTarget.value })}
                          class={[inputClass, "scroll-mt-20 aria-invalid:border-danger"]}
                        />
                        <Show when={tried() && unnamed(current())}>
                          <span class="flex items-start gap-2 text-[15px] font-semibold text-danger">
                            <Icon name="warning" class="mt-0.5 size-5 shrink-0" />
                            {t("The place needs a name.")}
                          </span>
                        </Show>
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
                            class={[inputClass, "min-w-0 appearance-none text-left sm:w-60"]}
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
                            class={[inputClass, "min-w-0 appearance-none text-left sm:w-60"]}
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
                        label={t("Countries")}
                        hint={t(
                          "Viewers can filter places by country. Pick a country from the list and press Enter.",
                        )}
                        tags={current().form.tags.filter(isCountry)}
                        typed={current().typedCountry}
                        full={current().form.tags.length >= placeTagsLimit}
                        suggested={suggestedCountries()}
                        shown={shownCountry}
                        tagOf={asCountry}
                        refused={(name) => t("{name} is not a country.", { name })}
                        onChange={(tags, typedCountry) =>
                          setEditing(
                            (now) =>
                              now && {
                                ...now,
                                typedCountry,
                                form: {
                                  ...now.form,
                                  tags: withPart(now.form.tags, isCountry, tags),
                                },
                              },
                          )
                        }
                      />
                      <PlaceTagsField
                        label={t("Tags")}
                        hint={t("Viewers can filter places by tag. Press Enter after each tag.")}
                        tags={current().form.tags.filter((tag) => !isCountry(tag))}
                        typed={current().tag}
                        full={current().form.tags.length >= placeTagsLimit}
                        suggested={suggested()}
                        tagOf={asTag}
                        refused={(name) =>
                          t("{name} is a country. Add it under Countries.", { name })
                        }
                        onChange={(tags, tag) =>
                          setEditing(
                            (now) =>
                              now && {
                                ...now,
                                tag,
                                form: {
                                  ...now.form,
                                  tags: withPart(now.form.tags, (other) => !isCountry(other), tags),
                                },
                              },
                          )
                        }
                      />
                    </form>
                  </fieldset>
                </div>
              </div>
              <div class="flex flex-col gap-3 border-t border-line px-4 py-3 sm:px-6 sm:py-4">
                <Show when={!editedPublished()}>
                  <p class="text-sm text-muted max-sm:hidden">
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
                </Show>
                <Show when={error()}>
                  {(text) => (
                    <Notice status onClose={() => setError(null)}>
                      {text()}
                    </Notice>
                  )}
                </Show>
                <div class="flex flex-wrap items-center gap-3">
                  <Show when={!props.readOnly}>
                    <button
                      type="submit"
                      form={formId}
                      class={buttonClass}
                      disabled={working() || !changed(current())}
                    >
                      {t("Save")}
                    </button>
                  </Show>
                  <button type="button" class={ghostButtonClass} onClick={() => void dismiss()}>
                    {entered(current()) && !props.readOnly ? t("Cancel") : t("Close")}
                  </button>
                  <fieldset disabled={props.readOnly} class="contents">
                    <Show when={editedPlace()}>
                      {(place) => (
                        <button
                          type="button"
                          class={[ghostButtonClass, "max-sm:px-3.5"]}
                          title={
                            isPublished(place())
                              ? t("Unpublish takes the place off your map and the shared map.")
                              : t("Publish puts the place on your map and the shared map.")
                          }
                          disabled={working() || changed(current())}
                          onClick={() =>
                            void publish([place().id], !isPublished(place()), place().id)
                          }
                        >
                          <Icon name={isPublished(place()) ? "eye-off" : "eye"} class="size-5" />
                          <span class="max-sm:sr-only">
                            {isPublished(place()) ? t("Unpublish") : t("Publish")}
                          </span>
                        </button>
                      )}
                    </Show>
                    <Show when={current().id}>
                      {(id) => (
                        <button
                          type="button"
                          class={[ghostButtonClass, "ml-auto max-sm:px-3.5"]}
                          disabled={working()}
                          onClick={() => void remove(id(), current().form.name)}
                        >
                          <Icon name="trash" class="size-5" />
                          <span class="max-sm:sr-only">{t("Remove")}</span>
                        </button>
                      )}
                    </Show>
                  </fieldset>
                </div>
              </div>
            </div>
          )}
        </Show>
      </Modal>
    </div>
  );
}
