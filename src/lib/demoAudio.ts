import { encodeWav } from "./wav";

/** Original synthetic test tones, generated entirely on the device. */
export function createDemoAudio(): File {
  const sampleRate = 22050;
  const notes = [60, 62, 64, 67, 64, 62, 60, 65, 67, 69, 67, 64, 62, 60];
  const frames = Math.round(sampleRate * 0.55);
  const samples = new Float32Array(notes.length * frames);
  for (const [index, note] of notes.entries()) {
    const frequency = 440 * 2 ** ((note - 69) / 12);
    for (let i = 0; i < frames; i++) {
      const time = i / sampleRate;
      const envelope = Math.max(0, Math.min(1, time / 0.025, (0.48 - time) / 0.08));
      const phase = 2 * Math.PI * frequency * time;
      samples[index * frames + i] = 0.32 * envelope * (Math.sin(phase) + 0.2 * Math.sin(2 * phase));
    }
  }
  return new File([encodeWav({ channels: [samples], sampleRate })], "דוגמה.wav", { type: "audio/wav" });
}
