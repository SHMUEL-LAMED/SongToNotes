/**
 * Fetches a tool's code a moment before it is asked for: when the pointer
 * rests on its name, or its key takes the focus. App.tsx knows the loaders
 * and hands them over; everything that lists tools only calls `warmTool`.
 */
let load: ((id: string) => void) | null = null;
const asked = new Set<string>();

export function setWarmer(next: (id: string) => void) {
  load = next;
}

export function warmTool(id: string) {
  if (asked.has(id) || !load) return;
  // A visitor who asked the browser to save data fetches only what they open.
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  asked.add(id);
  load(id);
}
