import { createEffect, createSignal, For, Show } from "solid-js";
import { placeLinksLimit, type PlaceLink } from "../data/places";
import { t } from "../i18n";
import Icon from "./Icon";
import { ghostButtonClass, inputClass, labelClass } from "./PageParts";
import { PlaceAttachment } from "./PlaceCard";

export function LinkPreview(props: { link: string }) {
  const [shown, setShown] = createSignal("");

  createEffect(
    () => props.link,
    (link) => {
      const timer = setTimeout(() => setShown(link), shown() === "" ? 0 : 600);
      return () => clearTimeout(timer);
    },
  );

  return <PlaceAttachment link={shown()} />;
}

export default function PlaceLinksField(props: {
  links: PlaceLink[];
  onChange: (links: PlaceLink[]) => void;
}) {
  const [dragging, setDragging] = createSignal<number | null>(null);
  const [dropAt, setDropAt] = createSignal<number | null>(null);

  const change = (index: number, changes: Partial<PlaceLink>) =>
    props.onChange(props.links.map((link, at) => (at === index ? { ...link, ...changes } : link)));

  const move = (from: number, to: number) => {
    const moved = [...props.links];
    moved.splice(to, 0, ...moved.splice(from, 1));
    props.onChange(moved);
  };

  return (
    <fieldset class="flex flex-col gap-3">
      <legend class={`mb-2 ${labelClass}`}>{t("Links (optional)")}</legend>
      <span class="text-sm text-muted">
        {t("Videos, clips and images are shown on your travel page, anything else as a link.")}
      </span>
      <For keyed={false} each={props.links}>
        {(link, index) => (
          <div
            class={[
              "relative flex items-start gap-3 rounded-2xl transition-opacity",
              {
                "opacity-35 outline-2 outline-dashed outline-offset-4 outline-leaf":
                  dragging() === index,
              },
            ]}
            onDragOver={(event) => {
              if (dragging() !== null) {
                event.preventDefault();
                setDropAt(index);
              }
            }}
            onDragLeave={(event) => {
              if (
                dropAt() === index &&
                !event.currentTarget.contains(event.relatedTarget as Node | null)
              ) {
                setDropAt(null);
              }
            }}
            onDrop={(event) => {
              const from = dragging();
              if (from === null) {
                return;
              }
              event.preventDefault();
              setDragging(null);
              setDropAt(null);
              if (from !== index) {
                move(from, index);
              }
            }}
          >
            <Show when={dropAt() === index && dragging() !== null && dragging() !== index}>
              <span
                class={[
                  "pointer-events-none absolute inset-x-0 h-1 rounded-full bg-leaf",
                  (dragging() ?? 0) > index ? "-top-2" : "-bottom-2",
                ]}
              />
            </Show>
            <Show when={props.links.length > 1}>
              <span
                class="flex w-6 shrink-0 cursor-grab items-center justify-center self-stretch text-muted hover:text-ink active:cursor-grabbing"
                draggable="true"
                onDragStart={(event) => {
                  setDragging(index);
                  event.dataTransfer?.setData("text/plain", link().url);
                  const row = event.currentTarget.parentElement;
                  if (row) {
                    const box = row.getBoundingClientRect();
                    event.dataTransfer?.setDragImage(
                      row,
                      event.clientX - box.left,
                      event.clientY - box.top,
                    );
                  }
                }}
                onDragEnd={() => {
                  setDragging(null);
                  setDropAt(null);
                }}
              >
                <Icon name="menu" class="size-5" />
              </span>
            </Show>
            <div class="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:gap-3">
              <div class="flex min-w-0 flex-1 flex-col gap-2">
                <input
                  type="url"
                  required
                  pattern="https://.+"
                  maxlength={500}
                  value={link().url}
                  onInput={(event) => change(index, { url: event.currentTarget.value })}
                  placeholder="https://"
                  aria-label={t("Link {number}", { number: index + 1 })}
                  class={inputClass}
                />
                <input
                  type="text"
                  maxlength={100}
                  value={link().description ?? ""}
                  onInput={(event) => change(index, { description: event.currentTarget.value })}
                  placeholder={t("Description (optional)")}
                  aria-label={t("Description of link {number}", { number: index + 1 })}
                  class={inputClass}
                />
              </div>
              <div class="flex w-52 max-w-full shrink-0 flex-col justify-center text-center [&_figure]:items-center [&_iframe]:rounded-xl [&_img]:max-h-28 [&_img]:w-auto [&_img]:max-w-full [&_img]:rounded-xl">
                <LinkPreview link={link().url} />
              </div>
            </div>
            <button
              type="button"
              class="flex size-10 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-ghost hover:text-ink"
              aria-label={t("Remove link {number}", { number: index + 1 })}
              onClick={() => props.onChange(props.links.filter((_, at) => at !== index))}
            >
              <Icon name="close" class="size-5" />
            </button>
          </div>
        )}
      </For>
      <div>
        <button
          type="button"
          class={ghostButtonClass}
          disabled={props.links.length >= placeLinksLimit}
          onClick={() => props.onChange([...props.links, { url: "" }])}
        >
          {t("Add link")}
        </button>
      </div>
    </fieldset>
  );
}
