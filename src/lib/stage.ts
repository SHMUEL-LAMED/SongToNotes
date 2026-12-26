import { useCallback, useEffect, useSyncExternalStore } from "react";

/**
 * The stage: a tool alone on the screen, larger, for a phone on a music
 * stand or a laptop across the room. The shell and everything around the
 * tool step aside (stage.css reads `data-stage` on the root element), the
 * browser's own bars go where it allows, and the screen stays awake.
 */

const listeners = new Set<() => void>();
let on = false;
type Lock = { release: () => Promise<void> };
let lock: Lock | null = null;

function publish() {
  listeners.forEach((listener) => listener());
}

async function keepAwake() {
  const wakeLock = (navigator as Navigator & { wakeLock?: { request: (kind: "screen") => Promise<Lock> } }).wakeLock;
  try {
    lock = (await wakeLock?.request("screen")) ?? null;
    if (!on) void lock?.release();
  } catch {
    lock = null;
  }
}

export function setStage(next: boolean) {
  if (on === next) return;
  on = next;
  const root = document.documentElement;
  if (on) {
    root.dataset.stage = "";
    void root.requestFullscreen?.().catch(() => undefined);
    void keepAwake();
  } else {
    delete root.dataset.stage;
    if (document.fullscreenElement === root) void document.exitFullscreen().catch(() => undefined);
    void lock?.release().catch(() => undefined);
    lock = null;
  }
  publish();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Whether the stage is up, and its switch. Leaving full screen or pressing Esc takes it down. */
export function useStage(): [boolean, (next: boolean) => void] {
  const stage = useSyncExternalStore(
    subscribe,
    () => on,
    () => false,
  );

  useEffect(() => {
    if (!stage) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector('[aria-modal="true"]')) setStage(false);
    };
    const onScreen = () => {
      if (!document.fullscreenElement) setStage(false);
    };
    // The screen's wake lock is dropped with the tab; it is asked for again on return.
    const onSight = () => {
      if (!document.hidden) void keepAwake();
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onScreen);
    document.addEventListener("visibilitychange", onSight);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onScreen);
      document.removeEventListener("visibilitychange", onSight);
    };
  }, [stage]);

  return [stage, useCallback((next: boolean) => setStage(next), [])];
}
