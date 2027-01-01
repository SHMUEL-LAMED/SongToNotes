/**
 * The chord dictionary: what a chord is made of, and the reverse — which
 * chord a handful of notes spell. Pure, so both directions are tested.
 */
import { FLAT_NAMES, ROOT_NAMES, chordHebrew, chordName, type ChordQuality } from "./audioChords";

export type BookQuality = {
  quality: ChordQuality;
  label: string;
  intervals: number[];
  /** The chord's formula in scale degrees: "1 ♭3 5". */
  formula: string;
  /** One line on how the chord sounds and where it is used. */
  feel: string;
};

export const BOOK_QUALITIES: BookQuality[] = [
  { quality: "", label: "מז'ור", intervals: [0, 4, 7], formula: "1 3 5", feel: "בהיר ויציב — האקורד הבסיסי של רוב השירים." },
  { quality: "m", label: "מינור", intervals: [0, 3, 7], formula: "1 ♭3 5", feel: "רך ומהורהר — הצבע של ניגונים רבים." },
  { quality: "7", label: "דומיננט 7", intervals: [0, 4, 7, 10], formula: "1 3 5 ♭7", feel: "מתוח ומבקש להמשיך — מוביל אל אקורד הבית." },
  { quality: "m7", label: "מינור 7", intervals: [0, 3, 7, 10], formula: "1 ♭3 5 ♭7", feel: "מינור עגול וחם יותר." },
  { quality: "maj7", label: "מז'ור 7", intervals: [0, 4, 7, 11], formula: "1 3 5 7", feel: "מז'ור רך וחולמני." },
  { quality: "sus2", label: "sus2", intervals: [0, 2, 7], formula: "1 2 5", feel: "פתוח ואוורירי — לא מז'ור ולא מינור." },
  { quality: "sus4", label: "sus4", intervals: [0, 5, 7], formula: "1 4 5", feel: "מושעה — נפתר בדרך כלל אל המז'ור." },
  { quality: "dim", label: "מוקטן", intervals: [0, 3, 6], formula: "1 ♭3 ♭5", feel: "מתוח מאוד — אקורד מעבר." },
  { quality: "aug", label: "מוגדל", intervals: [0, 4, 8], formula: "1 3 ♯5", feel: "מרחף ולא פתור — מוסיף צבע במעברים." },
];

/** Roots usually written with a flat: E♭, A♭, B♭ (and D♭ / G♭ when asked). */
const FLAT_ROOTS = new Set([3, 8, 10]);

export function prefersFlats(root: number) {
  return FLAT_ROOTS.has(((root % 12) + 12) % 12);
}

export function rootLabel(root: number, flats = prefersFlats(root)) {
  return (flats ? FLAT_NAMES : ROOT_NAMES)[((root % 12) + 12) % 12];
}

export function findQuality(quality: ChordQuality) {
  return BOOK_QUALITIES.find((item) => item.quality === quality) ?? BOOK_QUALITIES[0];
}

/** Pitch classes of a chord, root first. */
export function chordPitchClasses(root: number, quality: ChordQuality) {
  return findQuality(quality).intervals.map((step) => (root + step) % 12);
}

/**
 * MIDI notes for playing the chord: close position from the root in the
 * octave around middle C, so every chord sits in a comfortable register.
 */
export function chordVoicing(root: number, quality: ChordQuality) {
  const base = 48 + (((root % 12) + 12) % 12);
  return findQuality(quality).intervals.map((step) => base + step);
}

/** Note names of a chord, spelled with the chord's own accidentals. */
export function chordNoteNames(root: number, quality: ChordQuality, flats = prefersFlats(root)) {
  // A minor third, diminished fifth or minor seventh reads better flat.
  return findQuality(quality).intervals.map((step) => {
    const pc = (root + step) % 12;
    const flatStep = step === 3 || step === 6 || step === 10;
    return rootLabel(pc, flats || (flatStep && ![1, 6].includes(root % 12)));
  });
}

export type ChordMatch = {
  root: number;
  quality: ChordQuality;
  name: string;
  hebrew: string;
  /** The lowest note when it is not the root: "C/E". */
  bass: number | null;
  /** True when every chosen note belongs to the chord and every chord note was chosen. */
  exact: boolean;
};

/**
 * Chords the chosen notes spell. `notes` are MIDI numbers or pitch classes;
 * the lowest decides the inversion. Exact matches come first; then chords
 * the notes nearly spell (one chord note missing, nothing extra), so two or
 * three notes still suggest something.
 */
export function identifyChord(notes: number[]): ChordMatch[] {
  if (notes.length < 2) return [];
  const sorted = [...notes].sort((a, b) => a - b);
  const bassPc = ((sorted[0] % 12) + 12) % 12;
  const chosen = new Set(sorted.map((note) => ((note % 12) + 12) % 12));
  const exact: ChordMatch[] = [];
  const near: ChordMatch[] = [];
  for (let root = 0; root < 12; root += 1) {
    for (const item of BOOK_QUALITIES) {
      const pcs = new Set(item.intervals.map((step) => (root + step) % 12));
      const extra = [...chosen].some((pc) => !pcs.has(pc));
      if (extra) continue;
      const missing = [...pcs].filter((pc) => !chosen.has(pc)).length;
      if (missing > 1 || (missing === 1 && chosen.size < 2)) continue;
      // A chord missing its root is too much of a guess.
      if (missing === 1 && !chosen.has(root)) continue;
      const flats = prefersFlats(root);
      const bass = bassPc === root ? null : bassPc;
      const match: ChordMatch = {
        root,
        quality: item.quality,
        name: `${chordName(root, item.quality, flats)}${bass === null ? "" : `/${rootLabel(bass, flats)}`}`,
        hebrew: chordHebrew(root, item.quality, flats),
        bass,
        exact: missing === 0,
      };
      (missing === 0 ? exact : near).push(match);
    }
  }
  // Root position first, then the simpler chord (fewer notes).
  const rank = (match: ChordMatch) => (match.bass === null ? 0 : 1) * 10 + findQuality(match.quality).intervals.length;
  exact.sort((a, b) => rank(a) - rank(b));
  near.sort((a, b) => rank(a) - rank(b));
  return [...exact, ...near].slice(0, 8);
}

/** Moves a chord's root for a capo: the shape to play when the capo sits on `fret`. */
export function shapeForCapo(root: number, fret: number) {
  return (((root - fret) % 12) + 12) % 12;
}
