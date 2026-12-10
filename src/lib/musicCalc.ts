/**
 * Arithmetic musicians and sound editors reach for: tap tempo, note lengths
 * in milliseconds (for delay and reverb), frequency and note, and how long a
 * piece runs. Pure functions, tested on their own.
 */
import { centsOff, frequencyToMidi, midiToFrequency } from "./dsp";

export type NoteLength = { id: string; label: string; beats: number };

const BASE_LENGTHS: NoteLength[] = [
  { id: "1", label: "שלם", beats: 4 },
  { id: "2", label: "חצי", beats: 2 },
  { id: "4", label: "רבע", beats: 1 },
  { id: "8", label: "שמינית", beats: 0.5 },
  { id: "16", label: "שש־עשרה", beats: 0.25 },
  { id: "32", label: "שלושים ושתיים", beats: 0.125 },
];

export type LengthRow = {
  id: string;
  label: string;
  /** Plain, dotted (×1.5) and triplet (×⅔), in milliseconds. */
  plain: number;
  dotted: number;
  triplet: number;
};

/** Milliseconds of one beat at a tempo. */
export function beatMs(bpm: number) {
  return bpm > 0 ? 60_000 / bpm : 0;
}

export function noteLengthTable(bpm: number): LengthRow[] {
  const beat = beatMs(bpm);
  return BASE_LENGTHS.map((item) => ({
    id: item.id,
    label: item.label,
    plain: beat * item.beats,
    dotted: beat * item.beats * 1.5,
    triplet: (beat * item.beats * 2) / 3,
  }));
}

/** "375" / "1,250" / "93.8" — whole milliseconds above 100, a decimal below. */
export function formatMs(ms: number) {
  if (!Number.isFinite(ms) || ms <= 0) return "—";
  return ms >= 100 ? Math.round(ms).toLocaleString("en-US") : (Math.round(ms * 10) / 10).toString();
}

/** A delay time as a rate: one repeat every `ms` is this many hertz. */
export function msToHz(ms: number) {
  return ms > 0 ? 1000 / ms : 0;
}

/** Taps older than this start a new count: the player stopped and started over. */
export const TAP_RESET_MS = 2000;
const TAP_WINDOW = 8;

/**
 * Tempo from tap times (ms, oldest first): the average of the last few gaps,
 * after dropping the one gap furthest from the median — a missed or doubled
 * tap should not drag the reading.
 */
export function tempoFromTaps(taps: number[]): number | null {
  if (taps.length < 2) return null;
  const recent = taps.slice(-TAP_WINDOW - 1);
  const gaps = recent.slice(1).map((time, index) => time - recent[index]).filter((gap) => gap > 0);
  if (!gaps.length) return null;
  let used = gaps;
  if (gaps.length >= 4) {
    const sorted = [...gaps].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    let worst = 0;
    gaps.forEach((gap, index) => {
      if (Math.abs(gap - median) > Math.abs(gaps[worst] - median)) worst = index;
    });
    used = gaps.filter((_, index) => index !== worst);
  }
  const mean = used.reduce((sum, gap) => sum + gap, 0) / used.length;
  const bpm = 60_000 / mean;
  return bpm >= 20 && bpm <= 400 ? Math.round(bpm * 10) / 10 : null;
}

/** Adds a tap, starting over after a pause. */
export function addTap(taps: number[], now: number): number[] {
  const last = taps[taps.length - 1];
  if (last === undefined || now - last > TAP_RESET_MS) return [now];
  return [...taps, now].slice(-TAP_WINDOW - 1);
}

const SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const HEBREW_NAMES = ["דו", "דו♯", "רה", "רה♯", "מי", "פה", "פה♯", "סול", "סול♯", "לה", "לה♯", "סי"];

export type NoteReading = {
  midi: number;
  name: string;
  hebrew: string;
  /** How far the frequency sits from that note, −50…+50. */
  cents: number;
  /** The exact frequency of the nearest note. */
  exact: number;
};

export function noteFromFrequency(frequency: number, referenceA4 = 440): NoteReading | null {
  if (!Number.isFinite(frequency) || frequency < 8 || frequency > 20_000) return null;
  const midi = Math.round(frequencyToMidi(frequency, referenceA4));
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  return {
    midi,
    name: `${SHARP_NAMES[pc]}${octave}`,
    hebrew: `${HEBREW_NAMES[pc]} ${octave}`,
    cents: centsOff(frequency, referenceA4),
    exact: midiToFrequency(midi, referenceA4),
  };
}

export function midiName(midi: number) {
  const pc = ((midi % 12) + 12) % 12;
  return { name: `${SHARP_NAMES[pc]}${Math.floor(midi / 12) - 1}`, hebrew: `${HEBREW_NAMES[pc]} ${Math.floor(midi / 12) - 1}` };
}

/** Seconds a piece of `bars` bars runs at a tempo. */
export function durationSeconds(bars: number, beatsPerBar: number, bpm: number) {
  if (bars <= 0 || beatsPerBar <= 0 || bpm <= 0) return 0;
  return (bars * beatsPerBar * 60) / bpm;
}

/** The tempo that fits `bars` bars into `seconds`. */
export function tempoForDuration(bars: number, beatsPerBar: number, seconds: number) {
  if (bars <= 0 || beatsPerBar <= 0 || seconds <= 0) return 0;
  return (bars * beatsPerBar * 60) / seconds;
}

/** "3:05" */
export function formatClock(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** New tempo after a speed change of `percent` (100 = unchanged), and the pitch shift it brings when pitch is not kept. */
export function speedChange(bpm: number, percent: number) {
  const ratio = percent / 100;
  return {
    bpm: bpm * ratio,
    semitones: ratio > 0 ? 12 * Math.log2(ratio) : 0,
  };
}
