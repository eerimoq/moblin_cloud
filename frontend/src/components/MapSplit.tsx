import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { accentAttributes } from "../data/remoteControl";

const paneClass =
  "flex min-h-0 flex-col gap-5 overflow-y-auto scroll-pt-16 [scrollbar-gutter:stable]";

export default function MapSplit(props: {
  map: JSX.Element;
  accent?: string | null;
  font?: string | null;
  covered?: boolean;
  over?: JSX.Element;
  corner?: JSX.Element;
  children: JSX.Element;
}) {
  return (
    <div
      {...accentAttributes(props.accent)}
      data-font={props.font ?? undefined}
      class="flex h-dvh flex-col lg:flex-row"
    >
      <div class="h-[35dvh] shrink-0 lg:h-auto lg:flex-1">{props.map}</div>
      <aside class="relative flex min-h-0 flex-1 flex-col border-t border-line bg-page lg:order-first lg:w-[480px] lg:flex-none lg:border-t-0 lg:border-r xl:w-[560px]">
        <div class={`${paneClass} flex-1`} inert={props.covered}>
          {props.children}
        </div>
        <Show when={props.covered}>
          <div class={`${paneClass} absolute inset-0 bg-page`}>{props.over}</div>
        </Show>
        {props.corner}
      </aside>
    </div>
  );
}
