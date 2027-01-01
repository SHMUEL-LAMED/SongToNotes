import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WORKS_KEY, cachedWorks, forgetAccount, listLocalWorks, listWorks, saveWork, type SavedWork } from "./works";
import { RINGTONE_HISTORY_KEY, listLocalRingtones, listRingtones } from "./ringtoneHistory";
import { listTrash, pushToTrash } from "./trash";

// Two people, one browser. The server keeps each account's rows apart; what is
// checked is that the browser does too.
type Row = Record<string, unknown> & { user_id: string; client_id: string };
const server = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, files: new Set<string>() }));
vi.mock("./supabase", () => {
  const from = (table: string) => {
    const rows = (server.tables[table] ??= []);
    let user = "";
    const read = {
      select: () => read,
      eq: (column: string, value: string) => {
        if (column === "user_id") user = value;
        return read;
      },
      order: () => read,
      limit: () => read,
      then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: rows.filter((row) => row.user_id === user), error: null }).then(resolve),
      upsert: async (items: Row[]) => {
        for (const item of items) {
          const at = rows.findIndex((row) => row.user_id === item.user_id && row.client_id === item.client_id);
          if (at >= 0) rows[at] = { ...rows[at], ...item };
          else rows.push({ id: `row-${item.client_id}`, updated_at: item.created_at, ...item });
        }
        return { error: null };
      },
    };
    return read;
  };
  return { getSupabase: async () => ({ from }) };
});
vi.mock("./fileStore", () => ({
  getFile: async () => null,
  putFile: async (id: string) => Boolean(server.files.add(id)),
  deleteFile: async (id: string) => void server.files.delete(id),
  listFiles: async () => [...server.files].map((id) => ({ id })),
}));

beforeEach(() => {
  const map = new Map<string, string>();
  const storage = { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => void map.set(key, value), removeItem: (key: string) => void map.delete(key) };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", { localStorage: storage });
  server.tables = {};
  server.files.clear();
});
afterEach(() => vi.unstubAllGlobals());

const titles = (works: SavedWork[] | null) => (works ?? []).map((item) => item.title).sort();

describe("two accounts in one browser", () => {
  it("shows neither the other account's works nor, signed out, anybody's", async () => {
    await saveWork({ kind: "song", title: "של א" }, "a");
    await listWorks("a");
    expect(titles(await listWorks("b"))).toEqual([]);
    expect(titles(cachedWorks("b"))).toEqual([]);
    expect(titles(await listWorks(null))).toEqual([]);
    expect(titles(await listWorks("a"))).toEqual(["של א"]);
    expect(server.tables.works.every((row) => row.user_id === "a")).toBe(true);
  });

  it("gives what was made signed out to whoever signs in first, and only to them", async () => {
    await saveWork({ kind: "song", title: "בלי חשבון" }, null);
    expect(titles(await listWorks(null))).toEqual(["בלי חשבון"]);
    expect(titles(await listWorks("b"))).toEqual(["בלי חשבון"]);
    expect(titles(await listWorks("a"))).toEqual([]);
  });

  it("hides an entry from before owners were kept once the server does not know it", async () => {
    const old = { id: "old", kind: "song", title: "ישן", createdAt: "2026-01-01T00:00:00Z", localOnly: false };
    localStorage.setItem(WORKS_KEY, JSON.stringify([old]));
    expect(titles(await listWorks("b"))).toEqual([]);
    expect(titles(cachedWorks("b"))).toEqual([]);
    // It is not thrown away: its account may still sign in.
    expect(listLocalWorks()).toHaveLength(1);
    server.tables.works = [{ user_id: "a", id: "r", client_id: "old", kind: "song", title: "ישן", created_at: old.createdAt }];
    expect(titles(await listWorks("a"))).toEqual(["ישן"]);
    expect(listLocalWorks()[0].owner).toBe("a");
  });

  it("does not upload one account's ringtones to the other", async () => {
    const tone = { id: "t", title: "צלצול", sourceName: "", startSeconds: 0, durationSeconds: 5, createdAt: "2026-01-01T00:00:00Z" };
    localStorage.setItem(RINGTONE_HISTORY_KEY, JSON.stringify([tone]));
    expect(await listRingtones("a")).toHaveLength(1);
    expect(await listRingtones("b")).toHaveLength(0);
    expect(server.tables.ringtones.map((row) => row.user_id)).toEqual(["a"]);
  });

  it("keeps the recycle bins apart", () => {
    pushToTrash({ id: "x", kind: "song", title: "נמחק" } as SavedWork, "a");
    expect(listTrash("b")).toHaveLength(0);
    expect(listTrash(null)).toHaveLength(0);
    expect(listTrash("a")).toHaveLength(1);
  });

  it("takes a deleted account off the device and leaves the rest", async () => {
    await saveWork({ kind: "song", title: "של א" }, "a");
    const other = await saveWork({ kind: "song", title: "של ב" }, "b", new Blob(["x"]));
    server.files.add("stray");
    await forgetAccount("a");
    expect(titles(listLocalWorks())).toEqual(["של ב"]);
    expect([...server.files]).toEqual([other.id]);
    expect(listLocalRingtones()).toHaveLength(0);
  });
});
