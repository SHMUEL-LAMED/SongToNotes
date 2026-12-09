/** What the page's progress bars say about work in progress. */
export type WorkState = { active: boolean; percent: number | null };

/** Reads the progress bars inside `root`: whether any is showing, and the
 *  lowest known percentage among them (null when none gives a number). */
export function readWork(root: ParentNode): WorkState {
  const bars = Array.from(root.querySelectorAll<HTMLElement>('[role="progressbar"]')).filter(
    (bar) => !bar.closest("[hidden]"),
  );
  if (bars.length === 0) return { active: false, percent: null };
  let percent: number | null = null;
  for (const bar of bars) {
    const raw = bar.getAttribute("aria-valuenow");
    if (raw == null || raw === "") continue;
    const value = Number(raw);
    if (!Number.isFinite(value)) continue;
    const clamped = Math.max(0, Math.min(100, Math.round(value)));
    percent = percent == null ? clamped : Math.min(percent, clamped);
  }
  return { active: true, percent };
}

/** The tab title while work runs in a hidden tab. */
export function busyTitle(base: string, percent: number | null): string {
  return percent == null ? `⏳ עובד… — ${base}` : `⏳ ${percent}% — ${base}`;
}

/** The tab title once work finished while the tab was hidden. */
export function doneTitle(base: string): string {
  return `✓ מוכן! — ${base}`;
}

/** The tool's name from a title such as "תווים — כלי מוזיקה". */
export function toolName(base: string): string {
  const name = base.split(" — ")[0]?.trim();
  return name || base;
}
