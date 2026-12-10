import { Calculator, Download, Library, Mic, MicVocal, ScrollText, Search, Sparkles, X } from "lucide-react";
import { speechRecognition } from "../lib/voiceSearch";
import { useEffect, useState } from "react";

/** Bump when the list below changes, so returning visitors see it once more. */
const SEEN_KEY = "musictools.whatsnew.v2026-12c";

/** `keys`: only for a device with a keyboard and a mouse; `voice`: only where the browser hears speech. */
const ITEMS = [
  { icon: MicVocal, title: "חדש: מאמן שירה", text: "האתר משמיע תו, אתם שרים, ומחוג מראה אם הקול גבוה או נמוך.", keys: false },
  { icon: ScrollText, title: "חדש: קריאת תווים", text: "תו על החמשה, לוחצים על שמו — במפתח סול ובמפתח פה.", keys: false },
  { icon: Library, title: "חדש: מילון אקורדים", text: "כל אקורד בגיטרה ובפסנתר, מחשבון קאפו, וזיהוי אקורד מתווים.", keys: false },
  { icon: Calculator, title: "חדש: מחשבון מוזיקלי", text: "טאפ־טמפו, זמני דיליי במילישניות, תדר לתו ומשך שיר.", keys: false },
  { icon: Mic, title: "חיפוש בקול", text: "בחיפוש לוחצים על המיקרופון ואומרים „תפתח את המטרונום”. זהו.", keys: false, voice: true },
  { icon: Search, title: "הקישו / לחיפוש", text: "מכל עמוד, בלי עכבר: כלי, עבודה או פעולה.", keys: true },
  { icon: Download, title: "אפליקציה במכשיר", text: "בדפדפנים שתומכים בכך: „התקנת האפליקציה” באזור האישי.", keys: false },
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
  const hears = speechRecognition() !== null;
  const items = ITEMS.filter((item) => !(touch && item.keys) && !(item.voice && !hears));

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
