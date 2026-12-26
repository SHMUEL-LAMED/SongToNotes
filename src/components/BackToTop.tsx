import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";

/** A small round button that brings the reader back to the top. It comes out
 *  when they turn to scroll up, a screen or more down the page, and stays out
 *  of the way while they read on. */
export function BackToTop() {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    let frame = 0;
    let last = window.scrollY;
    const check = () => {
      frame = 0;
      const now = window.scrollY;
      // A few pixels either way are the finger settling, not a change of mind.
      if (Math.abs(now - last) < 6) return;
      setShown(now < last && now > Math.max(700, window.innerHeight * 1.2));
      last = now;
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  const toTop = () => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
  };

  return (
    <button
      type="button"
      className={`back-to-top ${shown ? "is-shown" : ""}`}
      onClick={toTop}
      aria-label="חזרה לראש העמוד"
      title="חזרה לראש העמוד"
      tabIndex={shown ? 0 : -1}
      aria-hidden={!shown}
    >
      <ArrowUp size={18} aria-hidden="true" />
    </button>
  );
}
