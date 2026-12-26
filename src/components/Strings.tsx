import { useEffect, useRef } from "react";
import { onPulse, readLevels } from "../lib/pulse";
import { pluckNote } from "../lib/pluck";
import { createString, displacement, pluckString, stepString, type StringState } from "../lib/stringPhysics";
import { STRINGS } from "../lib/tools";
import { isCalm } from "../lib/tuning";

type Props = {
  className?: string;
  /** Lying across the page, or standing up along the rail. */
  direction?: "across" | "down";
  /** Every string in the text's own colour, for strings that lie on a coloured band. */
  ink?: boolean;
  /** How thick the lowest string is; each one after it is thinner. */
  weight?: number;
  /** Where the strings lie, as shares of the height (or the width, standing). */
  places?: number[];
  /** How far they swing at most, in pixels. */
  reach?: number;
  /** Only this one of the five (its group's id), at the first of `places`. */
  only?: string;
  /** Whether the element around the canvas plays them: passing sweeps, pressing sounds. */
  playable?: boolean;
};

const EVEN = [0.1, 0.3, 0.5, 0.7, 0.9];
/** The points a string is drawn through. */
const POINTS = 56;
const COLOURS = STRINGS.map((item) => `--s-${item.id}`);

/** A press on one of these is meant for it, not for the string under it. */
const CONTROL = "button, a, input, select, textarea, label, summary, video, audio, [role=button], [data-no-strum]";

/* ---- one clock for every string on the page; it stops when all are still ---- */

const drawers = new Set<(now: number, dt: number) => boolean>();
let frame = 0;
let before = 0;

function tick(now: number) {
  const dt = before ? (now - before) / 1000 : 1 / 60;
  before = now;
  let moving = false;
  for (const draw of drawers) if (draw(now, dt)) moving = true;
  if (moving && !document.hidden) frame = requestAnimationFrame(tick);
  else {
    frame = 0;
    before = 0;
  }
}

function wake() {
  if (!frame) frame = requestAnimationFrame(tick);
}

/**
 * The five strings, alive: they bend under the pointer and spring back, sound
 * when they are pressed or strummed with the button down, and sway with
 * whatever the page is playing — each to its own part of the sound. The
 * canvas itself takes no clicks; the element it lies in does, so text and
 * buttons over the strings keep working. For a visitor who asked for less
 * motion they are five still lines that still sound.
 */
export function Strings({ className, direction = "across", ink = false, weight = 5, places = EVEN, reach = 34, only, playable = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const placesKey = places.join(",");

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    const host = canvas?.parentElement;
    if (!canvas || !context || !host) return;
    const spots = placesKey.split(",").map(Number);
    const strings: StringState[] = spots.map((_, index) => createString(index));
    const across = direction === "across";
    let width = 0;
    let height = 0;
    let colours: string[] = [];
    let seen = true;
    let dirty = true;
    /** The string held under the pointer, where, and how far it is pulled. */
    let held: { index: number; at: number; pull: number } | null = null;

    const length = () => (across ? width : height);
    const breadth = () => (across ? height : width);
    const single = only ? STRINGS.findIndex((item) => item.id === only) : -1;
    const colour = (index: number) => STRINGS[single >= 0 ? single : Math.round((index / Math.max(1, spots.length - 1)) * (STRINGS.length - 1))];

    const recolour = () => {
      const style = getComputedStyle(canvas);
      colours = spots.map((_, index) => (ink ? style.color : style.getPropertyValue(COLOURS[STRINGS.indexOf(colour(index))]).trim() || style.color));
      dirty = true;
      wake();
    };

    const resize = () => {
      const box = canvas.getBoundingClientRect();
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      if (Math.abs(box.width - width) < 0.5 && Math.abs(box.height - height) < 0.5) return;
      width = box.width;
      height = box.height;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      dirty = true;
      wake();
    };

    const draw = (now: number, dt: number) => {
      if (!seen || width === 0) return false;
      const calm = isCalm();
      const levels = calm ? null : readLevels(now);
      let moving = held !== null;
      strings.forEach((string, index) => {
        const band = Math.min(levels ? levels.length - 1 : 0, index);
        if (stepString(string, dt, levels ? levels[band] : 0, reach)) moving = true;
      });
      if (!moving && !dirty) return false;
      dirty = moving;
      context.clearRect(0, 0, width, height);
      context.lineCap = "butt";
      context.lineJoin = "round";
      strings.forEach((string, index) => {
        const rest = spots[index] * breadth();
        const thick = Math.max(1.25, weight * (1 - (index / spots.length) * 0.68));
        context.strokeStyle = colours[index];
        context.fillStyle = colours[index];
        if (held?.index === index) {
          // Bent under a finger: two straight halves, a little rounded at the tip.
          const tip = held.at * length();
          context.lineWidth = thick;
          context.beginPath();
          line(0, rest, true);
          curve(tip, rest + held.pull * 1.04, tip, rest + held.pull, 0.12);
          line(length(), rest);
          context.stroke();
          return;
        }
        const offsets: number[] = [];
        let widest = 0;
        for (let point = 0; point <= POINTS; point += 1) {
          const y = displacement(string, point / POINTS);
          offsets.push(y);
          widest = Math.max(widest, Math.abs(y));
        }
        if (widest > 1.5) {
          // The blur a moving string leaves: the room between it and its mirror image.
          context.globalAlpha = 0.2;
          context.beginPath();
          offsets.forEach((y, point) => line((point / POINTS) * length(), rest + y, point === 0));
          for (let point = POINTS; point >= 0; point -= 1) line((point / POINTS) * length(), rest - offsets[point]);
          context.closePath();
          context.fill();
          context.globalAlpha = 1;
        }
        context.lineWidth = thick;
        context.beginPath();
        if (widest === 0) {
          line(0, rest, true);
          line(length(), rest);
        } else {
          offsets.forEach((y, point) => line((point / POINTS) * length(), rest + y, point === 0));
        }
        context.stroke();
      });
      return moving;
    };

    function line(along: number, off: number, start = false) {
      const [x, y] = across ? [along, off] : [off, along];
      if (start) context!.moveTo(x, y);
      else context!.lineTo(x, y);
    }
    function curve(along: number, off: number, tipAlong: number, tipOff: number, round: number) {
      const span = length() * round * 0.2;
      line(along - span, off * 0.98 + (off - tipOff));
      const [cx, cy] = across ? [tipAlong, tipOff] : [tipOff, tipAlong];
      const [ex, ey] = across ? [along + span, off * 0.98 + (off - tipOff)] : [off * 0.98 + (off - tipOff), along + span];
      context!.quadraticCurveTo(cx, cy, ex, ey);
    }

    const ring = (index: number, at: number, pull: number, sound: boolean) => {
      if (!isCalm()) pluckString(strings[index], at, pull);
      dirty = true;
      wake();
      if (sound) pluckNote(colour(index).midi, Math.min(1, 0.35 + Math.abs(pull) / 60), at * 2 - 1);
    };

    /* ---- under the hand ---- */

    let last: { along: number; off: number; time: number } | null = null;
    let down = false;

    const place = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      const x = event.clientX - box.left;
      const y = event.clientY - box.top;
      return across ? { along: x, off: y } : { along: y, off: x };
    };

    const release = (sound: boolean) => {
      if (!held) return;
      const { index, at, pull } = held;
      held = null;
      ring(index, at, pull, sound);
    };

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || (event.target instanceof Element && event.target.closest(CONTROL))) return;
      const { along, off } = place(event);
      down = true;
      last = { along, off, time: event.timeStamp };
      const nearest = spots.reduce((best, spot, index) => (Math.abs(spot * breadth() - off) < Math.abs(spots[best] * breadth() - off) ? index : best), 0);
      const away = off - spots[nearest] * breadth();
      if (Math.abs(away) < 18) {
        held = { index: nearest, at: along / length(), pull: away };
        wake();
      }
    };

    const onMove = (event: PointerEvent) => {
      const { along, off } = place(event);
      const inside = along >= 0 && along <= length();
      if (held) {
        const pull = off - spots[held.index] * breadth();
        held.at = Math.min(0.97, Math.max(0.03, along / length()));
        held.pull = pull;
        // Pulled too far, it slips from under the finger.
        if (Math.abs(pull) > reach * 1.5) {
          held.pull = Math.sign(pull) * reach * 1.4;
          release(true);
        }
        last = { along, off, time: event.timeStamp };
        wake();
        return;
      }
      if (last && inside) {
        const speed = Math.min(1, Math.abs(off - last.off) / Math.max(4, event.timeStamp - last.time) / 2.2);
        spots.forEach((spot, index) => {
          const rest = spot * breadth();
          if ((last!.off - rest) * (off - rest) >= 0 || last!.off === rest) return;
          const pull = Math.sign(off - last!.off) * reach * (0.22 + 0.6 * speed);
          ring(index, along / length(), pull, down);
        });
      }
      last = { along, off, time: event.timeStamp };
    };

    const onUp = () => {
      release(true);
      down = false;
    };
    const onLeave = () => {
      last = null;
    };
    // A finger that turned out to be scrolling: the string goes back quietly.
    const onCancel = () => {
      release(false);
      down = false;
      last = null;
    };

    const onRing = (event: Event) => {
      const { index: rung, strength } = (event as CustomEvent<{ index: number; strength: number }>).detail;
      const index = single < 0 ? rung : rung === single ? 0 : -1;
      if (strings[index]) ring(index, 0.2 + 0.12 * index, reach * 0.7 * strength, false);
    };

    resize();
    recolour();
    drawers.add(draw);
    wake();
    const stopPulse = onPulse(wake);
    const sizes = new ResizeObserver(resize);
    sizes.observe(canvas);
    const sight = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting;
      if (seen) {
        dirty = true;
        wake();
      }
    });
    sight.observe(canvas);
    // The theme and the page's colour are attributes on elements above.
    const looks = new MutationObserver(recolour);
    looks.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "style", "data-accent-lock"] });
    window.addEventListener("strings:ring", onRing);
    if (playable) {
      host.addEventListener("pointerdown", onDown);
      host.addEventListener("pointermove", onMove);
      host.addEventListener("pointerleave", onLeave);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    }
    return () => {
      drawers.delete(draw);
      stopPulse();
      sizes.disconnect();
      sight.disconnect();
      looks.disconnect();
      window.removeEventListener("strings:ring", onRing);
      host.removeEventListener("pointerdown", onDown);
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
  }, [direction, ink, only, placesKey, playable, reach, weight]);

  return <canvas ref={canvasRef} className={`strings${className ? ` ${className}` : ""}`} aria-hidden="true" />;
}
