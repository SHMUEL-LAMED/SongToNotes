/**
 * The sound of a string on the page: a plucked-string model (a burst of noise
 * going round a delay line that dulls it a little every turn), worked out
 * once per note and kept. It only ever sounds from a press or a drag, never
 * by itself, and the visitor can turn it off.
 */
import { readTuning } from "./tuning";

const RATE = 32000;
const SECONDS = 2.6;

let context: AudioContext | null = null;
let out: GainNode | null = null;
const notes = new Map<number, AudioBuffer>();

/** The note's samples, −1…1. Exported for the tests. */
export function stringSamples(midi: number, rate = RATE, seconds = SECONDS): Float32Array<ArrayBuffer> {
  const frequency = 440 * 2 ** ((midi - 69) / 12);
  const period = rate / frequency;
  const length = Math.floor(period - 0.5);
  // What is left of a sample is made up by an all-pass, or high notes go flat.
  const fraction = period - 0.5 - length;
  const allpass = (1 - fraction) / (1 + fraction);
  const line = new Float32Array(length);
  // The same burst every time (a fixed generator), softened, and shaped by
  // where a finger would be: near the bridge end.
  let seed = 22695477 + midi * 1103;
  let last = 0;
  for (let i = 0; i < length; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    last = 0.45 * last + 0.55 * (seed / 2147483648);
    line[i] = last;
  }
  const comb = Math.max(1, Math.round(length * 0.17));
  const shaped = line.map((value, i) => value - line[(i + length - comb) % length]);
  const samples = new Float32Array(Math.floor(rate * seconds));
  const keep = 0.9965 ** (1 + 60 / frequency);
  let previous = 0;
  let passIn = 0;
  let passOut = 0;
  let index = 0;
  let peak = 1e-6;
  for (let i = 0; i < samples.length; i += 1) {
    const value = shaped[index];
    const dull = keep * 0.5 * (value + previous);
    previous = value;
    const tuned = allpass * (dull - passOut) + passIn;
    passIn = dull;
    passOut = tuned;
    shaped[index] = tuned;
    index = (index + 1) % length;
    samples[i] = value;
    peak = Math.max(peak, Math.abs(value));
  }
  const fade = Math.floor(rate * 0.25);
  for (let i = 0; i < samples.length; i += 1) {
    samples[i] = (samples[i] / peak) * Math.min(1, (samples.length - i) / fade);
  }
  return samples;
}

/**
 * Sounds a note, 0–1 strong, `pan` −1 (left) to 1. Silent when the visitor
 * turned the page's strings off — unless it was asked for by name (`asked`),
 * as a note to tune by is.
 */
export function pluckNote(midi: number, strength = 0.7, pan = 0, delay = 0, asked = false) {
  if (!asked && !readTuning().sound) return;
  try {
    if (!context) {
      if (typeof AudioContext === "undefined") return;
      context = new AudioContext({ latencyHint: "interactive" });
      out = context.createGain();
      out.gain.value = 0.34;
      out.connect(context.destination);
    }
    if (context.state === "suspended") void context.resume().catch(() => undefined);
    let buffer = notes.get(midi);
    if (!buffer) {
      buffer = context.createBuffer(1, Math.floor(RATE * SECONDS), RATE);
      buffer.copyToChannel(stringSamples(midi), 0);
      notes.set(midi, buffer);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    const gain = context.createGain();
    gain.gain.value = Math.min(1, Math.max(0.08, strength));
    const place = context.createStereoPanner();
    place.pan.value = Math.min(1, Math.max(-1, pan)) * 0.7;
    source.connect(gain).connect(place).connect(out!);
    source.onended = () => place.disconnect();
    source.start(context.currentTime + delay);
  } catch {
    // No sound here; the string still moves.
  }
}

/** All the given notes, one after the other, the way a hand crosses strings. */
export function strumNotes(midis: number[], strength = 0.6, gap = 0.045) {
  midis.forEach((midi, i) => pluckNote(midi, strength, (i / Math.max(1, midis.length - 1)) * 1.4 - 0.7, i * gap));
}
