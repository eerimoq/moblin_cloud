import L from "leaflet";
import { t } from "../i18n";

export function smoothZoom(created: L.Map, area: HTMLElement) {
  const internals = created as unknown as {
    _moveStart: (zoomChanged: boolean, noMoveStart: boolean) => void;
    _move: (center: L.LatLng, zoom: number, data: { pinch: boolean }) => void;
    _moveEnd: (zoomChanged: boolean) => void;
    _animateZoom: (center: L.LatLng, zoom: number) => void;
    _getNewPixelOrigin: (center: L.LatLng, zoom?: number) => L.Point;
    _getMapPanePos: () => L.Point;
  };
  internals._animateZoom = (center, zoom) =>
    created.flyTo(center, zoom, { duration: 0.25, noMoveStart: true });
  let exact = false;
  const roundedOrigin = internals._getNewPixelOrigin.bind(created);
  internals._getNewPixelOrigin = (center, zoom) =>
    exact
      ? created
          .project(center, zoom)
          .subtract(created.getSize().divideBy(2))
          .add(internals._getMapPanePos())
      : roundedOrigin(center, zoom);
  created.eachLayer((layer) => {
    const grid = layer as unknown as {
      _setZoomTransform?: (
        level: { el: HTMLElement; origin: L.Point; zoom: number },
        center: L.LatLng,
        zoom: number,
      ) => void;
    };
    if (grid._setZoomTransform) {
      grid._setZoomTransform = (level, center, zoom) => {
        const scale = created.getZoomScale(zoom, level.zoom);
        const offset = level.origin
          .multiplyBy(scale)
          .subtract(internals._getNewPixelOrigin(center, zoom));
        L.DomUtil.setTransform(level.el, exact ? offset : offset.round(), scale);
      };
    }
  });
  const placePins = () => {
    if (!exact) {
      return;
    }
    created.eachLayer((layer) => {
      const pin = layer as unknown as { _icon?: HTMLElement; _latlng?: L.LatLng };
      if (pin._icon && pin._latlng) {
        L.DomUtil.setPosition(
          pin._icon,
          created.project(pin._latlng).subtract(created.getPixelOrigin()),
        );
      }
    });
  };
  const startExact = () => (exact = true);
  const endExact = () => {
    if (exact) {
      exact = false;
      internals._move(created.getCenter(), created.getZoom(), { pinch: true });
    }
  };
  created.on("zoomstart", startExact);
  created.on("move", placePins);
  created.on("zoomend moveend", endExact);
  const limited = (zoom: number) =>
    Math.max(created.getMinZoom(), Math.min(created.getMaxZoom(), zoom));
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
    const zoom = limited(wanted);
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
  let glide = 0;
  const glideOn = () => {
    const zoom = created.getZoom();
    if (Math.abs(target - zoom) < 0.02) {
      zoomTo(target);
      glide = 0;
      endPinch();
    } else {
      zoomTo(zoom + (target - zoom) * 0.4);
      glide = requestAnimationFrame(glideOn);
    }
  };
  const step = (delta: number) => {
    target = limited((glide ? target : created.getZoom()) + delta);
    glide ||= requestAnimationFrame(glideOn);
    return created;
  };
  created.zoomIn = (delta = 1) => step(delta);
  created.zoomOut = (delta = 1) => step(-delta);
  const stopGlide = () => {
    cancelAnimationFrame(glide);
    glide = 0;
  };

  let wheeled = 0;
  let wheelAt: L.Point | undefined;
  let frame = 0;
  const wheel = (event: WheelEvent) => {
    if (!created.dragging.enabled() && !event.ctrlKey && !event.metaKey) {
      return;
    }
    event.preventDefault();
    stopGlide();
    const pixels = event.deltaMode === 0 ? event.deltaY : event.deltaY * 20;
    wheeled += pixels * (event.ctrlKey ? 0.02 : 0.006);
    wheelAt = created.mouseEventToContainerPoint(event);
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      zoomTo(created.getZoom() - wheeled, wheelAt);
      wheeled = 0;
    });
  };
  area.addEventListener("wheel", wheel, { passive: false });

  return () => {
    area.removeEventListener("wheel", wheel);
    created.off("zoomstart", startExact);
    created.off("move", placePins);
    created.off("zoomend moveend", endExact);
    stopGlide();
    clearTimeout(pinchEnd);
    cancelAnimationFrame(frame);
  };
}

export function activeOnClick(created: L.Map, container: HTMLElement, area: HTMLElement) {
  const hint = document.createElement("div");
  hint.className = "place-map-hint";
  hint.textContent = t("Click the map to zoom and move it");
  container.append(hint);
  let hintEnd: ReturnType<typeof setTimeout> | undefined;
  const activate = () => {
    created.dragging.enable();
    clearTimeout(hintEnd);
    hint.classList.remove("shown");
  };
  const deactivate = () => created.dragging.disable();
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
    if (event.touches.length === 0 && created.dragging.enabled()) {
      rest();
    }
  };
  const touchMove = (event: TouchEvent) => {
    if (created.dragging.enabled() || event.touches.length > 1) {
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
    if (!created.dragging.enabled() && !event.ctrlKey && !event.metaKey) {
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
  area.addEventListener("wheel", wheel, { passive: true, signal });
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
