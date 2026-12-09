import { describe, expect, it } from "vitest";
import { swipeStep } from "./swipe";

describe("swipeStep", () => {
  it("moves forward with a rightward finger in a right-to-left page", () => {
    expect(swipeStep(120, 10)).toBe(1);
    expect(swipeStep(-120, 10)).toBe(-1);
  });
  it("follows the reading direction of a left-to-right page", () => {
    expect(swipeStep(-120, 10, false)).toBe(1);
  });
  it("ignores short or mostly vertical moves", () => {
    expect(swipeStep(40, 0)).toBe(0);
    expect(swipeStep(100, 80)).toBe(0);
  });
});
