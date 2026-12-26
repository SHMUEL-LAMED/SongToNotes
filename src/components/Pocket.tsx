import { Minus, Pause, Play, Plus, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { addTap, tempoFromTaps } from "../lib/musicCalc";
import { pluckNote } from "../lib/pluck";
import { PocketMetronome } from "../lib/pocketMetronome";

export type PocketStatus = { beat: number | null; left: string | null };

type Props = {
  open: boolean;
  onClose: () => void;
  /** What the closed pocket's button should show: the running beat, the time left. */
  onStatus: (status: PocketStatus) => void;
};

const TEMPO_KEY = "musictools.pocket.bpm.v1";
const BEATS = 4;
/** A guitar's open strings, from the thickest, and the orchestra's A. */
const NOTES: { midi: number; name: string; string: string }[] = [
  { midi: 40, name: "מי", string: "E2" },
  { midi: 45, name: "לה", string: "A2" },
  { midi: 50, name: "רה", string: "D3" },
  { midi: 55, name: "סול", string: "G3" },
  { midi: 59, name: "סי", string: "B3" },
  { midi: 64, name: "מי", string: "E4" },
  { midi: 69, name: "לה", string: "A4" },
];
const MINUTES = [5, 10, 20, 30];

function readTempo() {
  try {
    const stored = Number(localStorage.getItem(TEMPO_KEY));
    return stored >= 30 && stored <= 260 ? stored : 96;
  } catch {
    return 96;
  }
}

function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * What a musician keeps in a pocket: a metronome, a note to tune by and a
 * practice timer. It opens over any page and keeps going when it is closed
 * and when the page changes, so a song sheet can be read to a beat that was
 * set somewhere else.
 */
export function Pocket({ open, onClose, onStatus }: Props) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [bpm, setBpmState] = useState(readTempo);
  const [playing, setPlaying] = useState(false);
  const [beat, setBeat] = useState<number | null>(null);
  const [until, setUntil] = useState<number | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  const engine = useRef<PocketMetronome | null>(null);
  const taps = useRef<number[]>([]);

  const setBpm = useCallback((value: number) => {
    const next = Math.min(260, Math.max(30, Math.round(value)));
    setBpmState(next);
    engine.current?.setBpm(next);
    try {
      localStorage.setItem(TEMPO_KEY, String(next));
    } catch {
      // For this visit.
    }
  }, []);

  const toggle = () => {
    if (playing) {
      engine.current?.stop();
      setPlaying(false);
      setBeat(null);
      return;
    }
    engine.current ??= new PocketMetronome(bpm, BEATS, setBeat);
    engine.current.setBpm(bpm);
    engine.current.start();
    setPlaying(true);
  };

  useEffect(() => () => engine.current?.stop(), []);

  const tap = () => {
    taps.current = addTap(taps.current, performance.now());
    const tempo = tempoFromTaps(taps.current);
    if (tempo) setBpm(tempo);
  };

  useEffect(() => {
    if (until === null) return;
    const check = () => {
      const seconds = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setLeft(seconds);
      if (seconds > 0) return;
      setUntil(null);
      setLeft(null);
      setDone(true);
      [57, 62, 66, 69, 74].forEach((midi, index) => pluckNote(midi, 0.9, index / 2 - 1, index * 0.12, true));
    };
    check();
    const timer = window.setInterval(check, 250);
    return () => window.clearInterval(timer);
  }, [until]);

  useEffect(() => {
    onStatus({ beat: playing ? beat : null, left: left === null ? null : clock(left) });
  }, [beat, left, onStatus, playing]);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector<HTMLElement>(".pocket-play")?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Element;
      if (!panelRef.current?.contains(target) && !target.closest?.(".pocket-button")) onClose();
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [onClose, open]);

  if (!open) return null;

  return (
    <div className="pocket" ref={panelRef} role="dialog" aria-modal="false" aria-label="הכיס: מטרונום, תו לכיוון וטיימר" data-no-strum>
      <section className="pocket-part is-metronome" data-string="practice" aria-label="מטרונום">
        <header className="pocket-head">
          <h2>מטרונום</h2>
          <button type="button" className="icon-button pocket-close" onClick={onClose} aria-label="סגירת הכיס">
            <X size={18} />
          </button>
        </header>
        <div className="pocket-tempo">
          <button type="button" className="pocket-step" onClick={() => setBpm(bpm - 1)} aria-label="פעימה אחת פחות">
            <Minus size={18} />
          </button>
          <strong key={playing ? beat : "still"} className={playing ? "is-beating" : undefined}>
            {bpm}
          </strong>
          <button type="button" className="pocket-step" onClick={() => setBpm(bpm + 1)} aria-label="פעימה אחת יותר">
            <Plus size={18} />
          </button>
        </div>
        <input
          type="range"
          className="range"
          min={40}
          max={220}
          value={Math.min(220, Math.max(40, bpm))}
          onChange={(event) => setBpm(Number(event.target.value))}
          aria-label="פעימות בדקה"
          style={{ "--range-fill": `${((Math.min(220, Math.max(40, bpm)) - 40) / 180) * 100}%` } as CSSProperties}
        />
        <div className="pocket-beats" aria-hidden="true">
          {Array.from({ length: BEATS }, (_, index) => (
            <i key={index} className={beat === index ? "is-on" : ""} />
          ))}
        </div>
        <div className="pocket-row">
          <button type="button" className="btn btn-primary btn-md pocket-play" onClick={toggle} aria-pressed={playing}>
            {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
            {playing ? "עצירה" : "הפעלה"}
          </button>
          <button type="button" className="btn btn-secondary btn-md" onClick={tap}>
            הקשה בקצב
          </button>
        </div>
      </section>

      <section className="pocket-part" data-string="notation" aria-label="תו לכיוון">
        <h2>תו לכיוון</h2>
        <div className="pocket-notes">
          {NOTES.map((note, index) => (
            <button key={note.midi} type="button" onClick={() => pluckNote(note.midi, 0.95, 0, 0, true)} style={{ "--i": index } as CSSProperties}>
              <b>{note.name}</b>
              <small dir="ltr">{note.string}</small>
            </button>
          ))}
        </div>
      </section>

      <section className="pocket-part" data-string="edit" aria-label="טיימר אימון">
        <h2>טיימר אימון</h2>
        {left !== null ? (
          <div className="pocket-row">
            <strong className="pocket-left" role="timer">
              {clock(left)}
            </strong>
            <button
              type="button"
              className="btn btn-secondary btn-md"
              onClick={() => {
                setUntil(null);
                setLeft(null);
              }}
            >
              ביטול
            </button>
          </div>
        ) : (
          <div className="pocket-minutes">
            {MINUTES.map((minutes) => (
              <button
                key={minutes}
                type="button"
                onClick={() => {
                  setDone(false);
                  setUntil(Date.now() + minutes * 60_000);
                }}
              >
                <b>{minutes}</b> דקות
              </button>
            ))}
          </div>
        )}
        <p role="status" className="pocket-done">
          {done ? "הזמן נגמר. כל הכבוד על האימון." : ""}
        </p>
      </section>
    </div>
  );
}
