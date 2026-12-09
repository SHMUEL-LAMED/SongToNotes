import { useEffect, useRef, useState } from "react";
import { BellRing, X } from "lucide-react";
import { Button, IconButton } from "../ui";
import { busyTitle, doneTitle, readWork, toolName } from "../lib/workWatch";

const OFFER_KEY = "musictools.workwatch.offer";
/** Work shorter than this is not worth a "done" signal. */
const MIN_WORK_MS = 3000;
/** How long work runs, in a visible tab, before notifications are offered. */
const OFFER_AFTER_MS = 6000;

function canNotify() {
  return typeof window !== "undefined" && "Notification" in window;
}

/** Watches the page's progress bars. While long work runs in a hidden tab,
 *  the tab's title shows how far it has got; once it ends, the title says
 *  so and, when allowed, a system notification calls the user back. */
export function WorkWatch() {
  const [offer, setOffer] = useState(false);
  const state = useRef({
    startedAt: 0,
    base: "",
    ours: "",
    offered: false,
  });

  useEffect(() => {
    const s = state.current;

    // The installed app's icon carries a dot while a finished job waits.
    const badge = navigator as Navigator & { setAppBadge?: () => Promise<void>; clearAppBadge?: () => Promise<void> };
    const restore = () => {
      if (s.ours && document.title === s.ours) {
        document.title = s.base;
        void badge.clearAppBadge?.().catch(() => undefined);
      }
      s.ours = "";
    };

    const setTitle = (title: string) => {
      if (!s.ours || document.title !== s.ours) s.base = document.title;
      document.title = title;
      s.ours = title;
    };

    const notifyDone = () => {
      if (!canNotify() || Notification.permission !== "granted") return;
      try {
        const note = new Notification("העבודה הסתיימה ✓", {
          body: `${toolName(s.base || document.title)} — התוצאה מחכה לך.`,
          icon: `${import.meta.env.BASE_URL}icon-192.png`,
          tag: "musictools-work-done",
        });
        note.onclick = () => {
          window.focus();
          note.close();
        };
      } catch {
        // Some browsers allow notifications only from a service worker.
      }
    };

    const tick = () => {
      const main = document.querySelector(".main-column") ?? document.body;
      const work = readWork(main);
      const now = Date.now();

      if (work.active) {
        if (!s.startedAt) s.startedAt = now;
        if (document.hidden) {
          setTitle(busyTitle(s.ours ? s.base : document.title, work.percent));
        } else {
          restore();
          if (
            !s.offered &&
            now - s.startedAt > OFFER_AFTER_MS &&
            canNotify() &&
            Notification.permission === "default" &&
            localStorage.getItem(OFFER_KEY) == null
          ) {
            s.offered = true;
            setOffer(true);
          }
        }
        return;
      }

      if (s.startedAt) {
        const long = now - s.startedAt >= MIN_WORK_MS;
        s.startedAt = 0;
        if (long && document.hidden) {
          setTitle(doneTitle(s.ours ? s.base : document.title));
          void badge.setAppBadge?.().catch(() => undefined);
          notifyDone();
          return;
        }
      }
      if (!document.hidden) restore();
    };

    const timer = window.setInterval(tick, 1000);
    const onVisible = () => {
      if (!document.hidden) restore();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      restore();
    };
  }, []);

  if (!offer) return null;

  const close = (answer: string) => {
    localStorage.setItem(OFFER_KEY, answer);
    setOffer(false);
  };

  return (
    <div className="work-watch-offer" role="status">
      <BellRing size={18} aria-hidden="true" />
      <p>
        <strong>זה ייקח רגע.</strong> רוצים שנודיע לכם כשזה מוכן, גם אם תעברו ללשונית אחרת?
      </p>
      <div className="work-watch-actions">
        <Button
          variant="primary"
          size="sm"
          onClick={() => {
            void Notification.requestPermission().finally(() => close("asked"));
          }}
        >
          כן, תודיעו לי
        </Button>
        <IconButton label="לא תודה" size="sm" onClick={() => close("no")}>
          <X size={16} />
        </IconButton>
      </div>
    </div>
  );
}
