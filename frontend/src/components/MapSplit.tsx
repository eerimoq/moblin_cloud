import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { accentAttributes } from "../data/remoteControl";

const paneClass = "flex min-h-0 flex-col gap-5 overflow-y-auto [scrollbar-gutter:stable]";

export default function MapSplit(props: {
  map: JSX.Element;
  accent?: string | null;
  font?: string | null;
  covered?: boolean;
  over?: JSX.Element;
  children: JSX.Element;
}) {
  return (
    <div
      {...accentAttributes(props.accent)}
      data-font={props.font ?? undefined}
      class="flex h-dvh flex-col lg:flex-row"
    >
      <div class="aspect-[4/3] max-h-[50dvh] shrink-0 lg:aspect-auto lg:max-h-none lg:flex-1">{props.map}</div>
      <aside class="relative flex min-h-0 flex-1 flex-col border-t-[1.5px] border-line bg-page lg:order-first lg:w-[480px] lg:flex-none lg:border-t-0 lg:border-r-[1.5px] xl:w-[560px]">
        <div class={`${paneClass} flex-1`} inert={props.covered}>
          {props.children}
        </div>
        <Show when={props.covered}>
          <div class={`${paneClass} absolute inset-0 bg-page`}>{props.over}</div>
        </Show>
      </aside>
    </div>
  );
}
