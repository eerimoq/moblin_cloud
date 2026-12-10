import { createSignal, For, onSettled, Show } from "solid-js";
import { asset } from "../asset";
import { BackendError, isSignedOut } from "../data/backend";
import {
  addPlace,
  cleanTags,
  dateText,
  lastDay,
  placeCountry,
  placeTagsLimit,
  removePlace,
  streamerPlaces,
  planned,
  tagsOf,
  today,
  updatePlace,
  type Found,
  type Place,
  type PlaceDetails,
} from "../data/places";
import { pageEventsUrl } from "../data/remoteControl";
import { pages } from "../data/links";
import { language, t, tRich } from "../i18n";
import { sameData } from "../same";
import { subscribeChanges } from "../sse";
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
import PlaceMap from "./PlaceMap";
import PlaceMediaFields from "./PlaceMediaFields";
import PlaceSearch from "./PlaceSearch";
import PlaceTagsField from "./PlaceTagsField";

const newPlace = "new";

type Editing = {
  id: string | null;
  form: PlaceDetails;
  tag: string;
  country: string | null;
  saved: PlaceDetails | null;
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
    }))
    .filter((link) => link.url !== ""),
  tags: cleanTags(form.tags).slice(0, placeTagsLimit),
});

const formOf = (current: Editing) =>
  cleaned({ ...current.form, tags: [...current.form.tags, current.tag] });

const changed = (current: Editing) =>
  current.saved === null || !sameData(formOf(current), cleaned(current.saved));

export default function TravelsSettings(props: {
  session: string;
  page: string;
  readOnly: boolean;
  streamer: string | null;
  address: string;
  onSignOut: () => void;
}) {
  const [places, setPlaces] = createSignal<Place[] | null>(null, { equals: sameData });
  const [editing, setEditing] = createSignal<Editing | null>(null);
  const [working, setWorking] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const refresh = () =>
    streamerPlaces(props.page)
      .then(setPlaces)
      .catch(() => {});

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

  const start = (latitude: number, longitude: number, name = "", country: string | null = null) => {
    setError(null);
    setEditing({
      id: null,
      form: { latitude, longitude, name, links: [], tags: country ? [country] : [] },
      tag: "",
      country,
      saved: null,
    });
  };

  const open = (id: string) => {
    const place = places()?.find((place) => place.id === id);
    if (place && editing()?.id !== id) {
      const { id: _, ...form } = place;
      setError(null);
      forgetCountry();
      setEditing({ id, form, tag: "", country: null, saved: form });
    }
  };

  const pick = (latitude: number, longitude: number) => {
    const current = editing();
    if (props.readOnly || working()) {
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
    forgetCountry();
    const current = editing();
    if (current && current.id === null) {
      setEditing(
        inCountry(
          {
            ...current,
            form: {
              ...current.form,
              latitude,
              longitude,
              name: current.form.name.trim() || name,
            },
          },
          country ?? null,
        ),
      );
    } else {
      start(latitude, longitude, name, country ?? null);
    }
  };

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    setWorking(true);
    try {
      await action();
      forgetCountry();
      setEditing(null);
      await refresh();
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
    return run(() =>
      current.id === null
        ? addPlace(props.session, props.page, form)
        : updatePlace(props.session, props.page, current.id, form),
    );
  };

  const remove = async (id: string, name: string) => {
    if (await ask(t("Remove {name} from the map?", { name }), t("Remove"))) {
      await run(() => removePlace(props.session, props.page, id));
    }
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
    return (
      current && current.id === null
        ? [...saved, { id: newPlace, ...current.form, name: current.form.name || t("New place") }]
        : saved
    ).map((place) => ({ ...place, picture: undefined }));
  };

  return (
    <div class={cardClass}>
      <div class="flex flex-col gap-2">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 class="text-[23px] font-semibold">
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
        <p class="text-ink-2">{t("Click the map or search to add a place.")}</p>
        <p class="text-sm text-muted">
          {tRich("Your places are also part of {link}.", {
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
          })}
        </p>
      </div>
      <fieldset disabled={props.readOnly} class="contents">
        <PlaceSearch onPick={pickFound} />
        <PlaceMap
          places={pins()}
          selected={selected()}
          onSelect={(id) => {
            if (id !== newPlace && !working()) {
              open(id);
            }
          }}
          onPick={pick}
          onMove={(_, latitude, longitude) => {
            change({ latitude, longitude });
            if (editing()?.id === null) {
              findCountry(latitude, longitude);
            }
          }}
          movable={!props.readOnly}
          label={t("Map")}
          class="h-[420px] overflow-hidden rounded-2xl border-[1.5px] border-line"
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
            <Show when={places()} fallback={<Spinner />}>
              {(list) => (
                <Show
                  when={list().length > 0}
                  fallback={<p class="text-muted">{t("No places yet.")}</p>}
                >
                  <ul class="flex flex-col divide-y-[1.5px] divide-line">
                    <For each={list()}>
                      {(place) => (
                        <li class="flex items-center gap-2 py-2">
                          <button
                            type="button"
                            class="flex min-w-0 flex-1 items-start gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-ghost"
                            onClick={() => open(place.id)}
                          >
                            <Icon name="location" class="mt-0.5 size-5 shrink-0 text-leaf" />
                            <span class="flex min-w-0 flex-col">
                              <span class="truncate font-semibold">{place.name}</span>
                              <Show when={place.date}>
                                {(date) => (
                                  <span class="text-[15px] text-muted">
                                    {dateText(date(), language, place.endDate)}
                                    <Show when={planned(place, today())}>
                                      {" · "}
                                      {t("Planned")}
                                    </Show>
                                  </span>
                                )}
                              </Show>
                            </span>
                          </button>
                          <button
                            type="button"
                            class="flex size-10 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-ghost hover:text-ink disabled:opacity-60"
                            aria-label={t("Remove {name}", { name: place.name })}
                            disabled={working()}
                            onClick={() => void remove(place.id, place.name)}
                          >
                            <Icon name="trash" class="size-5" />
                          </button>
                        </li>
                      )}
                    </For>
                  </ul>
                </Show>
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
                <span class={labelClass}>{t("Name")}</span>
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
                  <span class={labelClass}>{t("Date (optional)")}</span>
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
                  <span class={labelClass}>{t("End date (optional)")}</span>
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
                <span class={labelClass}>{t("Description (optional)")}</span>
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
                onLinks={(links) => change({ links })}
                onPicture={(picture) => change({ picture })}
              />
              <PlaceTagsField
                tags={current().form.tags}
                typed={current().tag}
                suggested={suggested()}
                onChange={(tags, tag) =>
                  setEditing((now) => now && { ...now, tag, form: { ...now.form, tags } })
                }
              />
              <div class="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  class={buttonClass}
                  disabled={working() || !changed(current())}
                >
                  <span aria-live="polite">{working() ? t("Saving…") : t("Save")}</span>
                </button>
                <button
                  type="button"
                  class={ghostButtonClass}
                  disabled={working()}
                  onClick={() => {
                    setError(null);
                    forgetCountry();
                    setEditing(null);
                  }}
                >
                  {t("Cancel")}
                </button>
                <Show when={current().id}>
                  {(id) => (
                    <button
                      type="button"
                      class={ghostButtonClass}
                      disabled={working()}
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
