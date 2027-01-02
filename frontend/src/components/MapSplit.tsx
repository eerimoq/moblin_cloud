import type { JSX } from "@solidjs/web";
import { createEffect, onSettled, Show } from "solid-js";
import { accentAttributes } from "../data/remoteControl";
import { tapButtons } from "./tapButtons";

const paneClass =
  "isolate flex flex-col gap-5 lg:min-h-0 lg:scroll-pt-16 lg:overflow-y-auto lg:[scrollbar-gutter:stable]";

export default function MapSplit(props: {
  map: JSX.Element;
  accent?: string | null;
  font?: string | null;
  covered?: boolean;
  stripped?: boolean;
  over?: JSX.Element;
  children: JSX.Element;
}) {
  let head!: HTMLDivElement;
  let left = 0;

  createEffect(
    () => props.covered === true,
    (covered, before) => {
      if (before !== undefined && covered !== before) {
        scrollTo({ top: covered ? 0 : left, behavior: "instant" });
      }
    },
  );

  onSettled(() => {
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      const { position, top } = getComputedStyle(head);
      root.style.scrollPaddingTop =
        position === "sticky" ? `${head.offsetHeight + parseFloat(top)}px` : "";
    });
    observer.observe(head);
    const stopTaps = tapButtons(head);
    const remember = () => {
      if (!props.covered) {
        left = scrollY;
      }
    };
    addEventListener("scroll", remember, { passive: true });
    return () => {
      observer.disconnect();
      stopTaps();
      root.style.scrollPaddingTop = "";
      removeEventListener("scroll", remember);
    };
  });

  return (
    <div
      {...accentAttributes(props.accent)}
      data-font={props.font ?? undefined}
      class={[
        "flex min-h-[calc(100lvh+var(--tucked))] flex-col [--strip:min(56.25vw,45svh)] [--timeline:104px] lg:h-dvh lg:min-h-dvh lg:flex-row",
        props.stripped
          ? "[--tucked:calc(var(--strip)+var(--timeline))]"
          : "[--tucked:var(--timeline)]",
      ]}
    >
      <div
        ref={(element) => (head = element)}
        class="sticky top-[calc(var(--tucked)*-1)] z-10 flex shrink-0 flex-col border-b border-line lg:relative lg:top-auto lg:z-auto lg:flex-1 lg:border-b-0"
      >
        {props.map}
      </div>
      <aside class="relative flex flex-1 flex-col border-line lg:min-h-0 bg-page lg:order-first lg:w-[480px] lg:flex-none lg:border-r xl:w-[560px]">
        <div
          class={[paneClass, "flex-1", { "max-lg:hidden": props.covered === true }]}
          inert={props.covered}
        >
          {props.children}
        </div>
        <Show when={props.covered}>
          <div class={`${paneClass} bg-page lg:absolute lg:inset-0`}>{props.over}</div>
        </Show>
      </aside>
    </div>
  );
}
