import { afterEach, describe, expect, it, vi } from "vitest";
import { transformLong } from "./aiApi";
import { speakerOf, withoutSpeaker } from "./transcript";

vi.mock("./supabase", () => ({
  SUPABASE_URL: "https://x.test",
  SUPABASE_PUBLISHABLE_KEY: "k",
  getSupabase: async () => ({ auth: { getSession: async () => ({ data: { session: { access_token: "t" } } }) } }),
}));
afterEach(() => vi.unstubAllGlobals());

const text = Array.from({ length: 1500 }, (_, i) => `שורה ${i} עם עוד כמה מילים בתוכה`).join("\n");
const sent: { text: string; before?: string[] }[] = [];
const answer = (reply: (source: string, call: number) => string | null) => {
  let calls = 0;
  sent.length = 0;
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    const out = reply((JSON.parse(String(init.body)) as { text: string }).text, (calls += 1));
    return out === null ? Response.json({ error: "provider_busy" }, { status: 502 }) : Response.json({ text: out });
  });
  return () => calls;
};

describe("transformLong", () => {
  it("does a long text in parts and returns all of it", async () => {
    const calls = answer((source) => source);
    const reply = await transformLong("polish", text);
    expect(calls()).toBeGreaterThan(1);
    expect(reply).toMatchObject({ text, rest: "", problem: null });
  });

  it("keeps what was done when a later part fails", async () => {
    answer((source, call) => (call === 2 ? null : source));
    const reply = await transformLong("translate", text);
    expect(reply.problem).toBeTruthy();
    expect(`${reply.text}\n${reply.rest}`).toBe(text);
  });

  it("labels every line once, with the names carried from part to part", async () => {
    answer((source) => source.split("\n").map((line) => (line.startsWith("דובר 1:") ? line : `דובר 1: ${line}`)).join("\n"));
    const lines = (await transformLong("speakers", text)).text.split("\n");
    expect(lines).toEqual(text.split("\n").map((line) => `דובר 1: ${line}`));
    // The end of each part goes along with the next, outside the priced text.
    expect(sent.map((item) => item.text).join("\n")).toBe(text);
    expect(sent[0].before).toBeUndefined();
    expect(sent[1].before).toHaveLength(4);
  });
});

describe("speaker labels", () => {
  it("takes off labels and leaves what was said", () => {
    const names = new Set(["משה"]);
    expect(withoutSpeaker("דובר 2: שלום", names)).toBe("שלום");
    expect(withoutSpeaker("משה: שלום", names)).toBe("שלום");
    expect(withoutSpeaker("הוא אמר: שלום", names)).toBe("הוא אמר: שלום");
    expect(speakerOf("משה: שלום", "שלום")).toBe("משה");
    expect(speakerOf("הוא אמר: שלום", "הוא אמר: שלום")).toBeNull();
  });
});
