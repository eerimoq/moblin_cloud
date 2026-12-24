import { createMemo, For, Show } from "solid-js";
import {
  chosenPicture,
  placeLinksLimit,
  placeSpotsLimit,
  spotGroups,
  tileAt,
  withSpotLinks,
  type PlaceLink,
  type PlaceSpot,
} from "../data/places";
import { mapTiles } from "../data/links";
import { t } from "../i18n";
import Icon from "./Icon";
import { ghostButtonClass, inputClass, labelClass } from "./PageParts";
import PlaceLinksField from "./PlaceLinksField";
import type { ClipAdder, PictureChooser } from "./PlaceMediaFields";

export type Locating = number | "new" | null;

export const spotName = (spot: PlaceSpot, index: number) =>
  spot.name?.trim() || t("Spot {number}", { number: index + 1 });

function SpotTiles(props: { spot: PlaceSpot }) {
  const tiles = createMemo(() => {
    const at = tileAt(props.spot.latitude, props.spot.longitude, 15);
    const column = Math.floor(at.x);
    const row = Math.floor(at.y);
    const url = mapTiles().url;
    return [-1, 0, 1].flatMap((down) =>
      [-1, 0, 1].flatMap((right) =>
        row + down < 0 || row + down >= 32768
          ? []
          : {
              src: url
                .replace("{s}", "a")
                .replace("{r}", "")
                .replace("{z}", "15")
                .replace("{x}", String((column + right + 32768) % 32768))
                .replace("{y}", String(row + down)),
              left: `calc(50% + ${Math.round((column + right - at.x) * 256)}px)`,
              top: `calc(50% + ${Math.round((row + down - at.y) * 256)}px)`,
            },
      ),
    );
  });

  return (
    <>
      <For each={tiles()}>
        {(tile) => (
          <img
            src={tile.src}
            alt=""
            loading="lazy"
            draggable={false}
            class="absolute size-64 max-w-none"
            style={{ left: tile.left, top: tile.top }}
          />
        )}
      </For>
      <svg
        viewBox="-1 -1 26 34"
        class="absolute top-1/2 left-1/2 h-8 w-6 -translate-x-1/2 -translate-y-full text-leaf"
        aria-hidden="true"
      >
        <path
          d="M12 0C5.4 0 0 5.4 0 12c0 9 12 20 12 20s12-11 12-20C24 5.4 18.6 0 12 0z"
          fill="currentColor"
          stroke="white"
          stroke-width="1.5"
        />
        <circle cx="12" cy="12" r="4.5" fill="white" />
      </svg>
    </>
  );
}

export default function PlaceSpotsField(props: {
  spots: PlaceSpot[];
  links: PlaceLink[];
  onLinks: (links: PlaceLink[]) => void;
  clips: ClipAdder;
  picture: PictureChooser;
  onChange: (spots: PlaceSpot[]) => void;
  onRemove: (index: number) => void;
  onMove: (from: number, to: number) => void;
  onLocate: (locating: Locating) => void;
}) {
  const groups = createMemo(() => spotGroups(props.links, props.spots));

  return (
    <fieldset class="flex min-w-0 flex-col gap-3">
      <legend class={`mb-2 ${labelClass}`}>{t("Spots")}</legend>
      <span class="text-sm text-muted">
        {t(
          "Spots within the place, each with a pin and links of its own, shown when the place is opened.",
        )}
      </span>
      <For keyed={false} each={props.spots}>
        {(spot, index) => (
          <div class="flex items-start gap-3 rounded-2xl border border-ghost-line bg-ghost p-3 sm:p-4">
            <div class="flex min-w-0 flex-1 flex-col gap-2">
              <button
                type="button"
                class="relative h-28 w-full overflow-hidden rounded-2xl border border-line bg-well outline-offset-2 hover:outline-2 hover:outline-leaf"
                title={t("Change location")}
                aria-label={t("Change the location of spot {number}", { number: index + 1 })}
                onClick={() => props.onLocate(index)}
              >
                <SpotTiles spot={spot()} />
              </button>
              <label class="flex flex-col gap-2">
                <span class={labelClass}>{t("Name")}</span>
                <input
                  type="text"
                  maxlength={100}
                  value={spot().name ?? ""}
                  onInput={(event) =>
                    props.onChange(
                      props.spots.map((other, at) =>
                        at === index ? { ...other, name: event.currentTarget.value } : other,
                      ),
                    )
                  }
                  aria-label={t("Name of spot {number}", { number: index + 1 })}
                  class={inputClass}
                />
              </label>
              {props.picture(
                () => spot().picture ?? "",
                (picture) =>
                  props.onChange(
                    props.spots.map((other, at) =>
                      at === index ? { ...other, ...chosenPicture(picture, props.links) } : other,
                    ),
                  ),
                true,
              )}
              <PlaceLinksField
                nested
                clips={props.clips}
                links={groups().spots[index]?.links ?? []}
                full={props.links.length >= placeLinksLimit}
                onChange={(links) => props.onLinks(withSpotLinks(props, index, links))}
              />
            </div>
            <div class="flex shrink-0 flex-col gap-1">
              <button
                type="button"
                class="flex size-10 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-ghost-hover hover:text-ink"
                aria-label={t("Remove spot {number}", { number: index + 1 })}
                onClick={() => props.onRemove(index)}
              >
                <Icon name="close" class="size-5" />
              </button>
              <Show when={props.spots.length > 1}>
                <For each={[-1, 1]}>
                  {(step) => (
                    <button
                      type="button"
                      class="flex size-10 items-center justify-center rounded-xl text-muted hover:bg-ghost-hover hover:text-ink disabled:opacity-35"
                      title={step < 0 ? t("Move up") : t("Move down")}
                      aria-label={step < 0 ? t("Move up") : t("Move down")}
                      disabled={index + step < 0 || index + step >= props.spots.length}
                      onClick={() => props.onMove(index, index + step)}
                    >
                      <Icon name={step < 0 ? "arrow-up" : "arrow-down"} class="size-5" />
                    </button>
                  )}
                </For>
              </Show>
            </div>
          </div>
        )}
      </For>
      <button
        type="button"
        class={`w-fit ${ghostButtonClass}`}
        disabled={props.spots.length >= placeSpotsLimit}
        onClick={() => props.onLocate("new")}
      >
        {t("Add spot")}
      </button>
    </fieldset>
  );
}
