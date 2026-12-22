import { createSignal, createUniqueId, For, onSettled, Show } from "solid-js";
import { BackendError, isSignedOut } from "../data/backend";
import { kmlPlaces, kmlText, newPlaces, placesKml } from "../data/kml";
import {
  dateText,
  importPlaces,
  isPublished,
  ownPlaces,
  placesLimit,
  publishPlaces,
  removePlace,
  removePlaces,
  setAutoClips,
  planned,
  today,
  undatedCount,
  type MapView,
  type Place,
} from "../data/places";
import { pageEventsUrl } from "../data/remoteControl";
import { language, t } from "../i18n";
import { download } from "../download";
import { sameData } from "../same";
import { subscribeChanges } from "../sse";
import { keepInWindow } from "../tooltip";
import Icon from "./Icon";
import { ask } from "./Modal";
import { buttonClass, cardClass, ghostButtonClass, inputClass, Notice, Spinner } from "./PageParts";
import PlaceEditor, {
  ownerPin,
  placeFailure,
  PublishedChip,
  publishedChipClass,
  type PlaceEditorControls,
} from "./PlaceEditor";
import PlaceMap, { type MapControls } from "./PlaceMap";
import PlaceImportDialog, { type Importing } from "./PlaceImportDialog";
import type { Pin } from "../data/places";

function PlaceLabel(props: { place: Place; current: boolean }) {
  const notes = () => {
    const place = props.place;
    return [
      place.date ? dateText(place.date, language, place.endDate) : t("No date"),
      place.date && planned(place, today()) ? t("Planned") : null,
    ].filter((note) => note !== null);
  };
  return (
    <span class="flex min-w-0 flex-col">
      <span class="flex min-w-0 items-center gap-2">
        <span class="truncate font-semibold">{props.place.name}</span>
        <Show when={props.current}>
          <span
            class="shrink-0 rounded-md border border-line px-1.5 py-0.5 text-[11px] leading-none font-bold tracking-[0.06em] text-leaf uppercase"
            title={t("You are at this place today, by its dates.")}
          >
            {t("Current")}
          </span>
        </Show>
      </span>
      <Show when={notes().length > 0}>
        <span class="text-[15px] text-muted">{notes().join(" · ")}</span>
      </Show>
    </span>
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
  const [current, setCurrent] = createSignal<string | null>(null);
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
        setPlaces(found.places);
        setCurrent(found.current);
        return found.places;
      })
      .catch(() => null);

  onSettled(() => {
    void refresh();
    return subscribeChanges(pageEventsUrl(props.page), null, { page: () => void refresh() });
  });

  const left = () => {
    const list = places();
    return list === null ? null : Math.max(0, placesLimit(props.premium) - list.length);
  };

  const full = () => left() === 0;

  const tight = () => (left() ?? Infinity) * 10 <= placesLimit(props.premium);

  let controls: MapControls | undefined;
  let mainView: MapView | undefined;
  let editor: PlaceEditorControls | undefined;

  const start = () => {
    if (full() || working() || importing()) {
      return;
    }
    setError(null);
    setPicked(null);
    editor?.add(mainView ?? null);
  };

  const open = (id: string) => {
    const place = places()?.find((place) => place.id === id);
    if (place && !importing()) {
      setError(null);
      setPicked(null);
      editor?.edit(place);
    }
  };

  const run = async (action: () => Promise<void>) => {
    setError(null);
    setWorking(true);
    try {
      await action();
      await refresh();
    } catch (error) {
      if (isSignedOut(error)) {
        props.onSignOut();
      }
      setError(placeFailure(error));
    } finally {
      setWorking(false);
    }
  };

  const remove = async (id: string, name: string) => {
    if (!working() && (await ask(t("Remove {name} from the map?", { name }), t("Remove")))) {
      await run(() => removePlace(props.session, props.page, id));
    }
  };

  const publish = (ids: string[], published: boolean) =>
    run(async () => {
      const answer = await publishPlaces(props.session, props.page, ids, published);
      const undated = answer?.undated ?? 0;
      if (undated > 0) {
        setError(
          undated === 1
            ? t("1 place was not published, since it needs a date.")
            : t("{count} places were not published, since they need a date.", { count: undated }),
        );
      }
    });

  const pickedToPublish = (published: boolean) =>
    pickedListed()
      .filter((place) => isPublished(place) !== published)
      .map((place) => place.id);

  const unpublished = () => (places() ?? []).filter((place) => !isPublished(place)).length;

  const publishedUndated = () => undatedCount((places() ?? []).filter(isPublished));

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

  const fits = () =>
    (places()?.length ?? 0) + (importing()?.places.length ?? 0) <= placesLimit(props.premium);

  const add = (published: boolean) => {
    const current = importing();
    if (!current || working()) {
      return;
    }
    void run(async () => {
      await importPlaces(props.session, props.page, current.places, published);
      setImporting(null);
      controls?.show(current.places);
    });
  };

  const pins = (): Pin[] => (places() ?? []).map((place) => ownerPin(props.owner, place));

  const importPins = (): Pin[] =>
    (importing()?.places ?? []).map((place, index) =>
      ownerPin(props.owner, { ...place, id: `import:${index}` }),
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
            onClick={start}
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
          onView={(_, zoom, __, centre) => (mainView = { zoom, ...centre })}
          onControls={(given) => (controls = given)}
          showable={{ places: places() ?? [], title: t("Show all places") }}
          embedded
          label={t("Map")}
          class="h-[420px] overflow-hidden rounded-2xl border border-line"
        />
        <Show when={error() !== null && importing() === null}>
          <Notice status onClose={() => setError(null)}>
            {error()}
          </Notice>
        </Show>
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
              <Show when={publishedUndated() > 0}>
                <Notice status>
                  {publishedUndated() === 1
                    ? t(
                        "1 published place has no date. Add one to show it on the timeline and when you are live there.",
                      )
                    : t(
                        "{count} published places have no date. Add dates to show them on the timeline and when you are live there.",
                        { count: publishedUndated() },
                      )}
                </Notice>
              </Show>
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
                      onClick={() => void publish(pickedToPublish(true), true)}
                    >
                      <Icon name="eye" class="size-5" />
                      <span class="max-sm:sr-only">{t("Publish")}</span>
                    </button>
                    <button
                      type="button"
                      class={[ghostButtonClass, "max-sm:px-3.5"]}
                      disabled={working() || pickedToPublish(false).length === 0}
                      onClick={() => void publish(pickedToPublish(false), false)}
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
                                <PlaceLabel place={place()} current={place().id === current()} />
                              </button>
                              <Show when={!isPublished(place())}>
                                <button
                                  type="button"
                                  class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-ghost-line bg-ghost px-3 text-[15px] max-sm:px-2 font-semibold whitespace-nowrap text-ink transition-colors hover:bg-ghost-hover disabled:opacity-60"
                                  title={t("Publish {name}", { name: place().name })}
                                  disabled={working()}
                                  onClick={() => void publish([place().id], true)}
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
                              <PlaceLabel place={place()} current={place().id === current()} />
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
      </fieldset>
      <PlaceImportDialog
        importing={importing()}
        pins={importPins()}
        limit={placesLimit(props.premium)}
        fits={fits()}
        working={working()}
        error={error()}
        onCloseError={() => setError(null)}
        onImport={add}
        onCancel={() => {
          setError(null);
          setImporting(null);
        }}
      />
      <PlaceEditor
        session={props.session}
        page={props.page}
        readOnly={props.readOnly}
        owner={props.owner}
        places={places()}
        refresh={refresh}
        onSignOut={props.onSignOut}
        onControls={(given) => (editor = given)}
      />
    </div>
  );
}
