import { createUniqueId, For, Show } from "solid-js";
import { cleanTags, placeTagsLimit, tagLength } from "../data/places";
import { t } from "../i18n";
import Icon from "./Icon";
import { inputClass, labelClass } from "./PageParts";

export default function PlaceTagsField(props: {
  tags: string[];
  typed: string;
  suggested: string[];
  onChange: (tags: string[], typed: string) => void;
}) {
  const inputId = createUniqueId();
  const listId = createUniqueId();

  const add = (texts: string[], rest: string) =>
    props.onChange(cleanTags([...props.tags, ...texts]).slice(0, placeTagsLimit), rest);

  return (
    <div class="flex flex-col gap-2">
      <label for={inputId} class={labelClass}>
        {t("Tags (optional)")}
      </label>
      <span class="text-sm text-muted">
        {t("Viewers can filter places by tag. Press Enter after each tag.")}
      </span>
      <Show when={props.tags.length > 0}>
        <ul class="flex flex-wrap gap-1.5">
          <For each={props.tags}>
            {(tag) => (
              <li class="inline-flex min-w-0 items-center gap-1 rounded-full border-[1.5px] border-line py-1 pr-1 pl-3 text-[15px] font-semibold">
                <span class="truncate">{tag}</span>
                <button
                  type="button"
                  class="flex size-6 shrink-0 items-center justify-center rounded-full text-muted hover:bg-ghost hover:text-ink"
                  aria-label={t("Remove tag {name}", { name: tag })}
                  onClick={() =>
                    props.onChange(
                      props.tags.filter((other) => other !== tag),
                      props.typed,
                    )
                  }
                >
                  <Icon name="close" class="size-4" />
                </button>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <input
        id={inputId}
        type="text"
        list={listId}
        maxlength={tagLength}
        autocomplete="off"
        value={props.typed}
        disabled={props.tags.length >= placeTagsLimit}
        onInput={(event) => {
          const parts = event.currentTarget.value.split(",");
          add(parts.slice(0, -1), parts[parts.length - 1]);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            add([event.currentTarget.value], "");
          }
        }}
        class={[inputClass, "sm:w-60"]}
      />
      <datalist id={listId}>
        <For each={props.suggested}>{(tag) => <option value={tag} />}</For>
      </datalist>
    </div>
  );
}
