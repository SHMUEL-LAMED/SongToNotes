import { ArrowLeft, Sparkles, X } from "lucide-react";
import type { CSSProperties } from "react";
import { currentLang } from "../lib/i18n";
import { ASSISTANT_TARGET, type ToolPromoSpec } from "../lib/toolPromo";
import { findAnyTool } from "../lib/tools";

/**
 * An invitation to one tool: a line about what it does, in the tool's own
 * colour and icon, and the whole card is the way in. Like the request to
 * share, it never takes the focus or dims the page; both float at the bottom
 * of the screen, except on a tool's page, where they sit in the foot, on the
 * home page, where they sit under the hero, and in the personal area, which
 * they close, so that they never lie on controls or on the opening words. Its words are written in
 * both languages, since switching the language reloads the page anyway.
 */
export function ToolPromo({
  promo,
  onOpen,
  onClose,
}: {
  promo: ToolPromoSpec;
  onOpen: () => void;
  onClose: () => void;
}) {
  const tool = findAnyTool(promo.tool);
  const english = currentLang() === "en";
  const words = english ? promo.en : promo.he;
  const Icon = promo.tool === ASSISTANT_TARGET ? Sparkles : tool?.icon;

  return (
    <div
      className="app-notice tool-promo"
      role="status"
      style={{ "--accent-hue": tool?.hue ?? 101 } as CSSProperties}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <button type="button" className="tool-promo-open" onClick={onOpen}>
        <span className="app-notice-icon tool-promo-icon" aria-hidden="true">
          {Icon && <Icon size={18} />}
        </span>
        <span className="tool-promo-text">
          <strong>{words.title}</strong> <span>{words.text}</span>
        </span>
        <span className="tool-promo-go">
          {words.cta} <ArrowLeft size={15} aria-hidden="true" />
        </span>
      </button>
      <button
        type="button"
        className="app-notice-close"
        onClick={onClose}
        aria-label={english ? "Not now" : "לא עכשיו"}
        title={english ? "Not now" : "לא עכשיו"}
      >
        <X size={15} />
      </button>
    </div>
  );
}
