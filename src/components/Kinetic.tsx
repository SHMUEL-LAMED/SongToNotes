import type { CSSProperties } from "react";

/**
 * A headline whose letters arrive one by one, wide and then squeezed, and
 * hop when the pointer passes over them. The words stay whole (a line never
 * breaks inside one) and the element's text is the plain text; the heading
 * around it carries it as its name, so it is never spelled out letter by
 * letter.
 */
export function Kinetic({ text, from = 0 }: { text: string; from?: number }) {
  let index = from;
  const words = text.split(" ");
  return (
    <span className="kinetic" aria-hidden="true">
      {words.map((word, at) => (
        <span key={`${word}-${at}`}>
          <span className="kinetic-word">
            {Array.from(word).map((letter, i) => (
              <span key={i} className="kinetic-letter" style={{ "--i": index++ } as CSSProperties}>
                {letter}
              </span>
            ))}
          </span>
          {at < words.length - 1 ? " " : ""}
        </span>
      ))}
    </span>
  );
}
