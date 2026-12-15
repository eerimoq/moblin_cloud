import { For, Show } from "solid-js";
import { t } from "../i18n";

export default function PlaceTags(props: {
  tags: string[];
  selected?: string[];
  active?: string;
  row?: boolean;
  onPick: (tag: string) => void;
}) {
  const picked = (tag: string) => props.selected?.includes(tag) ?? false;
  const button = (tag: string) => (
    <button
      type="button"
      aria-pressed={picked(tag) ? "true" : "false"}
      data-active={props.active === tag ? "" : undefined}
      class="max-w-full truncate rounded-full border-[1.5px] border-line px-3 py-1 text-[15px] font-semibold text-ink-2 transition-colors hover:text-ink data-active:border-ink-2 data-active:text-ink aria-pressed:border-leaf aria-pressed:bg-ghost aria-pressed:text-ink"
      onClick={() => props.onPick(tag)}
    >
      {tag}
    </button>
  );
  const tags = () => (
    <ul
      class={[
        "flex flex-wrap gap-1.5",
        {
          "min-w-0 flex-1 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:mask-r-from-[calc(100%-2.5rem)] max-sm:pr-10 max-sm:[scrollbar-width:thin] max-sm:pointer-coarse:[scrollbar-width:none]":
            props.row,
        },
      ]}
      aria-label={t("Tags")}
    >
      <For each={props.tags}>
        {(tag) => (
          <li
            class={[
              "min-w-0",
              {
                "max-sm:max-w-60 max-sm:shrink-0": props.row,
                "max-sm:hidden": props.row && picked(tag),
              },
            ]}
          >
            {button(tag)}
          </li>
        )}
      </For>
    </ul>
  );
  return (
    <Show when={props.row} fallback={tags()}>
      <div class="flex gap-1.5">
        <Show when={props.tags.some(picked)}>
          <ul
            class="flex max-w-1/2 shrink-0 gap-1.5 overflow-x-auto [scrollbar-width:none] sm:hidden"
            aria-label={t("Tags")}
          >
            <For each={props.tags.filter(picked)}>
              {(tag) => <li class="max-w-40 min-w-0 shrink-0">{button(tag)}</li>}
            </For>
          </ul>
        </Show>
        {tags()}
      </div>
    </Show>
  );
}
