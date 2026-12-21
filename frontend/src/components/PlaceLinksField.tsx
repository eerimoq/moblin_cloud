import { createEffect, createSignal, For, Show } from "solid-js";
import type { PlaceLink } from "../data/places";
import { t } from "../i18n";
import Icon from "./Icon";
import Modal from "./Modal";
import { buttonClass, ghostButtonClass, inputClass, labelClass } from "./PageParts";
import { PlaceAttachment } from "./PlaceCard";
import type { ClipAdder } from "./PlaceMediaFields";
import { DragHandle, DropMark, rowDrag } from "./rowDrag";

function LinkPreview(props: { link: string; thumbnail?: string }) {
  const [shown, setShown] = createSignal("");

  createEffect(
    () => props.link,
    (link) => {
      const timer = setTimeout(() => setShown(link), shown() === "" ? 0 : 600);
      return () => clearTimeout(timer);
    },
  );

  return (
    <PlaceAttachment
      link={shown()}
      thumbnail={shown() === props.link ? props.thumbnail : undefined}
    />
  );
}

export default function PlaceLinksField(props: {
  links: PlaceLink[];
  full: boolean;
  clips: ClipAdder;
  nested?: boolean;
  onChange: (links: PlaceLink[]) => void;
}) {
  const change = (index: number, changes: Partial<PlaceLink>) =>
    props.onChange(
      props.links.map((link, at) =>
        at === index
          ? {
              ...link,
              ...changes,
              thumbnail: (changes.url ?? link.url) === link.url ? link.thumbnail : undefined,
            }
          : link,
      ),
    );

  let dialog: HTMLDialogElement | undefined;
  const [open, setOpen] = createSignal(false);
  const [url, setUrl] = createSignal("");
  const [description, setDescription] = createSignal("");

  const typed = (): PlaceLink | null => {
    const link = url().trim();
    const text = description().trim();
    return /^https:\/\/.+/.test(link)
      ? { url: link, ...(text ? { description: text } : {}) }
      : null;
  };

  const add = (link: PlaceLink) => {
    props.onChange([...props.links, link]);
    dialog?.close();
  };

  const addTyped = () => {
    const link = typed();
    if (link) {
      add(link);
    }
  };

  const enter = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      addTyped();
    }
  };

  const drag = rowDrag((from, to) => {
    const moved = [...props.links];
    moved.splice(to, 0, ...moved.splice(from, 1));
    props.onChange(moved);
  });

  return (
    <fieldset class="flex min-w-0 flex-col gap-3">
      <legend class={`mb-2 ${labelClass}`}>{t("Links")}</legend>
      <Show when={!props.nested}>
        <span class="text-sm text-muted">
          {t("Videos, clips and images are shown on your travel page, anything else as a link.")}
        </span>
      </Show>
      <For keyed={false} each={props.links}>
        {(link, index) => (
          <div
            class={[...drag.rowClass(index), "border border-line bg-card p-3"]}
            {...drag.row(index)}
          >
            <DropMark drag={drag} index={index} />
            <Show when={props.links.length > 1}>
              <DragHandle drag={drag} index={index} text={link().url} />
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
                <LinkPreview link={link().url} thumbnail={link().thumbnail} />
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
          disabled={props.full}
          onClick={() => {
            setUrl("");
            setDescription("");
            setOpen(true);
            dialog?.showModal();
          }}
        >
          {t("Add link")}
        </button>
      </div>
      <Modal
        ref={(element) => (dialog = element)}
        class="max-w-2xl p-5 sm:p-8"
        onClose={() => setOpen(false)}
      >
        <div class="flex flex-col gap-4">
          <h3 class="text-lg font-bold">{t("Add link")}</h3>
          <input
            type="url"
            maxlength={500}
            value={url()}
            onInput={(event) => setUrl(event.currentTarget.value)}
            onKeyDown={enter}
            placeholder="https://"
            aria-label={t("Link {number}", { number: props.links.length + 1 })}
            class={inputClass}
          />
          <input
            type="text"
            maxlength={100}
            value={description()}
            onInput={(event) => setDescription(event.currentTarget.value)}
            onKeyDown={enter}
            placeholder={t("Description (optional)")}
            aria-label={t("Description of link {number}", { number: props.links.length + 1 })}
            class={inputClass}
          />
          <Show when={open()}>{props.clips(add)}</Show>
          <div class="flex flex-wrap justify-end gap-3">
            <button type="button" class={ghostButtonClass} onClick={() => dialog?.close()}>
              {t("Cancel")}
            </button>
            <button type="button" class={buttonClass} disabled={!typed()} onClick={addTyped}>
              {t("Add link")}
            </button>
          </div>
        </div>
      </Modal>
    </fieldset>
  );
}
