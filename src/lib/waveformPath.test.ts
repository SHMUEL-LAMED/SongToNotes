import { describe, expect, it } from "vitest";
import { waveformPath } from "./waveformPath";

describe("waveform bars", () => {
  it("leaves silence empty", () => {
    expect(waveformPath(new Float32Array(20), 1000, 96)).toBe("");
  });
  it("keeps individual peaks separated and covers the duration", () => {
    const path = waveformPath(new Float32Array([-1, 1, -.5, .5, -.25, .25]), 300, 100);
    expect(path.match(/M/g)).toHaveLength(3);
    expect(path).toContain("M21.000 5.000h58.000v90.000");
    expect(path).toContain("M221.000");
  });
  it("retains transients when combining neighboring buckets", () => {
    const path = waveformPath(new Float32Array([0, 0, -1, 1, 0, 0, 0, 0]), 100, 100, 2);
    expect(path.match(/M/g)).toHaveLength(1);
    expect(path).toContain("v90.000");
  });
});
