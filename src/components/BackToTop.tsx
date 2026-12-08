import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";

/** A small round button that appears once the page has been scrolled a
 *  screen or so, and brings the reader back to the top. */
export function BackToTop() {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      setShown(window.scrollY > Math.max(700, window.innerHeight * 1.2));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    check();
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
