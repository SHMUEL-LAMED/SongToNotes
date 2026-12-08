import { detectPitch, frequencyToMidi } from "./dsp";

type Point = { time: number; note: number };

// Downsample for bounded, inexpensive melodic contour matching.
export async function melodyContour(buffer: AudioBuffer): Promise<Point[]> {
  const rate = 8000;
  const source = buffer.getChannelData(0);
  const stride = buffer.sampleRate / rate;
  const frame = new Float32Array(640);
  const points: Point[] = [];
  for (let time = 0; time + 0.08 < buffer.duration; time += 0.16) {
    for (let i = 0; i < frame.length; i++) {
      frame[i] = source[Math.floor(time * buffer.sampleRate + i * stride)] ?? 0;
    }
    const pitch = detectPitch(frame, rate, 80, 1000);
    if (pitch.frequency && pitch.clarity >= 0.65) points.push({ time, note: frequencyToMidi(pitch.frequency) });
    if (Math.round(time / 0.16) % 32 === 0) await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  return points;
}

export async function findHum(source: AudioBuffer, query: AudioBuffer) {
  const needle = await melodyContour(query);
  if (needle.length < 10 || needle.length > 120) throw new Error("יש לזמזם מנגינה ברורה במשך 3–15 שניות.");
  const haystack = await melodyContour(source);
  const matches: { time: number; score: number }[] = [];
  for (const speed of [0.8, 1, 1.2]) {
    const count = Math.round(needle.length * speed);
    for (let start = 0; start + count < haystack.length; start++) {
      let error = 0;
      const offset = haystack[start].note - needle[0].note;
      for (let i = 0; i < needle.length; i++) {
        const point = haystack[start + Math.round(i * speed)];
        error += Math.min(12, Math.abs(point.note - needle[i].note - offset));
      }
      matches.push({ time: haystack[start].time, score: error / needle.length });
    }
  }
  const selected: typeof matches = [];
  for (const match of matches.sort((a, b) => a.score - b.score)) {
    if (match.score > 3.5) break;
    if (selected.every((other) => Math.abs(other.time - match.time) > 5)) selected.push(match);
    if (selected.length === 3) break;
  }
  return selected;
}
