import { useCallback, useEffect, useRef, useState, type SetStateAction } from "react";

export type History<T> = { past: T[]; present: T; future: T[] };

const LIMIT = 60;

/** A change: the old value goes on the past, and the undone future is gone. */
export function pushHistory<T>(history: History<T>, next: T, merge = false): History<T> {
  if (Object.is(next, history.present)) return history;
  // A change merged into the last one (a stroke across several cells) keeps
  // the value from before the stroke as the step back.
  const past = merge ? history.past : [...history.past, history.present].slice(-LIMIT);
  return { past, present: next, future: [] };
}

export function undoHistory<T>(history: History<T>): History<T> {
  const previous = history.past[history.past.length - 1];
  if (previous === undefined) return history;
  return { past: history.past.slice(0, -1), present: previous, future: [history.present, ...history.future] };
}

export function redoHistory<T>(history: History<T>): History<T> {
  const [next, ...rest] = history.future;
  if (next === undefined) return history;
  return { past: [...history.past, history.present], present: next, future: rest };
}

/**
 * State with undo and redo. Changes that come within `mergeMs` of each other
 * count as one step, so a drag across the grid is undone in one go.
 */
export function useUndoable<T>(initial: T | (() => T), mergeMs = 350) {
  const [history, setHistory] = useState<History<T>>(() => ({
    past: [],
    present: typeof initial === "function" ? (initial as () => T)() : initial,
    future: [],
  }));
  const lastRef = useRef(0);
  const set = useCallback(
    (action: SetStateAction<T>) => {
      const now = performance.now();
      const merge = now - lastRef.current < mergeMs;
      lastRef.current = now;
      setHistory((current) => {
        const next = typeof action === "function" ? (action as (value: T) => T)(current.present) : action;
        return pushHistory(current, next, merge && current.past.length > 0);
      });
    },
    [mergeMs],
  );
  const undo = useCallback(() => {
    lastRef.current = 0;
    setHistory(undoHistory);
  }, []);
  const redo = useCallback(() => {
    lastRef.current = 0;
    setHistory(redoHistory);
  }, []);
  return { value: history.present, set, undo, redo, canUndo: history.past.length > 0, canRedo: history.future.length > 0 };
}

/** Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y, except while typing in a field. */
export function useUndoKeys(undo: () => void, redo: () => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      const key = event.key.toLowerCase();
      const isZ = key === "z" || event.code === "KeyZ";
      const isY = key === "y" || event.code === "KeyY";
      if (isZ && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if ((isZ && event.shiftKey) || isY) {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);
}
