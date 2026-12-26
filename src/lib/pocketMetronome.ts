/**
 * The pocket's metronome: a small clock that keeps time while the visitor
 * moves between pages. Clicks are scheduled a little ahead on the audio
 * clock, so a busy page does not make them late; `onBeat` is told as each
 * one is heard.
 */
const AHEAD = 0.14;
const EVERY = 30;

export class PocketMetronome {
  private context: AudioContext | null = null;
  private timer: number | null = null;
  private next = 0;
  private beat = 0;
  private queue: { time: number; beat: number }[] = [];
  private bpm: number;
  private readonly beats: number;
  private readonly onBeat: (beat: number) => void;

  constructor(bpm: number, beats: number, onBeat: (beat: number) => void) {
    this.bpm = bpm;
    this.beats = beats;
    this.onBeat = onBeat;
  }

  setBpm(bpm: number) {
    this.bpm = bpm;
  }

  start() {
    if (this.timer !== null) return;
    this.context ??= new AudioContext({ latencyHint: "interactive" });
    void this.context.resume().catch(() => undefined);
    this.beat = 0;
    this.next = this.context.currentTime + 0.06;
    this.timer = window.setInterval(() => this.tick(), EVERY);
  }

  stop() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.queue = [];
    void this.context?.suspend().catch(() => undefined);
  }

  private tick() {
    const context = this.context;
    if (!context) return;
    // Back from a sleeping tab: carry on from now, not through every missed beat.
    if (this.next < context.currentTime - 0.3) this.next = context.currentTime + 0.05;
    while (this.next < context.currentTime + AHEAD) {
      this.click(this.next, this.beat === 0);
      this.queue.push({ time: this.next, beat: this.beat });
      this.beat = (this.beat + 1) % this.beats;
      this.next += 60 / this.bpm;
    }
    while (this.queue.length && this.queue[0].time <= context.currentTime) this.onBeat(this.queue.shift()!.beat);
  }

  private click(time: number, strong: boolean) {
    const context = this.context!;
    const tone = context.createOscillator();
    const gain = context.createGain();
    tone.type = "triangle";
    tone.frequency.setValueAtTime(strong ? 1660 : 1100, time);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(strong ? 0.5 : 0.3, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.06);
    tone.connect(gain).connect(context.destination);
    tone.start(time);
    tone.stop(time + 0.07);
  }
}
