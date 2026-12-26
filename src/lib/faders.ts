/**
 * What every slider on the site can do beyond being dragged, wherever it is
 * drawn: its value rides above the cap while it moves, a double click takes it
 * back to where it stood when the page opened, Shift moves it finely, and the
 * wheel turns the one in focus.
 */

const FINE = 0.2;

const starts = new WeakMap<HTMLInputElement, string>();
let bubble: HTMLElement | null = null;
let hide = 0;

function slider(target: EventTarget | null): HTMLInputElement | null {
  return target instanceof HTMLInputElement && target.type === "range" && !target.disabled ? target : null;
}

/** The value on the slider's own steps, inside its range. */
export function snap(value: number, min: number, max: number, step: number) {
  const steps = step > 0 ? Math.round((value - min) / step) * step : value - min;
  return Number(Math.max(min, Math.min(max, min + steps)).toFixed(6));
}

/** Sets a value the way a hand would, so React and plain listeners both hear it. */
function setValue(input: HTMLInputElement, value: number | string) {
  if (String(value) === input.value) return;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, String(value));
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function limits(input: HTMLInputElement) {
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const step = input.step === "any" ? 0 : Number(input.step || 1);
  return { min, max, step };
}

function show(input: HTMLInputElement) {
  if (input.classList.contains("is-vertical")) return;
  if (!bubble) {
    bubble = document.createElement("output");
    bubble.className = "fader-bubble";
    bubble.setAttribute("aria-hidden", "true");
    document.body.append(bubble);
  }
  const { min, max } = limits(input);
  const share = max > min ? (Number(input.value) - min) / (max - min) : 0;
  const box = input.getBoundingClientRect();
  const backwards = getComputedStyle(input).direction === "rtl";
  const cap = 26;
  const along = cap / 2 + (box.width - cap) * (backwards ? 1 - share : share);
  bubble.textContent = input.getAttribute("aria-valuetext") || input.value;
  bubble.style.left = `${box.left + along}px`;
  bubble.style.top = `${box.top}px`;
  bubble.classList.add("is-shown");
  window.clearTimeout(hide);
}

function hideSoon(after = 420) {
  window.clearTimeout(hide);
  hide = window.setTimeout(() => bubble?.classList.remove("is-shown"), after);
}

/** Starts listening; called once, before the first paint. */
export function startFaders() {
  let fine: { input: HTMLInputElement; x: number; value: number } | null = null;

  document.addEventListener(
    "pointerdown",
    (event) => {
      const input = slider(event.target);
      if (!input) return;
      if (!starts.has(input)) starts.set(input, input.value);
      if (event.shiftKey) {
        // A fine drag: the cap moves a fifth of the way the hand does.
        event.preventDefault();
        input.focus({ preventScroll: true });
        fine = { input, x: event.clientX, value: Number(input.value) };
      }
      show(input);
    },
    true,
  );
  document.addEventListener("pointermove", (event) => {
    if (!fine) return;
    const { input, x, value } = fine;
    const { min, max, step } = limits(input);
    const way = getComputedStyle(input).direction === "rtl" ? -1 : 1;
    const moved = ((event.clientX - x) / Math.max(1, input.getBoundingClientRect().width)) * (max - min) * way * FINE;
    setValue(input, snap(value + moved, min, max, step));
  });
  const release = () => {
    fine = null;
    hideSoon();
  };
  document.addEventListener("pointerup", release);
  document.addEventListener("pointercancel", release);

  document.addEventListener("input", (event) => {
    const input = slider(event.target);
    // The label is React's, so it is read after React has written it.
    if (input) requestAnimationFrame(() => show(input));
    if (input) hideSoon(900);
  });
  document.addEventListener("focusin", (event) => {
    const input = slider(event.target);
    if (input && !starts.has(input)) starts.set(input, input.value);
  });
  document.addEventListener("dblclick", (event) => {
    const input = slider(event.target);
    const start = input && starts.get(input);
    if (input && start !== undefined && start !== null) setValue(input, start);
  });
  document.addEventListener(
    "wheel",
    (event) => {
      const input = slider(event.target);
      if (!input || document.activeElement !== input) return;
      event.preventDefault();
      const { min, max, step } = limits(input);
      const size = Math.max(step, (max - min) / (event.shiftKey ? 200 : 50));
      setValue(input, snap(Number(input.value) - Math.sign(event.deltaY || event.deltaX) * size, min, max, step));
    },
    { passive: false },
  );
}
