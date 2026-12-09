import { useId } from "react";

/**
 * The mark: a glowing eighth note on an aurora tile — violet into magenta,
 * a teal light from the top corner and a warm one from the bottom — with
 * its flag ringing out in three sound waves. The same drawing is the app's
 * icon and the tab's favicon (public/), so the site and the installed app
 * look like one thing. `mono` draws the outline of the tile and the note in
 * currentColor (the footer); so does a `.is-mono` ancestor.
 */
export function LogoGlyph({ size = 24, mono = false }: { size?: number; mono?: boolean }) {
  const id = useId().replace(/:/g, "");
  const ref = (name: string) => `url(#${id}-${name})`;
  if (mono) {
    return (
      <svg className="logo-glyph is-mono" width={size} height={size} viewBox="0 0 512 512" fill="none" aria-hidden="true">
        <rect x="24" y="24" width="464" height="464" rx="116" stroke="currentColor" strokeWidth="24" />
        <g stroke="currentColor" strokeLinecap="round">
          <path d="M222 346V132c44 10 78 36 86 80" strokeWidth="34" strokeLinejoin="round" />
          <path d="M304 262c18 18 18 50 0 68" strokeWidth="20" />
          <path d="M340 232c34 34 34 94 0 128" strokeWidth="18" opacity=".6" />
        </g>
        <ellipse className="logo-notehead" cx="176" cy="350" rx="66" ry="52" transform="rotate(-22 176 350)" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg className="logo-glyph" width={size} height={size} viewBox="0 0 512 512" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3b1fd1" />
          <stop offset=".55" stopColor="#7b2ff7" />
          <stop offset="1" stopColor="#c026d3" />
        </linearGradient>
        <radialGradient id={`${id}-cool`} cx=".18" cy=".12" r=".7">
          <stop offset="0" stopColor="#5eead4" stopOpacity=".75" />
          <stop offset="1" stopColor="#5eead4" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}-warm`} cx=".95" cy=".95" r=".65">
          <stop offset="0" stopColor="#fb923c" stopOpacity=".85" />
          <stop offset="1" stopColor="#fb923c" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-orb`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" />
          <stop offset=".35" stopColor="#ffd6f3" />
          <stop offset="1" stopColor="#ff7ac6" />
        </linearGradient>
        <linearGradient id={`${id}-shine`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".28" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x="16" y="16" width="480" height="480" rx="120" fill={ref("bg")} />
      <rect x="16" y="16" width="480" height="480" rx="120" fill={ref("cool")} />
      <rect x="16" y="16" width="480" height="480" rx="120" fill={ref("warm")} />
      <path d="M136 16h240a120 120 0 0 1 120 120v40C380 210 132 210 16 176v-40A120 120 0 0 1 136 16z" fill={ref("shine")} />
      <g stroke="#fff" strokeLinecap="round">
        <path d="M222 346V132c44 10 78 36 86 80" strokeWidth="34" strokeLinejoin="round" />
        <path d="M304 262c18 18 18 50 0 68" strokeWidth="20" opacity=".9" />
        <path d="M340 232c34 34 34 94 0 128" strokeWidth="18" opacity=".6" />
        <path d="M376 204c50 50 50 134 0 184" strokeWidth="16" opacity=".35" />
      </g>
      <ellipse className="logo-notehead" cx="176" cy="350" rx="66" ry="52" transform="rotate(-22 176 350)" fill={ref("orb")} />
      <rect x="17.5" y="17.5" width="477" height="477" rx="118.5" stroke="#fff" strokeOpacity=".22" strokeWidth="3" />
    </svg>
  );
}

/** The lockup: the mark, the name and, unless compact, the line under it. */
export function Logo({ compact = false, mono = false }: { compact?: boolean; mono?: boolean }) {
  return (
    <>
      <span className={`brand-mark${mono ? " is-mono" : ""}`}>
        <LogoGlyph size={28} mono={mono} />
      </span>
      <span className="brand-text">
        <strong>כלי מוזיקה</strong>
        {!compact && <small>סטודיו בדפדפן</small>}
      </span>
    </>
  );
}
