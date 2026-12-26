/**
 * One string, as a sum of its standing waves. A plucked string starts as a
 * bent line; that shape is a mix of modes (one bow, two bows, three…), and
 * each mode then swings at its own rate and dies in its own time — the high
 * ones first, which is why a real string goes from a buzz to a slow sway.
 * Kept as amplitudes rather than as points in space, it can never blow up,
 * and a frame costs the same whatever the frame rate.
 */

export const MODES = 9;

/** Swings per second of the slowest mode: slow enough for the eye to follow. */
const SLOWEST = 5.4;

export type StringState = {
  /** Each mode's displacement and its quadrature, in pixels. */
  a: Float32Array;
  b: Float32Array;
  /** The first mode's rate relative to the others on the page. */
  rate: number;
  /** Seconds since the string was made; drives the swaying from outside. */
  time: number;
  /** How far sound is moving it now (eased), in pixels. */
  drive: number;
  /** Which bow sound moves it in. */
  driveMode: number;
};

export function createString(index: number): StringState {
  return {
    a: new Float32Array(MODES),
    b: new Float32Array(MODES),
    rate: 1 + index * 0.13,
    time: index * 0.7,
    drive: 0,
    driveMode: 1 + (index % 4),
  };
}

/** The share of mode `n` in a string pulled at `at` (0–1). */
function share(n: number, at: number) {
  const p = Math.min(0.96, Math.max(0.04, at));
  return (2 / (n * n * Math.PI * Math.PI * p * (1 - p))) * Math.sin(n * Math.PI * p);
}

/** Lets the string go from `height` pixels at `at` (0–1), on top of what it is doing. */
export function pluckString(string: StringState, at: number, height: number) {
  for (let mode = 0; mode < MODES; mode += 1) string.a[mode] += height * share(mode + 1, at);
}

/** Moves time on. `level` (0–1) is how loud the string's band is; returns whether it still moves. */
export function stepString(string: StringState, seconds: number, level: number, reach: number): boolean {
  const dt = Math.min(0.05, Math.max(0, seconds));
  string.time += dt;
  let energy = 0;
  for (let mode = 0; mode < MODES; mode += 1) {
    const n = mode + 1;
    const angle = 2 * Math.PI * SLOWEST * string.rate * n * dt;
    // The higher the bow, the sooner it is gone.
    const decay = Math.exp(-dt * (0.95 + 0.55 * mode));
    const cos = Math.cos(angle) * decay;
    const sin = Math.sin(angle) * decay;
    const a = string.a[mode];
    const b = string.b[mode];
    string.a[mode] = a * cos - b * sin;
    string.b[mode] = a * sin + b * cos;
    energy += Math.abs(string.a[mode]) + Math.abs(string.b[mode]);
  }
  const target = level > 0.03 ? level * level * reach : 0;
  // Quick to answer, slower to let go.
  string.drive += (target - string.drive) * (1 - Math.exp(-dt * (target > string.drive ? 26 : 7)));
  if (energy < 0.12) {
    string.a.fill(0);
    string.b.fill(0);
    energy = 0;
  }
  if (string.drive < 0.05) string.drive = 0;
  return energy > 0 || string.drive > 0;
}

/** Where the string is at `x` (0–1), in pixels from its rest. */
export function displacement(string: StringState, x: number): number {
  let y = 0;
  for (let mode = 0; mode < MODES; mode += 1) {
    if (string.a[mode] !== 0) y += string.a[mode] * Math.sin((mode + 1) * Math.PI * x);
  }
  if (string.drive > 0) {
    const swing = Math.sin(2 * Math.PI * SLOWEST * string.rate * string.time * 1.6);
    const ripple = Math.sin(2 * Math.PI * SLOWEST * string.rate * string.time * 2.7 + 1);
    y += string.drive * (0.72 * swing * Math.sin(string.driveMode * Math.PI * x) + 0.36 * ripple * Math.sin((string.driveMode + 2) * Math.PI * x));
  }
  return y;
}
