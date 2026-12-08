import type { JSX } from "@solidjs/web";
import { accentAttributes } from "../data/remoteControl";

export default function MapSplit(props: {
  map: JSX.Element;
  accent?: string | null;
  font?: string | null;
  children: JSX.Element;
}) {
  return (
    <div
      {...accentAttributes(props.accent)}
      data-font={props.font ?? undefined}
      class="flex h-dvh flex-col lg:flex-row"
    >
      <div class="h-[35dvh] shrink-0 lg:h-auto lg:flex-1">{props.map}</div>
      <aside class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto [scrollbar-gutter:stable] border-t-[1.5px] border-line bg-page lg:order-first lg:w-[480px] lg:flex-none lg:border-t-0 lg:border-r-[1.5px] xl:w-[560px]">
        {props.children}
      </aside>
    </div>
  );
}
