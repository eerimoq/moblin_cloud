import { For } from "solid-js";
import { t } from "../i18n";

export default function PlaceTags(props: {
  tags: string[];
  selected?: string[];
  row?: boolean;
  onPick: (tag: string) => void;
}) {
  return (
    <ul
      class={[
        "flex flex-wrap gap-1.5",
        {
          "max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:mask-r-from-[calc(100%-2.5rem)] max-sm:pr-10 max-sm:[scrollbar-width:thin] max-sm:pointer-coarse:[scrollbar-width:none]":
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
                "max-sm:-order-1": props.row && props.selected?.includes(tag),
              },
            ]}
          >
            <button
              type="button"
              aria-pressed={props.selected?.includes(tag) ? "true" : "false"}
              class="max-w-full truncate rounded-full border-[1.5px] border-line px-3 py-1 text-[15px] font-semibold text-ink-2 transition-colors hover:text-ink aria-pressed:border-leaf aria-pressed:bg-ghost aria-pressed:text-ink"
              onClick={() => props.onPick(tag)}
            >
              {tag}
            </button>
          </li>
        )}
      </For>
    </ul>
  );
}
