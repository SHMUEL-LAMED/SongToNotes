import { useCallback, useEffect, useState } from "react";

/** The browser's install offer (Chrome, Edge, Samsung Internet, Android). */
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

/** Caught once for the whole page: the event fires early, before most of the
 *  interface has mounted, and only once per visit. */
let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    // Keep the browser's own mini bar away; the site offers it in its place.
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    notify();
  });
}

function standalone() {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/**
 * Whether the site can be installed as an app on this device right now, and
 * the action that asks. Nothing is offered once it is installed, or where the
 * browser has no install offer.
 */
export function useInstallPrompt() {
  const [available, setAvailable] = useState(() => Boolean(deferred) && !standalone());

  useEffect(() => {
    const update = () => setAvailable(Boolean(deferred) && !standalone());
    listeners.add(update);
    update();
    return () => {
      listeners.delete(update);
    };
  }, []);

  const install = useCallback(async () => {
    const offer = deferred;
    if (!offer) return false;
    await offer.prompt();
    const choice = await offer.userChoice.catch(() => ({ outcome: "dismissed" as const }));
    // An offer can be used once; the browser sends a new one later if it will.
    deferred = null;
    notify();
    return choice.outcome === "accepted";
  }, []);

  return { available, install };
}
