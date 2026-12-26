import { useEffect, useRef, type RefObject } from "react";
import { isCalm } from "../lib/tuning";

type Props = {
  /** The keys that sound now. */
  held: ReadonlySet<number>;
  /** The keyboard under this canvas; each key carries its number in data-midi. */
  keysRef: RefObject<HTMLElement | null>;
  /** Changes when the keys move (another octave, another width). */
  layout: string;
};

type Trail = { midi: number; from: number; to: number | null };

/** How far a note travels in a second, in pixels. */
const SPEED = 110;

/**
 * What was just played, rising from the keys: a bar grows out of every key
 * for as long as it is held, then lets go and floats up. The width and place
 * of each bar are its own key's, so a melody draws its shape over the piano.
 */
export function KeyTrails({ held, keysRef, layout }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const trailsRef = useRef<Trail[]>([]);
  const wakeRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    const now = performance.now();
    const trails = trailsRef.current;
    for (const trail of trails) if (trail.to === null && !held.has(trail.midi)) trail.to = now;
    for (const midi of held) if (!trails.some((trail) => trail.midi === midi && trail.to === null)) trails.push({ midi, from: now, to: null });
    wakeRef.current();
  }, [held]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    let width = 0;
    let height = 0;
    let frame = 0;
    let colours = ["", ""];
    const places = new Map<number, { left: number; width: number; black: boolean }>();

    const measure = () => {
      const box = canvas.getBoundingClientRect();
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      width = box.width;
      height = box.height;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const style = getComputedStyle(canvas);
      colours = [style.getPropertyValue("--string").trim() || "#9adfc4", style.color];
      places.clear();
      for (const key of keysRef.current?.querySelectorAll<HTMLElement>("[data-midi]") ?? []) {
        const at = key.getBoundingClientRect();
        places.set(Number(key.dataset.midi), { left: at.left - box.left, width: at.width, black: key.classList.contains("black") });
      }
    };

    const draw = () => {
      frame = 0;
      const now = performance.now();
      context.clearRect(0, 0, width, height);
      const calm = isCalm();
      trailsRef.current = trailsRef.current.filter((trail) => trail.to === null || (calm ? now - trail.to < 260 : ((now - trail.to) / 1000) * SPEED < height));
      for (const trail of trailsRef.current) {
        const place = places.get(trail.midi);
        if (!place) continue;
        const bottom = calm || trail.to === null ? height : height - ((now - trail.to) / 1000) * SPEED;
        const long = Math.max(14, (((trail.to ?? now) - trail.from) / 1000) * SPEED);
        const inset = place.black ? 1 : place.width * 0.14;
        context.fillStyle = place.black ? colours[1] : colours[0];
        context.beginPath();
        const top = Math.max(-20, bottom - (calm ? 14 : long));
        context.roundRect(place.left + inset, top, place.width - inset * 2, bottom - top, Math.min(12, (place.width - inset * 2) / 2));
        context.fill();
      }
      if (trailsRef.current.length) frame = requestAnimationFrame(draw);
    };
    const wake = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    wakeRef.current = wake;
    measure();
    wake();
    const observer = new ResizeObserver(() => {
      measure();
      wake();
    });
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
      wakeRef.current = () => undefined;
    };
  }, [keysRef, layout]);

  return <canvas ref={canvasRef} className="key-trails" aria-hidden="true" />;
}
