import { createEffect, createSignal, For, Show } from "solid-js";
import { dateText, undatedCount, type PlaceDetails } from "../data/places";
import type { Pin } from "../data/places";
import { language, t } from "../i18n";
import Icon from "./Icon";
import Modal from "./Modal";
import { buttonClass, ghostButtonClass, Notice } from "./PageParts";
import PlaceMap from "./PlaceMap";

export type Importing = {
  file: string;
  places: PlaceDetails[];
  duplicates: number;
  shapes: number;
  unnamed: number;
};

export default function PlaceImportDialog(props: {
  importing: Importing | null;
  pins: Pin[];
  limit: number;
  fits: boolean;
  working: boolean;
  error: string | null;
  onCloseError: () => void;
  onImport: (published: boolean) => void;
  onCancel: () => void;
}) {
  let dialog: HTMLDialogElement | undefined;
  const [open, setOpen] = createSignal(false);
  const [published, setPublished] = createSignal(false);

  const cancel = () => {
    if (!props.working) {
      props.onCancel();
    }
  };

  createEffect(
    () => props.importing !== null,
    (shown) => {
      if (!shown) {
        dialog?.close();
      } else if (dialog && !dialog.open) {
        setPublished(false);
        dialog.showModal();
        setOpen(true);
      }
    },
  );

  return (
    <Modal
      ref={(element) => (dialog = element)}
      class="max-w-3xl overflow-hidden p-0"
      onCancel={cancel}
      onClose={() => setOpen(false)}
    >
      <Show when={props.importing}>
        {(current) => (
          <div class="flex max-h-[calc(100dvh-1rem)] flex-col sm:max-h-[calc(100dvh-2rem)]">
            <div class="flex h-16 shrink-0 items-center gap-3 border-b border-line pr-2 pl-4 sm:pr-3 sm:pl-6">
              <h2 class="min-w-0 flex-1 truncate text-lg font-bold">{t("Import KML or KMZ")}</h2>
              <button
                type="button"
                aria-label={t("Close")}
                class="flex size-10 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-ghost hover:text-ink"
                onClick={cancel}
              >
                <Icon name="close" class="size-5" />
              </button>
            </div>
            <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
              <Show when={open() && props.pins.length > 0}>
                <PlaceMap
                  places={props.pins}
                  selected={null}
                  onSelect={() => {}}
                  fitZoom={12}
                  showable={{ places: props.pins, title: t("Show the places to import") }}
                  label={t("Map")}
                  class="h-64 shrink-0 overflow-hidden rounded-2xl border border-line sm:h-80"
                />
              </Show>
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
              <Show when={!props.fits}>
                <Notice status>
                  {t("A map holds at most {count} places, so these don't fit.", {
                    count: props.limit,
                  })}
                </Notice>
              </Show>
              <Show when={current().places.length > 0}>
                <ul class="flex flex-col divide-y divide-line">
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
            </div>
            <div class="flex shrink-0 flex-col gap-3 border-t border-line px-4 py-4 sm:px-6">
              <Show when={props.error}>
                {(text) => (
                  <Notice status onClose={props.onCloseError}>
                    {text()}
                  </Notice>
                )}
              </Show>
              <Show when={current().places.length > 0 && props.fits}>
                <label class="flex items-start gap-3 text-ink-2">
                  <input
                    type="checkbox"
                    checked={published()}
                    disabled={props.working}
                    onChange={(event) => setPublished(event.currentTarget.checked)}
                    class="mt-0.5 size-5 shrink-0 accent-moss"
                  />
                  <span class="flex min-w-0 flex-col">
                    <span>{t("Publish the places")}</span>
                    <span class="text-[15px] text-muted">
                      {published()
                        ? t("The places are put on your map and the shared map at once.")
                        : t("The places are not on any map until you publish them.")}
                    </span>
                    <Show when={published() && undatedCount(current().places) > 0}>
                      <span class="text-[15px] text-amber-ink">
                        {undatedCount(current().places) === 1
                          ? t("1 place without a date is added without being published.")
                          : t("{count} places without a date are added without being published.", {
                              count: undatedCount(current().places),
                            })}
                      </span>
                    </Show>
                  </span>
                </label>
              </Show>
              <div class="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  class={buttonClass}
                  disabled={props.working || current().places.length === 0 || !props.fits}
                  onClick={() => props.onImport(published())}
                >
                  {t("Import")}
                </button>
                <button type="button" class={ghostButtonClass} onClick={cancel}>
                  {t("Cancel")}
                </button>
              </div>
            </div>
          </div>
        )}
      </Show>
    </Modal>
  );
}
