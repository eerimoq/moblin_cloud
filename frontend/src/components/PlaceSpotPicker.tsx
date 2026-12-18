import { createEffect, createMemo, createSignal, Show } from "solid-js";
import { spotId, type PlaceSpot, type Spot } from "../data/places";
import { t } from "../i18n";
import Modal from "./Modal";
import { buttonClass, ghostButtonClass } from "./PageParts";
import PlaceMap from "./PlaceMap";
import type { Pin } from "../data/places";
import { spotName, type Locating } from "./PlaceSpotsField";

export default function PlaceSpotPicker(props: {
  place: Spot & { name: string };
  spots: PlaceSpot[];
  locating: Locating;
  onPut: (index: number | "new", latitude: number, longitude: number) => void;
  onClose: () => void;
}) {
  let dialog: HTMLDialogElement | undefined;
  const [open, setOpen] = createSignal(false);
  const [picked, setPicked] = createSignal<Spot | null>(null);

  const pins = createMemo((): Pin[] => {
    const at = picked();
    const locating = props.locating;
    const added = props.spots.length;
    return [
      {
        id: "place",
        latitude: props.place.latitude,
        longitude: props.place.longitude,
        name: props.place.name,
      },
      ...props.spots.map((spot, index) => ({
        id: spotId(index),
        latitude: index === locating && at ? at.latitude : spot.latitude,
        longitude: index === locating && at ? at.longitude : spot.longitude,
        name: spotName(spot, index),
        spot: true,
        marked: index === locating,
        fixed: index !== locating,
      })),
      ...(locating === "new" && at
        ? [
            {
              id: spotId(added),
              ...at,
              name: spotName(at, added),
              spot: true,
              marked: true,
            },
          ]
        : []),
    ];
  });

  createEffect(
    () => props.locating,
    (locating) => {
      if (locating === null) {
        dialog?.close();
      } else if (dialog && !dialog.open) {
        setPicked(null);
        dialog.showModal();
        setOpen(true);
      }
    },
  );

  return (
    <Modal
      ref={(element) => (dialog = element)}
      class="max-w-3xl overflow-hidden p-0"
      onClose={() => {
        setOpen(false);
        props.onClose();
      }}
    >
      <div class="flex flex-col">
        <p class="px-4 py-4 text-[15px] text-ink-2 sm:px-5" aria-live="polite">
          {props.locating === "new"
            ? t("Click the map to put the spot there. Drag its pin to adjust.")
            : t("Click the map or drag the pin to move the spot.")}
        </p>
        <Show when={open()}>
          <PlaceMap
            places={pins()}
            selected={null}
            onSelect={() => {}}
            onPick={(latitude, longitude) => setPicked({ latitude, longitude })}
            onMove={(_, latitude, longitude) => setPicked({ latitude, longitude })}
            movable
            fitZoom={15}
            label={t("Map")}
            class="h-[60dvh]"
          />
        </Show>
        <div class="flex flex-wrap justify-end gap-3 px-4 py-4 sm:px-5">
          <button type="button" class={ghostButtonClass} onClick={() => dialog?.close()}>
            {t("Cancel")}
          </button>
          <button
            type="button"
            class={buttonClass}
            disabled={picked() === null}
            onClick={() => {
              const at = picked();
              const locating = props.locating;
              if (at && locating !== null) {
                props.onPut(locating, at.latitude, at.longitude);
              }
            }}
          >
            {t("Use this location")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
