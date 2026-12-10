/**
 * The note-reading trainer: a note is drawn on a staff and the visitor names
 * it. Everything here is pure, so the questions and the scoring can be tested
 * without a page.
 */

export type Clef = "treble" | "bass";
export type ClefChoice = Clef | "both";
export type ReadingLevel = "easy" | "medium" | "hard";
export type NameStyle = "solfege" | "letters";

/** Letters from C, the order the answer buttons follow. */
export const LETTERS = ["C", "D", "E", "F", "G", "A", "B"] as const;
export const SOLFEGE = ["דו", "רה", "מי", "פה", "סול", "לה", "סי"] as const;
const NATURAL_SEMITONES = [0, 2, 4, 5, 7, 9, 11];

export const LEVEL_LABELS: Record<ReadingLevel, string> = {
  easy: "על החמשה",
  medium: "קו עזר אחד",
  hard: "שני קווי עזר",
};

export const CLEF_LABELS: Record<ClefChoice, string> = {
  treble: "מפתח סול",
  bass: "מפתח פה",
  both: "שניהם",
};

/**
 * The note on the staff's bottom line, counted in diatonic steps from C0:
 * E4 for the treble clef, G2 for the bass clef.
 */
const BOTTOM_LINE: Record<Clef, number> = { treble: 4 * 7 + 2, bass: 2 * 7 + 4 };

/** Staff positions (0 = bottom line, 8 = top line, odd = spaces) each level reaches. */
const RANGES: Record<ReadingLevel, [number, number]> = {
  easy: [-1, 9],
  medium: [-3, 11],
  hard: [-5, 13],
};

export type ReadingQuestion = {
  clef: Clef;
  /** 0 = bottom line, counting lines and spaces upward. */
  position: number;
  /** 0–6 from C. */
  letter: number;
  octave: number;
  midi: number;
};

/** The note at a staff position in a clef. */
export function noteAt(clef: Clef, position: number): ReadingQuestion {
  const steps = BOTTOM_LINE[clef] + position;
  const letter = ((steps % 7) + 7) % 7;
  const octave = Math.floor(steps / 7);
  return { clef, position, letter, octave, midi: (octave + 1) * 12 + NATURAL_SEMITONES[letter] };
}

/** Ledger lines a position needs: positions below the staff or above it, even ones only. */
export function ledgerLines(position: number): number[] {
  const lines: number[] = [];
  for (let p = -2; p >= position; p -= 2) lines.push(p);
  for (let p = 10; p <= position; p += 2) lines.push(p);
  return lines;
}

export function noteLabel(letter: number, style: NameStyle) {
  return style === "letters" ? LETTERS[letter] : SOLFEGE[letter];
}

/** Both names together, for the verdict: "סול (G4)". */
export function fullName(question: Pick<ReadingQuestion, "letter" | "octave">) {
  return `${SOLFEGE[question.letter]} (${LETTERS[question.letter]}${question.octave})`;
}

/**
 * A new question. The previous note is never asked twice in a row, so a
 * lucky repeat does not hand out a free point.
 */
export function createReadingQuestion(
  clefChoice: ClefChoice,
  level: ReadingLevel,
  previous: ReadingQuestion | null = null,
  random: () => number = Math.random,
): ReadingQuestion {
  const [low, high] = RANGES[level];
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const clef: Clef = clefChoice === "both" ? (random() < 0.5 ? "treble" : "bass") : clefChoice;
    const position = low + Math.floor(random() * (high - low + 1));
    const question = noteAt(clef, position);
    if (!previous || previous.midi !== question.midi || previous.clef !== question.clef) return question;
  }
  return noteAt(clefChoice === "bass" ? "bass" : "treble", 4);
}

export type ReadingStats = {
  asked: number;
  correct: number;
  streak: number;
  best: number;
  /** Sum of answer times for the correct answers, in milliseconds. */
  totalMs: number;
};

export const EMPTY_READING_STATS: ReadingStats = { asked: 0, correct: 0, streak: 0, best: 0, totalMs: 0 };

export function recordReading(stats: ReadingStats, right: boolean, ms: number): ReadingStats {
  const streak = right ? stats.streak + 1 : 0;
  return {
    asked: stats.asked + 1,
    correct: stats.correct + (right ? 1 : 0),
    streak,
    best: Math.max(stats.best, streak),
    totalMs: stats.totalMs + (right ? Math.max(0, Math.min(ms, 60_000)) : 0),
  };
}

export function readingAccuracy(stats: ReadingStats) {
  return stats.asked ? Math.round((stats.correct / stats.asked) * 100) : 0;
}

/** Average time per correct answer, in seconds with one decimal; 0 before any. */
export function averageSeconds(stats: ReadingStats) {
  return stats.correct ? Math.round(stats.totalMs / stats.correct / 100) / 10 : 0;
}

export function normalizeReadingStats(value: unknown): ReadingStats {
  const item = (value ?? {}) as Partial<ReadingStats>;
  const count = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0);
  const asked = count(item.asked);
  const correct = Math.min(asked, count(item.correct));
  return { asked, correct, streak: count(item.streak), best: count(item.best), totalMs: count(item.totalMs) };
}

/** The answer a physical key gives: C D E F G A B by code (works on a Hebrew layout), or digits 1–7. */
export function letterForKey(event: { code?: string; key?: string }): number | null {
  const code = event.code ?? "";
  if (/^Key[A-G]$/.test(code)) return LETTERS.indexOf(code.slice(3) as (typeof LETTERS)[number]);
  const digit = Number(event.key);
  if (Number.isInteger(digit) && digit >= 1 && digit <= 7) return digit - 1;
  return null;
}
