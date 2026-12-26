import { useSyncExternalStore } from "react";
import { MENU_GROUPS } from "./tools";

/**
 * How the site is tuned to the person using it: what they came to do, how
 * much the page moves, whether its strings sound, and how large its text is.
 * Kept on the device, read before the first paint, and everything works
 * without it.
 */

const KEY = "musictools.tuning.v1";

export type Role = "player" | "singer" | "producer" | "teacher" | "quick";
export type Motion = "calm" | "lively" | "storm";
export type Tuning = {
  /** What the visitor said they came for; null until they say. */
  role: Role | null;
  motion: Motion;
  /** Whether the strings sound when they are pressed. */
  sound: boolean;
  largeText: boolean;
};

export const DEFAULT_TUNING: Tuning = { role: null, motion: "lively", sound: true, largeText: false };

export const ROLES: { id: Role; label: string; hint: string; tools: string[]; groups: string[] }[] = [
  {
    id: "player",
    label: "אני מנגן",
    hint: "תווים, אקורדים, טיונר ומטרונום",
    tools: ["notes", "chords", "tuner", "metronome", "chordbook", "progressions"],
    groups: ["notation", "practice", "create", "edit", "words"],
  },
  {
    id: "singer",
    label: "אני שר",
    hint: "קריוקי, סולם נוח ומילים",
    tools: ["vocals", "sing", "speed", "songbook", "transcript", "ear"],
    groups: ["edit", "practice", "words", "create", "notation"],
  },
  {
    id: "producer",
    label: "אני יוצר מוזיקה",
    hint: "ביטים, מיקסר, מהלכים והקלטה",
    tools: ["beats", "mixer", "progressions", "voice", "visualizer", "calculator"],
    groups: ["create", "edit", "notation", "practice", "words"],
  },
  {
    id: "teacher",
    label: "אני לומד או מלמד",
    hint: "שמיעה, קריאת תווים, קצב ותאוריה",
    tools: ["reading", "ear", "theory", "rhythm", "piano", "metronome"],
    groups: ["practice", "notation", "create", "words", "edit"],
  },
  {
    id: "quick",
    label: "רק צריך משהו קטן",
    hint: "צלצול, חיתוך, המרה ותמלול",
    tools: ["ringtone", "convert", "video", "identify", "transcript", "denoise"],
    groups: ["edit", "words", "notation", "create", "practice"],
  },
];

const listeners = new Set<() => void>();
let current: Tuning | null = null;

/** Whatever was stored, made whole: unknown values fall back one by one. */
export function normalizeTuning(raw: unknown): Tuning {
  const value = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof Tuning, unknown>>;
  return {
    role: ROLES.some((role) => role.id === value.role) ? (value.role as Role) : null,
    motion: value.motion === "calm" || value.motion === "storm" ? value.motion : "lively",
    sound: value.sound !== false,
    largeText: value.largeText === true,
  };
}

export function readTuning(): Tuning {
  if (current) return current;
  try {
    current = normalizeTuning(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    current = DEFAULT_TUNING;
  }
  return current;
}

/** Writes the parts the stylesheet reads onto the root element. */
export function applyTuning(tuning: Tuning = readTuning()) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.motion = tuning.motion;
  if (tuning.largeText) document.documentElement.dataset.text = "large";
  else delete document.documentElement.dataset.text;
}

export function setTuning(change: Partial<Tuning>) {
  current = normalizeTuning({ ...readTuning(), ...change });
  applyTuning(current);
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // For this visit only.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== KEY) return;
    current = null;
    applyTuning();
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useTuning(): Tuning {
  return useSyncExternalStore(subscribe, readTuning, () => DEFAULT_TUNING);
}

/** Whether things that travel should stand still: the system's setting, or the visitor's own. */
export function isCalm(): boolean {
  if (typeof window === "undefined") return true;
  return readTuning().motion === "calm" || Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

/** The menu's groups, the ones this visitor is here for first. */
export function orderGroups(role: Role | null) {
  const order = ROLES.find((item) => item.id === role)?.groups;
  if (!order) return MENU_GROUPS;
  return [...MENU_GROUPS].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}

/**
 * The tools to put in front of this visitor: the ones they keep opening come
 * first, then what their role usually needs, none twice and none that is off.
 */
export function rolePicks(role: Role | null, recent: readonly string[], off: readonly string[] = [], limit = 6): string[] {
  const usual = ROLES.find((item) => item.id === role)?.tools ?? [];
  const mine = recent.filter((id) => usual.includes(id));
  return [...new Set([...mine, ...usual])].filter((id) => !off.includes(id)).slice(0, limit);
}
