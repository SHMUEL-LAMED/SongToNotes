/**
 * The singing trainer's rules: which notes to ask for, how far a sung pitch
 * is from the target, and when a note counts as held. Pure, so the scoring
 * can be tested without a microphone.
 */
import { frequencyToMidi } from "./dsp";

export type VoiceRange = "low" | "mid" | "high";
export type SingMode = "note" | "scale";
export type Tolerance = "easy" | "medium" | "hard";

export const RANGE_LABELS: Record<VoiceRange, string> = {
  low: "נמוך",
  mid: "בינוני",
  high: "גבוה / ילדים",
};

/** MIDI ranges, lowest and highest note asked. */
export const RANGES: Record<VoiceRange, [number, number]> = {
  low: [43, 60], // G2–C4
  mid: [48, 67], // C3–G4
  high: [60, 76], // C4–E5
};

export const MODE_LABELS: Record<SingMode, string> = {
  note: "תו בודד",
  scale: "סולם עולה",
};

export const TOLERANCE_LABELS: Record<Tolerance, string> = {
  easy: "סלחני",
  medium: "רגיל",
  hard: "מדויק",
};

/** How close, in cents, counts as on the note. */
export const TOLERANCE_CENTS: Record<Tolerance, number> = { easy: 50, medium: 30, hard: 15 };

/** How long the voice has to stay on the note, in milliseconds. */
export const HOLD_MS = 700;

const MAJOR = [0, 2, 4, 5, 7, 9, 11, 12];

/**
 * The notes of one exercise: a single note, or the eight notes of a major
 * scale whose top still fits in the range.
 */
export function createTargets(range: VoiceRange, mode: SingMode, previousFirst: number | null = null, random: () => number = Math.random): number[] {
  const [low, high] = RANGES[range];
  const top = mode === "scale" ? high - 12 : high;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const first = low + Math.floor(random() * (top - low + 1));
    if (first === previousFirst && top > low) continue;
    return mode === "scale" ? MAJOR.map((step) => first + step) : [first];
  }
  return mode === "scale" ? MAJOR.map((step) => low + step) : [low];
}

/**
 * Cents between a sung frequency and the target note. With `anyOctave` the
 * same note an octave or two away counts — a child or a low voice singing
 * along should not be marked wrong for their register.
 */
export function centsFromTarget(frequency: number, target: number, anyOctave: boolean, referenceA4 = 440) {
  const sung = frequencyToMidi(frequency, referenceA4);
  let diff = (sung - target) * 100;
  if (anyOctave) {
    diff = ((((diff + 600) % 1200) + 1200) % 1200) - 600;
  }
  return diff;
}

/** Words for a distance: "גבוה מדי ב־2 חצאי טון", "קצת נמוך", "בול!". */
export function describeDistance(cents: number, tolerance: number) {
  if (Math.abs(cents) <= tolerance) return "בול! החזיקו…";
  const semitones = Math.round(Math.abs(cents) / 100);
  const direction = cents > 0 ? "גבוה" : "נמוך";
  if (semitones === 0) return `קצת ${direction} מדי`;
  return `${direction} מדי ב־${semitones === 1 ? "חצי טון" : `${semitones} חצאי טון`}`;
}

/**
 * Time held on the note: it grows while the voice is in tolerance and drains
 * at double speed outside it, so a wavering voice has to settle rather than
 * collect the time in scraps.
 */
export function advanceHold(heldMs: number, onNote: boolean, elapsedMs: number) {
  const step = Math.max(0, Math.min(elapsedMs, 200));
  return onNote ? Math.min(HOLD_MS, heldMs + step) : Math.max(0, heldMs - step * 2);
}

export type SingStats = { notes: number; exercises: number; best: number; streak: number };
export const EMPTY_SING_STATS: SingStats = { notes: 0, exercises: 0, best: 0, streak: 0 };

export function normalizeSingStats(value: unknown): SingStats {
  const item = (value ?? {}) as Partial<SingStats>;
  const count = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0);
  return { notes: count(item.notes), exercises: count(item.exercises), best: count(item.best), streak: count(item.streak) };
}
