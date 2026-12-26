import { ArrowLeft, GraduationCap, Guitar, MicVocal, Scissors, SlidersHorizontal, Wand2, type LucideIcon } from "lucide-react";
import { memo, useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { MENU_TOOLS, TOOLS, findTool, type ToolDefinition } from "../lib/tools";
import { ROLES, isCalm, rolePicks, setTuning, useTuning, type Role } from "../lib/tuning";
import { warmTool } from "../lib/warm";
import { Button } from "../ui";
import { Kinetic } from "./Kinetic";
import { ringAll, ringString } from "../lib/ring";
import { Strings } from "./Strings";
import { VideoPlayer } from "./ToolVideo";

/** What a song can become here, each on the string it belongs to. */
const TURNS = [
  { word: "לתווים", string: "notation" },
  { word: "לקריוקי", string: "edit" },
  { word: "לרמיקס", string: "create" },
  { word: "למילים", string: "words" },
  { word: "לאימון", string: "practice" },
];

/** The word on show. It changes every few seconds, and plucks its string as it lands; it holds still for whoever asked for calm. */
function useTurn() {
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (isCalm()) return;
    const timer = window.setInterval(() => {
      if (document.hidden || window.scrollY > window.innerHeight) return;
      setAt((now) => {
        const next = (now + 1) % TURNS.length;
        window.setTimeout(() => ringString(TURNS[next].string, 0.8), 260);
        return next;
      });
    }, 3400);
    return () => window.clearInterval(timer);
  }, []);
  return TURNS[at];
}

/** The rings around a guitar's sound hole, one per string, each turning at its own pace. */
const RINGS = [
  { id: "notation", r: 193, width: 11, dash: "2.4 1.6", turn: 90 },
  { id: "edit", r: 178, width: 8, dash: "0.7 1.3", turn: -64 },
  { id: "create", r: 164, width: 12, dash: "5 2.14", turn: 120 },
  { id: "words", r: 150, width: 7, dash: "1 1", turn: -80 },
  { id: "practice", r: 138, width: 10, dash: "3.2 0.8", turn: 54 },
];

type HeroProps = {
  kicker: string;
  onOpen: (id: string) => void;
  onCatalog: () => void;
  /** The quick start, inside the sound hole. */
  children: ReactNode;
};

/**
 * The top of the page is the instrument itself: five strings across the
 * whole width that bend, swing and sound under the pointer, the headline
 * lying on them, and a sound hole that takes a song.
 */
export function HomeHero({ kicker, onOpen, onCatalog, children }: HeroProps) {
  const turn = useTurn();
  useEffect(() => {
    const timer = window.setTimeout(() => ringAll(0.9), 650);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <section className="hub-hero on-deep" aria-labelledby="hero-title">
      <div className="hero-neck">
        <Strings className="hero-strings" weight={9} reach={30} places={[0.14, 0.32, 0.5, 0.68, 0.86]} playable />
        <div className="hero-copy">
          <p className="hero-kicker">{kicker}</p>
          <h1 id="hero-title" aria-label="הופכים כל שיר לתווים, לקריוקי, לרמיקס, למילים ולאימון">
            <span className="hero-line" aria-hidden="true">
              <Kinetic text="הופכים כל שיר" />
            </span>
            <span className="hero-line hero-turn" data-string={turn.string} aria-hidden="true">
              <Kinetic key={turn.word} text={turn.word} />
            </span>
          </h1>
        </div>
        <div className="hero-hole">
          <svg className="rosette" viewBox="0 0 400 400" aria-hidden="true">
            {RINGS.map((ring) => (
              <circle
                key={ring.id}
                cx="200"
                cy="200"
                r={ring.r}
                pathLength={100}
                strokeWidth={ring.width}
                strokeDasharray={ring.dash}
                style={{ stroke: `var(--s-${ring.id})`, "--turn": `${Math.abs(ring.turn)}s`, "--way": ring.turn > 0 ? "normal" : "reverse" } as CSSProperties}
              />
            ))}
          </svg>
          {children}
        </div>
      </div>
      <div className="hero-foot">
        <p className="hero-lead">
          {MENU_TOOLS.length} כלים למי שמנגן, שר, יוצר או רק צריך צלצול. רובם רצים אצלכם במכשיר, בלי להעלות את הקובץ לשום מקום.
        </p>
        <div className="hero-actions">
          <Button variant="primary" size="lg" icon={<Wand2 size={18} aria-hidden="true" />} onClick={() => onOpen("notes")}>
            הפכו שיר לתווים
          </Button>
          <Button size="lg" onClick={onCatalog}>
            לכל הכלים <ArrowLeft size={16} aria-hidden="true" />
          </Button>
        </div>
        <p className="hero-hint">המיתרים מנגנים. לוחצים וגוררים.</p>
      </div>
    </section>
  );
}

/** Which string each answer is painted in, and the mark on its note. */
const ROLE_STRING: Record<Role, string> = { player: "notation", quick: "edit", producer: "create", singer: "words", teacher: "practice" };
const ROLE_ICON: Record<Role, LucideIcon> = { player: Guitar, quick: Scissors, producer: SlidersHorizontal, singer: MicVocal, teacher: GraduationCap };
const ROLE_ORDER: Role[] = ["player", "quick", "producer", "singer", "teacher"];

/**
 * "What brings you here?": five bands of colour. The one chosen opens and
 * holds the tools that person usually needs (the ones they keep opening
 * first), and the menu and the catalogue follow the same order.
 */
export const RoleBand = memo(function RoleBand({
  recent,
  onOpen,
  disabledTools,
}: {
  recent: readonly string[];
  onOpen: (id: string) => void;
  disabledTools: string[];
}) {
  const { role } = useTuning();
  const roles = ROLE_ORDER.map((id) => ROLES.find((item) => item.id === id)!);
  return (
    <section className="roles" aria-labelledby="roles-title">
      <h2 id="roles-title">מה מביא אתכם לכאן?</h2>
      <div className="roles-row" data-chosen={role ? "true" : undefined}>
        {roles.map((item) => {
          const on = item.id === role;
          const Mark = ROLE_ICON[item.id];
          const picks = on ? rolePicks(role, recent, disabledTools, 5).map(findTool).filter((tool): tool is ToolDefinition => Boolean(tool)) : [];
          return (
            <div key={item.id} className={`role${on ? " is-on" : ""}`} data-string={ROLE_STRING[item.id]}>
              <button
                type="button"
                className="role-key"
                aria-pressed={on}
                onClick={() => {
                  setTuning({ role: on ? null : item.id });
                  ringString(ROLE_STRING[item.id], 1);
                }}
              >
                <span className="note-head role-note" aria-hidden="true">
                  <Mark size={24} />
                </span>
                <b>{item.label}</b>
                <small>{on ? "האתר מסודר בשבילכם. לחיצה נוספת מחזירה לסדר הרגיל." : item.hint}</small>
              </button>
              {on && (
                <ul className="role-picks">
                  {picks.map((tool, index) => {
                    const Icon = tool.icon;
                    return (
                      <li key={tool.id} style={{ "--i": index } as CSSProperties}>
                        <button type="button" onClick={() => onOpen(tool.id)} onPointerEnter={() => warmTool(tool.id)}>
                          <span className="note-head" aria-hidden="true">
                            <Icon size={18} />
                          </span>
                          {tool.title}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
});

/** The tools on the video shelf: the ones that are easiest to grasp by watching. */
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
    <section className="video-tour on-deep" aria-labelledby="tour-title">
      <header className="video-tour-head">
        <h2 id="tour-title">חצי דקה, והבנתם</h2>
        <p>לכל כלי יש סרטון קצר שמראה איך משתמשים בו: {total} סרטונים, פחות מדקה כל אחד.</p>
      </header>
      <div className="video-tour-body" style={{ "--accent-hue": tool.hue } as CSSProperties}>
        <div className="video-tour-list" role="group" aria-label="בחירת סרטון">
          {tools.map((item) => (
            <button
              key={item.id}
              type="button"
              className="video-tour-pick"
              aria-pressed={item.id === tool.id}
              style={{ "--accent-hue": item.hue } as CSSProperties}
              onClick={() => setCurrent(item.id)}
            >
              {item.title}
            </button>
          ))}
        </div>
        <div className="video-tour-stage">
          <VideoPlayer key={tool.id} tool={tool} autoStart={watching} onStart={onStart} />
          <div className="video-tour-foot">
            <p>{tool.tagline}</p>
            <Button variant="primary" onClick={() => onOpen(tool.id)}>
              לפתוח את הכלי <ArrowLeft size={16} aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
});
