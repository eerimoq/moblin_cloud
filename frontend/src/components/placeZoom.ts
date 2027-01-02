import type { Map as GlMap } from "maplibre-gl";
import { t } from "../i18n";

const icon = (shapes: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes}</svg>`;

export function zoomBar(map: GlMap, more: { shapes: string; title: string; press: () => void }[]) {
  const bar = document.createElement("div");
  bar.className = "maplibregl-ctrl place-zoom";
  const button = (shapes: string, title: string, press: () => void) => {
    const made = document.createElement("button");
    made.type = "button";
    made.innerHTML = icon(shapes);
    made.title = title;
    made.ariaLabel = title;
    made.addEventListener("click", press);
    bar.append(made);
    return made;
  };
  let target: number | null = null;
  const step = (delta: number) => {
    const zoom = Math.max(
      map.getMinZoom(),
      Math.min(map.getMaxZoom(), (target ?? map.getZoom()) + delta),
    );
    map.easeTo({ zoom, duration: 250 });
    target = zoom;
  };
  const zoomIn = button('<path d="M12 4v16M4 12h16" />', t("Zoom in"), () => step(1));
  const zoomOut = button('<path d="M4 12h16" />', t("Zoom out"), () => step(-1));
  const others = more.map(({ shapes, title, press }) => button(shapes, title, press));
  const limit = () => {
    zoomIn.disabled = map.getZoom() > map.getMaxZoom() - 0.001;
    zoomOut.disabled = isZoomedOut(map);
  };
  map.on("moveend", () => {
    target = null;
    limit();
  });
  limit();
  map.addControl({ onAdd: () => bar, onRemove: () => bar.remove() }, "bottom-right");
  return { others, limit };
}

export const isZoomedOut = (map: GlMap) => map.getZoom() - map.getMinZoom() < 0.001;

export function wheelZoom(map: GlMap, area: HTMLElement) {
  const inner = map.getCanvasContainer();
  const passed = new WeakSet<Event>();
  const wheel = (event: WheelEvent) => {
    if (passed.has(event)) {
      return;
    }
    const pinched = event.ctrlKey && Math.abs(event.deltaY) < 50;
    if (!map.dragPan.isEnabled() && !event.ctrlKey && !event.metaKey) {
      event.stopPropagation();
      return;
    }
    if (pinched || !inner.contains(event.target as Node)) {
      event.preventDefault();
      event.stopPropagation();
      const { clientX, clientY, deltaMode, ctrlKey } = event;
      const copy = new WheelEvent("wheel", {
        clientX,
        clientY,
        deltaMode,
        ctrlKey,
        deltaY: event.deltaY * (pinched ? 3 : 1),
        cancelable: true,
      });
      passed.add(copy);
      inner.dispatchEvent(copy);
    }
  };
  area.addEventListener("wheel", wheel, { capture: true, passive: false });
  return () => area.removeEventListener("wheel", wheel, { capture: true });
}

export function activeOnClick(created: GlMap, container: HTMLElement, area: HTMLElement) {
  const hint = document.createElement("div");
  hint.className = "place-map-hint";
  hint.textContent = t("Click the map to zoom and move it");
  container.append(hint);
  let hintEnd: ReturnType<typeof setTimeout> | undefined;
  const activate = () => {
    created.dragPan.enable();
    clearTimeout(hintEnd);
    hint.classList.remove("shown");
  };
  const deactivate = () => created.dragPan.disable();
  const press = (event: PointerEvent) => {
    if (event.pointerType !== "touch") {
      touched = false;
      activate();
    }
  };
  let away = false;
  const leave = (event: PointerEvent) => {
    if (event.pointerType === "mouse") {
      away = event.buttons !== 0;
      if (!away) {
        deactivate();
      }
    }
  };
  const enter = () => (away = false);
  const release = () => {
    if (away) {
      away = false;
      deactivate();
    }
  };
  const pressElsewhere = (event: PointerEvent) => {
    if (!area.contains(event.target as Node)) {
      deactivate();
    }
  };
  let touched = false;
  let idle: ReturnType<typeof setTimeout> | undefined;
  const rest = () => {
    clearTimeout(idle);
    idle = setTimeout(deactivate, 5000);
  };
  const touchStart = (event: TouchEvent) => {
    touched = true;
    clearTimeout(idle);
    if (event.touches.length > 1) {
      activate();
    }
  };
  const touchEnd = (event: TouchEvent) => {
    if (event.touches.length === 0 && created.dragPan.isEnabled()) {
      rest();
    }
  };
  const touchMove = (event: TouchEvent) => {
    if (created.dragPan.isEnabled() || event.touches.length > 1) {
      event.preventDefault();
    }
  };
  const tap = () => {
    if (touched) {
      activate();
      rest();
    }
  };
  const hide = () => {
    if (document.hidden) {
      deactivate();
    }
  };
  const seen = new IntersectionObserver((entries) => {
    if (entries.some((entry) => !entry.isIntersecting)) {
      deactivate();
    }
  });
  seen.observe(container);
  const wheel = (event: WheelEvent) => {
    if (!created.dragPan.isEnabled() && !event.ctrlKey && !event.metaKey) {
      hint.classList.add("shown");
      clearTimeout(hintEnd);
      hintEnd = setTimeout(() => hint.classList.remove("shown"), 1500);
    }
  };
  const listening = new AbortController();
  const { signal } = listening;
  area.addEventListener("pointerdown", press, { capture: true, signal });
  area.addEventListener("pointerleave", leave, { signal });
  area.addEventListener("pointerenter", enter, { signal });
  document.addEventListener("pointerup", release, { signal });
  area.addEventListener("wheel", wheel, { capture: true, passive: true, signal });
  document.addEventListener("pointerdown", pressElsewhere, { capture: true, signal });
  window.addEventListener("blur", deactivate, { signal });
  area.addEventListener("touchstart", touchStart, { passive: true, signal });
  area.addEventListener("touchmove", touchMove, { passive: false, signal });
  area.addEventListener("touchend", touchEnd, { signal });
  area.addEventListener("touchcancel", touchEnd, { signal });
  area.addEventListener("click", tap, { capture: true, signal });
  document.addEventListener("visibilitychange", hide, { signal });

  return () => {
    listening.abort();
    clearTimeout(hintEnd);
    clearTimeout(idle);
    hint.remove();
    seen.disconnect();
  };
}
