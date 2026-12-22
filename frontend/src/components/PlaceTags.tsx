import { createEffect, createSignal, For, Show } from "solid-js";
import { t } from "../i18n";
import Icon from "./Icon";

const rowsOf = (widths: number[], room: number, first: number) => {
  let rows = 1;
  let used = 0;
  for (const width of widths) {
    if (used > 0 && used + 6 + width > (rows === 1 ? first : room)) {
      rows += 1;
      used = width;
    } else {
      used += (used > 0 ? 6 : 0) + width;
    }
  }
  return rows;
};

export default function PlaceTags(props: {
  tags: string[];
  selected?: string[];
  active?: string;
  row?: boolean;
  all?: boolean;
  onPick: (tag: string) => void;
}) {
  const picked = (tag: string) => props.selected?.includes(tag) ?? false;
  const [fitting, setFitting] = createSignal(Infinity);
  const [open, setOpen] = createSignal(false);
  let list: HTMLUListElement | undefined;
  const folded = (tag: string, at: number) =>
    props.row === true && !props.all && !open() && at >= fitting() && !picked(tag);
  const more = () => props.tags.some((tag, at) => at >= fitting() && !picked(tag));

  createEffect(
    () => ({ tags: props.tags, kept: props.tags.map(picked), row: props.row }),
    ({ tags, kept, row }) => {
      const element = list;
      if (!row || !element) {
        return;
      }
      let current = true;
      const measure = () => {
        if (!current) {
          return;
        }
        const widths = [...element.children]
          .slice(-tags.length)
          .map((item) => item.getBoundingClientRect().width);
        const room = element.parentElement?.clientWidth ?? 0;
        let count = tags.length;
        if (rowsOf(widths, room, room) > 2) {
          do {
            count -= 1;
          } while (
            count > 0 &&
            rowsOf(
              widths.filter((_, at) => at < count || kept[at]),
              room,
              room - 47,
            ) > 2
          );
        }
        setFitting(count);
      };
      const observer = new ResizeObserver(measure);
      observer.observe(element.parentElement ?? element);
      void document.fonts.ready.then(measure);
      return () => {
        current = false;
        observer.disconnect();
      };
    },
  );

  const button = (tag: string) => (
    <button
      type="button"
      aria-pressed={picked(tag) ? "true" : "false"}
      data-active={props.active === tag ? "" : undefined}
      class="max-w-full truncate rounded-full border border-line px-3 py-1 text-[15px] font-semibold text-ink-2 transition-colors hover:text-ink data-active:border-ink-2 data-active:text-ink aria-pressed:border-leaf aria-pressed:bg-ghost aria-pressed:text-ink"
      onClick={() => props.onPick(tag)}
    >
      {tag}
    </button>
  );
  const tags = () => (
    <ul
      ref={(element) => (list = element)}
      class={[
        "relative flex flex-wrap gap-1.5",
        {
          "min-w-0 flex-1 sm:-mr-1.5 sm:-mb-1.5 sm:block max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:mask-r-from-[calc(100%-2.5rem)] max-sm:pr-10 max-sm:[scrollbar-width:thin] max-sm:pointer-coarse:[scrollbar-width:none]":
            props.row,
        },
      ]}
      aria-label={t("Tags")}
    >
      <Show when={props.row && !props.all && more()}>
        <li class="float-right mr-1.5 max-sm:hidden">
          <button
            type="button"
            title={open() ? undefined : t("Show more")}
            aria-label={t("Show more")}
            aria-expanded={open() ? "true" : "false"}
            class="block rounded-full bg-ghost px-3 py-2 text-ink-2 transition-colors hover:text-ink"
            onClick={() => setOpen(!open())}
          >
            <Icon name="chevron-down" class={open() ? "size-4 rotate-180" : "size-4"} />
          </button>
        </li>
      </Show>
      <For each={props.tags}>
        {(tag, at) => (
          <li
            class={[
              "min-w-0",
              {
                "max-sm:max-w-60 max-sm:shrink-0 sm:mr-1.5 sm:mb-1.5 sm:inline-block sm:max-w-[calc(100%-0.375rem)] sm:align-top":
                  props.row,
                "max-sm:hidden": props.row && picked(tag),
                "sm:invisible sm:absolute": folded(tag, at()),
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
