import { ArrowLeft, Cloud, Clapperboard, LockKeyhole, Music4, Scissors, Search, Sparkles, Wand2, WifiOff, type LucideIcon } from "lucide-react";
import { memo, useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { spotlight } from "../lib/spotlight";
import { MENU_TOOLS, TOOLS, findTool, type ToolDefinition } from "../lib/tools";
import { Button } from "../ui";
import { VideoPlayer } from "./ToolVideo";

/**
 * The home page's front: the headline with its turning word, the live
 * spectrum, the strip of every tool, the figures, the three ways in and the
 * closing call. Everything here is drawn by the page itself (markup and CSS),
 * never as an image: filters replace pictures they have not reviewed.
 */

/** The words the headline turns through. */
const WORDS = ["לתווים", "לאקורדים", "לקריוקי", "לצלצול", "ל־MIDI"];

/** The three promises under the actions. */
const PILLARS: { icon: LucideIcon; text: string }[] = [
  { icon: LockKeyhole, text: "פרטי — העיבוד בדפדפן" },
  { icon: WifiOff, text: "עובד גם בלי רשת" },
  { icon: Cloud, text: "נשמר אם מתחברים" },
];

/** Bar heights for the spectrum, fixed so every render draws the same skyline. */
const SPECTRUM = Array.from({ length: 64 }, (_, i) => {
  const wave = Math.sin(i * 0.37) * 0.5 + Math.sin(i * 0.11 + 1.3) * 0.35 + Math.sin(i * 1.7) * 0.15;
  return Math.round(28 + (wave + 1) * 34);
});

function reducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** Turns through WORDS every few seconds; stays on the first for a visitor who asked for less motion. */
function useTurningWord() {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (reducedMotion()) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % WORDS.length), 2600);
    return () => window.clearInterval(timer);
  }, []);
  return index;
}

type HeroProps = {
  kicker: string;
  onOpen: (id: string) => void;
  onCatalog: () => void;
  /** The quick-start deck, set beside the headline. */
  children: ReactNode;
};

export function HomeHero({ kicker, onOpen, onCatalog, children }: HeroProps) {
  const index = useTurningWord();
  return (
    <section className="hub-hero px-hero" aria-labelledby="hero-title">
      <div className="px-hero-sky" aria-hidden="true">
        <span className="px-blob px-blob-a" />
        <span className="px-blob px-blob-b" />
        <span className="px-blob px-blob-c" />
        <span className="px-grid" />
      </div>

      <div className="hero-copy px-hero-copy">
        <p className="px-kicker">
          <span className="px-live" aria-hidden="true" />
          {kicker}
        </p>
        <h1 id="hero-title" className="px-title">
          <span className="sr-only">הופכים כל שיר לתווים, לאקורדים, לקריוקי.</span>
          <span aria-hidden="true" className="px-title-line">הופכים כל שיר</span>
          <span aria-hidden="true" className="px-title-turn">
            {WORDS.map((word, i) => (
              <span key={word} className={`px-word${i === index ? " is-on" : ""}${i === (index + WORDS.length - 1) % WORDS.length ? " is-out" : ""}`}>
                {word}
              </span>
            ))}
          </span>
        </h1>
        <p className="px-lead">
          {MENU_TOOLS.length} כלים למוזיקאים — תווים, קריוקי, אקורדים, צלצולים, מכונת תופים, טיונר ועוד. רובם רצים אצלך
          במכשיר, בלי להעלות את הקובץ לשום מקום.
        </p>
        <div className="hero-actions px-actions">
          <Button variant="primary" size="lg" className="hero-cta px-cta" icon={<Wand2 size={18} aria-hidden="true" />} onClick={() => onOpen("notes")}>
            הפכו שיר לתווים
          </Button>
          <Button size="lg" className="px-ghost" onClick={onCatalog}>
            לכל הכלים <ArrowLeft size={16} aria-hidden="true" />
          </Button>
        </div>
        <ul className="px-pillars">
          {PILLARS.map(({ icon: Icon, text }) => (
            <li key={text}>
              <Icon size={15} aria-hidden="true" />
              {text}
            </li>
          ))}
        </ul>
      </div>

      <div className="px-stage">
        <span className="px-ring px-ring-1" aria-hidden="true" />
        <span className="px-ring px-ring-2" aria-hidden="true" />
        <div className="px-stage-card">{children}</div>
      </div>

      <div className="px-spectrum" aria-hidden="true">
        {SPECTRUM.map((height, i) => (
          <i key={i} style={{ "--h": `${height}%`, "--d": `${(i % 16) * -0.11}s`, "--i": i } as CSSProperties} />
        ))}
      </div>
    </section>
  );
}

/** Every tool on a strip that drifts sideways; the copy that closes the loop is hidden from readers. */
export const ToolMarquee = memo(function ToolMarquee({ onOpen, disabledTools }: { onOpen: (id: string) => void; disabledTools: string[] }) {
  const tools = MENU_TOOLS.filter((tool) => !disabledTools.includes(tool.id));
  const row = (copy: boolean) => (
    <ul className="px-marquee-row" aria-hidden={copy || undefined}>
      {tools.map((tool) => {
        const Icon = tool.icon;
        return (
          <li key={tool.id}>
            <button type="button" tabIndex={copy ? -1 : undefined} style={{ "--accent-hue": tool.hue } as CSSProperties} onClick={() => onOpen(tool.id)}>
              <Icon size={16} aria-hidden="true" />
              {tool.title}
            </button>
          </li>
        );
      })}
    </ul>
  );
  return (
    <nav className="px-marquee" aria-label="כל הכלים בשורה אחת">
      <div className="px-marquee-track">
        {row(false)}
        {row(true)}
      </div>
    </nav>
  );
});

/** The figures, large. */
export const StatsBand = memo(function StatsBand() {
  const stats = [
    { value: String(MENU_TOOLS.length), label: "כלים במקום אחד" },
    { value: "₪0", label: "לכל הכלים שבדפדפן" },
    { value: "0", label: "הרשמות כדי להתחיל" },
    { value: "✈", label: "רוב הכלים עובדים גם במצב טיסה" },
  ];
  return (
    <section className="px-stats" aria-label="במספרים">
      <ul>
        {stats.map((stat) => (
          <li key={stat.label}>
            <strong>{stat.value}</strong>
            <span>{stat.label}</span>
          </li>
        ))}
      </ul>
    </section>
  );
});

const WAYS = [
  { id: "notes", icon: Music4, title: "הפקת תווים", description: "הקלטה או שיר הופכים לתווים, ל־MIDI ולתרגול נגינה.", hue: 292, art: "roll" },
  { id: "ringtone", icon: Scissors, title: "יצירת צלצול", description: "בוחרים קטע, מעדנים בפתיחה ובסיום ומורידים.", hue: 20, art: "wave" },
  { id: "identify", icon: Search, title: "זיהוי מנגינה", description: "שומעים משהו? גלו מה הקטע.", hue: 200, art: "radar" },
] as const;

/** The three common ways in, as a bento of large lit cards. */
export const WaysIn = memo(function WaysIn({ onOpen, disabledTools }: { onOpen: (id: string) => void; disabledTools: string[] }) {
  return (
    <section className="discovery-section px-ways" aria-labelledby="discovery-title">
      <header className="px-head">
        <p className="px-eyebrow">
          <Sparkles size={14} aria-hidden="true" /> מתחילים ליצור
        </p>
        <h2 id="discovery-title">מה תרצו לעשות היום?</h2>
      </header>
      <div className="px-bento" onPointerMove={spotlight}>
        {WAYS.map(({ id, icon: Icon, title, description, hue, art }) => (
          <button
            key={id}
            type="button"
            data-spot
            disabled={disabledTools.includes(id)}
            className={`px-way px-way-${art}`}
            style={{ "--accent-hue": hue } as CSSProperties}
            onClick={() => onOpen(id)}
          >
            <span className="px-way-art" aria-hidden="true">
              {art === "roll" &&
                [3, 5, 2, 6, 4, 1, 5, 3, 6, 2, 4, 5].map((row, i) => <i key={i} style={{ "--r": row, "--c": i } as CSSProperties} />)}
              {art === "wave" && SPECTRUM.slice(8, 40).map((h, i) => <i key={i} style={{ "--h": `${h}%` } as CSSProperties} />)}
              {art === "radar" && (
                <>
                  <i />
                  <i />
                  <i />
                  <b />
                </>
              )}
            </span>
            <span className="px-way-icon">
              <Icon size={22} aria-hidden="true" />
            </span>
            <span className="px-way-text">
              <strong>{title}</strong>
              <small>{description}</small>
            </span>
            <span className="px-way-go" aria-hidden="true">
              <ArrowLeft size={18} />
            </span>
          </button>
        ))}
      </div>
    </section>
  );
});

/** The tools whose videos the home page offers first, in this order. */
const TOUR = ["notes", "vocals", "chordbook", "sing", "ringtone", "beats", "reading", "piano"];

/**
 * A row of short how-to videos: pick a tool on the side, watch it work on
 * the stage. Once one has been played, picking another plays it at once.
 */
export const VideoTour = memo(function VideoTour({ onOpen, disabledTools }: { onOpen: (id: string) => void; disabledTools: string[] }) {
  const tools = TOUR.map(findTool).filter((tool): tool is ToolDefinition => Boolean(tool?.video && !disabledTools.includes(tool.id)));
  const [current, setCurrent] = useState(TOUR[0]);
  const [watching, setWatching] = useState(false);
  const onStart = useCallback(() => setWatching(true), []);
  const tool = tools.find((item) => item.id === current) ?? tools[0];
  if (!tool) return null;
  const total = TOOLS.filter((item) => item.video).length;
  return (
    <section className="px-tour" aria-labelledby="tour-title">
      <header className="px-head">
        <p className="px-eyebrow">
          <Clapperboard size={14} aria-hidden="true" /> סרטוני הסבר
        </p>
        <h2 id="tour-title">רואים — ומבינים בחצי דקה</h2>
        <p className="section-lead">לכל כלי יש סרטון קצר שמראה בדיוק איך משתמשים בו — {total} סרטונים, פחות מדקה כל אחד.</p>
      </header>
      <div className="px-tour-body" style={{ "--accent-hue": tool.hue } as CSSProperties}>
        <div className="px-tour-list" role="group" aria-label="בחירת סרטון">
          {tools.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className="px-tour-pick"
                aria-pressed={item.id === tool.id}
                style={{ "--accent-hue": item.hue } as CSSProperties}
                onClick={() => setCurrent(item.id)}
              >
                <span className="px-tour-icon" aria-hidden="true">
                  <Icon size={18} />
                </span>
                <span className="px-tour-text">
                  <strong>{item.title}</strong>
                  <small>{item.tagline}</small>
                </span>
              </button>
            );
          })}
        </div>
        <div className="px-tour-stage">
          <VideoPlayer key={tool.id} tool={tool} autoStart={watching} onStart={onStart} />
          <div className="px-tour-foot">
            <p>
              <strong>{tool.title}</strong> — {tool.tagline}
            </p>
            <Button variant="secondary" onClick={() => onOpen(tool.id)}>
              פתחו את הכלי <ArrowLeft size={16} aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
});

/** The last word on the page: one big invitation. */
export const FinalCall = memo(function FinalCall({ onOpen }: { onOpen: (id: string) => void }) {
  return (
    <section className="px-final" aria-labelledby="final-title">
      <div className="px-final-glow" aria-hidden="true" />
      <h2 id="final-title">
        יש לכם שיר? <span>יש לכם תווים.</span>
      </h2>
      <p>בוחרים קובץ, וכעבור רגע הוא תווים, אקורדים או קריוקי — ישר בדפדפן.</p>
      <Button variant="primary" size="lg" className="px-cta" icon={<Wand2 size={18} aria-hidden="true" />} onClick={() => onOpen("notes")}>
        מתחילים עכשיו
      </Button>
    </section>
  );
});
