/** The five strings of the mark, from the top: their colour and where they lie. */
const LINES: [string, number][] = [
  ["#f9e26b", 116],
  ["#f6a34a", 186],
  ["#f26b5b", 256],
  ["#e79bd3", 326],
  ["#9adfc4", 396],
];

/** The middle string, pulled up round the note that rests on it. */
const BENT = "M16 256H120C176 256 178 214 256 214S336 256 392 256H496";

/**
 * The mark: five strings across a bottle-green tile, the middle one plucked —
 * bent round a notehead that lies on it. The same drawing is the app's icon
 * and the tab's favicon (public/). `mono` draws it in currentColor (the
 * footer, a coloured band); so does a `.is-mono` ancestor.
 */
export function LogoGlyph({ size = 24, mono = false }: { size?: number; mono?: boolean }) {
  return (
    <svg className={`logo-glyph${mono ? " is-mono" : ""}`} width={size} height={size} viewBox="0 0 512 512" fill="none" aria-hidden="true">
      {mono ? null : <rect width="512" height="512" rx="128" fill="#0b3b36" />}
      <g strokeWidth="26">
        {LINES.map(([colour, y], index) =>
          index === 2 ? (
            <path key={y} d={BENT} stroke={mono ? "currentColor" : colour} />
          ) : (
            <path key={y} d={`M16 ${y}H496`} stroke={mono ? "currentColor" : colour} opacity={mono ? 0.55 : 1} />
          ),
        )}
      </g>
      <ellipse className="logo-notehead" cx="256" cy="268" rx="82" ry="58" transform="rotate(-18 256 268)" fill={mono ? "currentColor" : "#eaf7e6"} />
    </svg>
  );
}

/** The lockup: the mark, the name and, unless compact, the line under it. */
export function Logo({ compact = false, mono = false }: { compact?: boolean; mono?: boolean }) {
  return (
    <>
      <span className={`brand-mark${mono ? " is-mono" : ""}`}>
        <LogoGlyph size={mono ? 34 : 40} mono={mono} />
      </span>
      <span className="brand-text">
        <strong>כלי מוזיקה</strong>
        {!compact && <small>סטודיו בדפדפן</small>}
      </span>
    </>
  );
}
