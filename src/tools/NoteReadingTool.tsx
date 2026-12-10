import { Check, Play, RotateCcw, SkipForward, Volume2, VolumeX, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { BASS_CLEF, CLEF_SPACE, TREBLE_CLEF } from "../lib/clefGlyphs";
import {
  CLEF_LABELS,
  EMPTY_READING_STATS,
  LETTERS,
  LEVEL_LABELS,
  averageSeconds,
  createReadingQuestion,
  fullName,
  ledgerLines,
  letterForKey,
  noteLabel,
  normalizeReadingStats,
  readingAccuracy,
  recordReading,
  type ClefChoice,
  type NameStyle,
  type ReadingLevel,
  type ReadingQuestion,
  type ReadingStats,
} from "../lib/noteReading";
import { NotePlayer } from "../lib/synth";
import { Choice } from "../components/ChoiceRow";
import "./practice-plus.css";

const SETTINGS_KEY = "musictools.reading.v1";
const CLEFS: ClefChoice[] = ["treble", "bass", "both"];
const LEVELS: ReadingLevel[] = ["easy", "medium", "hard"];

type Saved = { clef: ClefChoice; level: ReadingLevel; names: NameStyle; sound: boolean; stats: ReadingStats };

function loadSaved(): Saved {
  const fallback: Saved = { clef: "treble", level: "easy", names: "solfege", sound: true, stats: EMPTY_READING_STATS };
  try {
    const parsed = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null") as Partial<Saved> | null;
    if (!parsed) return fallback;
    return {
      clef: CLEFS.includes(parsed.clef as ClefChoice) ? (parsed.clef as ClefChoice) : fallback.clef,
      level: LEVELS.includes(parsed.level as ReadingLevel) ? (parsed.level as ReadingLevel) : fallback.level,
      names: parsed.names === "letters" ? "letters" : "solfege",
      sound: parsed.sound !== false,
      stats: normalizeReadingStats(parsed.stats),
    };
  } catch {
    return fallback;
  }
}

/** Staff geometry, in SVG units. */
const SPACE = 16;
const WIDTH = 300;
const STAFF_LEFT = 14;
const STAFF_RIGHT = WIDTH - 14;
/** y of the bottom line; leaves room for two ledger lines and a note under them. */
const BOTTOM = 150;
const HEIGHT = 196;
const yOf = (position: number) => BOTTOM - (position * SPACE) / 2;

/** One staff with its clef and a whole note at a position. */
function Staff({ question, state }: { question: ReadingQuestion; state: "ask" | "right" | "wrong" }) {
  const scale = SPACE / CLEF_SPACE;
  const clefLine = question.clef === "treble" ? 2 : 6;
  const noteX = 190;
  const noteY = yOf(question.position);
  const label = `${question.clef === "treble" ? "מפתח סול" : "מפתח פה"}, תו על ${
    question.position % 2 === 0 ? "קו" : "רווח"
  }`;
  return (
    <svg className="reading-staff" data-state={state} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={label}>
      {[0, 2, 4, 6, 8].map((position) => (
        <line key={position} x1={STAFF_LEFT} x2={STAFF_RIGHT} y1={yOf(position)} y2={yOf(position)} className="reading-line" />
      ))}
      <path
        className="reading-clef"
        d={question.clef === "treble" ? TREBLE_CLEF : BASS_CLEF}
        transform={`translate(${STAFF_LEFT + (question.clef === "treble" ? 10 : 8)} ${yOf(clefLine)}) scale(${scale})`}
      />
      {ledgerLines(question.position).map((position) => (
        <line key={position} x1={noteX - 17} x2={noteX + 17} y1={yOf(position)} y2={yOf(position)} className="reading-line" />
      ))}
      {/* A whole note: an outlined, tilted oval. */}
      <g transform={`translate(${noteX} ${noteY}) rotate(-20)`} className="reading-note">
        <ellipse rx={SPACE * 0.68} ry={SPACE * 0.46} />
        <ellipse rx={SPACE * 0.3} ry={SPACE * 0.24} className="reading-note-hole" transform="rotate(-25)" />
      </g>
    </svg>
  );
}

/**
 * Sight-reading drills: a note is drawn on the staff, the visitor names it
 * with a button, a letter key or a digit. Answer times are measured, and
 * the note sounds once answered so the eye and the ear learn together.
 */
export function NoteReadingTool() {
  const [saved] = useState(loadSaved);
  const [clef, setClef] = useState<ClefChoice>(saved.clef);
  const [level, setLevel] = useState<ReadingLevel>(saved.level);
  const [names, setNames] = useState<NameStyle>(saved.names);
  const [sound, setSound] = useState(saved.sound);
  const [stats, setStats] = useState<ReadingStats>(saved.stats);
  const [question, setQuestion] = useState<ReadingQuestion | null>(null);
  const [answered, setAnswered] = useState<number | null>(null);
  const askedAtRef = useRef(0);
  const playerRef = useRef<NotePlayer | null>(null);
  const rootRef = useRef<HTMLElement>(null);
  const autoRef = useRef(0);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ clef, level, names, sound, stats } satisfies Saved));
    } catch {
      // Private browsing: the score lasts as long as the tab.
    }
  }, [clef, level, names, sound, stats]);

  useEffect(
    () => () => {
      window.clearTimeout(autoRef.current);
      playerRef.current?.dispose();
      playerRef.current = null;
    },
    [],
  );

  const playNote = useCallback(
    (midi: number) => {
      if (!sound) return;
      if (!playerRef.current) {
        playerRef.current = new NotePlayer();
        playerRef.current.setInstrument("piano");
        playerRef.current.setVolume(0.85);
      }
      const engine = playerRef.current;
      engine.stop(true);
      engine.load([{ midi, start: 0, duration: 0.9, confidence: 0.9 }], 0);
      void engine.play(0);
    },
    [sound],
  );

  const next = useCallback(() => {
    window.clearTimeout(autoRef.current);
    setQuestion((previous) => createReadingQuestion(clef, level, previous));
    setAnswered(null);
    askedAtRef.current = performance.now();
  }, [clef, level]);

  const reset = useCallback(() => {
    window.clearTimeout(autoRef.current);
    setQuestion(null);
    setAnswered(null);
  }, []);

  const answer = useCallback(
    (letter: number) => {
      if (!question || answered !== null) return;
      const right = letter === question.letter;
      setAnswered(letter);
      setStats((current) => recordReading(current, right, performance.now() - askedAtRef.current));
      playNote(question.midi);
      // A right answer moves on by itself; a wrong one waits to be read.
      if (right) autoRef.current = window.setTimeout(next, 850);
    },
    [answered, next, playNote, question],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target && (["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName) || target.isContentEditable)) return;
      const inside = !target || target === document.body || Boolean(rootRef.current?.contains(target));
      if (!inside) return;
      const onControl = Boolean(target?.closest("button, a[href], summary"));
      if (event.key === "Enter" && !onControl && (answered !== null || !question)) {
        event.preventDefault();
        if (!event.repeat) next();
        return;
      }
      const letter = letterForKey(event);
      if (letter !== null && question && answered === null) {
        event.preventDefault();
        answer(letter);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [answer, answered, next, question]);

  const right = question !== null && answered === question.letter;

  return (
    <section className="tool-body reading-tool" ref={rootRef}>
      <div className="settings-panel">
        <div className="settings-grid">
          <Choice label="מפתח" items={CLEFS} value={clef} labelOf={(item) => CLEF_LABELS[item]} onChange={(item) => { reset(); setClef(item); }} />
          <Choice label="רמה" items={LEVELS} value={level} labelOf={(item) => LEVEL_LABELS[item]} onChange={(item) => { reset(); setLevel(item); }} />
          <Choice
            label="שמות התווים"
            items={["solfege", "letters"] as NameStyle[]}
            value={names}
            labelOf={(item) => (item === "solfege" ? "דו רה מי" : "C D E")}
            onChange={setNames}
          />
          <div className="setting-field">
            <span>צליל</span>
            <button type="button" className="secondary-button" aria-pressed={sound} onClick={() => setSound((value) => !value)}>
              {sound ? <Volume2 size={17} /> : <VolumeX size={17} />} {sound ? "מושמע אחרי תשובה" : "כבוי"}
            </button>
          </div>
        </div>
      </div>

      <div className="ear-stage reading-stage">
        {!question ? (
          <div className="ear-empty">
            <p>תו מופיע על החמשה — לוחצים על שמו. אפשר לענות גם במקלדת: האותיות C–B או הספרות 1–7.</p>
            <button className="primary-button" type="button" onClick={next}>
              <Play size={20} /> התחל תרגול
            </button>
          </div>
        ) : (
          <>
            <Staff question={question} state={answered === null ? "ask" : right ? "right" : "wrong"} />
            <div className="reading-answers" role="group" aria-label="איזה תו זה?">
              {LETTERS.map((_, letter) => {
                const isAnswer = answered !== null && letter === question.letter;
                const chosenWrong = answered === letter && !isAnswer;
                return (
                  <button
                    key={letter}
                    type="button"
                    className={`ear-choice reading-choice ${isAnswer ? "is-right" : ""} ${chosenWrong ? "is-wrong" : ""}`}
                    onClick={() => answer(letter)}
                    disabled={answered !== null}
                    aria-keyshortcuts={`${letter + 1} ${LETTERS[letter]}`}
                  >
                    <span>{noteLabel(letter, names)}</span>
                    <small aria-hidden="true">{noteLabel(letter, names === "solfege" ? "letters" : "solfege")}</small>
                    {isAnswer && <Check size={16} />}
                    {chosenWrong && <X size={16} />}
                  </button>
                );
              })}
            </div>
            <div className="ear-verdict" role="status" aria-live="polite">
              {answered === null ? (
                <span className="ear-waiting">איזה תו זה?</span>
              ) : (
                <>
                  <strong className={right ? "is-right" : "is-wrong"}>{right ? "נכון!" : `לא — זה ${fullName(question)}`}</strong>
                  {right && <span>{fullName(question)}</span>}
                  {!right && (
                    <button className="secondary-button" type="button" onClick={next}>
                      <SkipForward size={18} /> התו הבא
                    </button>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>

      <div className="ear-score">
        <div><strong>{stats.asked}</strong><span>תווים</span></div>
        <div><strong>{readingAccuracy(stats)}%</strong><span>דיוק</span></div>
        <div><strong>{averageSeconds(stats) || "—"}</strong><span>שניות לתו</span></div>
        <div><strong>{stats.best}</strong><span>שיא רצף</span></div>
        <button className="link-button" type="button" onClick={() => setStats(EMPTY_READING_STATS)} disabled={stats.asked === 0}>
          <RotateCcw size={15} /> אפס ניקוד
        </button>
      </div>
    </section>
  );
}
