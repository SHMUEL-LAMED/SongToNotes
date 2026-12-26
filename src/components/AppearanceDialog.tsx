import { Check, Monitor, Moon, Sun, X } from "lucide-react";
import { useEffect, useRef, type CSSProperties } from "react";
import { ROLES, setTuning, useTuning, type Motion } from "../lib/tuning";
import { ACCENT_CHOICES, type AccentPreference, type ThemePreference } from "../lib/theme";

type Props = {
  open: boolean;
  onClose: () => void;
  preference: ThemePreference;
  onPreference: (value: ThemePreference) => void;
  accent: AccentPreference;
  onAccent: (value: AccentPreference) => void;
};

const MODES: { id: ThemePreference; label: string; icon: typeof Sun }[] = [
  { id: "system", label: "לפי המערכת", icon: Monitor },
  { id: "light", label: "בהיר", icon: Sun },
  { id: "dark", label: "כהה", icon: Moon },
];

const MOTIONS: { id: Motion; label: string }[] = [
  { id: "calm", label: "רגוע" },
  { id: "lively", label: "חי" },
  { id: "storm", label: "סוער" },
];

/** Who the site is for, how it moves, and how it looks. Everything is kept on this device. */
export function AppearanceDialog({ open, onClose, preference, onPreference, accent, onAccent }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [onClose, open]);

  if (!open) return null;

  return (
    <div className="dialog-overlay" role="presentation" onMouseDown={onClose}>
      <div className="dialog appearance-dialog" role="dialog" aria-modal="true" aria-labelledby="appearance-title" onMouseDown={(event) => event.stopPropagation()}>
        <button ref={closeRef} type="button" className="icon-button dialog-close" onClick={onClose} aria-label="סגירה">
          <X size={17} />
        </button>
        <h2 id="appearance-title">
          <span className="gradient-text">מכוונים את האתר</span>
        </h2>
        <p>האתר מסתדר לפי מה שבאתם לעשות. נשמר בדפדפן הזה.</p>

        <TuningControls />
        <AppearanceControls preference={preference} onPreference={onPreference} accent={accent} onAccent={onAccent} />
      </div>
    </div>
  );
}

/** What the visitor came for, how much moves, whether the strings sound, and the text's size. */
export function TuningControls() {
  const tuning = useTuning();
  return (
    <>
      <div className="appearance-section">
        <span className="appearance-label">מי מנגן כאן?</span>
        <div className="tuning-roles" role="group" aria-label="מי מנגן כאן">
          {ROLES.map((role) => {
            const on = tuning.role === role.id;
            return (
              <button key={role.id} type="button" className="tuning-role" aria-pressed={on} onClick={() => setTuning({ role: on ? null : role.id })}>
                <b>{role.label}</b>
                <small>{role.hint}</small>
              </button>
            );
          })}
        </div>
      </div>
      <div className="appearance-section">
        <span className="appearance-label">כמה תנועה</span>
        <div className="segmented-control" role="group" aria-label="כמה תנועה">
          {MOTIONS.map((motion) => (
            <button key={motion.id} type="button" className={tuning.motion === motion.id ? "active" : ""} aria-pressed={tuning.motion === motion.id} onClick={() => setTuning({ motion: motion.id })}>
              {motion.label}
            </button>
          ))}
        </div>
        <label className="checkbox-field">
          <input type="checkbox" checked={tuning.sound} onChange={(event) => setTuning({ sound: event.target.checked })} />
          <span>המיתרים משמיעים צליל כשלוחצים עליהם</span>
        </label>
        <label className="checkbox-field">
          <input type="checkbox" checked={tuning.largeText} onChange={(event) => setTuning({ largeText: event.target.checked })} />
          <span>טקסט גדול יותר בכל האתר</span>
        </label>
      </div>
    </>
  );
}

type ControlsProps = Pick<Props, "preference" | "onPreference" | "accent" | "onAccent">;

/** The theme modes and the colour swatches: in the dialog, and on the settings page. */
export function AppearanceControls({ preference, onPreference, accent, onAccent }: ControlsProps) {
  return (
    <>
    <div className="appearance-section">
      <span className="appearance-label">ערכת נושא</span>
      {/* The pill slides under the chosen mode; the control itself is the plain one, for the tests and the keyboard. */}
      <div
        className="segmented-control dialog-modes"
        role="group"
        aria-label="ערכת נושא"
        style={{ "--mode-index": MODES.findIndex((mode) => mode.id === preference), "--mode-count": MODES.length } as CSSProperties}
      >
        <span className="dialog-modes-thumb" aria-hidden="true" />
        {MODES.map((mode) => {
          const Icon = mode.icon;
          return (
            <button key={mode.id} type="button" className={preference === mode.id ? "active" : ""} aria-pressed={preference === mode.id} onClick={() => onPreference(mode.id)}>
              <Icon size={15} /> {mode.label}
            </button>
          );
        })}
      </div>
    </div>

    <div className="appearance-section">
      <span className="appearance-label">צבע</span>
      <div className="appearance-swatches" role="group" aria-label="צבע האתר">
        <button type="button" className={`appearance-swatch is-default ${accent.hue === null ? "is-on" : ""}`} aria-pressed={accent.hue === null} onClick={() => onAccent({ hue: null, everywhere: false })} title="ברירת המחדל">
          {accent.hue === null && <Check size={16} />}
          <span>רגיל</span>
        </button>
        {ACCENT_CHOICES.map((choice) => {
          const on = accent.hue === choice.hue;
          return (
            <button
              key={choice.hue}
              type="button"
              className={`appearance-swatch ${on ? "is-on" : ""}`}
              style={{ "--swatch-hue": choice.hue } as CSSProperties}
              aria-pressed={on}
              aria-label={choice.label}
              title={choice.label}
              onClick={() => onAccent({ hue: choice.hue, everywhere: accent.everywhere })}
            >
              {on && <Check size={16} />}
            </button>
          );
        })}
      </div>
      <label className="checkbox-field appearance-everywhere">
        <input
          type="checkbox"
          checked={accent.everywhere}
          disabled={accent.hue === null}
          onChange={(event) => onAccent({ ...accent, everywhere: event.target.checked })}
        />
        <span>גם בכל הכלים (במקום הצבע של כל כלי)</span>
      </label>
    </div>
    </>
  );
}
