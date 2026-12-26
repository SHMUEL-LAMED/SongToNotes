import { describe, expect, it } from "vitest";
import { snap } from "./faders";

describe("snap", () => {
  it("keeps to the slider's steps and its ends", () => {
    expect(snap(12.4, 0, 100, 5)).toBe(10);
    expect(snap(140, 0, 100, 5)).toBe(100);
    expect(snap(-3, 0, 100, 1)).toBe(0);
  });
  it("counts the steps from the slider's own start", () => {
    expect(snap(0.83, 0.5, 2, 0.05)).toBe(0.85);
    expect(snap(31, 30, 260, 1)).toBe(31);
  });
  it("leaves a stepless slider alone", () => {
    expect(snap(0.123, 0, 1, 0)).toBe(0.123);
  });
});
