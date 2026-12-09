import { describe, expect, it } from "vitest";
import { spokenQuery } from "./voiceSearch";

const items = [
  { label: "מטרונום", hint: "דיוק של אולפן", keywords: "קצב טמפו bpm" },
  { label: "הסרת שירה", hint: "הפרדת קולות וליווי", keywords: "קריוקי ווקאל" },
  { label: "מכוון כלים", hint: "גיטרה, כינור ועוד", keywords: "טיונר כיוון" },
  { label: "האזור האישי", hint: "הגלריה והקבצים" },
];

describe("spokenQuery", () => {
  it("drops the filler around the request", () => {
    expect(spokenQuery("תפתח לי את המטרונום בבקשה", items)).toBe("מטרונום");
  });

  it("peels the prefixes Hebrew glues to a word", () => {
    expect(spokenQuery("אני רוצה לכוון את הגיטרה", items)).toBe("כוון גיטרה");
    expect(spokenQuery("קח אותי לקריוקי", items)).toBe("קריוקי");
  });

  it("keeps only words that fit one item together", () => {
    expect(spokenQuery("מטרונום קריוקי", items)).toBe("מטרונום");
  });

  it("falls back to what was said when nothing fits", () => {
    expect(spokenQuery("שלום עולם", items)).toBe("שלום עולם");
  });
});
