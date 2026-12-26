import { describe, expect, it } from "vitest";
import { stringSamples } from "./pluck";
import { MENU_GROUPS, STRINGS, findTool, stringOf } from "./tools";
import { DEFAULT_TUNING, ROLES, normalizeTuning, orderGroups, rolePicks } from "./tuning";

describe("tuning", () => {
  it("falls back value by value, whatever was stored", () => {
    expect(normalizeTuning(null)).toEqual(DEFAULT_TUNING);
    expect(normalizeTuning("junk")).toEqual(DEFAULT_TUNING);
    expect(normalizeTuning({ role: "pilot", motion: "storm", sound: false })).toEqual({ ...DEFAULT_TUNING, motion: "storm", sound: false });
  });

  it("offers every role tools that exist, and all the groups in some order", () => {
    for (const role of ROLES) {
      for (const id of role.tools) expect(findTool(id), id).toBeTruthy();
      expect([...role.groups].sort()).toEqual(MENU_GROUPS.map((group) => group.id).sort());
      expect(orderGroups(role.id).map((group) => group.id)).toEqual(role.groups);
    }
    expect(orderGroups(null)).toBe(MENU_GROUPS);
  });

  it("puts what the visitor keeps opening first, and leaves out what is off", () => {
    const picks = rolePicks("player", ["metronome", "ringtone"], ["notes"]);
    expect(picks[0]).toBe("metronome");
    expect(picks).not.toContain("notes");
    expect(picks).not.toContain("ringtone");
    expect(new Set(picks).size).toBe(picks.length);
  });
});

describe("the site's strings", () => {
  it("are one per menu group, and every tool wears its string's colour", () => {
    expect(STRINGS.map((item) => item.id)).toEqual(MENU_GROUPS.map((group) => group.id));
    for (const group of MENU_GROUPS) {
      for (const id of group.tools) expect(findTool(id)?.hue, id).toBe(STRINGS.find((item) => item.id === group.id)?.hue);
    }
    expect(stringOf("melody")?.id).toBe("create");
    expect(findTool("melody")?.hue).toBe(stringOf("melody")?.hue);
    expect(stringOf("nothing")).toBeNull();
  });

  it("sound at their own pitch", () => {
    const rate = 32000;
    for (const { midi } of STRINGS) {
      const samples = stringSamples(midi, rate, 1);
      const expected = rate / (440 * 2 ** ((midi - 69) / 12));
      // The lag at which the note repeats itself best.
      let best = 0;
      let bestLag = 0;
      for (let lag = Math.floor(expected * 0.8); lag <= expected * 1.2; lag += 1) {
        let sum = 0;
        for (let i = 4000; i < 12000; i += 1) sum += samples[i] * samples[i + lag];
        if (sum > best) {
          best = sum;
          bestLag = lag;
        }
      }
      expect(Math.abs(bestLag - expected)).toBeLessThanOrEqual(1);
      expect(Math.max(...samples)).toBeLessThanOrEqual(1);
    }
  });
});
