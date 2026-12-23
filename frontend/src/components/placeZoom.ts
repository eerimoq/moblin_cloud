import type L from "leaflet";
import { t } from "../i18n";

export function smoothZoom(created: L.Map, area: HTMLElement, keyed: () => boolean) {
  const internals = created as unknown as {
    _moveStart: (zoomChanged: boolean, noMoveStart: boolean) => void;
    _move: (center: L.LatLng, zoom: number, data: { pinch: boolean }) => void;
    _moveEnd: (zoomChanged: boolean) => void;
    _animateZoom: (center: L.LatLng, zoom: number) => void;
  };
  internals._animateZoom = (center, zoom) =>
    created.flyTo(center, zoom, { duration: 0.25, noMoveStart: true });
  let pinching = false;
  let pinchEnd: ReturnType<typeof setTimeout> | undefined;
  const endPinch = () => {
    clearTimeout(pinchEnd);
    if (pinching) {
      pinching = false;
      internals._moveEnd(true);
    }
  };
  const zoomTo = (wanted: number, around?: L.Point) => {
    const zoom = Math.max(created.getMinZoom(), Math.min(created.getMaxZoom(), wanted));
    const middle = created.getSize().divideBy(2);
    const center = around
      ? created.containerPointToLatLng(
          middle.add(around.subtract(middle).multiplyBy(1 - 1 / created.getZoomScale(zoom))),
        )
      : created.getCenter();
    if (!pinching) {
      pinching = true;
      internals._moveStart(true, false);
    }
    internals._move(center, zoom, { pinch: true });
    clearTimeout(pinchEnd);
    pinchEnd = setTimeout(endPinch, 120);
  };

  let target = created.getZoom();
  let glide: number | undefined;
  const glideOn = () => {
    const zoom = created.getZoom();
    const near = Math.abs(target - zoom) < 0.02;
    zoomTo(near ? target : zoom + (target - zoom) * 0.4);
    glide = near ? undefined : requestAnimationFrame(glideOn);
    if (near) {
      endPinch();
    }
  };
  const step = (delta: number) => {
    const from = glide === undefined ? created.getZoom() : target;
    target = Math.max(created.getMinZoom(), Math.min(created.getMaxZoom(), from + delta));
    glide ??= requestAnimationFrame(glideOn);
    return created;
  };
  created.zoomIn = (delta) => step(delta ?? 1);
  created.zoomOut = (delta) => step(-(delta ?? 1));
  const stopGlide = () => {
    if (glide !== undefined) {
      cancelAnimationFrame(glide);
      glide = undefined;
    }
  };

  let wheeled = 0;
  let wheelAt: L.Point | undefined;
  let frame: number | undefined;
  const wheel = (event: WheelEvent) => {
    if (keyed() && !event.ctrlKey && !event.metaKey) {
      return;
    }
    event.preventDefault();
    stopGlide();
    const pixels = event.deltaMode === 0 ? event.deltaY : event.deltaY * 20;
    wheeled += pixels * (event.ctrlKey ? 0.02 : 0.006);
    wheelAt = created.mouseEventToContainerPoint(event);
    frame ??= requestAnimationFrame(() => {
      frame = undefined;
      if (wheelAt) {
        zoomTo(created.getZoom() - wheeled, wheelAt);
      }
      wheeled = 0;
    });
  };
  area.addEventListener("wheel", wheel, { passive: false });

  return () => {
    area.removeEventListener("wheel", wheel);
    stopGlide();
    clearTimeout(pinchEnd);
    if (frame !== undefined) {
      cancelAnimationFrame(frame);
    }
  };
}

export function activeOnClick(
  created: L.Map,
  container: HTMLElement,
  area: HTMLElement,
  onChange: (active: boolean) => void,
) {
  let active = false;
  const hint = document.createElement("div");
  hint.className = "place-map-hint";
  hint.textContent = t("Click the map to zoom and move it");
  container.append(hint);
  let hintEnd: ReturnType<typeof setTimeout> | undefined;
  const toggle = (on: boolean) => {
    if (on === active) {
      return;
    }
    active = on;
    onChange(on);
    if (on) {
      created.dragging.enable();
      clearTimeout(hintEnd);
      hint.classList.remove("shown");
    } else {
      created.dragging.disable();
    }
  };
  const press = (event: PointerEvent) => {
    if (event.pointerType !== "touch") {
      touched = false;
      toggle(true);
    }
  };
  let away = false;
  const leave = (event: PointerEvent) => {
    if (event.pointerType === "mouse") {
      away = event.buttons !== 0;
      if (!away) {
        toggle(false);
      }
    }
  };
  const enter = () => (away = false);
  const release = () => {
    if (away) {
      away = false;
      toggle(false);
    }
  };
  const pressElsewhere = (event: PointerEvent) => {
    if (!area.contains(event.target as Node)) {
      toggle(false);
    }
  };
  const deactivate = () => toggle(false);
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
      toggle(true);
    }
  };
  const touchEnd = (event: TouchEvent) => {
    if (event.touches.length === 0 && active) {
      rest();
    }
  };
  const touchMove = (event: TouchEvent) => {
    if (active || event.touches.length > 1) {
      event.preventDefault();
    }
  };
  const tap = () => {
    if (touched) {
      toggle(true);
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
    if (!active && !event.ctrlKey && !event.metaKey) {
      hint.classList.add("shown");
      clearTimeout(hintEnd);
      hintEnd = setTimeout(() => hint.classList.remove("shown"), 1500);
    }
  };
  area.addEventListener("pointerdown", press, true);
  area.addEventListener("pointerleave", leave);
  area.addEventListener("pointerenter", enter);
  document.addEventListener("pointerup", release);
  area.addEventListener("wheel", wheel, { passive: true });
  document.addEventListener("pointerdown", pressElsewhere, true);
  window.addEventListener("blur", deactivate);
  area.addEventListener("touchstart", touchStart, { passive: true });
  area.addEventListener("touchmove", touchMove, { passive: false });
  area.addEventListener("touchend", touchEnd);
  area.addEventListener("touchcancel", touchEnd);
  area.addEventListener("click", tap, true);
  document.addEventListener("visibilitychange", hide);

  return () => {
    clearTimeout(hintEnd);
    hint.remove();
    area.removeEventListener("pointerdown", press, true);
    area.removeEventListener("pointerleave", leave);
    area.removeEventListener("pointerenter", enter);
    document.removeEventListener("pointerup", release);
    area.removeEventListener("wheel", wheel);
    document.removeEventListener("pointerdown", pressElsewhere, true);
    window.removeEventListener("blur", deactivate);
    area.removeEventListener("touchstart", touchStart);
    area.removeEventListener("touchmove", touchMove);
    area.removeEventListener("touchend", touchEnd);
    area.removeEventListener("touchcancel", touchEnd);
    area.removeEventListener("click", tap, true);
    document.removeEventListener("visibilitychange", hide);
    seen.disconnect();
    clearTimeout(idle);
  };
}
