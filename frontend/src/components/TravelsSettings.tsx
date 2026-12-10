import { createEffect, createSignal, createUniqueId, For, onSettled, Show } from "solid-js";
import { asset } from "../asset";
import { BackendError, isSignedOut } from "../data/backend";
import {
  addPlace,
  attachment,
  cleanTags,
  dateText,
  imagePattern,
  lastDay,
  placeCountry,
  placeLinksLimit,
  placeTagsLimit,
  removePlace,
  searchPlaces,
  streamerPlaces,
  tagLength,
  tagsOf,
  updatePlace,
  type Found,
  type Place,
  type PlaceDetails,
  type PlaceLink,
} from "../data/places";
import { pageEventsUrl } from "../data/remoteControl";
import { links, pages } from "../data/links";
import { language, t, tRich } from "../i18n";
import { sameData } from "../same";
import { subscribeChanges } from "../sse";
import Icon from "./Icon";
import { ask } from "./Modal";
import { buttonClass, cardClass, ghostButtonClass, inputClass, Notice, Spinner } from "./PageParts";
import { PlaceAttachment } from "./PlaceCard";
import PlaceMap from "./PlaceMap";
import PlacePictures from "./PlacePictures";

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

const labelClass = "text-[15px] font-semibold text-ink-2";

function LinkPreview(props: { link: string }) {
  const [shown, setShown] = createSignal("");

  createEffect(
    () => props.link,
    (link) => {
      const timer = setTimeout(() => setShown(link), shown() === "" ? 0 : 600);
      return () => clearTimeout(timer);
    },
  );

  return <PlaceAttachment link={shown()} />;
}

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
  const [dragging, setDragging] = createSignal<number | null>(null);
  const [dropAt, setDropAt] = createSignal<number | null>(null);
  const [working, setWorking] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const searchId = createUniqueId();
  const tagId = createUniqueId();
  const tagsId = createUniqueId();
  const [query, setQuery] = createSignal("");
  const [found, setFound] = createSignal<Found[] | "failed" | null>(null);
  const [searching, setSearching] = createSignal(false);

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

  const changeLink = (index: number, changes: Partial<PlaceLink>) =>
    change({
      links: (editing()?.form.links ?? []).map((link, at) =>
        at === index ? { ...link, ...changes } : link,
      ),
    });

  const addTags = (texts: string[], rest: string) =>
    setEditing(
      (current) =>
        current && {
          ...current,
          tag: rest,
          form: {
            ...current.form,
            tags: cleanTags([...current.form.tags, ...texts]).slice(0, placeTagsLimit),
          },
        },
    );

  const suggested = () => {
    const taken = editing()?.form.tags ?? [];
    return tagsOf(places() ?? []).filter((tag) => !taken.includes(tag));
  };

  const pictureField = () => (
    <label class="flex flex-col gap-2">
      <span class={labelClass}>{t("Picture (optional)")}</span>
      <span class="text-sm text-muted">
        {t(
          "An image link ending with .jpg, .png, .webp, .gif or .avif, shown on the map and in the list of places.",
        )}
      </span>
      <div class="flex min-w-0 flex-col gap-2 sm:flex-row sm:gap-3">
        <input
          type="url"
          pattern={imagePattern}
          title={t("A link to an image, starting with https://")}
          maxlength={500}
          value={editing()?.form.picture ?? ""}
          onInput={(event) => change({ picture: event.currentTarget.value })}
          placeholder="https://"
          class={[inputClass, "min-w-0 flex-1"]}
        />
        <div class="flex w-52 max-w-full shrink-0 flex-col justify-center text-center [&_img]:max-h-28 [&_img]:w-auto [&_img]:max-w-full [&_img]:rounded-xl">
          <LinkPreview
            link={
              attachment(editing()?.form.picture ?? "")?.kind === "image"
                ? (editing()?.form.picture ?? "")
                : ""
            }
          />
        </div>
      </div>
    </label>
  );

  const moveLink = (from: number, to: number) => {
    const moved = [...(editing()?.form.links ?? [])];
    moved.splice(to, 0, ...moved.splice(from, 1));
    change({ links: moved });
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

  const search = async () => {
    const text = query().trim();
    if (text === "" || searching()) {
      return;
    }
    setSearching(true);
    setFound(null);
    try {
      setFound(await searchPlaces(text, language));
    } catch {
      setFound("failed");
    } finally {
      setSearching(false);
    }
  };

  const pickFound = ({ name, latitude, longitude, country }: Found) => {
    setQuery("");
    setFound(null);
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
        <form
          class="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void search();
          }}
        >
          <label for={searchId} class={labelClass}>
            {t("Search for a place")}
          </label>
          <div class="flex gap-3">
            <input
              id={searchId}
              type="search"
              value={query()}
              onInput={(event) => setQuery(event.currentTarget.value)}
              placeholder={t("A city, an address or a landmark")}
              autocomplete="off"
              maxlength={200}
              class={inputClass}
            />
            <button type="submit" class={ghostButtonClass} disabled={searching()}>
              <Icon name="search" class="size-5" />
              <span aria-live="polite">{searching() ? t("Searching…") : t("Search")}</span>
            </button>
          </div>
          <Show when={found()}>
            {(answer) => (
              <Show
                when={answer() !== "failed" && (answer() as Found[])}
                fallback={
                  <p class="text-[15px] text-muted">
                    {t("The search is unavailable right now. Click the map instead.")}
                  </p>
                }
              >
                {(list) => (
                  <Show
                    when={list().length > 0}
                    fallback={<p class="text-[15px] text-muted">{t("No places found.")}</p>}
                  >
                    <ul class="flex flex-col overflow-hidden rounded-2xl border-[1.5px] border-line bg-well">
                      <For each={list()}>
                        {(place) => (
                          <li>
                            <button
                              type="button"
                              class="flex w-full flex-col px-4 py-2.5 text-left hover:bg-ghost"
                              onClick={() => pickFound(place)}
                            >
                              <span class="font-semibold">{place.name}</span>
                              <span class="truncate text-[15px] text-muted">{place.detail}</span>
                            </button>
                          </li>
                        )}
                      </For>
                    </ul>
                    <p class="text-sm text-muted">
                      {tRich("Search results from {link}.", {
                        link: (
                          <a
                            href={links.osmCopyright}
                            target="_blank"
                            rel="noopener"
                            class="underline hover:text-ink"
                          >
                            © OpenStreetMap
                          </a>
                        ),
                      })}
                    </p>
                  </Show>
                )}
              </Show>
            )}
          </Show>
        </form>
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
              <PlacePictures
                suggest={!props.readOnly}
                session={props.session}
                page={props.page}
                date={current().form.date}
                endDate={current().form.endDate}
                links={current().form.links}
                picture={current().form.picture ?? ""}
                onAdd={(link) => change({ links: [...current().form.links, link] })}
                onPicture={(picture) => change({ picture })}
                linksField={
                  <fieldset class="flex flex-col gap-3">
                    <legend class={`mb-2 ${labelClass}`}>{t("Links (optional)")}</legend>
                    <span class="text-sm text-muted">
                      {t(
                        "Videos, clips and images are shown on your travel page, anything else as a link.",
                      )}
                    </span>
                    <For keyed={false} each={current().form.links}>
                      {(link, index) => (
                        <div
                          class={[
                            "relative flex items-start gap-3 rounded-2xl transition-opacity",
                            {
                              "opacity-35 outline-2 outline-dashed outline-offset-4 outline-leaf":
                                dragging() === index,
                            },
                          ]}
                          onDragOver={(event) => {
                            if (dragging() !== null) {
                              event.preventDefault();
                              setDropAt(index);
                            }
                          }}
                          onDragLeave={(event) => {
                            if (
                              dropAt() === index &&
                              !event.currentTarget.contains(event.relatedTarget as Node | null)
                            ) {
                              setDropAt(null);
                            }
                          }}
                          onDrop={(event) => {
                            const from = dragging();
                            if (from === null) {
                              return;
                            }
                            event.preventDefault();
                            setDragging(null);
                            setDropAt(null);
                            if (from !== index) {
                              moveLink(from, index);
                            }
                          }}
                        >
                          <Show
                            when={dropAt() === index && dragging() !== null && dragging() !== index}
                          >
                            <span
                              class={[
                                "pointer-events-none absolute inset-x-0 h-1 rounded-full bg-leaf",
                                (dragging() ?? 0) > index ? "-top-2" : "-bottom-2",
                              ]}
                            />
                          </Show>
                          <Show when={current().form.links.length > 1}>
                            <span
                              class="flex w-6 shrink-0 cursor-grab items-center justify-center self-stretch text-muted hover:text-ink active:cursor-grabbing"
                              draggable="true"
                              onDragStart={(event) => {
                                setDragging(index);
                                event.dataTransfer?.setData("text/plain", link().url);
                                const row = event.currentTarget.parentElement;
                                if (row) {
                                  const box = row.getBoundingClientRect();
                                  event.dataTransfer?.setDragImage(
                                    row,
                                    event.clientX - box.left,
                                    event.clientY - box.top,
                                  );
                                }
                              }}
                              onDragEnd={() => {
                                setDragging(null);
                                setDropAt(null);
                              }}
                            >
                              <Icon name="menu" class="size-5" />
                            </span>
                          </Show>
                          <div class="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:gap-3">
                            <div class="flex min-w-0 flex-1 flex-col gap-2">
                              <input
                                type="url"
                                required
                                pattern="https://.+"
                                maxlength={500}
                                value={link().url}
                                onInput={(event) =>
                                  changeLink(index, { url: event.currentTarget.value })
                                }
                                placeholder="https://"
                                aria-label={t("Link {number}", { number: index + 1 })}
                                class={inputClass}
                              />
                              <input
                                type="text"
                                maxlength={100}
                                value={link().description ?? ""}
                                onInput={(event) =>
                                  changeLink(index, { description: event.currentTarget.value })
                                }
                                placeholder={t("Description (optional)")}
                                aria-label={t("Description of link {number}", {
                                  number: index + 1,
                                })}
                                class={inputClass}
                              />
                            </div>
                            <div class="flex w-52 max-w-full shrink-0 flex-col justify-center text-center [&_figure]:items-center [&_iframe]:rounded-xl [&_img]:max-h-28 [&_img]:w-auto [&_img]:max-w-full [&_img]:rounded-xl">
                              <LinkPreview link={link().url} />
                            </div>
                          </div>
                          <button
                            type="button"
                            class="flex size-10 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-ghost hover:text-ink"
                            aria-label={t("Remove link {number}", { number: index + 1 })}
                            onClick={() =>
                              change({
                                links: current().form.links.filter((_, at) => at !== index),
                              })
                            }
                          >
                            <Icon name="close" class="size-5" />
                          </button>
                        </div>
                      )}
                    </For>
                    <div>
                      <button
                        type="button"
                        class={ghostButtonClass}
                        disabled={current().form.links.length >= placeLinksLimit}
                        onClick={() => change({ links: [...current().form.links, { url: "" }] })}
                      >
                        {t("Add link")}
                      </button>
                    </div>
                  </fieldset>
                }
              >
                {pictureField()}
              </PlacePictures>
              <div class="flex flex-col gap-2">
                <label for={tagId} class={labelClass}>
                  {t("Tags (optional)")}
                </label>
                <span class="text-sm text-muted">
                  {t("Viewers can filter places by tag. Press Enter after each tag.")}
                </span>
                <Show when={current().form.tags.length > 0}>
                  <ul class="flex flex-wrap gap-1.5">
                    <For each={current().form.tags}>
                      {(tag) => (
                        <li class="inline-flex min-w-0 items-center gap-1 rounded-full border-[1.5px] border-line py-1 pr-1 pl-3 text-[15px] font-semibold">
                          <span class="truncate">{tag}</span>
                          <button
                            type="button"
                            class="flex size-6 shrink-0 items-center justify-center rounded-full text-muted hover:bg-ghost hover:text-ink"
                            aria-label={t("Remove tag {name}", { name: tag })}
                            onClick={() =>
                              change({
                                tags: current().form.tags.filter((other) => other !== tag),
                              })
                            }
                          >
                            <Icon name="close" class="size-4" />
                          </button>
                        </li>
                      )}
                    </For>
                  </ul>
                </Show>
                <input
                  id={tagId}
                  type="text"
                  list={tagsId}
                  maxlength={tagLength}
                  autocomplete="off"
                  value={current().tag}
                  disabled={current().form.tags.length >= placeTagsLimit}
                  onInput={(event) => {
                    const parts = event.currentTarget.value.split(",");
                    addTags(parts.slice(0, -1), parts[parts.length - 1]);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addTags([event.currentTarget.value], "");
                    }
                  }}
                  class={[inputClass, "sm:w-60"]}
                />
                <datalist id={tagsId}>
                  <For each={suggested()}>{(tag) => <option value={tag} />}</For>
                </datalist>
              </div>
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
