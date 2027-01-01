import type { DemucsResult } from "demucs-web";

/** What the page and the separation worker say to each other, and the arithmetic between passes. */
export type StemsRequest =
  | { type: "load"; model: ArrayBuffer; runtimeBinary?: ArrayBuffer }
  | { type: "run"; left: Float32Array; right: Float32Array; passes: number };
export type StemsResponse =
  | { type: "ready" }
  | { type: "progress"; pass: number; fraction: number }
  | { type: "done"; result: DemucsResult }
  | { type: "error"; message: string };

export const STEM_NAMES = ["vocals", "drums", "bass", "other"] as const;

/** One segment of the network, in samples at 44.1 kHz. */
export const SEGMENT_SAMPLES = 343_980;

/** `a` becomes the average of `a` and `b` (with `b` optionally negated). */
export function averageInto(a: Float32Array, b: Float32Array, sign: 1 | -1) {
  for (let index = 0; index < a.length; index += 1) a[index] = (a[index] + sign * (b[index] ?? 0)) / 2;
}

/** The same sound upside down. */
export const mirror = (channel: Float32Array) => channel.map((sample) => -sample);

/**
 * A recording shorter than about two seconds made the network's segment count
 * come out as zero, and the result was silence. Padded to one whole segment it
 * is separated like any other.
 */
export function padToSegment(channel: Float32Array) {
  if (channel.length >= SEGMENT_SAMPLES) return channel;
  const padded = new Float32Array(SEGMENT_SAMPLES);
  padded.set(channel);
  return padded;
}
