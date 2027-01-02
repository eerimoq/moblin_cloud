import { createMemo, createSignal, For, onSettled, Show } from "solid-js";
import { mapTile, mapTiles } from "../../data/links";
import { fitting, stillTiles, viewAround } from "../../data/mapView";
import {
  privacyRegionBounds,
  privacyRegionOf,
  type SettingsPrivacyRegion,
} from "../../data/moblinLocationSettings";
import { t } from "../../i18n";
import { ButtonRow } from "../sceneEditor/Form";
import Modal from "../Modal";
import NoMap from "../NoMap";
import { buttonClass, ghostButtonClass } from "../PageParts";
import { zoomBar } from "../placeZoom";

type Area = Omit<SettingsPrivacyRegion, "id">;

export default function PrivacyRegionMap(props: {
  region: SettingsPrivacyRegion;
  disabled: boolean;
  onChange: (area: Area) => void;
}) {
  let dialog: HTMLDialogElement | undefined;
  const [open, setOpen] = createSignal(false);
  const [moved, setMoved] = createSignal<Area | null>(null);
  const tiles = createMemo(() => stillTiles(privacyRegionBounds(props.region), 360, 270));

  return (
    <>
      <div
        class="relative aspect-[4/3] w-full overflow-hidden bg-[#e9e7df]"
        role="img"
        aria-label={t("Privacy region")}
      >
        <For each={tiles()}>
          {(tile) => (
            <img
              src={mapTile(tile.z, tile.x, tile.y)}
              alt=""
              loading="lazy"
              draggable={false}
              class="absolute max-w-none"
              style={{
                left: `${tile.left}%`,
                top: `${tile.top}%`,
                width: `${tile.width}%`,
                height: `${tile.height}%`,
              }}
            />
          )}
        </For>
        <span class="absolute right-0 bottom-0 bg-white/70 px-1 text-[11px] text-[#333]">
          {mapTiles().attribution ?? "© OpenStreetMap contributors"}
        </span>
      </div>
      <ButtonRow
        label={t("Change location")}
        disabled={props.disabled}
        onClick={() => {
          setMoved(null);
          dialog?.showModal();
          setOpen(true);
        }}
      />
      <Modal
        ref={(element) => (dialog = element)}
        class="max-w-3xl overflow-hidden p-0"
        onClose={() => setOpen(false)}
      >
        <Show when={open()}>
          <LiveRegion region={props.region} onMove={setMoved} />
        </Show>
        <div class="flex flex-wrap justify-end gap-3 px-4 py-4 sm:px-5">
          <button type="button" class={ghostButtonClass} onClick={() => dialog?.close()}>
            {t("Cancel")}
          </button>
          <button
            type="button"
            class={buttonClass}
            disabled={moved() === null || props.disabled}
            onClick={() => {
              const area = moved();
              if (area) {
                props.onChange(area);
              }
              dialog?.close();
            }}
          >
            {t("Save")}
          </button>
        </div>
      </Modal>
    </>
  );
}

function LiveRegion(props: { region: SettingsPrivacyRegion; onMove: (area: Area) => void }) {
  let container!: HTMLDivElement;
  const [failed, setFailed] = createSignal(false);

  onSettled(() => {
    let left = false;
    let stop: (() => void) | undefined;
    import("../mapEngine")
      .then(({ createMap }) => {
        if (left) {
          return;
        }
        const wanted = () =>
          fitting(privacyRegionBounds(props.region), container.clientWidth, container.clientHeight);
        const { centre, zoom } = wanted();
        const map = createMap(container, t("Privacy region"), {
          center: [centre.longitude, centre.latitude],
          zoom: zoom - 1,
        });
        zoomBar(map, []);
        let moved = false;
        let resizing = false;
        map.on("moveend", () => {
          if (resizing) {
            return;
          }
          moved = true;
          const { lat, lng } = map.getCenter();
          props.onMove(
            privacyRegionOf(
              viewAround(
                { latitude: lat, longitude: lng },
                map.getZoom() + 1,
                container.clientWidth,
                container.clientHeight,
              ),
            ),
          );
        });
        const observer = new ResizeObserver(() => {
          resizing = true;
          map.resize();
          if (!moved) {
            const { centre, zoom } = wanted();
            map.jumpTo({ center: [centre.longitude, centre.latitude], zoom: zoom - 1 });
          }
          resizing = false;
          map.redraw();
        });
        observer.observe(container);
        stop = () => {
          observer.disconnect();
          map.remove();
        };
      })
      .catch(() => !left && setFailed(true));
    return () => {
      left = true;
      stop?.();
    };
  });

  return (
    <div
      ref={(element) => (container = element)}
      class="place-map relative isolate aspect-[4/3] max-h-[70dvh] w-full"
      role="application"
      aria-label={t("Privacy region")}
    >
      <Show when={failed()}>
        <NoMap />
      </Show>
    </div>
  );
}
