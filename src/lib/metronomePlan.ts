/**
 * What the metronome plays beyond a steady click: how loud each beat of the
 * bar is, a tempo that climbs as the bars go by, and bars that fall silent so
 * the player has to carry the beat alone.
 */

/** 2 = accented, 1 = plain, 0 = silent. */
export type BeatLevel = 0 | 1 | 2;

export type Climb = { on: boolean; step: number; bars: number; target: number };

export const MIN_BPM = 30;
export const MAX_BPM = 260;

export const DEFAULT_CLIMB: Climb = { on: false, step: 4, bars: 4, target: 140 };

/** Two bars heard, two bars silent. */
export const GAP_BARS = 2;

export function clampBpm(value: number) {
  return Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(value)));
}

export function defaultLevels(beats: number): BeatLevel[] {
  return Array.from({ length: beats }, (_, index) => (index === 0 ? 2 : 1));
}

export function normalizeLevels(value: unknown, beats: number): BeatLevel[] {
  const fallback = defaultLevels(beats);
  if (!Array.isArray(value)) return fallback;
  return fallback.map((level, index) => {
    const given: unknown = value[index];
    return given === 0 || given === 1 || given === 2 ? given : level;
  });
}

/** A tap on a beat: accented, then plain, then silent, then accented again. */
export function nextLevel(level: BeatLevel): BeatLevel {
  return level === 2 ? 1 : level === 1 ? 0 : 2;
}

export function normalizeClimb(value: unknown): Climb {
  const given = (value ?? {}) as Partial<Climb>;
  const within = (number: unknown, low: number, high: number, fallback: number) =>
    typeof number === "number" && Number.isFinite(number) ? Math.max(low, Math.min(high, Math.round(number))) : fallback;
  return {
    on: given.on === true,
    step: within(given.step, 1, 20, DEFAULT_CLIMB.step),
    bars: within(given.bars, 1, 16, DEFAULT_CLIMB.bars),
    target: within(given.target, MIN_BPM, MAX_BPM, DEFAULT_CLIMB.target),
  };
}

/** The tempo for the bar about to start; `bar` counts from 0. */
export function climbedBpm(bpm: number, bar: number, climb: Climb) {
  if (!climb.on || bar === 0 || bar % climb.bars !== 0 || bpm >= climb.target) return bpm;
  return Math.min(climb.target, bpm + climb.step);
}

export function isGapBar(bar: number, gap: boolean) {
  return gap && Math.floor(bar / GAP_BARS) % 2 === 1;
}

/* The weight on the rod: high up the rod swings slowly, near the pivot fast,
   as on a wound-up metronome. The scale is even by ratio, not by number. */

const SPAN = Math.log(MAX_BPM / MIN_BPM);

/** Where on the rod a tempo sits: 0 at the top, 1 at the bottom of its travel. */
export function weightAt(bpm: number) {
  return Math.log(Math.max(MIN_BPM, Math.min(MAX_BPM, bpm)) / MIN_BPM) / SPAN;
}

export function bpmAt(share: number) {
  return clampBpm(MIN_BPM * Math.exp(Math.max(0, Math.min(1, share)) * SPAN));
}
