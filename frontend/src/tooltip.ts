export function keepInWindow(tooltip: HTMLElement | undefined) {
  requestAnimationFrame(() => {
    if (!tooltip) {
      return;
    }
    tooltip.style.translate = "";
    const box = tooltip.getBoundingClientRect();
    const right = document.documentElement.clientWidth - 16;
    if (box.right > right) {
      tooltip.style.translate = `${Math.max(right - box.right, 16 - box.left)}px`;
    } else if (box.left < 16) {
      tooltip.style.translate = `${Math.min(16 - box.left, right - box.right)}px`;
    }
  });
}
