import { createEffect, createSignal } from "solid-js";

export const menuItemClass =
  "flex w-full items-center gap-3 px-4 py-2.5 text-left text-[17px] text-ink transition-colors outline-none hover:bg-ghost focus-visible:bg-ghost";

export const menuListClass =
  "absolute top-full right-0 z-10 mt-2 flex max-h-[min(32rem,60dvh)] w-max max-w-[calc(100vw-2.5rem)] min-w-56 flex-col overflow-y-auto rounded-2xl border border-line bg-card py-2 shadow-xl";

export function createMenu() {
  const [open, setOpen] = createSignal(false);
  let menu: HTMLElement | undefined;
  let button: HTMLElement | undefined;
  let list: HTMLElement | undefined;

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

  return {
    open,
    setOpen,
    close,
    onKeyDown,
    menuRef: (element: HTMLElement) => (menu = element),
    buttonRef: (element: HTMLElement) => (button = element),
    listRef: (element: HTMLElement) => (list = element),
  };
}
