import { describe, expect, it } from "vitest";
import { bpmAt, climbedBpm, defaultLevels, DEFAULT_CLIMB, isGapBar, nextLevel, normalizeClimb, normalizeLevels, weightAt } from "./metronomePlan";

describe("the metronome's plan", () => {
  it("cycles a beat through its three levels", () => {
    expect([nextLevel(2), nextLevel(1), nextLevel(0)]).toEqual([1, 0, 2]);
  });

  it("repairs saved levels to the meter's length", () => {
    expect(normalizeLevels([0, 2, 7], 4)).toEqual([0, 2, 1, 1]);
    expect(normalizeLevels("x", 3)).toEqual(defaultLevels(3));
  });

  it("climbs every few bars and stops at the target", () => {
    const climb = { on: true, step: 10, bars: 2, target: 115 };
    expect(climbedBpm(100, 0, climb)).toBe(100);
    expect(climbedBpm(100, 1, climb)).toBe(100);
    expect(climbedBpm(100, 2, climb)).toBe(110);
    expect(climbedBpm(110, 4, climb)).toBe(115);
    expect(climbedBpm(130, 4, climb)).toBe(130);
    expect(climbedBpm(100, 2, { ...climb, on: false })).toBe(100);
  });

  it("silences two bars after every two heard", () => {
    expect([0, 1, 2, 3, 4].map((bar) => isGapBar(bar, true))).toEqual([false, false, true, true, false]);
    expect(isGapBar(2, false)).toBe(false);
  });

  it("reads the weight's place back as the same tempo", () => {
    for (const bpm of [30, 60, 100, 173, 260]) expect(bpmAt(weightAt(bpm))).toBe(bpm);
    expect(bpmAt(-3)).toBe(30);
    expect(bpmAt(9)).toBe(260);
  });

  it("falls back on a broken climb", () => {
    expect(normalizeClimb(null)).toEqual(DEFAULT_CLIMB);
    expect(normalizeClimb({ on: true, step: 99, bars: 0, target: Number.NaN })).toEqual({ on: true, step: 20, bars: 1, target: 140 });
  });
});
