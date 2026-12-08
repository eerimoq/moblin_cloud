import type { JSX } from "@solidjs/web";
import { createSignal } from "solid-js";
import { accentAttributes } from "../data/remoteControl";

export default function MapSplit(props: {
  map: JSX.Element;
  accent?: string | null;
  font?: string | null;
  children: JSX.Element;
}) {
  const [collapsed, setCollapsed] = createSignal(false);

  let touched = 0;

  const follow = (aside: HTMLElement) => {
    if (aside.scrollTop > 40) {
      setCollapsed(true);
    } else if (aside.scrollTop <= 0 && aside.scrollHeight > aside.clientHeight) {
      setCollapsed(false);
    }
  };

  const pull = (aside: HTMLElement, down: boolean) => {
    if (down && aside.scrollTop <= 0) {
      setCollapsed(false);
    }
  };

  return (
    <div
      {...accentAttributes(props.accent)}
      data-font={props.font ?? undefined}
      class="flex h-dvh flex-col lg:flex-row"
    >
      <div
        class={[
          "shrink-0 transition-[height] duration-200 lg:h-auto lg:flex-1 lg:transition-none",
          collapsed() ? "h-[18dvh]" : "h-[45dvh]",
        ]}
        onPointerDown={() => setCollapsed(false)}
      >
        {props.map}
      </div>
      <aside
        class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto border-t-[1.5px] border-line bg-page lg:order-first lg:w-[480px] lg:flex-none lg:border-t-0 lg:border-r-[1.5px] xl:w-[560px]"
        onScroll={(event) => follow(event.currentTarget)}
        onWheel={(event) => pull(event.currentTarget, event.deltaY < 0)}
        onTouchStart={(event) => (touched = event.touches[0].clientY)}
        onTouchMove={(event) => pull(event.currentTarget, event.touches[0].clientY - touched > 10)}
      >
        {props.children}
      </aside>
    </div>
  );
}
