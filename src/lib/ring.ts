import { STRINGS } from "./tools";

/** Plucks a string everywhere it is drawn, e.g. when its group is opened from the menu. */
export function ringString(id: string, strength = 1) {
  const index = STRINGS.findIndex((item) => item.id === id);
  if (index >= 0) window.dispatchEvent(new CustomEvent("strings:ring", { detail: { index, strength } }));
}

/** Sweeps a hand across all five. */
export function ringAll(strength = 0.8) {
  STRINGS.forEach((_, index) => {
    window.setTimeout(() => window.dispatchEvent(new CustomEvent("strings:ring", { detail: { index, strength } })), index * 45);
  });
}
