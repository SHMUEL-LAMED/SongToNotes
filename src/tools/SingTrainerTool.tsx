import { Mic, MicOff, Play, RotateCcw, SkipForward } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Choice } from "../components/ChoiceRow";
import { detectPitch } from "../lib/dsp";
import { hebrewNoteName } from "../lib/key";
import {
  EMPTY_SING_STATS,
  HOLD_MS,
  MODE_LABELS,
  RANGE_LABELS,
  TOLERANCE_CENTS,
  TOLERANCE_LABELS,
  advanceHold,
  centsFromTarget,
  createTargets,
  describeDistance,
  normalizeSingStats,
  type SingMode,
  type SingStats,
  type Tolerance,
  type VoiceRange,
} from "../lib/pitchMatch";
import { NotePlayer } from "../lib/synth";
import { useWakeLock } from "../lib/wakeLock";
import "./practice-plus.css";

const SETTINGS_KEY = "musictools.sing.v1";
const RANGES: VoiceRange[] = ["low", "mid", "high"];
const MODES: SingMode[] = ["note", "scale"];
const TOLERANCES: Tolerance[] = ["easy", "medium", "hard"];
/** After the reference note the microphone is ignored this long, so the speaker's own note is not counted as sung. */
const ECHO_GUARD_MS = 350;
const NOTE_SECONDS = 1.1;

type Saved = { range: VoiceRange; mode: SingMode; tolerance: Tolerance; anyOctave: boolean; stats: SingStats };

function loadSaved(): Saved {
  const fallback: Saved = { range: "mid", mode: "note", tolerance: "easy", anyOctave: true, stats: EMPTY_SING_STATS };
  try {
    const parsed = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null") as Partial<Saved> | null;
    if (!parsed) return fallback;
    return {
      range: RANGES.includes(parsed.range as VoiceRange) ? (parsed.range as VoiceRange) : fallback.range,
      mode: MODES.includes(parsed.mode as SingMode) ? (parsed.mode as SingMode) : fallback.mode,
      tolerance: TOLERANCES.includes(parsed.tolerance as Tolerance) ? (parsed.tolerance as Tolerance) : fallback.tolerance,
      anyOctave: parsed.anyOctave !== false,
      stats: normalizeSingStats(parsed.stats),
    };
  } catch {
    return fallback;
  }
}

type Live = { cents: number; level: number } | null;

/**
 * Pitch matching for singers: the site plays a note, the microphone listens,
 * and a needle shows how far the voice is from it. Holding the note in tune
 * for a moment counts it and moves on — one note, or a whole scale.
 * The microphone is read in the page only; nothing is recorded or sent.
 */
export function SingTrainerTool() {
  const [saved] = useState(loadSaved);
  const [range, setRange] = useState<VoiceRange>(saved.range);
  const [mode, setMode] = useState<SingMode>(saved.mode);
  const [tolerance, setTolerance] = useState<Tolerance>(saved.tolerance);
  const [anyOctave, setAnyOctave] = useState(saved.anyOctave);
  const [stats, setStats] = useState<SingStats>(saved.stats);
  const [targets, setTargets] = useState<number[] | null>(null);
  const [step, setStep] = useState(0);
  const [held, setHeld] = useState(0);
  const [live, setLive] = useState<Live>(null);
  const [listening, setListening] = useState(false);
  const [starting, setStarting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useWakeLock(listening);

  const playerRef = useRef<NotePlayer | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef(0);
  const sessionRef = useRef(0);
  const guardUntilRef = useRef(0);
  const lastFrameRef = useRef(0);
  const heldRef = useRef(0);
  const historyRef = useRef<number[]>([]);
  // The live loop reads these without restarting on every change.
  const targetRef = useRef<number | null>(null);
  const settingsRef = useRef({ tolerance: TOLERANCE_CENTS[saved.tolerance], anyOctave: saved.anyOctave });
  const onHitRef = useRef<() => void>(() => undefined);
  const beginRef = useRef<(previousFirst: number | null) => void>(() => undefined);
  const autoRef = useRef(0);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ range, mode, tolerance, anyOctave, stats } satisfies Saved));
    } catch {
      // Private browsing.
    }
  }, [anyOctave, mode, range, stats, tolerance]);

  useEffect(() => {
    settingsRef.current = { tolerance: TOLERANCE_CENTS[tolerance], anyOctave };
  }, [anyOctave, tolerance]);

  const target = targets && !done ? targets[step] ?? null : null;
  useEffect(() => {
    targetRef.current = target;
    heldRef.current = 0;
    historyRef.current = [];
  }, [target]);

  const playNote = useCallback((midi: number) => {
    if (!playerRef.current) {
      playerRef.current = new NotePlayer();
      playerRef.current.setInstrument("piano");
      playerRef.current.setVolume(0.9);
    }
    const engine = playerRef.current;
    engine.stop(true);
    engine.load([{ midi, start: 0, duration: NOTE_SECONDS, confidence: 0.9 }], 0);
    void engine.play(0);
    guardUntilRef.current = performance.now() + NOTE_SECONDS * 1000 + ECHO_GUARD_MS;
  }, []);

  const stopListening = useCallback(() => {
    sessionRef.current += 1;
    cancelAnimationFrame(frameRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    void contextRef.current?.close();
    contextRef.current = null;
    setListening(false);
    setStarting(false);
    setLive(null);
  }, []);

  useEffect(
    () => () => {
      stopListening();
      window.clearTimeout(autoRef.current);
      playerRef.current?.dispose();
      playerRef.current = null;
    },
    [stopListening],
  );

  const startListening = useCallback(async () => {
    setError(null);
    stopListening();
    const session = sessionRef.current;
    setStarting(true);
    let stream: MediaStream | null = null;
    let context: AudioContext | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } });
      if (session !== sessionRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const Context = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      context = new Context();
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0;
      context.createMediaStreamSource(stream).connect(analyser);
      contextRef.current = context;
      streamRef.current = stream;
      setStarting(false);
      setListening(true);
      const buffer = new Float32Array(analyser.fftSize);
      lastFrameRef.current = performance.now();
      let frame = 0;
      const tick = () => {
        const audio = contextRef.current;
        if (!audio || session !== sessionRef.current) return;
        frameRef.current = requestAnimationFrame(tick);
        frame += 1;
        if (frame % 2) return;
        const now = performance.now();
        const elapsed = now - lastFrameRef.current;
        lastFrameRef.current = now;
        analyser.getFloatTimeDomainData(buffer);
        const pitch = detectPitch(buffer, audio.sampleRate, 70, 1100);
        const goal = targetRef.current;
        const level = Math.min(1, pitch.rms * 6);
        if (goal === null || now < guardUntilRef.current || pitch.frequency <= 0 || pitch.clarity < 0.85) {
          if (goal !== null && now >= guardUntilRef.current) {
            heldRef.current = advanceHold(heldRef.current, false, elapsed);
            setHeld(heldRef.current);
          }
          setLive((current) => (current && current.level === level ? current : current ? { ...current, level } : null));
          return;
        }
        historyRef.current.push(pitch.frequency);
        if (historyRef.current.length > 3) historyRef.current.shift();
        const sorted = [...historyRef.current].sort((a, b) => a - b);
        const median = sorted[Math.floor(sorted.length / 2)];
        const { tolerance: cents, anyOctave: octaves } = settingsRef.current;
        const diff = centsFromTarget(median, goal, octaves);
        heldRef.current = advanceHold(heldRef.current, Math.abs(diff) <= cents, elapsed);
        setHeld(heldRef.current);
        setLive({ cents: diff, level });
        if (heldRef.current >= HOLD_MS) {
          heldRef.current = 0;
          onHitRef.current();
        }
      };
      frameRef.current = requestAnimationFrame(tick);
    } catch (caught) {
      stream?.getTracks().forEach((track) => track.stop());
      void context?.close();
      if (session !== sessionRef.current) return;
      setListening(false);
      setStarting(false);
      setError(
        caught instanceof Error && caught.name === "NotAllowedError"
          ? "לא ניתנה גישה למיקרופון. אפשר לאשר אותה בהגדרות הדפדפן."
          : "לא הצלחנו לפתוח את המיקרופון.",
      );
    }
  }, [stopListening]);

  const begin = useCallback(
    (previousFirst: number | null) => {
      const next = createTargets(range, mode, previousFirst);
      setTargets(next);
      setStep(0);
      setHeld(0);
      setDone(false);
      playNote(next[0]);
      if (!listening && !starting) void startListening();
    },
    [listening, mode, playNote, range, startListening, starting],
  );

  // A note held in tune: count it, then the next note of the scale or the end.
  const onHit = () => {
    if (!targets) return;
    setStats((current) => ({ ...current, notes: current.notes + 1, streak: current.streak + 1, best: Math.max(current.best, current.streak + 1) }));
    setHeld(0);
    if (step + 1 < targets.length) {
      setStep(step + 1);
      playNote(targets[step + 1]);
    } else {
      setDone(true);
      setStats((current) => ({ ...current, exercises: current.exercises + 1 }));
      // A single note moves on by itself after a moment of praise.
      if (targets.length === 1) {
        window.clearTimeout(autoRef.current);
        const first = targets[0];
        autoRef.current = window.setTimeout(() => beginRef.current(first), 1100);
      }
    }
  };
  useEffect(() => {
    onHitRef.current = onHit;
    beginRef.current = begin;
  });

  const skip = () => {
    window.clearTimeout(autoRef.current);
    setStats((current) => ({ ...current, streak: 0 }));
    begin(targets?.[0] ?? null);
  };

  const reset = () => {
    window.clearTimeout(autoRef.current);
    setTargets(null);
    setDone(false);
  };

  const toleranceCents = TOLERANCE_CENTS[tolerance];
  // The needle spans ±1 semitone; beyond that it pins to the edge and the words say how far.
  const needle = live ? Math.max(-100, Math.min(100, live.cents)) : 0;
  const onNote = live !== null && Math.abs(live.cents) <= toleranceCents;

  return (
    <section className="tool-body sing-tool">
      <div className="settings-panel">
        <div className="settings-grid">
          <Choice label="טווח הקול" items={RANGES} value={range} labelOf={(item) => RANGE_LABELS[item]} onChange={(item) => { reset(); setRange(item); }} />
          <Choice label="תרגיל" items={MODES} value={mode} labelOf={(item) => MODE_LABELS[item]} onChange={(item) => { reset(); setMode(item); }} />
          <Choice label="דיוק נדרש" items={TOLERANCES} value={tolerance} labelOf={(item) => TOLERANCE_LABELS[item]} onChange={setTolerance} />
          <div className="setting-field">
            <span>אוקטבה</span>
            <button type="button" className="secondary-button" aria-pressed={anyOctave} onClick={() => setAnyOctave((value) => !value)}>
              {anyOctave ? "כל אוקטבה נחשבת" : "רק האוקטבה המדויקת"}
            </button>
          </div>
        </div>
      </div>

      <div className="ear-stage sing-stage" data-on={onNote}>
        {!targets ? (
          <div className="ear-empty">
            <p>האתר משמיע תו — שרים אותו ומחזיקים. כשהקול נמצא על התו כמעט שנייה, עוברים הלאה. כדאי להשתמש באוזניות.</p>
            <button className="primary-button" type="button" onClick={() => begin(null)} disabled={starting}>
              <Play size={20} /> {starting ? "פותח מיקרופון…" : "התחל"}
            </button>
          </div>
        ) : (
          <>
            {mode === "scale" && (
              <ol className="sing-steps" aria-label="תווי הסולם">
                {targets.map((note, index) => (
                  <li key={index} data-state={done || index < step ? "done" : index === step ? "now" : "next"}>
                    {hebrewNoteName(note).split(" ")[0]}
                  </li>
                ))}
              </ol>
            )}
            <div className="sing-target">
              <span>{done ? "כל הכבוד!" : "שירו את"}</span>
              <strong>{done ? "✓" : target !== null ? hebrewNoteName(target) : ""}</strong>
            </div>

            {!done && (
              <>
                <div className="sing-meter" aria-hidden="true" dir="ltr">
                  <div className="sing-zone" style={{ width: `${toleranceCents}%` }} />
                  <div className="sing-needle" style={{ left: `${50 + needle / 2}%` }} data-live={live !== null} />
                  <span className="sing-label is-low">נמוך</span>
                  <span className="sing-label is-high">גבוה</span>
                </div>
                <div className="sing-hold" aria-hidden="true">
                  <div style={{ width: `${(held / HOLD_MS) * 100}%` }} />
                </div>
                <p className="sing-words" role="status" aria-live="polite">
                  {!listening ? "המיקרופון כבוי" : live ? describeDistance(live.cents, toleranceCents) : "מקשיב…"}
                </p>
              </>
            )}

            <div className="sing-actions">
              {done ? (
                <button className="primary-button" type="button" onClick={() => begin(targets[0])}>
                  <SkipForward size={18} /> תרגיל חדש
                </button>
              ) : (
                <>
                  <button className="secondary-button" type="button" onClick={() => target !== null && playNote(target)}>
                    <Play size={17} /> השמע שוב
                  </button>
                  <button className="secondary-button" type="button" onClick={skip}>
                    <SkipForward size={17} /> דלג
                  </button>
                </>
              )}
              {listening ? (
                <button className="link-button" type="button" onClick={stopListening}>
                  <MicOff size={15} /> כבה מיקרופון
                </button>
              ) : (
                <button className="link-button" type="button" onClick={() => void startListening()} disabled={starting}>
                  <Mic size={15} /> {starting ? "פותח…" : "הפעל מיקרופון"}
                </button>
              )}
            </div>
          </>
        )}
        {error && <p className="sing-error" role="alert">{error}</p>}
      </div>

      <div className="ear-score">
        <div><strong>{stats.notes}</strong><span>תווים מדויקים</span></div>
        <div><strong>{stats.exercises}</strong><span>תרגילים</span></div>
        <div><strong>{stats.streak}</strong><span>ברצף</span></div>
        <div><strong>{stats.best}</strong><span>שיא</span></div>
        <button className="link-button" type="button" onClick={() => setStats(EMPTY_SING_STATS)} disabled={stats.notes === 0}>
          <RotateCcw size={15} /> אפס ניקוד
        </button>
      </div>
    </section>
  );
}
