import { Sparkles } from "lucide-react";

/** The way into the assistant from the top bar. On a phone the tab bar carries it instead. */
export function AssistantLauncher({ open, onToggle }: { open: boolean; onToggle?: () => void }) {
  return (
    <button type="button" className="assistant-launcher" onClick={onToggle} aria-expanded={open} aria-label="פתח את העוזר" title="העוזר (Ctrl+J)">
      <Sparkles size={17} aria-hidden="true" />
      <span>עוזר AI</span>
    </button>
  );
}
