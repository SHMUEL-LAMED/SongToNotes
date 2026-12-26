import { describe, expect, it } from "vitest";
import { createString, displacement, pluckString, stepString } from "./stringPhysics";

describe("a string", () => {
  it("rests on its line until it is touched", () => {
    const string = createString(0);
    expect(stepString(string, 0.016, 0, 40)).toBe(false);
    expect(displacement(string, 0.5)).toBe(0);
  });

  it("starts from the shape it was pulled into, held at both ends", () => {
    const string = createString(0);
    pluckString(string, 0.3, 40);
    expect(displacement(string, 0.3)).toBeGreaterThan(32);
    expect(displacement(string, 0.3)).toBeLessThan(42);
    expect(displacement(string, 0)).toBeCloseTo(0, 5);
    expect(displacement(string, 1)).toBeCloseTo(0, 3);
    expect(displacement(string, 0.3)).toBeGreaterThan(displacement(string, 0.8));
  });

  it("swings past its rest and comes to a stop, at any frame rate", () => {
    for (const dt of [1 / 144, 1 / 60, 1 / 20]) {
      const string = createString(0);
      pluckString(string, 0.5, 30);
      let lowest = 0;
      let highest = 0;
      let seconds = 0;
      while (stepString(string, dt, 0, 40) && seconds < 20) {
        seconds += dt;
        lowest = Math.min(lowest, displacement(string, 0.5));
        highest = Math.max(highest, displacement(string, 0.5));
      }
      expect(lowest).toBeLessThan(-8);
      expect(highest).toBeLessThan(40);
      expect(seconds).toBeLessThan(12);
      expect(displacement(string, 0.5)).toBe(0);
    }
  });

  it("is moved by sound, and lets go when the sound stops", () => {
    const string = createString(1);
    let furthest = 0;
    for (let frame = 0; frame < 60; frame += 1) {
      expect(stepString(string, 1 / 60, 0.9, 40)).toBe(true);
      furthest = Math.max(furthest, Math.abs(displacement(string, 0.25)));
    }
    expect(furthest).toBeGreaterThan(8);
    let frames = 0;
    while (stepString(string, 1 / 60, 0, 40) && frames < 600) frames += 1;
    expect(frames).toBeLessThan(240);
  });
});
