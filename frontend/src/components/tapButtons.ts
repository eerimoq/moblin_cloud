export function tapButtons(area: HTMLElement) {
  let tapped: { button: HTMLElement; id: number; x: number; y: number } | null = null;
  const start = (event: TouchEvent) => {
    const [touch] = event.touches;
    const button =
      event.touches.length === 1 &&
      (event.target as Element).closest<HTMLElement>("button, a[role=button]");
    tapped = button ? { button, id: touch.identifier, x: touch.clientX, y: touch.clientY } : null;
  };
  const move = (event: TouchEvent) => {
    const touch = event.changedTouches[0];
    if (tapped && Math.hypot(touch.clientX - tapped.x, touch.clientY - tapped.y) > 10) {
      tapped = null;
    }
  };
  const end = (event: TouchEvent) => {
    const button = tapped?.id === event.changedTouches[0].identifier ? tapped.button : null;
    tapped = null;
    if (button && event.cancelable) {
      event.preventDefault();
      button.click();
    }
  };
  const cancel = () => (tapped = null);
  const listening = new AbortController();
  const { signal } = listening;
  area.addEventListener("touchstart", start, { passive: true, capture: true, signal });
  area.addEventListener("touchmove", move, { passive: true, signal });
  area.addEventListener("touchend", end, { passive: false, signal });
  area.addEventListener("touchcancel", cancel, { signal });

  return () => listening.abort();
}
