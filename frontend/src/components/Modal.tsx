import { For } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Portal, render } from "@solidjs/web";
import { postRickRoll, readSession } from "../data/account";
import { links } from "../data/links";
import { t } from "../i18n";
import { ghostButtonClass } from "./PageParts";

export default function Modal(props: {
  ref: (dialog: HTMLDialogElement) => void;
  onClose?: () => void;
  onCancel?: () => void;
  class?: string;
  children: JSX.Element;
}) {
  let dialog: HTMLDialogElement | undefined;
  return (
    <Portal>
      <dialog
        autofocus
        ref={(element) => {
          dialog = element;
          props.ref(element);
        }}
        class={[
          "m-auto max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] overflow-x-hidden outline-none overscroll-contain rounded-2xl border border-line bg-card text-ink backdrop:bg-black/60 sm:max-h-[calc(100dvh-2rem)] sm:w-[calc(100%-2rem)]",
          props.class ?? "max-w-md p-5 sm:p-8",
        ]}
        onClick={(event) => {
          if (event.target !== dialog) {
            return;
          }
          if (props.onCancel) {
            props.onCancel();
          } else {
            dialog?.close();
          }
        }}
        onCancel={(event) => {
          if (props.onCancel) {
            event.preventDefault();
            props.onCancel();
          }
        }}
        onClose={() => props.onClose?.()}
      >
        {props.children}
      </dialog>
    </Portal>
  );
}

export function ask(text: string, action: string): Promise<boolean> {
  return new Promise((resolve) => {
    const container = document.createElement("div");
    document.body.append(container);
    let dialog: HTMLDialogElement | undefined;
    let confirmed = false;
    const dispose = render(
      () => (
        <Modal
          ref={(element) => (dialog = element)}
          onClose={() => {
            dispose();
            container.remove();
            resolve(confirmed);
          }}
        >
          <div class="flex flex-col gap-6">
            <p class="text-[17px] text-ink-2">{text}</p>
            <div class="flex flex-wrap justify-end gap-3">
              <button type="button" class={ghostButtonClass} onClick={() => dialog?.close()}>
                {t("Cancel")}
              </button>
              <button
                type="button"
                class={[
                  ghostButtonClass,
                  "border-danger-line! bg-danger-bg! text-danger! hover:bg-danger-line!",
                ]}
                onClick={() => {
                  confirmed = true;
                  dialog?.close();
                }}
              >
                {action}
              </button>
            </div>
          </div>
        </Modal>
      ),
      container,
    );
    dialog?.showModal();
  });
}

export function choose(title: string, actions: string[]): Promise<number | null> {
  return new Promise((resolve) => {
    const container = document.createElement("div");
    document.body.append(container);
    let dialog: HTMLDialogElement | undefined;
    let chosen: number | null = null;
    const dispose = render(
      () => (
        <Modal
          ref={(element) => (dialog = element)}
          onClose={() => {
            dispose();
            container.remove();
            resolve(chosen);
          }}
        >
          <div class="flex flex-col gap-6">
            <p class="text-[17px] text-ink-2">{title}</p>
            <div class="flex flex-wrap justify-end gap-3">
              <button type="button" class={ghostButtonClass} onClick={() => dialog?.close()}>
                {t("Cancel")}
              </button>
              <For each={actions}>
                {(action, index) => (
                  <button
                    type="button"
                    class={[
                      ghostButtonClass,
                      "border-danger-line! bg-danger-bg! text-danger! hover:bg-danger-line!",
                    ]}
                    onClick={() => {
                      chosen = index();
                      dialog?.close();
                    }}
                  >
                    {action}
                  </button>
                )}
              </For>
            </div>
          </div>
        </Modal>
      ),
      container,
    );
    dialog?.showModal();
  });
}

export function rickRoll(page: string) {
  const session = readSession();
  if (session) {
    postRickRoll(session, page).catch(() => {});
  }
  if (
    "ontouchend" in document &&
    /AppleWebKit/.test(navigator.userAgent) &&
    !/Android/.test(navigator.userAgent)
  ) {
    window.open(links.rickRoll, "_blank", "noopener");
    return;
  }
  const container = document.createElement("div");
  document.body.append(container);
  let dialog: HTMLDialogElement | undefined;
  const dispose = render(
    () => (
      <Modal
        ref={(element) => (dialog = element)}
        class="max-w-3xl overflow-hidden p-0"
        onClose={() => {
          dispose();
          container.remove();
        }}
      >
        <iframe
          src={links.rickRollEmbed}
          title="Rick Astley - Never Gonna Give You Up"
          class="aspect-video w-full"
          allow="autoplay; fullscreen"
          referrerpolicy="strict-origin-when-cross-origin"
        />
      </Modal>
    ),
    container,
  );
  dialog?.showModal();
}
