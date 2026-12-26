/**
 * What the site is sounding right now, as five numbers — one per string.
 *
 * Every tool plays through its own audio context, so there is no one place to
 * listen. This listens at the only door they share: whatever is connected to
 * a context's speakers is also connected to a small analyser beside them. A
 * microphone is heard the same way, where it enters the page, so the strings
 * answer a voice in the tuner as they answer a drum in the beat maker.
 * Nothing is recorded and nothing leaves the page; the analyser is read a few
 * times a second to decide how far to draw a line.
 */

/** Band edges in Hz: one band per string, from the lowest. */
const EDGES = [40, 170, 420, 1050, 2900, 9500];
export const BANDS = EDGES.length - 1;

type Tap = { context: AudioContext; node: AnalyserNode; data: Uint8Array<ArrayBuffer> };

const taps = new Map<BaseAudioContext, Tap>();
const levels = new Float32Array(BANDS);
const playing = new Set<HTMLMediaElement>();
const wakers = new Set<() => void>();
let readAt = -1;
let started = false;
let watch: number | null = null;

function tapFor(context: BaseAudioContext): Tap | null {
  const known = taps.get(context);
  if (known) return known;
  if (typeof AudioContext === "undefined" || !(context instanceof AudioContext)) return null;
  const node = context.createAnalyser();
  node.fftSize = 1024;
  node.smoothingTimeConstant = 0.72;
  node.minDecibels = -85;
  node.maxDecibels = -18;
  const tap = { context, node, data: new Uint8Array(node.frequencyBinCount) };
  taps.set(context, tap);
  context.addEventListener("statechange", () => {
    if (context.state === "closed") taps.delete(context);
    keepWatch();
  });
  keepWatch();
  return tap;
}

/** While something could be sounding, the sleeping strings are asked now and then to look. */
function keepWatch() {
  const live = playing.size > 0 || [...taps.values()].some((tap) => tap.context.state === "running");
  if (live && watch === null) {
    watch = window.setInterval(() => {
      if (document.hidden) return;
      if (loudest() > 0.04) wakers.forEach((wake) => wake());
    }, 160);
  } else if (!live && watch !== null) {
    window.clearInterval(watch);
    watch = null;
  }
}

/** Starts listening; safe to call more than once, and where there is no Web Audio. */
export function startPulse() {
  if (started || typeof window === "undefined" || typeof AudioNode === "undefined") return;
  started = true;
  const prototype = AudioNode.prototype;
  const connect = prototype.connect as (this: AudioNode, ...args: unknown[]) => unknown;
  const disconnect = prototype.disconnect as (this: AudioNode, ...args: unknown[]) => void;

  prototype.connect = function (this: AudioNode, ...args: unknown[]) {
    const result = connect.apply(this, args);
    try {
      const target = args[0];
      const heard =
        target instanceof AudioDestinationNode ||
        (typeof MediaStreamAudioSourceNode !== "undefined" && this instanceof MediaStreamAudioSourceNode);
      const tap = heard ? tapFor(this.context) : null;
      if (tap && target !== tap.node) connect.call(this, tap.node);
    } catch {
      // The sound itself matters; the strings can stay still.
    }
    return result;
  } as typeof prototype.connect;

  prototype.disconnect = function (this: AudioNode, ...args: unknown[]) {
    disconnect.apply(this, args);
    const tap = args[0] instanceof AudioDestinationNode ? taps.get(this.context) : undefined;
    if (!tap) return;
    try {
      disconnect.call(this, tap.node);
    } catch {
      // Was not connected to it.
    }
  } as typeof prototype.disconnect;

  // A plain player on the page (a preview, a how-to video) has no context to
  // listen to; that it plays at all is enough for a gentle sway.
  const onPlay = (event: Event) => {
    if (!(event.target instanceof HTMLMediaElement) || event.target.muted) return;
    playing.add(event.target);
    keepWatch();
  };
  const onStop = (event: Event) => {
    if (event.target instanceof HTMLMediaElement && playing.delete(event.target)) keepWatch();
  };
  document.addEventListener("playing", onPlay, true);
  for (const name of ["pause", "ended", "emptied"]) document.addEventListener(name, onStop, true);
}

/** Calls back when something starts to sound while nobody is drawing. */
export function onPulse(wake: () => void) {
  wakers.add(wake);
  return () => {
    wakers.delete(wake);
  };
}

function loudest() {
  const now = readLevels(performance.now());
  return Math.max(...now);
}

/**
 * How loud each band is, 0–1. Read once per frame however many strings are
 * on the page: a second call within the same 12 ms returns the first's.
 */
export function readLevels(now: number): Float32Array {
  if (now - readAt < 12) return levels;
  readAt = now;
  levels.fill(0);
  for (const { context, node, data } of taps.values()) {
    if (context.state !== "running") continue;
    node.getByteFrequencyData(data);
    const perBin = context.sampleRate / node.fftSize;
    for (let band = 0; band < BANDS; band += 1) {
      const from = Math.max(1, Math.floor(EDGES[band] / perBin));
      const to = Math.min(data.length - 1, Math.max(from, Math.ceil(EDGES[band + 1] / perBin)));
      let peak = 0;
      let sum = 0;
      for (let bin = from; bin <= to; bin += 1) {
        sum += data[bin];
        if (data[bin] > peak) peak = data[bin];
      }
      const level = (0.6 * peak + 0.4 * (sum / (to - from + 1))) / 255;
      if (level > levels[band]) levels[band] = level;
    }
  }
  for (const element of playing) {
    if (element.paused) {
      playing.delete(element);
      continue;
    }
    const t = element.currentTime;
    for (let band = 0; band < BANDS; band += 1) {
      const sway = (0.26 + 0.16 * Math.sin(t * (2.1 + band * 0.7) + band)) * element.volume;
      if (sway > levels[band]) levels[band] = sway;
    }
  }
  return levels;
}
