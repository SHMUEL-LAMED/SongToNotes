import type { PointerEvent } from "react";

/**
 * Moves the soft light under the pointer: the card under it gets the
 * pointer's place as two custom properties, read by the stylesheet.
 */
export function spotlight(event: PointerEvent<HTMLElement>) {
  const card = (event.target as HTMLElement).closest<HTMLElement>("[data-spot], .tool-card, .route");
  if (!card) return;
  const box = card.getBoundingClientRect();
  card.style.setProperty("--mx", `${event.clientX - box.left}px`);
  card.style.setProperty("--my", `${event.clientY - box.top}px`);
}
