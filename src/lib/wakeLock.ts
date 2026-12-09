import { useEffect } from "react";

type Sentinel = { release: () => Promise<void> };
type WakeLockApi = { request: (type: "screen") => Promise<Sentinel> };

/**
 * Keeps the screen on while `active` — a tuner that is listening, a song
 * sheet that is scrolling on a music stand. The browser lets go of the lock
 * whenever the tab is hidden, so it is asked for again on coming back.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const api = (navigator as Navigator & { wakeLock?: WakeLockApi }).wakeLock;
    if (!api) return;
    let sentinel: Sentinel | null = null;
    let gone = false;

    const acquire = async () => {
      if (document.hidden || sentinel) return;
      try {
        const lock = await api.request("screen");
        if (gone) void lock.release().catch(() => undefined);
        else {
          sentinel = lock;
          (lock as Sentinel & { addEventListener?: (type: string, fn: () => void) => void }).addEventListener?.("release", () => {
            if (sentinel === lock) sentinel = null;
          });
        }
      } catch {
        // A denied request changes nothing: the screen just follows its own timer.
      }
    };
    const onVisible = () => {
      if (!document.hidden) void acquire();
    };

    void acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", onVisible);
      void sentinel?.release().catch(() => undefined);
      sentinel = null;
    };
  }, [active]);
}
