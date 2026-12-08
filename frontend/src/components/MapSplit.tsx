import type { JSX } from "@solidjs/web";
import { createSignal } from "solid-js";
import { accentAttributes } from "../data/remoteControl";
import { t } from "../i18n";
import { readStored, store } from "../storage";

const clamp = (share: number) => Math.max(0.15, Math.min(0.8, share));

export default function MapSplit(props: {
  map: JSX.Element;
  accent?: string | null;
  font?: string | null;
  children: JSX.Element;
}) {
  const stored = parseFloat(readStored("mapSplit") ?? "");
  const [share, setShare] = createSignal(Number.isFinite(stored) ? clamp(stored) : 0.45);
  let root!: HTMLDivElement;
  let grabbed: number | null = null;

  const resize = (wanted: number) => {
    const next = clamp(wanted);
    setShare(next);
    store("mapSplit", String(next));
  };

  return (
    <div
      ref={(element) => (root = element)}
      {...accentAttributes(props.accent)}
      data-font={props.font ?? undefined}
      style={{ "--map": `${share() * 100}%` }}
      class="flex h-dvh flex-col lg:flex-row"
    >
      <div class="h-(--map) shrink-0 lg:h-auto lg:flex-1">{props.map}</div>
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label={t("Resize")}
        aria-valuemin={15}
        aria-valuemax={80}
        aria-valuenow={Math.round(share() * 100)}
        tabindex={0}
        class="relative z-10 -my-2 flex h-4 shrink-0 cursor-row-resize touch-none items-center justify-center lg:hidden"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          const box = event.currentTarget.getBoundingClientRect();
          grabbed = event.clientY - box.top - box.height / 2;
        }}
        onPointerMove={(event) => {
          if (grabbed !== null) {
            const box = root.getBoundingClientRect();
            resize((event.clientY - grabbed - box.top) / box.height);
          }
        }}
        onPointerUp={() => (grabbed = null)}
        onPointerCancel={() => (grabbed = null)}
        onKeyDown={(event) => {
          if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            resize(share() + (event.key === "ArrowUp" ? -0.05 : 0.05));
          }
        }}
      >
        <span class="absolute h-7 w-24" />
        <span class="h-1 w-9 translate-y-[9px] rounded-full bg-ink-2/40" />
      </div>
      <aside class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto [scrollbar-gutter:stable] border-t-[1.5px] border-line bg-page lg:order-first lg:w-[480px] lg:flex-none lg:border-t-0 lg:border-r-[1.5px] xl:w-[560px]">
        {props.children}
      </aside>
    </div>
  );
}
