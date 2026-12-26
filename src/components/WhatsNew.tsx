import { CircleDot, Gauge, Guitar, MoveHorizontal, SlidersHorizontal, Sparkles, Timer, X } from "lucide-react";
import { useEffect, useState } from "react";

/** Bump when the list below changes, so returning visitors see it once more. */
const SEEN_KEY = "musictools.whatsnew.v2026-12d";

/** `keys`: only for a device with a keyboard and a mouse. */
const ITEMS = [
  { icon: Guitar, title: "האתר הוא כלי מיתר", text: "חמישה מיתרים, חמש משפחות של כלים. לוחצים על מיתר והוא מנגן.", keys: false },
  { icon: SlidersHorizontal, title: "האתר מתכוונן אליכם", text: "אומרים אם אתם מנגנים, שרים או מלמדים, והכלים שלכם עולים ראשונים.", keys: false },
  { icon: Timer, title: "מטרונום עם משקולת", text: "גוררים את המשקולת, משתיקים פעמות, והוא מאיץ לבד תוך כדי אימון.", keys: false },
  { icon: CircleDot, title: "גלגל מקצב", text: "בתופים וביטים: התיבה כגלגל שמסתובב, טבעת לכל תוף.", keys: false },
  { icon: Gauge, title: "טיונר עם מיתר חי", text: "הגל נודד כשהצליל מזייף, ונעצר כשהוא מדויק.", keys: false },
  { icon: MoveHorizontal, title: "מחוונים חכמים", text: "לחיצה כפולה מחזירה להתחלה, ו־Shift בגרירה מזיז לאט ובדיוק.", keys: true },
];

function touchOnly() {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.("(hover: none) and (pointer: coarse)").matches);
}

function seen() {
  try {
    return localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return true;
  }
}

/**
 * A small card, once, that tells returning visitors what changed. It waits a
 * moment after the page opens so it never fights the first look, and closes
 * for good with one tap.
 */
export function WhatsNew({ paused = false }: { paused?: boolean }) {
  const [open, setOpen] = useState(false);

  const touch = touchOnly();
  const items = ITEMS.filter((item) => !(touch && item.keys));

  useEffect(() => {
    if (seen()) return;
    const timer = window.setTimeout(() => setOpen(true), 2500);
    return () => window.clearTimeout(timer);
  }, []);

  const close = () => {
    setOpen(false);
    try {
      localStorage.setItem(SEEN_KEY, "1");
    } catch {
      // Without storage it simply comes back next visit.
    }
  };

  if (!open || paused) return null;

  return (
    <section className="whats-new" role="dialog" aria-labelledby="whats-new-title" aria-modal="false">
      <header className="whats-new-head">
        <span className="whats-new-badge" aria-hidden="true">
          <Sparkles size={16} />
        </span>
        <h2 id="whats-new-title">מה חדש באתר</h2>
        <button type="button" className="icon-button whats-new-close" onClick={close} aria-label="סגירה">
          <X size={16} />
        </button>
      </header>
      <ul>
        {items.map(({ icon: Icon, title, text }) => (
          <li key={title}>
            <span className="whats-new-icon" aria-hidden="true">
              <Icon size={16} />
            </span>
            <div>
              <b>{title}</b>
              <small>{text}</small>
            </div>
          </li>
        ))}
      </ul>
      <button type="button" className="whats-new-ok" onClick={close}>
        הבנתי, תודה
      </button>
    </section>
  );
}
