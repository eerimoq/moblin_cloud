import { createSignal, createUniqueId, For, Show } from "solid-js";
import { cleanTags, tagKey, tagLength } from "../data/places";
import { t } from "../i18n";
import Icon from "./Icon";
import { inputClass, labelClass } from "./PageParts";

export default function PlaceTagsField(props: {
  label: string;
  hint: string;
  tags: string[];
  typed: string;
  full: boolean;
  suggested: string[];
  shown?: (tag: string) => string;
  tagOf: (text: string) => string | null;
  refused: (text: string) => string;
  onChange: (tags: string[], typed: string) => void;
}) {
  const inputId = createUniqueId();
  const listId = createUniqueId();
  const errorId = createUniqueId();
  const [error, setError] = createSignal("");

  const shown = (tag: string) => props.shown?.(tag) ?? tag;

  const add = (texts: string[], rest: string) => {
    const typed = texts.filter((text) => tagKey(text) !== "");
    const refused = typed.filter((text) => props.tagOf(text) === null);
    const added = typed.flatMap((text) => props.tagOf(text) ?? []);
    setError(refused.length > 0 ? props.refused(refused[0].trim()) : "");
    props.onChange(
      cleanTags([...props.tags, ...added]),
      [...refused, rest].filter((text) => text.trim() !== "").join(",") || rest,
    );
  };

  return (
    <div class="flex flex-col gap-2">
      <label for={inputId} class={labelClass}>
        {props.label}
      </label>
      <span class="text-sm text-muted">{props.hint}</span>
      <Show when={props.tags.length > 0}>
        <ul class="flex flex-wrap gap-1.5">
          <For each={props.tags}>
            {(tag) => (
              <li class="inline-flex min-w-0 items-center gap-1 rounded-full border border-line py-1 pr-1 pl-3 text-[15px] font-semibold">
                <span class="truncate">{shown(tag)}</span>
                <button
                  type="button"
                  class="flex size-6 shrink-0 items-center justify-center rounded-full text-muted hover:bg-ghost hover:text-ink"
                  aria-label={t("Remove tag {name}", { name: shown(tag) })}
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
        disabled={props.full}
        aria-invalid={error() ? "true" : "false"}
        aria-describedby={error() ? errorId : undefined}
        onInput={(event) => {
          const parts = event.currentTarget.value.split(",");
          if (parts.length > 1) {
            add(parts.slice(0, -1), parts[parts.length - 1]);
          } else {
            setError("");
            props.onChange(props.tags, parts[0]);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            add([event.currentTarget.value], "");
          }
        }}
        class={[inputClass, "aria-invalid:border-danger sm:w-60"]}
      />
      <Show when={error()}>
        <span
          id={errorId}
          role="alert"
          class="flex items-start gap-2 text-[15px] font-semibold text-danger"
        >
          <Icon name="warning" class="mt-0.5 size-5 shrink-0" />
          {error()}
        </span>
      </Show>
      <datalist id={listId}>
        <For each={props.suggested}>{(tag) => <option value={tag} />}</For>
      </datalist>
    </div>
  );
}
