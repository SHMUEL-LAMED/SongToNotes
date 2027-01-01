import { describe, expect, it } from "vitest";
import { isLive, meterStream, ownsPath, separationUpload, streamCounter, wavSeconds } from "../../supabase/functions/_shared/rules";
import { allFiles, allRows } from "../../supabase/functions/_shared/storage";
import { dropContext, joinReplies, splitText, textLines } from "../../supabase/functions/_shared/text";

describe("splitting a long text", () => {
  it("loses nothing and keeps within the limit", () => {
    const text = Array.from({ length: 900 }, (_, i) => `משפט מספר ${i}, ועוד כמה מילים אחריו.`).join("\n");
    const pieces = splitText(text, 5000);
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.join("")).toBe(text);
    expect(pieces.every((piece) => piece.length <= 5000)).toBe(true);
    expect(pieces.slice(0, -1).every((piece) => piece.endsWith("\n"))).toBe(true);
    expect(joinReplies(pieces, pieces)).toBe(text);
    expect(splitText("x".repeat(12), 5)).toEqual(["xxxxx", "xxxxx", "xx"]);
    expect(splitText("😀😀😀", 3).join("")).toBe("😀😀😀");
  });

  it("takes off the lines sent along for context, and only those", () => {
    expect(dropContext("דובר 1: א\nדובר 2: ב\nדובר 1: ג", ["דובר 1: א"], 2)).toEqual(["דובר 2: ב", "דובר 1: ג"]);
    expect(dropContext("דובר 2: ב\nדובר 1: ג", ["דובר 1: א"], 2)).toHaveLength(2);
    expect(textLines(" א \n\n ב ")).toEqual(["א", "ב"]);
  });
});

describe("what the server takes a browser's word for", () => {
  it("signs only files of the account itself", () => {
    expect(ownsPath("u1", "u1/song.wav")).toBe(true);
    for (const path of ["u2/song.wav", "u1", "u12/x", "u1/../u2/x", null]) expect(ownsPath("u1", path)).toBe(false);
  });

  it("knows a link that no longer opens", () => {
    const now = Date.parse("2026-06-01T00:00:00Z");
    expect(isLive({ revoked_at: null, expires_at: null }, now)).toBe(true);
    expect(isLive({ revoked_at: null, expires_at: "2026-05-01T00:00:00Z" }, now)).toBe(false);
    expect(isLive({ revoked_at: "2026-05-01T00:00:00Z", expires_at: null }, now)).toBe(false);
  });

  it("does not let a header shorten a recording", () => {
    const wav = (channels: number, rate: number, bits: number) => {
      const buffer = new ArrayBuffer(44 + 320_000);
      const view = new DataView(buffer);
      [..."RIFF"].forEach((c, i) => view.setUint8(i, c.charCodeAt(0)));
      [..."WAVEfmt "].forEach((c, i) => view.setUint8(8 + i, c.charCodeAt(0)));
      view.setUint16(20, 1, true);
      view.setUint16(22, channels, true);
      view.setUint32(24, rate, true);
      view.setUint16(34, bits, true);
      return buffer;
    };
    expect(wavSeconds(wav(1, 16_000, 16))).toBe(10);
    expect(wavSeconds(wav(8, 4_000_000, 32))).toBe(10);
    expect(wavSeconds(wav(1, 8_000, 16))).toBe(20);
    expect(wavSeconds(new ArrayBuffer(100))).toBeNull();
  });

  it("finds the uploaded song only inside the account's own folder", () => {
    const url = (path: string) => `https://x.supabase.co/storage/v1/object/sign/works/${path}?token=t`;
    expect(separationUpload("u1", url("u1/separate/a%20b.mp3"))).toBe("u1/separate/a b.mp3");
    expect(separationUpload("u1", url("u2/separate/a.mp3"))).toBeNull();
    expect(separationUpload("u1", url("u1/work.wav"))).toBeNull();
    expect(separationUpload("u1", "nonsense")).toBeNull();
  });

  it("counts the words of a stream, wherever it is cut", () => {
    const stream = 'data: {"choices":[{"delta":{"content":"שלום"}}]}\n\ndata: {"choices":[{"delta":{"content":" עולם"}}]}\n\ndata: [DONE]\n';
    const counter = streamCounter();
    for (const char of stream) counter.push(char);
    expect(counter.end()).toBe("שלום עולם".length);
  });
});

describe("a reply passed through as it arrives", () => {
  const event = (content: string) => new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`);

  it("is counted once when it ends", async () => {
    const ends: number[] = [];
    const body = new ReadableStream<Uint8Array>({ start: (c) => (c.enqueue(event("שלום")), c.close()) });
    await new Response(meterStream(body, async (n) => void ends.push(n))).text();
    expect(ends).toEqual([4]);
  });

  it("is counted once when the visitor stops it in the middle of a wait", async () => {
    for (const [first, expected] of [["שלום", 4], [null, 0]] as const) {
      const ends: number[] = [];
      const body = new ReadableStream<Uint8Array>({ start: (c) => void (first && c.enqueue(event(first))) });
      const reader = meterStream(body, async (n) => void ends.push(n)).getReader();
      if (first) await reader.read();
      void reader.read().catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 5));
      await reader.cancel();
      await new Promise((resolve) => setTimeout(resolve, 5));
      expect(ends).toEqual([expected]);
    }
  });
});

describe("reading everything before deleting", () => {
  it("pages through rows and stops on an error", async () => {
    const rows = Array.from({ length: 2500 }, (_, i) => i);
    // A project that caps a page below what was asked for.
    expect(await allRows((from) => Promise.resolve({ data: rows.slice(from, from + 700), error: null }))).toEqual(rows);
    await expect(allRows(() => Promise.resolve({ data: null, error: { message: "down" } }))).rejects.toThrow("down");
  });

  it("walks folders inside folders", async () => {
    const tree: Record<string, string[]> = { u: [...Array.from({ length: 1000 }, (_, i) => `f${i}`), "last"], "u/separate": ["song.mp3"] };
    const list = async (folder: string, { offset }: { offset: number }) => {
      const files = tree[folder].map((name) => ({ name, id: name, metadata: { size: 1 } }));
      const all = folder === "u" ? [{ name: "separate", id: null }, ...files] : files;
      return { data: all.slice(offset, offset + 1000), error: null };
    };
    const admin = { storage: { from: () => ({ list }) } } as unknown as Parameters<typeof allFiles>[0];
    const paths = (await allFiles(admin, "works", "u")).map((file) => file.path);
    expect(paths).toHaveLength(1002);
    expect(paths).toContain("u/separate/song.mp3");
    expect(paths).toContain("u/last");
  });
});
