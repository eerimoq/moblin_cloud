import { For } from "solid-js";
import { t } from "../i18n";

export default function PlaceTags(props: {
  tags: string[];
  selected?: string[];
  onPick: (tag: string) => void;
}) {
  return (
    <ul class="flex flex-wrap gap-1.5" aria-label={t("Tags")}>
      <For each={props.tags}>
        {(tag) => (
          <li class="min-w-0">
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
