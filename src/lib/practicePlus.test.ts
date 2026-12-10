import { describe, expect, it } from "vitest";
import { chordNoteNames, chordPitchClasses, chordVoicing, identifyChord, shapeForCapo } from "./chordBook";
import { addTap, durationSeconds, formatClock, formatMs, noteFromFrequency, noteLengthTable, speedChange, tempoForDuration, tempoFromTaps } from "./musicCalc";
import { createReadingQuestion, ledgerLines, letterForKey, noteAt, recordReading, EMPTY_READING_STATS, averageSeconds, readingAccuracy } from "./noteReading";
import { advanceHold, centsFromTarget, createTargets, describeDistance, HOLD_MS, RANGES } from "./pitchMatch";

describe("note reading", () => {
  it("puts E4 on the treble clef's bottom line and G2 on the bass clef's", () => {
    expect(noteAt("treble", 0)).toMatchObject({ letter: 2, octave: 4, midi: 64 });
    expect(noteAt("treble", 2).midi).toBe(67); // G4, the G line
    expect(noteAt("treble", -2).midi).toBe(60); // middle C on a ledger line
    expect(noteAt("bass", 0).midi).toBe(43);
    expect(noteAt("bass", 6).midi).toBe(53); // F3, the F line
    expect(noteAt("bass", 10).midi).toBe(60); // middle C above the bass staff
  });

  it("draws ledger lines only off the staff", () => {
    expect(ledgerLines(4)).toEqual([]);
    expect(ledgerLines(-1)).toEqual([]);
    expect(ledgerLines(-3)).toEqual([-2]);
    expect(ledgerLines(-4)).toEqual([-2, -4]);
    expect(ledgerLines(12)).toEqual([10, 12]);
  });

  it("keeps the easy level on the staff and never repeats a note", () => {
    let previous = null;
    for (let i = 0; i < 200; i += 1) {
      const question = createReadingQuestion("treble", "easy", previous);
      expect(question.position).toBeGreaterThanOrEqual(-1);
      expect(question.position).toBeLessThanOrEqual(9);
      if (previous) expect(question.midi === previous.midi && question.clef === previous.clef).toBe(false);
      previous = question;
    }
  });

  it("scores answers and times", () => {
    let stats = recordReading(EMPTY_READING_STATS, true, 1500);
    stats = recordReading(stats, true, 2500);
    stats = recordReading(stats, false, 900);
    expect(stats).toMatchObject({ asked: 3, correct: 2, streak: 0, best: 2 });
    expect(averageSeconds(stats)).toBe(2);
    expect(readingAccuracy(stats)).toBe(67);
  });

  it("reads letters by physical key and digits", () => {
    expect(letterForKey({ code: "KeyG", key: "ע" })).toBe(4);
    expect(letterForKey({ code: "Digit1", key: "1" })).toBe(0);
    expect(letterForKey({ code: "KeyH", key: "h" })).toBeNull();
  });
});

describe("chord book", () => {
  it("spells chords", () => {
    expect(chordPitchClasses(0, "")).toEqual([0, 4, 7]);
    expect(chordNoteNames(0, "m")).toEqual(["C", "Eb", "G"]);
    expect(chordNoteNames(2, "")).toEqual(["D", "F#", "A"]);
    expect(chordNoteNames(10, "7")).toEqual(["Bb", "D", "F", "Ab"]);
    expect(chordVoicing(9, "m")).toEqual([57, 60, 64]);
  });

  it("names the chord a set of notes spells, inversions too", () => {
    expect(identifyChord([60, 64, 67])[0].name).toBe("C");
    expect(identifyChord([57, 60, 64])[0].name).toBe("Am");
    expect(identifyChord([64, 67, 72])[0].name).toBe("C/E");
    expect(identifyChord([55, 59, 62, 65])[0].name).toBe("G7");
    expect(identifyChord([60, 64]).some((match) => match.name === "C" && !match.exact)).toBe(true);
    expect(identifyChord([60])).toEqual([]);
  });

  it("finds the shape under a capo", () => {
    expect(shapeForCapo(2, 2)).toBe(0); // D with a capo on 2 is a C shape
    expect(shapeForCapo(0, 3)).toBe(9);
  });
});

describe("music calculator", () => {
  it("turns a tempo into note lengths", () => {
    const table = noteLengthTable(120);
    const quarter = table.find((row) => row.id === "4")!;
    expect(quarter.plain).toBe(500);
    expect(quarter.dotted).toBe(750);
    expect(Math.round(quarter.triplet)).toBe(333);
    expect(formatMs(1250)).toBe("1,250");
    expect(formatMs(62.5)).toBe("62.5");
  });

  it("reads a tempo from taps and ignores one stray tap", () => {
    let taps: number[] = [];
    for (const t of [0, 500, 1000, 1500, 2000, 2700, 3200]) taps = addTap(taps, t);
    expect(tempoFromTaps(taps)).toBeCloseTo(120, -1);
    expect(addTap(taps, 9000)).toEqual([9000]);
    expect(tempoFromTaps([0])).toBeNull();
  });

  it("names a frequency", () => {
    expect(noteFromFrequency(440)).toMatchObject({ name: "A4", midi: 69 });
    expect(Math.round(noteFromFrequency(445)!.cents)).toBe(20);
    expect(noteFromFrequency(0)).toBeNull();
  });

  it("works out durations and speed changes", () => {
    expect(durationSeconds(32, 4, 120)).toBe(64);
    expect(formatClock(64)).toBe("1:04");
    expect(tempoForDuration(32, 4, 64)).toBe(120);
    expect(speedChange(100, 200).semitones).toBeCloseTo(12);
  });
});

describe("singing trainer", () => {
  it("asks notes inside the voice's range", () => {
    for (let i = 0; i < 100; i += 1) {
      const [note] = createTargets("mid", "note");
      expect(note).toBeGreaterThanOrEqual(RANGES.mid[0]);
      expect(note).toBeLessThanOrEqual(RANGES.mid[1]);
      const scale = createTargets("low", "scale");
      expect(scale).toHaveLength(8);
      expect(scale[7]).toBeLessThanOrEqual(RANGES.low[1]);
    }
  });

  it("measures the distance, an octave away counting when asked", () => {
    expect(Math.round(centsFromTarget(440, 69, false))).toBe(0);
    expect(Math.round(centsFromTarget(220, 69, false))).toBe(-1200);
    expect(Math.round(centsFromTarget(220, 69, true))).toBe(0);
    expect(describeDistance(250, 30)).toContain("גבוה");
    expect(describeDistance(-10, 30)).toContain("בול");
  });

  it("needs a steady hold", () => {
    let held = 0;
    for (let i = 0; i < 10; i += 1) held = advanceHold(held, true, 50);
    expect(held).toBe(500);
    held = advanceHold(held, false, 100);
    expect(held).toBe(300);
    for (let i = 0; i < 20; i += 1) held = advanceHold(held, true, 50);
    expect(held).toBe(HOLD_MS);
  });
});
