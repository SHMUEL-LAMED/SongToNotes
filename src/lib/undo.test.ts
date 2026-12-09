import { describe, expect, it } from "vitest";
import { pushHistory, redoHistory, undoHistory, type History } from "./undo";

const start: History<number> = { past: [], present: 0, future: [] };

describe("undo history", () => {
  it("steps back and forward through changes", () => {
    let h = pushHistory(pushHistory(start, 1), 2);
    h = undoHistory(h);
    expect(h.present).toBe(1);
    h = undoHistory(h);
    expect(h.present).toBe(0);
    expect(undoHistory(h)).toBe(h);
    h = redoHistory(h);
    expect(h.present).toBe(1);
  });
  it("drops the redo path after a new change", () => {
    let h = undoHistory(pushHistory(pushHistory(start, 1), 2));
    h = pushHistory(h, 5);
    expect(h.future).toEqual([]);
    expect(redoHistory(h)).toBe(h);
  });
  it("merges a quick stroke into one step", () => {
    let h = pushHistory(start, 1);
    h = pushHistory(h, 2, true);
    h = pushHistory(h, 3, true);
    expect(undoHistory(h).present).toBe(0);
  });
  it("ignores a change to the same value", () => {
    const h = pushHistory(start, 0);
    expect(h).toBe(start);
  });
});
