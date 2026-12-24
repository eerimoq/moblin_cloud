import { createEffect, createMemo, createSignal, createUniqueId, Show } from "solid-js";
import { asset } from "../asset";
import { BackendError, isSignedOut } from "../data/backend";
import {
  addPlace,
  changedLinks,
  chosenPicture,
  cleanTags,
  countryCode,
  countryFlag,
  countryNamed,
  isPublished,
  lastDay,
  localDay,
  namedCountries,
  placeCountry,
  placeTagsLimit,
  publishPlaces,
  removePlace,
  spotId,
  spotIndex,
  tagsOf,
  updatePlace,
  type Found,
  type MapView,
  type Pin,
  type Place,
  withPassedLinks,
  type PlaceDetails,
  type Spot,
  movedSpot,
  streamerPin,
  withoutSpot,
} from "../data/places";
import { pages } from "../data/links";
import { language, t, tRich } from "../i18n";
import { sameData } from "../same";
import Icon from "./Icon";
import Modal, { ask } from "./Modal";
import {
  buttonClass,
  ghostButtonClass,
  inputClass,
  labelClass,
  Notice,
  leaveOnEnter,
} from "./PageParts";
import PlaceMap, { type MapControls } from "./PlaceMap";
import PlaceMediaFields from "./PlaceMediaFields";
import PlaceSearch from "./PlaceSearch";
import PlaceSpotPicker from "./PlaceSpotPicker";
import PlaceSpotsField, { spotName, type Locating } from "./PlaceSpotsField";
import PlaceTagsField from "./PlaceTagsField";

const editedPin = "place";

type Editing = {
  id: string | null;
  form: PlaceDetails;
  foundName: string;
  givenDate: string | undefined;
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
  givenDate: form.date,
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
    form.date !== current.givenDate ||
    form.text !== undefined ||
    form.picture !== null ||
    form.links.length > 0 ||
    form.spots.length > 0
  );
};

export const publishedChipClass = (published: boolean) => [
  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-[15px] font-semibold whitespace-nowrap",
  published ? "border-line text-leaf" : "border-amber-line bg-amber-bg text-amber-ink",
];

export function PublishedChip(props: { published: boolean; compact?: boolean }) {
  return (
    <>
      <Icon name={props.published ? "eye" : "eye-off"} class="size-4" />
      <span class={props.compact ? "max-sm:sr-only" : undefined}>
        {props.published ? t("Published") : t("Not published")}
      </span>
    </>
  );
}

export type PlaceOwner = {
  name: string;
  avatar: string | null;
  accent: string | null;
  verified?: boolean;
};

export const ownerPin = (owner: PlaceOwner, place: Spot & { id: string; name: string }): Pin => ({
  id: place.id,
  latitude: place.latitude,
  longitude: place.longitude,
  name: place.name,
  spot: false,
  ...streamerPin(owner),
  accent: owner.accent ?? undefined,
});

export const placeFailure = (error: unknown) =>
  error instanceof BackendError && [403, 404, 409, 422, 503].includes(error.status)
    ? error.message
    : t("Something went wrong. Try again.");

export type PlaceEditorControls = {
  add: (view: MapView | null) => void;
  edit: (place: Place) => void;
  opened: () => boolean;
};

export default function PlaceEditor(props: {
  session: string;
  page: string;
  readOnly: boolean;
  owner: PlaceOwner;
  places: Place[] | null;
  refresh: () => Promise<Place[] | null>;
  onSignOut: () => void;
  onControls: (controls: PlaceEditorControls) => void;
}) {
  const [editing, setEditing] = createSignal<Editing | null>(null);
  const [working, setWorking] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const change = (changes: Partial<PlaceDetails>) =>
    setEditing((current) => current && { ...current, form: { ...current.form, ...changes } });

  const taken = () => editing()?.form.tags ?? [];

  const suggested = () =>
    tagsOf(props.places ?? []).filter((tag) => !isCountry(tag) && !taken().includes(tag));

  const countries = createMemo(() => namedCountries(language));

  const countryNames = createMemo(
    () => new Map(countries().map((country) => [country.tag, country])),
  );

  const shownCountry = (tag: string) => {
    const country = countryNames().get(tag);
    return country ? `${countryFlag(country.code)} ${country.name}` : tag;
  };

  const suggestedCountries = () => {
    const used = tagsOf(props.places ?? []).filter(isCountry);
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

  let editorControls: MapControls | undefined;

  const add = (view: MapView | null) => {
    if (props.readOnly || working() || editing()) {
      return;
    }
    setError(null);
    setEditing({
      ...editingOf(
        null,
        {
          latitude: 0,
          longitude: 0,
          name: "",
          date: localDay(new Date()),
          links: [],
          spots: [],
          tags: [],
        },
        null,
      ),
      located: false,
      view,
    });
  };

  const edit = ({ id, ...form }: Place) => {
    forgetCountry();
    setEditing((current) => ({
      ...editingOf(id, withPassedLinks(form), null),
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

  props.onControls({
    add,
    edit: (place) => {
      if (editing() === null) {
        setError(null);
        edit(place);
      }
    },
    opened: () => editing() !== null,
  });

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
      const found = (await props.refresh()) ?? [];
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
      setError(placeFailure(error));
    } finally {
      setWorking(false);
    }
  };

  const save = (current: Editing) => {
    const form = formOf(current);
    return run(async () => {
      await (current.id === null
        ? addPlace(props.session, props.page, form)
        : updatePlace(props.session, props.page, current.id, form));
      return null;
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

  const publish = (id: string, published: boolean) =>
    run(async () => {
      await publishPlaces(props.session, props.page, [id], published);
      return id;
    });

  const editedPlace = () => {
    const id = editing()?.id;
    return props.places?.find((place) => place.id === id);
  };

  const editedPublished = () => {
    const place = editedPlace();
    return place !== undefined && isPublished(place);
  };

  const editorPins = (): Pin[] => {
    const current = editing();
    if (!current) {
      return [];
    }
    return [
      ...(current.located
        ? [
            ownerPin(props.owner, {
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
  const dateHelp = createUniqueId();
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
  let dateInput: HTMLInputElement | undefined;
  let mapArea: HTMLDivElement | undefined;

  const missingDate = (current: Editing) => editedPublished() && !current.form.date;

  const trySave = (current: Editing) => {
    if (current.located && !unnamed(current) && !missingDate(current)) {
      void save(current);
      return;
    }
    setTried(true);
    const missing = !current.located ? mapArea : unnamed(current) ? nameInput : dateInput;
    missing?.scrollIntoView({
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
                        embedded
                        label={t("Map")}
                        class={`h-64 shrink-0 overflow-hidden rounded-2xl border sm:h-80 ${
                          tried() && !current().located ? "border-danger" : "border-line"
                        }`}
                      />
                    </Show>
                    <p
                      class={[
                        "flex items-start gap-2 text-[15px]",
                        tried() && !current().located ? "font-semibold text-danger" : "text-muted",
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
                        <span class={labelClass}>
                          {editedPublished() ? t("Date (required)") : t("Date")}
                        </span>
                        <input
                          ref={(element) => (dateInput = element)}
                          type="date"
                          min="1900-01-01"
                          max="9999-12-31"
                          value={current().form.date ?? ""}
                          aria-invalid={tried() && missingDate(current()) ? "true" : "false"}
                          aria-describedby={current().form.date ? undefined : dateHelp}
                          onInput={(event) => change({ date: event.currentTarget.value })}
                          class={[
                            inputClass,
                            "min-w-0 scroll-mt-20 appearance-none text-left aria-invalid:border-danger sm:w-60",
                          ]}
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
                    <Show when={!current().form.date}>
                      <p
                        id={dateHelp}
                        class={[
                          "-mt-3 flex items-start gap-2 text-[15px]",
                          tried() && missingDate(current())
                            ? "font-semibold text-danger"
                            : "text-muted",
                        ]}
                      >
                        <Show when={tried() && missingDate(current())}>
                          <Icon name="warning" class="mt-0.5 size-5 shrink-0" />
                        </Show>
                        {editedPublished()
                          ? t("A published place needs a date.")
                          : t("The place needs a date before you can publish it.")}
                      </p>
                    </Show>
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
                      autoPicture={current().form.autoPicture}
                      passedLinks={current().form.passedLinks}
                      spots={current().form.spots}
                      onLinks={(links) => change(changedLinks(current().form, links))}
                      onPicture={(picture) => change(chosenPicture(picture, current().form.links))}
                      onAutoPictures={change}
                    >
                      {(clips, picture) => (
                        <>
                          <PlaceSpotsField
                            spots={current().form.spots}
                            links={current().form.links}
                            onLinks={(links) => change(changedLinks(current().form, links))}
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
                        onClick={() => void publish(place().id, !isPublished(place()))}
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
  );
}
