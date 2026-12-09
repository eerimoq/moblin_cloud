import L from "leaflet";
import { mapGestures, tapTime } from "../data/mapGestures";

export function smoothZoom(created: L.Map, container: HTMLElement) {
  const internals = created as unknown as {
    _moveStart: (zoomChanged: boolean, noMoveStart: boolean) => void;
    _move: (center: L.LatLng, zoom: number, data: { pinch: boolean }) => void;
    _moveEnd: (zoomChanged: boolean) => void;
  };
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
  let glideAt: L.Point | undefined;
  const glideOn = () => {
    const zoom = created.getZoom();
    const near = Math.abs(target - zoom) < 0.02;
    zoomTo(near ? target : zoom + (target - zoom) * 0.4, glideAt);
    glide = near ? undefined : requestAnimationFrame(glideOn);
    if (near) {
      endPinch();
    }
  };
  const step = (delta: number, around?: L.Point) => {
    glideAt = around;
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
  container.addEventListener("wheel", wheel, { passive: false });

  const gestures = mapGestures();
  let touchedAt = 0;
  let dragging = false;
  let held = false;
  let dragFrom = 0;
  let dragged = 0;
  let dragFrame: number | undefined;
  let tapped: ReturnType<typeof setTimeout> | undefined;
  let secondTapped = false;
  const tap = (run: () => void, clicks: number) => {
    if (Date.now() - touchedAt > 700) {
      clearTimeout(tapped);
      if (clicks < 2) {
        tapped = setTimeout(run, tapTime + 50);
      }
    } else if (!secondTapped) {
      clearTimeout(tapped);
      tapped = setTimeout(run, tapTime + 50);
    }
  };
  const touch = (event: PointerEvent) => {
    if (event.pointerType !== "touch") {
      return;
    }
    touchedAt = Date.now();
    const { x, y } = created.mouseEventToContainerPoint(event);
    const point = { id: event.pointerId, x, y, time: event.timeStamp };
    let gesture;
    held = false;
    if (event.type === "pointerdown") {
      if ((event.target as Element).closest(".leaflet-control, .leaflet-marker-icon")) {
        return;
      }
      gesture = gestures.down(point);
      secondTapped = false;
    } else if (event.type === "pointermove") {
      gesture = gestures.move(point);
    } else if (event.type === "pointerup") {
      gesture = gestures.up(point);
    } else {
      gesture = gestures.cancel(point.id);
    }
    switch (gesture?.kind) {
      case "secondTap":
        held = true;
        secondTapped = true;
        clearTimeout(tapped);
        event.stopPropagation();
        break;
      case "doubleTap":
        step(1, L.point(gesture.x, gesture.y));
        break;
      case "twoFingerTap":
        step(-1, L.point(gesture.x, gesture.y));
        break;
      case "dragStart":
        stopGlide();
        dragging = true;
        dragFrom = created.getZoom();
        break;
      case "drag":
        dragged = gesture.dy;
        dragFrame ??= requestAnimationFrame(() => {
          dragFrame = undefined;
          if (dragging) {
            zoomTo(dragFrom + dragged / 100);
          }
        });
        break;
      case "dragEnd":
        dragging = false;
        endPinch();
        break;
    }
  };
  const touchEvents = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;
  for (const type of touchEvents) {
    container.addEventListener(type, touch, true);
  }
  const touchStart = (event: TouchEvent) => {
    if (held) {
      held = false;
      event.stopPropagation();
      event.preventDefault();
    }
  };
  container.addEventListener("touchstart", touchStart, { capture: true, passive: false });
  const clickedTwice = (event: L.LeafletMouseEvent) => {
    if (Date.now() - touchedAt > 700) {
      step(event.originalEvent.shiftKey ? -1 : 1, event.containerPoint);
    }
  };
  created.on("dblclick", clickedTwice);

  const stop = () => {
    clearTimeout(tapped);
    container.removeEventListener("wheel", wheel);
    for (const type of touchEvents) {
      container.removeEventListener(type, touch, true);
    }
    container.removeEventListener("touchstart", touchStart, true);
    created.off("dblclick", clickedTwice);
    if (dragFrame !== undefined) {
      cancelAnimationFrame(dragFrame);
    }
    stopGlide();
    clearTimeout(pinchEnd);
    if (frame !== undefined) {
      cancelAnimationFrame(frame);
    }
  };
  return { stop, tap };
}
