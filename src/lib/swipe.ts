/**
 * Which way a finger moved, read as a page swipe: far enough sideways and
 * mostly sideways. In a right-to-left page the next item sits on the left,
 * so a finger moving right brings it in.
 */
export function swipeStep(dx: number, dy: number, rtl = true, min = 70): -1 | 0 | 1 {
  if (Math.abs(dx) < min || Math.abs(dy) > Math.abs(dx) * 0.5) return 0;
  const forward = rtl ? dx > 0 : dx < 0;
  return forward ? 1 : -1;
}

/** A touch that starts on something that scrolls or takes input is not a page swipe. */
export function swipeIgnored(target: EventTarget | null): boolean {
  let node = target instanceof Element ? target : null;
  while (node) {
    if (node.matches("input, textarea, select, [contenteditable], [role=dialog], .me-preview")) return true;
    const style = getComputedStyle(node);
    if (/(auto|scroll)/.test(style.overflowX) && node.scrollWidth > node.clientWidth) return true;
    node = node.parentElement;
  }
  return false;
}
