import type { CSSProperties } from "react";

type Voice = { id: string; label: string; short: string; hue: number };

type Props = {
  voices: Voice[];
  /** 0 = silent, 1 = a hit, 2 = an accented hit. */
  cells: Record<string, number[]>;
  muted: (voice: string) => boolean;
  /** The step sounding now, or -1. */
  current: number;
  /** How long one step lasts, in seconds, so the hand glides between them. */
  stepSeconds: number;
  playing: boolean;
  bpm: number;
  onCycle: (voice: string, step: number) => void;
  onToggle: () => void;
};

const SIZE = 640;
const MID = SIZE / 2;
const OUTER = 306;
const INNER = 92;

function point(radius: number, turn: number) {
  const angle = (turn - 0.25) * Math.PI * 2;
  return `${(MID + Math.cos(angle) * radius).toFixed(2)} ${(MID + Math.sin(angle) * radius).toFixed(2)}`;
}

/** One cell of a ring: the slice between two radii and two parts of the turn. */
function slice(inside: number, outside: number, from: number, to: number) {
  return `M${point(inside, from)}L${point(outside, from)}A${outside} ${outside} 0 0 1 ${point(outside, to)}L${point(inside, to)}A${inside} ${inside} 0 0 0 ${point(inside, from)}Z`;
}

/**
 * The bar drawn as what it is, a loop: a ring for each drum, the steps around
 * it, and a hand that goes round once a bar. Symmetries that hide in a row of
 * squares show here as shapes. A tap works as it does in the grid.
 */
export function BeatWheel({ voices, cells, muted, current, stepSeconds, playing, bpm, onCycle, onToggle }: Props) {
  const steps = cells[voices[0].id].length;
  const ring = (OUTER - INNER) / voices.length;
  const gap = 0.0035;
  return (
    <div className="beat-wheel" data-playing={playing}>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="group" aria-label="גלגל המקצב">
        {voices.map((voice, row) => {
          const outside = OUTER - row * ring;
          const inside = outside - ring + 4;
          return (
            <g key={voice.id} className={`wheel-ring ${muted(voice.id) ? "is-muted" : ""}`} style={{ "--accent-hue": voice.hue } as CSSProperties}>
              {cells[voice.id].map((cell, step) => (
                <path
                  key={step}
                  d={slice(inside, outside, step / steps + gap, (step + 1) / steps - gap)}
                  className={`wheel-cell ${cell === 1 ? "is-on" : ""} ${cell === 2 ? "is-accent" : ""} ${step % 4 === 0 ? "is-beat" : ""} ${step === current ? "is-now" : ""}`}
                  style={{ transformOrigin: `${MID}px ${MID}px` }}
                  role="button"
                  tabIndex={-1}
                  aria-label={`${voice.label}, צעד ${step + 1}${cell === 2 ? ", מודגש" : cell ? "" : ", ריק"}`}
                  onClick={() => onCycle(voice.id, step)}
                >
                  <title>{`${voice.label} · ${step + 1}`}</title>
                </path>
              ))}
            </g>
          );
        })}
        {playing && (
          <g className="wheel-hand" style={{ animationDuration: `${stepSeconds * steps}s`, transformOrigin: `${MID}px ${MID}px` }}>
            <path d={`M${MID} ${MID - INNER + 6}L${MID} ${MID - OUTER - 6}`} />
            <ellipse cx={MID} cy={MID - OUTER - 6} rx="15" ry="11" transform={`rotate(-20 ${MID} ${MID - OUTER - 6})`} />
          </g>
        )}
      </svg>
      <button type="button" className="wheel-core" onClick={onToggle} aria-label={playing ? "עצירת הביט" : "ניגון הביט"}>
        <strong>{bpm}</strong>
        <span>{playing ? "עצירה" : "ניגון"}</span>
      </button>
    </div>
  );
}
