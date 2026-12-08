/** Render real min/max audio peaks as separated vertical waveform bars.
 * Merge adjacent time buckets without dropping short transients.
 */
export function waveformPath(peaks: Float32Array, width: number, height: number, barCount = 240): string {
  const buckets = Math.floor(peaks.length / 2);
  const count = Math.min(buckets, Math.max(1, Math.floor(barCount)));
  if (!count) return "";
  const step = width / count;
  const barWidth = step * 0.58;
  const middle = height / 2;
  const scale = Math.max(0, middle - 5);
  const clamp = (v: number) => Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0;
  let peak = 0;
  for (const value of peaks) peak = Math.max(peak, Math.abs(clamp(value)));
  // Make quieter recordings legible without inventing any sound during silence.
  const gain = peak > 0 ? Math.min(4, 1 / peak) : 1;
  const segments: string[] = [];
  for (let i = 0; i < count; i++) {
    const from = Math.floor(i * buckets / count);
    const to = Math.floor((i + 1) * buckets / count);
    let min = 0, max = 0;
    for (let j = from; j < to; j++) {
      min = Math.min(min, clamp(peaks[j * 2]));
      max = Math.max(max, clamp(peaks[j * 2 + 1]));
    }
    if (min === 0 && max === 0) continue;
    const x = i * step + (step - barWidth) / 2;
    const y = middle - max * gain * scale;
    const h = (max - min) * gain * scale;
    const r = Math.min(barWidth / 2, h / 2);
    const n = (v: number) => v.toFixed(3);
    segments.push(`M${n(x+r)} ${n(y)}H${n(x+barWidth-r)}Q${n(x+barWidth)} ${n(y)} ${n(x+barWidth)} ${n(y+r)}V${n(y+h-r)}Q${n(x+barWidth)} ${n(y+h)} ${n(x+barWidth-r)} ${n(y+h)}H${n(x+r)}Q${n(x)} ${n(y+h)} ${n(x)} ${n(y+h-r)}V${n(y+r)}Q${n(x)} ${n(y)} ${n(x+r)} ${n(y)}Z`);
  }
  return segments.join(" ");
}
