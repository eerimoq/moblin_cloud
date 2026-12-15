import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, onSettled, Show } from "solid-js";
import { accentAttributes } from "../data/remoteControl";
import { t } from "../i18n";
import { readStored, store } from "../storage";
import Icon from "./Icon";

const paneClass = "flex flex-col gap-5 lg:min-h-0 lg:overflow-y-auto lg:[scrollbar-gutter:stable]";
const mapHeight = "35svh";

export default function MapSplit(props: {
  map: JSX.Element;
  accent?: string | null;
  font?: string | null;
  covered?: boolean;
  over?: JSX.Element;
  children: JSX.Element;
}) {
  let map!: HTMLDivElement;
  const [mapGone, setMapGone] = createSignal(false);
  const [pinned, setPinned] = createSignal(readStored("mapPinned") === "1");
  let listScroll = 0;

  createEffect(pinned, (pinned) => {
    document.documentElement.style.scrollPaddingTop = pinned ? mapHeight : "";
    return () => {
      document.documentElement.style.scrollPaddingTop = "";
    };
  });

  createEffect(
    () => props.covered ?? false,
    (covered) => {
      if (covered) {
        listScroll = scrollY;
        scrollTo({ top: 0, behavior: "instant" });
      } else {
        scrollTo({ top: listScroll, behavior: "instant" });
      }
    },
    { defer: true },
  );

  onSettled(() => {
    const observer = new IntersectionObserver(([entry]) => setMapGone(!entry.isIntersecting));
    observer.observe(map);
    return () => observer.disconnect();
  });

  return (
    <div
      {...accentAttributes(props.accent)}
      data-font={props.font ?? undefined}
      class="flex min-h-dvh flex-col lg:h-dvh lg:flex-row"
      style={{ "--map-height": mapHeight }}
    >
      <div
        ref={(element) => (map = element)}
        class={`relative h-(--map-height) shrink-0 lg:h-auto lg:flex-1 ${pinned() ? "max-lg:sticky max-lg:top-0 max-lg:z-10" : ""}`}
      >
        {props.map}
        <button
          type="button"
          class="absolute bottom-3 left-3 inline-flex size-8 items-center justify-center rounded-full border-[1.5px] border-line bg-card text-ink shadow-md transition-colors hover:bg-ghost-hover aria-pressed:border-leaf aria-pressed:bg-leaf aria-pressed:text-page lg:hidden"
          title={t("Keep the map on screen")}
          aria-label={t("Keep the map on screen")}
          aria-pressed={pinned() ? "true" : "false"}
          onClick={() => {
            const next = !pinned();
            store("mapPinned", next ? "1" : null);
            setPinned(next);
          }}
        >
          <Icon name="pin" class="size-4 shrink-0" />
        </button>
      </div>
      <aside class="relative flex grow flex-col border-t-[1.5px] border-line bg-page lg:order-first lg:min-h-0 lg:w-[480px] lg:flex-none lg:border-t-0 lg:border-r-[1.5px] xl:w-[560px]">
        <div
          class={`${paneClass} ${props.covered ? "max-lg:invisible max-lg:h-0 max-lg:overflow-hidden" : "grow"} lg:flex-1`}
          inert={props.covered}
        >
          {props.children}
        </div>
        <Show when={props.covered}>
          <div class={`${paneClass} grow bg-page lg:absolute lg:inset-0`}>{props.over}</div>
        </Show>
      </aside>
      <Show when={mapGone()}>
        <button
          type="button"
          class="fixed top-5 right-5 z-[1000] inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-line bg-card px-4 py-2 text-[15px] font-semibold text-ink shadow-md transition-colors hover:bg-ghost-hover lg:hidden"
          onClick={() => scrollTo({ top: 0, behavior: "smooth" })}
        >
          <Icon name="map" class="size-4 shrink-0 text-leaf" />
          {t("Map")}
        </button>
      </Show>
    </div>
  );
}
