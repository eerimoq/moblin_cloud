import type L from "leaflet";

export function smoothZoom(created: L.Map, container: HTMLElement, keyed: boolean) {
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
    if (keyed && !event.ctrlKey && !event.metaKey) {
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
  container.addEventListener("wheel", wheel, { passive: false });

  return () => {
    container.removeEventListener("wheel", wheel);
    stopGlide();
    clearTimeout(pinchEnd);
    if (frame !== undefined) {
      cancelAnimationFrame(frame);
    }
  };
}
