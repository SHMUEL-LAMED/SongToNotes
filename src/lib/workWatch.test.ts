import { describe, expect, it } from "vitest";
import { busyTitle, doneTitle, readWork, toolName } from "./workWatch";

type Bar = { now?: string; hidden?: boolean };

/** A stand-in for a page part holding the given progress bars. */
function root(...bars: Bar[]): ParentNode {
  const els = bars.map((bar) => ({
    getAttribute: (name: string) => (name === "aria-valuenow" ? (bar.now ?? null) : null),
    closest: () => (bar.hidden ? {} : null),
  }));
  return { querySelectorAll: () => els } as unknown as ParentNode;
}

describe("readWork", () => {
  it("is idle without progress bars", () => {
    expect(readWork(root())).toEqual({ active: false, percent: null });
  });

  it("reads the lowest known percentage", () => {
    const el = root({ now: "70" }, { now: "35.4" }, { now: "5", hidden: true });
    expect(readWork(el)).toEqual({ active: true, percent: 35 });
  });

  it("is active with no number for an indeterminate bar", () => {
    expect(readWork(root({}))).toEqual({ active: true, percent: null });
  });
});

describe("titles", () => {
  it("shows the percentage while busy", () => {
    expect(busyTitle("תווים — כלי מוזיקה", 42)).toBe("⏳ 42% — תווים — כלי מוזיקה");
    expect(busyTitle("תווים", null)).toBe("⏳ עובד… — תווים");
  });

  it("says when it is done", () => {
    expect(doneTitle("תווים")).toBe("✓ מוכן! — תווים");
  });

  it("takes the tool's name from the title", () => {
    expect(toolName("הפרדת קולות — כלי מוזיקה")).toBe("הפרדת קולות");
    expect(toolName("כלי מוזיקה")).toBe("כלי מוזיקה");
  });
});
