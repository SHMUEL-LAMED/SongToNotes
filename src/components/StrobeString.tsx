import { useEffect, useRef } from "react";
import { isCalm } from "../lib/tuning";

type Props = {
  /** How far the note is from true, in cents; null while nothing is heard. */
  cents: number | null;
  /** How loud it is, 0 to 1. */
  level: number;
  inTune: boolean;
};

/**
 * The string itself, seen as under a strobe light: its waves drift one way
 * when the note is flat and the other when it is sharp, slower the closer it
 * gets, and stand still when it is true. The eye catches a drift of a cent or
 * two long before a needle visibly moves.
 */
export function StrobeString({ cents, level, inTune }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const state = useRef({ cents, level, inTune });
  useEffect(() => {
    state.current = { cents, level, inTune };
  }, [cents, inTune, level]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    let frame = 0;
    let last = 0;
    let phase = 0;
    let reach = 0;
    let width = 0;
    let height = 0;
    let colours = { string: "", still: "", idle: "" };
    const measure = () => {
      const box = canvas.getBoundingClientRect();
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      width = box.width;
      height = box.height;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const style = getComputedStyle(canvas);
      colours = {
        string: style.getPropertyValue("--string").trim() || "#9adfc4",
        still: style.getPropertyValue("--success").trim() || "#9be77e",
        idle: style.color,
      };
    };
    const draw = (now: number) => {
      const seconds = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      const { cents: off, level: loud, inTune: still } = state.current;
      const target = off === null ? 0 : height * (0.16 + Math.min(1, loud * 1.6) * 0.26);
      reach += (target - reach) * Math.min(1, seconds * 9);
      // Held still inside the band the tuner calls true, so the stop is clear.
      if (off !== null && !still && !isCalm()) phase += off * seconds * 0.24;
      context.clearRect(0, 0, width, height);
      const waves = Math.max(4, Math.round(width / 110));
      const middle = height / 2;
      context.lineCap = "round";
      for (const side of [1, -1]) {
        context.beginPath();
        for (let x = 0; x <= width; x += 5) {
          const share = x / width;
          // Pinned at both ends, as a string is.
          const y = middle + side * Math.sin(share * Math.PI * waves + phase) * reach * Math.min(1, Math.sin(share * Math.PI) * 2.4);
          if (x) context.lineTo(x, y);
          else context.moveTo(x, y);
        }
        context.strokeStyle = off === null ? colours.idle : still ? colours.still : colours.string;
        context.globalAlpha = off === null ? (side === 1 ? 0.5 : 0) : side === 1 ? 1 : 0.34;
        context.lineWidth = side === 1 ? 7 : 4;
        context.stroke();
      }
      context.globalAlpha = 1;
      frame = requestAnimationFrame(draw);
    };
    measure();
    frame = requestAnimationFrame(draw);
    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} className="strobe-string" aria-hidden="true" />;
}
