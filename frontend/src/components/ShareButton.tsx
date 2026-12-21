import { createEffect, createSignal, Show } from "solid-js";
import { createFlash } from "../flash";
import { shareLinks } from "../data/share";
import { t } from "../i18n";
import { copyText } from "./CopyButton";
import Icon, { type IconName } from "./Icon";

const itemClass =
  "flex w-full items-center gap-3 px-4 py-2.5 text-left text-[17px] text-ink transition-colors outline-none hover:bg-ghost focus-visible:bg-ghost";

export default function ShareButton(props: {
  text: string;
  link: () => string;
  position?: { latitude: number; longitude: number } | null;
}) {
  const [open, setOpen] = createSignal(false);
  const [link, setLink] = createSignal("");
  const [copied, flashCopied] = createFlash(1500);
  let menu: HTMLDivElement | undefined;
  let button: HTMLButtonElement | undefined;
  let list: HTMLDivElement | undefined;

  const items = () => [...(list?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
  const focusItem = (index: number) => {
    const all = items();
    all[(index + all.length) % all.length]?.focus();
  };
  const close = () => {
    setOpen(false);
    button?.focus();
  };

  createEffect(open, (isOpen) => {
    if (!isOpen) {
      return;
    }
    focusItem(0);
    const onPointerDown = (event: PointerEvent) => {
      if (!menu?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  });

  const onKeyDown = (event: KeyboardEvent) => {
    const index = items().indexOf(document.activeElement as HTMLElement);
    if (event.key === "Escape") {
      close();
    } else if (event.key === "ArrowDown") {
      focusItem(index + 1);
    } else if (event.key === "ArrowUp") {
      focusItem(index - 1);
    } else if (event.key === "Home") {
      focusItem(0);
    } else if (event.key === "End") {
      focusItem(-1);
    } else if (event.key === "Tab") {
      setOpen(false);
      return;
    } else {
      return;
    }
    event.preventDefault();
  };

  const copy = async () => {
    close();
    if (await copyText(link())) {
      flashCopied();
    }
  };

  const service = (
    name: string,
    icon: IconName,
    color: string | undefined,
    href: string,
    onClick?: () => void,
    title?: string,
  ) => (
    <a
      href={href}
      title={title}
      target="_blank"
      rel="noopener noreferrer"
      role="menuitem"
      class={itemClass}
      onClick={() => {
        setOpen(false);
        onClick?.();
      }}
    >
      <Icon
        name={icon}
        class={color ? "size-5 shrink-0" : "size-5 shrink-0 text-ink-2"}
        style={color ? { color } : undefined}
      />
      {name}
    </a>
  );

  return (
    <div ref={(element) => (menu = element)} class="relative shrink-0">
      <button
        ref={(element) => (button = element)}
        type="button"
        title={copied() ? t("Link copied") : t("Share")}
        aria-label={copied() ? t("Link copied") : t("Share")}
        aria-haspopup="menu"
        aria-expanded={open() ? "true" : "false"}
        class={[
          "flex size-[39px] items-center justify-center rounded-full border border-line bg-page transition-colors hover:bg-ghost aria-expanded:bg-ghost",
          copied() ? "text-leaf" : "text-muted hover:text-ink aria-expanded:text-ink",
        ]}
        onClick={() => {
          setLink(props.link());
          setOpen(!open());
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && !open()) {
            event.preventDefault();
            setLink(props.link());
            setOpen(true);
          }
        }}
      >
        <Icon name={copied() ? "check" : "share"} class="size-4" />
      </button>
      <Show when={open()}>
        <div
          ref={(element) => (list = element)}
          role="menu"
          aria-label={t("Share")}
          onKeyDown={onKeyDown}
          class="absolute top-full right-0 z-10 mt-2 flex max-h-[min(32rem,60dvh)] w-max max-w-[calc(100vw-2.5rem)] min-w-56 flex-col overflow-y-auto rounded-2xl border border-line bg-card py-2 shadow-xl"
        >
          <button type="button" role="menuitem" class={itemClass} onClick={copy}>
            <Icon name="link" class="size-5 shrink-0 text-ink-2" />
            {t("Copy link")}
          </button>
          {service(
            "Discord",
            "discord-filled",
            "#5865f2",
            shareLinks.discord,
            () => void copy(),
            t("Copies the link and opens Discord"),
          )}
          {service("X", "x", undefined, shareLinks.x(link(), props.text))}
          {service("Reddit", "reddit", "#ff4500", shareLinks.reddit(link(), props.text))}
          {service("WhatsApp", "whatsapp", "#25d366", shareLinks.whatsapp(link(), props.text))}
          <Show when={props.position}>
            {(position) =>
              service(
                "Google Maps",
                "location",
                undefined,
                shareLinks.googleMaps(position().latitude, position().longitude),
                undefined,
                t("Opens the place's position in Google Maps"),
              )
            }
          </Show>
        </div>
      </Show>
    </div>
  );
}
