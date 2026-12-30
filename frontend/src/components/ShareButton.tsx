import { createSignal, Show } from "solid-js";
import { createFlash } from "../flash";
import { shareLinks } from "../data/share";
import { t } from "../i18n";
import { copyText } from "./CopyButton";
import Icon, { type IconName } from "./Icon";
import { createMenu, menuItemClass, menuListClass } from "./menu";

export default function ShareButton(props: {
  text: string;
  link: () => string;
  position?: { latitude: number; longitude: number } | null;
}) {
  const { open, setOpen, close, onKeyDown, menuRef, buttonRef, listRef } = createMenu();
  const [link, setLink] = createSignal("");
  const [copied, flashCopied] = createFlash(1500);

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
      class={menuItemClass}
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
    <div ref={menuRef} class="relative shrink-0">
      <button
        ref={buttonRef}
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
          ref={listRef}
          role="menu"
          aria-label={t("Share")}
          onKeyDown={onKeyDown}
          class={menuListClass}
        >
          <button type="button" role="menuitem" class={menuItemClass} onClick={copy}>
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
