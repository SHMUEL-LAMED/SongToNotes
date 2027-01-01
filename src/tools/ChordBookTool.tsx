import { Eraser, Play, Search, Music } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { ChordDiagram } from "../components/ChordDiagram";
import { Choice } from "../components/ChoiceRow";
import { chordHebrew, chordName, HEBREW_FLATS, HEBREW_ROOTS, type ChordQuality } from "../lib/audioChords";
import {
  BOOK_QUALITIES,
  chordNoteNames,
  chordVoicing,
  findQuality,
  identifyChord,
  prefersFlats,
  rootLabel,
  shapeForCapo,
} from "../lib/chordBook";
import { NotePlayer } from "../lib/synth";
import "./practice-plus.css";

const SETTINGS_KEY = "musictools.chordbook.v1";
type Mode = "book" | "find";

/** The keyboard drawn under the chord: C3 to B4. */
const LOW = 48;
const HIGH = 71;
const BLACK = new Set([1, 3, 6, 8, 10]);

function loadSaved() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null") as { root?: number; quality?: string; capo?: number } | null;
    const root = typeof parsed?.root === "number" && parsed.root >= 0 && parsed.root < 12 ? Math.floor(parsed.root) : 0;
    const quality = BOOK_QUALITIES.some((item) => item.quality === parsed?.quality) ? (parsed!.quality as ChordQuality) : "";
    const capo = typeof parsed?.capo === "number" && parsed.capo >= 0 && parsed.capo <= 9 ? Math.floor(parsed.capo) : 0;
    return { root, quality, capo };
  } catch {
    return { root: 0, quality: "" as ChordQuality, capo: 0 };
  }
}

/** A two-octave keyboard; lit keys show a chord, pressed keys pick notes. */
function MiniKeyboard({ lit, onKey, label }: { lit: Set<number>; onKey?: (midi: number) => void; label: string }) {
  const whites: number[] = [];
  for (let midi = LOW; midi <= HIGH; midi += 1) if (!BLACK.has(midi % 12)) whites.push(midi);
  const width = 100 / whites.length;
  return (
    <div className="mini-keys" role={onKey ? "group" : "img"} aria-label={label} dir="ltr">
      {whites.map((midi, index) => (
        <KeyButton key={midi} midi={midi} lit={lit.has(midi)} onKey={onKey} style={{ insetInlineStart: `${index * width}%`, width: `${width}%` }} black={false} />
      ))}
      {whites.map((midi, index) =>
        BLACK.has((midi + 1) % 12) && midi + 1 <= HIGH ? (
          <KeyButton
            key={midi + 1}
            midi={midi + 1}
            lit={lit.has(midi + 1)}
            onKey={onKey}
            black
            style={{ insetInlineStart: `${(index + 1) * width - width * 0.32}%`, width: `${width * 0.64}%` }}
          />
        ) : null,
      )}
    </div>
  );
}

function KeyButton({ midi, lit, onKey, black, style }: { midi: number; lit: boolean; onKey?: (midi: number) => void; black: boolean; style: CSSProperties }) {
  const name = `${HEBREW_ROOTS[midi % 12]} ${Math.floor(midi / 12) - 1}`;
  const className = `mini-key ${black ? "is-black" : "is-white"} ${lit ? "is-lit" : ""}`;
  if (!onKey) return <span className={className} style={style} aria-hidden="true" />;
  return <button type="button" className={className} style={style} aria-pressed={lit} aria-label={name} onClick={() => onKey(midi)} />;
}

/**
 * A chord dictionary both ways: pick a chord and see it on the guitar and the
 * piano, with its notes, formula and sound — or press notes on the keyboard
 * and find out which chord they make.
 */
export function ChordBookTool() {
  const [saved] = useState(loadSaved);
  const [mode, setMode] = useState<Mode>("book");
  const [root, setRoot] = useState(saved.root);
  const [quality, setQuality] = useState<ChordQuality>(saved.quality);
  const [capo, setCapo] = useState(saved.capo);
  const [picked, setPicked] = useState<number[]>([]);
  const playerRef = useRef<NotePlayer | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ root, quality, capo }));
    } catch {
      // Private browsing.
    }
  }, [capo, quality, root]);

  useEffect(
    () => () => {
      playerRef.current?.dispose();
      playerRef.current = null;
    },
    [],
  );

  const play = useCallback((notes: number[], spread: number) => {
    if (!notes.length) return;
    if (!playerRef.current) {
      playerRef.current = new NotePlayer();
      playerRef.current.setInstrument("piano");
      playerRef.current.setVolume(0.85);
    }
    const engine = playerRef.current;
    engine.stop(true);
    const sorted = [...notes].sort((a, b) => a - b);
    engine.load(
      sorted.map((midi, index) => ({ midi, start: index * spread, duration: 1.6 - index * spread * 0.5, confidence: 0.85 })),
      0,
    );
    void engine.play(0);
  }, []);

  const flats = prefersFlats(root);
  const info = findQuality(quality);
  const voicing = chordVoicing(root, quality);
  const name = chordName(root, quality, flats);
  const shapeRoot = shapeForCapo(root, capo);
  const matches = identifyChord(picked);

  const togglePick = (midi: number) => {
    const adding = !picked.includes(midi);
    setPicked(adding ? [...picked, midi] : picked.filter((note) => note !== midi));
    if (adding) play([midi], 0);
  };

  return (
    <section className="tool-body chordbook-tool">
      <div className="settings-panel">
        <div className="settings-grid">
          <Choice label="מה עושים" items={["book", "find"] as Mode[]} value={mode} labelOf={(item) => (item === "book" ? "מילון אקורדים" : "מה האקורד? (מתווים)")} onChange={setMode} />
        </div>
      </div>

      {mode === "book" ? (
        <>
          <div className="chordbook-pickers">
            <div className="chordbook-roots" role="group" aria-label="תו בסיס">
              {Array.from({ length: 12 }, (_, pc) => (
                <button key={pc} type="button" className={`chordbook-pill ${root === pc ? "active" : ""}`} aria-pressed={root === pc} onClick={() => setRoot(pc)}>
                  <b>{rootLabel(pc)}</b>
                  <small>{(prefersFlats(pc) ? HEBREW_FLATS : HEBREW_ROOTS)[pc]}</small>
                </button>
              ))}
            </div>
            <div className="chordbook-roots is-qualities" role="group" aria-label="סוג האקורד">
              {BOOK_QUALITIES.map((item) => (
                <button
                  key={item.quality || "major"}
                  type="button"
                  className={`chordbook-pill ${quality === item.quality ? "active" : ""}`}
                  aria-pressed={quality === item.quality}
                  onClick={() => setQuality(item.quality)}
                >
                  <b>{item.quality || "M"}</b>
                  <small>{item.label}</small>
                </button>
              ))}
            </div>
          </div>

          <div className="ear-stage chordbook-stage">
            <div className="chordbook-head">
              <div>
                <h2 className="chordbook-name" dir="ltr">{name}</h2>
                <p className="chordbook-hebrew">{chordHebrew(root, quality, flats)}</p>
              </div>
              <div className="chordbook-play">
                <button className="primary-button" type="button" onClick={() => play(voicing, 0)}>
                  <Play size={18} /> נגן יחד
                </button>
                <button className="secondary-button" type="button" onClick={() => play(voicing, 0.18)}>
                  <Music size={18} /> נגן בפריטה
                </button>
              </div>
            </div>

            <dl className="chordbook-facts">
              <div><dt>התווים</dt><dd dir="ltr">{chordNoteNames(root, quality).join(" · ")}</dd></div>
              <div><dt>נוסחה</dt><dd dir="ltr">{info.formula}</dd></div>
              <div><dt>אופי</dt><dd>{info.feel}</dd></div>
            </dl>

            <div className="chordbook-views">
              <figure className="chordbook-guitar">
                <ChordDiagram root={shapeRoot} quality={quality} size={150} flats={prefersFlats(shapeRoot)} active />
                <figcaption>
                  {capo === 0 ? "בגיטרה" : `קאפו בשריג ${capo}: מנגנים צורת ${chordName(shapeRoot, quality, prefersFlats(shapeRoot))}`}
                </figcaption>
                <label className="chordbook-capo">
                  <span>קאפו</span>
                  <select value={capo} onChange={(event) => setCapo(Number(event.target.value))}>
                    {Array.from({ length: 10 }, (_, fret) => (
                      <option key={fret} value={fret}>{fret === 0 ? "בלי קאפו" : `שריג ${fret}`}</option>
                    ))}
                  </select>
                </label>
              </figure>
              <figure className="chordbook-piano">
                <MiniKeyboard lit={new Set(voicing)} label={`האקורד ${name} בפסנתר`} />
                <figcaption>בפסנתר</figcaption>
              </figure>
            </div>
          </div>
        </>
      ) : (
        <div className="ear-stage chordbook-stage">
          <p className="chordbook-hint">לוחצים על הקלידים של התווים שמנגנים — התו הנמוך ביותר קובע את ההיפוך. כל קליד נשמע כשלוחצים.</p>
          <MiniKeyboard lit={new Set(picked)} onKey={togglePick} label="בחירת תווים" />
          <div className="chordbook-find-actions">
            <button className="secondary-button" type="button" onClick={() => play(picked, 0)} disabled={!picked.length}>
              <Play size={17} /> נגן את מה שבחרתי
            </button>
            <button className="link-button" type="button" onClick={() => setPicked([])} disabled={!picked.length}>
              <Eraser size={15} /> נקה
            </button>
          </div>
          <div className="chordbook-results" role="status" aria-live="polite">
            {picked.length < 2 ? (
              <p className="ear-waiting">בחרו לפחות שני תווים.</p>
            ) : matches.length === 0 ? (
              <p className="ear-waiting">לא מצאנו אקורד מוכר מהתווים האלה.</p>
            ) : (
              <ul>
                {matches.map((match) => (
                  <li key={match.name}>
                    <button
                      type="button"
                      className="ear-choice chordbook-match"
                      onClick={() => {
                        setRoot(match.root);
                        setQuality(match.quality);
                        setMode("book");
                      }}
                    >
                      <b dir="ltr">{match.name}</b>
                      <span>
                        {match.hebrew}
                        {match.bass !== null && ` · בהיפוך`}
                        {!match.exact && " · חסר תו"}
                      </span>
                      <Search size={16} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
