import { Sparkles } from "lucide-react";

/** The floating way into the assistant, drawn while its panel is closed. */
export function AssistantLauncher({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" className="assistant-launcher" onClick={onOpen} aria-label="פתח את העוזר" title="העוזר (Ctrl+J)">
      <span className="assistant-launcher-orb" aria-hidden="true">
        <Sparkles size={17} />
      </span>
      <span>עוזר AI</span>
    </button>
  );
}
