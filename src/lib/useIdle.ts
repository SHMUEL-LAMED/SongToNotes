import { useEffect, useState } from "react";

/**
 * True once the page has had a quiet moment after loading (or after
 * `fallbackMs` at the latest), for work that should never delay the first
 * paint.
 */
export function useIdle(fallbackMs = 1500): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    const done = () => setIdle(true);
    if ("requestIdleCallback" in window) {
      const handle = window.requestIdleCallback(done, { timeout: fallbackMs });
      return () => window.cancelIdleCallback(handle);
    }
    const timer = setTimeout(done, fallbackMs);
    return () => clearTimeout(timer);
  }, [fallbackMs]);
  return idle;
}
