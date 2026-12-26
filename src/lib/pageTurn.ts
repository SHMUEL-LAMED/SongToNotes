import { flushSync } from "react-dom";
import { isCalm } from "./tuning";

/** How long the old picture may wait for the new page's code to settle, in ms. */
const SETTLE = 40;

type Turn = { finished: Promise<unknown>; skipTransition: () => void };
let turning: Turn | null = null;

/**
 * Changes the page through `change`, drawn in along five bands where the
 * browser can (base.css has the drawing). Anywhere else, and for a visitor
 * who asked for less motion, the page simply changes.
 */
export function turnPage(change: () => void) {
  const start = (document as Document & { startViewTransition?: (update: () => Promise<void>) => Turn & { ready: Promise<unknown> } }).startViewTransition;
  if (!start || isCalm() || document.hidden) {
    change();
    return;
  }
  // A second click while a page is still arriving finishes the first at once.
  turning?.skipTransition();
  const turn = start.call(document, () => {
    flushSync(change);
    return new Promise<void>((resolve) => {
      window.setTimeout(resolve, SETTLE);
    });
  });
  turning = turn;
  const done = () => {
    if (turning === turn) turning = null;
  };
  turn.ready.catch(() => undefined);
  turn.finished.then(done, done);
}
