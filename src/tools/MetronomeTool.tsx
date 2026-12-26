import { Minus, Pause, Play, Plus, Volume2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { SaveButton } from "../components/SaveButton";
import {
  bpmAt,
  clampBpm,
  climbedBpm,
  DEFAULT_CLIMB,
  isGapBar,
  MAX_BPM,
  MIN_BPM,
  nextLevel,
  normalizeClimb,
  normalizeLevels,
  weightAt,
  type BeatLevel,
  type Climb,
} from "../lib/metronomePlan";
import { useAssistantTool } from "../lib/useAssistantTool";
import { useSaveWork } from "../lib/useSaveWork";
import type { SavedWork } from "../lib/works";
import { ToolActions } from "../components/ToolFrame";
import { Fader } from "../ui";

type SoundKind = "click" | "wood" | "beep";

type MeterOption = { id: string; beats: number; beatType: number; label: string };

const METERS: MeterOption[] = [
  { id: "2/4", beats: 2, beatType: 4, label: "2/4" },
  { id: "3/4", beats: 3, beatType: 4, label: "3/4" },
  { id: "4/4", beats: 4, beatType: 4, label: "4/4" },
  { id: "5/4", beats: 5, beatType: 4, label: "5/4" },
  { id: "6/8", beats: 6, beatType: 8, label: "6/8" },
  { id: "7/8", beats: 7, beatType: 8, label: "7/8" },
];

const SUBDIVISIONS = [
  { value: 1, label: "רבעים" },
  { value: 2, label: "שמיניות" },
  { value: 3, label: "טריולות" },
  { value: 4, label: "שש־עשריות" },
];

const SETTINGS_KEY = "musictools.metronome.v1";

type Saved = {
  bpm: number;
  meter: string;
  subdivision: number;
  sound: SoundKind;
  volume: number;
  /** How loud each beat is, per meter; a meter not here plays its first beat accented. */
  levels: Record<string, BeatLevel[]>;
  climb: Climb;
  gap: boolean;
};

const LEVEL_NAMES: Record<BeatLevel, string> = { 2: "מודגשת", 1: "רגילה", 0: "שקטה" };
/** The tempos marked along the rod. */
const MARKS = [40, 60, 80, 100, 126, 160, 208];

function normalizeSaved(parsed: Partial<Saved> | null | undefined, fallback: Saved): Saved {
  if (!parsed) return fallback;
  return {
    bpm: Math.max(30, Math.min(260, Number(parsed.bpm) || fallback.bpm)),
    meter: METERS.some((meter) => meter.id === parsed.meter) ? (parsed.meter as string) : fallback.meter,
    subdivision: [1, 2, 3, 4].includes(Number(parsed.subdivision)) ? Number(parsed.subdivision) : fallback.subdivision,
    sound: parsed.sound === "wood" || parsed.sound === "beep" ? parsed.sound : parsed.sound === "click" ? "click" : fallback.sound,
    // A muted metronome (volume 0) is a real setting, not a missing one, so
    // only a value that is not a number falls back.
    volume:
      typeof parsed.volume === "number" && Number.isFinite(parsed.volume)
        ? Math.max(0, Math.min(1, parsed.volume))
        : fallback.volume,
    levels: Object.fromEntries(
      METERS.filter((meter) => parsed.levels?.[meter.id] ?? fallback.levels[meter.id]).map((meter) => [
        meter.id,
        normalizeLevels(parsed.levels?.[meter.id] ?? fallback.levels[meter.id], meter.beats),
      ]),
    ),
    climb: parsed.climb ? normalizeClimb(parsed.climb) : fallback.climb,
    gap: typeof parsed.gap === "boolean" ? parsed.gap : fallback.gap,
  };
}

function loadSaved(initial: SavedWork | null): Saved {
  const fallback: Saved = {
    bpm: 100,
    meter: "4/4",
    subdivision: 1,
    sound: "click",
    volume: 0.8,
    levels: {},
    climb: DEFAULT_CLIMB,
    gap: false,
  };
  let saved = fallback;
  try {
    saved = normalizeSaved(
      JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null") as Partial<Saved> | null,
      fallback,
    );
  } catch {
    // Private browsing; the defaults will do.
  }
  // A preset opened from the personal area sets the tempo, meter and sound;
  // the volume stays whatever this device is used to.
  if (initial?.kind !== "metronome") return saved;
  return normalizeSaved({ ...(initial.payload as Partial<Saved>), volume: saved.volume }, saved);
}

type Props = {
  initial?: SavedWork | null;
};

function tempoMarking(bpm: number) {
  if (bpm < 60) return "Largo · רחב";
  if (bpm < 76) return "Adagio · איטי";
  if (bpm < 108) return "Andante · הליכה";
  if (bpm < 120) return "Moderato · מתון";
  if (bpm < 156) return "Allegro · עליז";
  if (bpm < 200) return "Vivace · תוסס";
  return "Presto · מהיר מאוד";
}

type Tick = { time: number; beat: number; sub: number; silent: boolean };

/**
 * Timing runs on the audio clock with a short look-ahead, the standard
 * pattern for a metronome that stays exact when the tab is busy. The UI only
 * observes which beat the clock has reached; it never drives it.
 */
export function MetronomeTool({ initial = null }: Props) {
  const [saved] = useState(() => loadSaved(initial));
  const [bpm, setBpm] = useState(saved.bpm);
  const [meterId, setMeterId] = useState(saved.meter);
  const [subdivision, setSubdivision] = useState(saved.subdivision);
  const [sound, setSound] = useState<SoundKind>(saved.sound);
  const [volume, setVolume] = useState(saved.volume);
  const [running, setRunning] = useState(false);
  const [activeBeat, setActiveBeat] = useState(-1);
  const [flash, setFlash] = useState(0);
  const [tapHint, setTapHint] = useState("");
  const [levelsByMeter, setLevelsByMeter] = useState(saved.levels);
  const [climb, setClimb] = useState(saved.climb);
  const [gap, setGap] = useState(saved.gap);
  const [silentBar, setSilentBar] = useState(false);
  const [dragging, setDragging] = useState(false);

  const contextRef = useRef<AudioContext | null>(null);
  const masterRef = useRef<GainNode | null>(null);
  const timerRef = useRef<number | null>(null);
  const nextTimeRef = useRef(0);
  const beatRef = useRef(0);
  const subRef = useRef(0);
  const queueRef = useRef<Tick[]>([]);
  const meter = useMemo(
    () => METERS.find((item) => item.id === meterId) ?? METERS[2],
    [meterId],
  );
  const meterRef = useRef(meter);
  const levels = useMemo(() => normalizeLevels(levelsByMeter[meter.id], meter.beats), [levelsByMeter, meter]);
  const settingsRef = useRef({ bpm, subdivision, sound, volume, levels, climb, gap });
  const barRef = useRef(0);
  const swingRef = useRef<HTMLDivElement>(null);
  const tapsRef = useRef<number[]>([]);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  // Bumped by every start and stop, so a start still awaiting the audio
  // context or the wake lock knows it was overtaken (a double click, a stop,
  // leaving the tool) and does not start a second, orphaned timer.
  const runIdRef = useRef(0);
  const saving = useSaveWork();
  const resetSave = saving.reset;

  // A different tempo, meter or sound is a different preset.
  useEffect(() => resetSave(), [bpm, levels, meterId, resetSave, sound, subdivision]);

  const savePreset = () => {
    const subdivisionLabel =
      SUBDIVISIONS.find((item) => item.value === subdivision)?.label ?? "";
    return saving.save({
      kind: "metronome",
      title: `${bpm} BPM · ${meter.label}`,
      summary: { bpm, meter: meter.label, subdivision, subdivisionLabel, sound },
      payload: { bpm, meter: meterId, subdivision, sound, levels: { [meterId]: levels } },
    });
  };

  useEffect(() => {
    settingsRef.current = { bpm, subdivision, sound, volume, levels, climb, gap };
    meterRef.current = meter;
    if (masterRef.current) masterRef.current.gain.value = volume;
    try {
      localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({ bpm, meter: meterId, subdivision, sound, volume, levels: levelsByMeter, climb, gap } satisfies Saved),
      );
    } catch {
      // Private browsing; settings simply do not persist.
    }
  }, [bpm, climb, gap, levels, levelsByMeter, meter, meterId, subdivision, sound, volume]);

  const clickAt = useCallback((time: number, accent: boolean, isSub: boolean) => {
    const context = contextRef.current;
    const master = masterRef.current;
    if (!context || !master) return;
    const kind = settingsRef.current.sound;
    const gain = context.createGain();
    gain.connect(master);
    const level = accent ? 1 : isSub ? 0.35 : 0.65;

    if (kind === "click") {
      // A pitched blip with a noise transient reads as a real studio click.
      const osc = context.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(accent ? 1760 : isSub ? 1175 : 1320, time);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(level, time + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
      osc.connect(gain);
      osc.start(time);
      osc.stop(time + 0.06);
    } else if (kind === "wood") {
      const osc = context.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(accent ? 900 : isSub ? 600 : 720, time);
      osc.frequency.exponentialRampToValueAtTime(accent ? 500 : 400, time + 0.04);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(level * 0.9, time + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);
      osc.connect(gain);
      osc.start(time);
      osc.stop(time + 0.1);
    } else {
      const osc = context.createOscillator();
      osc.type = "square";
      osc.frequency.setValueAtTime(accent ? 1320 : isSub ? 660 : 880, time);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(level * 0.4, time + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.08);
      osc.connect(gain);
      osc.start(time);
      osc.stop(time + 0.09);
    }
  }, []);

  const schedule = useCallback(() => {
    const context = contextRef.current;
    if (!context) return;
    const lookahead = 0.12;
    // If the timer fell far behind (a long main-thread stall, a throttled
    // tab), the missed clicks are skipped rather than fired all at once.
    if (nextTimeRef.current < context.currentTime - 0.05) {
      nextTimeRef.current = context.currentTime + 0.02;
    }
    while (nextTimeRef.current < context.currentTime + lookahead) {
      const { subdivision: subs, levels: beatLevels, gap: gaps } = settingsRef.current;
      const currentMeter = meterRef.current;
      // A meter or subdivision changed mid-bar can leave the counters past
      // the new length; fold them back so the next click is still in range.
      const beat = beatRef.current % currentMeter.beats;
      const sub = subRef.current % subs;
      if (beat === 0 && sub === 0) {
        barRef.current += 1;
        const climbed = climbedBpm(settingsRef.current.bpm, barRef.current, settingsRef.current.climb);
        if (climbed !== settingsRef.current.bpm) {
          // The clock takes the new tempo now; the page follows.
          settingsRef.current.bpm = climbed;
          setBpm(climbed);
        }
      }
      const currentBpm = settingsRef.current.bpm;
      const silent = isGapBar(barRef.current, gaps);
      const level = beatLevels[beat] ?? 1;
      if (level > 0 && !silent) clickAt(nextTimeRef.current, level === 2 && sub === 0, sub !== 0);
      queueRef.current.push({ time: nextTimeRef.current, beat, sub, silent });

      // In 6/8 and 7/8 the pulse is the eighth, so the beat is half as long.
      const beatSeconds = (60 / currentBpm) * (4 / currentMeter.beatType);
      nextTimeRef.current += beatSeconds / subs;
      subRef.current = (sub + 1) % subs;
      if (subRef.current === 0) beatRef.current = (beat + 1) % currentMeter.beats;
    }
  }, [clickAt]);

  useEffect(() => {
    if (!running) return;
    let frame = 0;
    const tick = () => {
      const context = contextRef.current;
      if (context) {
        const queue = queueRef.current;
        while (queue.length && queue[0].time <= context.currentTime) {
          const next = queue.shift()!;
          if (next.sub === 0) {
            setActiveBeat(next.beat);
            setSilentBar(next.silent);
            setFlash((value) => value + 1);
          }
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [running]);

  const start = useCallback(async () => {
    const runId = ++runIdRef.current;
    if (!contextRef.current) {
      const Context =
        window.AudioContext ||
        (window as typeof window & { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Context) return;
      contextRef.current = new Context();
      masterRef.current = contextRef.current.createGain();
      masterRef.current.gain.value = settingsRef.current.volume;
      masterRef.current.connect(contextRef.current.destination);
    }
    const context = contextRef.current;
    if (context.state === "suspended") await context.resume();
    if (runId !== runIdRef.current) return;
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    beatRef.current = 0;
    subRef.current = 0;
    barRef.current = -1;
    queueRef.current = [];
    nextTimeRef.current = context.currentTime + 0.05;
    schedule();
    timerRef.current = window.setInterval(schedule, 25);
    setRunning(true);
    try {
      const lock = await (navigator as Navigator & {
        wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> };
      }).wakeLock?.request("screen");
      if (lock && runId !== runIdRef.current) void lock.release().catch(() => undefined);
      else if (lock) wakeLockRef.current = lock;
    } catch {
      // Wake lock is a nicety; a denied request changes nothing.
    }
  }, [schedule]);

  const stop = useCallback(() => {
    runIdRef.current += 1;
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = null;
    queueRef.current = [];
    setRunning(false);
    setActiveBeat(-1);
    setSilentBar(false);
    void wakeLockRef.current?.release().catch(() => undefined);
    wakeLockRef.current = null;
  }, []);

  useEffect(
    () => () => {
      runIdRef.current += 1;
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      void contextRef.current?.close();
      void wakeLockRef.current?.release().catch(() => undefined);
    },
    [],
  );

  const toggle = useCallback(() => {
    if (running) stop();
    else void start();
  }, [running, start, stop]);

  const nudge = useCallback((delta: number) => {
    setBpm((value) => clampBpm(value + delta));
  }, []);

  const tap = useCallback(() => {
    const now = performance.now();
    const taps = tapsRef.current;
    if (taps.length && now - taps[taps.length - 1] > 2000) taps.length = 0;
    taps.push(now);
    if (taps.length > 8) taps.shift();
    if (taps.length < 2) {
      setTapHint("המשך להקיש…");
      return;
    }
    const intervals = taps.slice(1).map((time, index) => time - taps[index]);
    const average = intervals.reduce((sum, value) => sum + value, 0) / intervals.length;
    const detected = Math.round(60000 / average);
    setBpm(clampBpm(detected));
    setTapHint(`${taps.length} הקשות`);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Ctrl+T, Cmd+Arrow and the like belong to the browser.
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName)) return;
      if (target?.isContentEditable) return;
      if (event.code === "Space") {
        event.preventDefault();
        // Holding the bar down would otherwise flicker start/stop.
        if (event.repeat) return;
        toggle();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        nudge(event.shiftKey ? 10 : 1);
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        nudge(event.shiftKey ? -10 : -1);
      } else if ((event.code === "KeyT" || event.key?.toLowerCase() === "t") && !event.repeat) {
        // By physical key, so the shortcut also works with the Hebrew layout on.
        tap();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [nudge, tap, toggle]);

  useAssistantTool("metronome", {
    state: () =>
      `מטרונום: ${bpm} BPM, משקל ${meter.label}, חלוקה ${SUBDIVISIONS.find((item) => item.value === subdivision)?.label ?? subdivision}, צליל ${sound}, עוצמה ${Math.round(volume * 100)}%, ${running ? "פועל" : "עצור"}.`,
    handlers: {
      "metronome.set": ({ bpm: nextBpm, meter: nextMeter, subdivision: nextSubdivision, sound: nextSound, volume: nextVolume }) => {
        const done: string[] = [];
        if (typeof nextBpm === "number") {
          const clamped = clampBpm(nextBpm);
          setBpm(clamped);
          done.push(`${clamped} BPM`);
        }
        if (typeof nextMeter === "string") {
          setMeterId(nextMeter);
          done.push(`משקל ${nextMeter}`);
        }
        if (typeof nextSubdivision === "number") {
          if (![1, 2, 3, 4].includes(nextSubdivision)) return { ok: false, message: "subdivision הוא 1, 2, 3 או 4" };
          setSubdivision(nextSubdivision);
          done.push(SUBDIVISIONS.find((item) => item.value === nextSubdivision)?.label ?? "");
        }
        if (nextSound === "click" || nextSound === "wood" || nextSound === "beep") {
          setSound(nextSound);
          done.push(`צליל ${nextSound}`);
        }
        if (typeof nextVolume === "number") {
          setVolume(Math.max(0, Math.min(1, nextVolume / 100)));
          done.push(`עוצמה ${Math.round(nextVolume)}%`);
        }
        return done.length ? { ok: true, message: done.join(", ") } : { ok: false, message: "לא צוין מה לשנות" };
      },
      "metronome.start": () => {
        if (!running) void start();
        return { ok: true, message: `המטרונום פועל ב־${bpm} BPM` };
      },
      "metronome.stop": () => {
        stop();
        return { ok: true, message: "המטרונום נעצר" };
      },
      "metronome.save": async () => {
        const saved = await savePreset();
        return saved ? { ok: true, message: "הקצב נשמר באזור האישי" } : { ok: false, message: "השמירה נכשלה" };
      },
    },
  });

  const cycleBeat = (index: number) =>
    setLevelsByMeter((current) => ({
      ...current,
      [meter.id]: levels.map((level, at) => (at === index ? nextLevel(level) : level)),
    }));

  // The weight is read by its distance from the pivot, so it can be caught
  // and moved while the rod swings.
  const dragWeight = (event: ReactPointerEvent<HTMLDivElement>) => {
    const box = swingRef.current?.getBoundingClientRect();
    if (!box) return;
    const pivotY = box.bottom - box.height * 0.06;
    const distance = Math.hypot(event.clientX - (box.left + box.width / 2), event.clientY - pivotY);
    const far = box.height * 0.86;
    const near = box.height * 0.24;
    setBpm(bpmAt((far - distance) / (far - near)));
  };

  // flash counts every beat, so the swing keeps alternating through bars of
  // an odd number of beats.
  const pendulumAngle = running ? (flash % 2 === 0 ? -24 : 24) : 0;
  const beatSeconds = (60 / bpm) * (4 / meter.beatType);

  return (
    <section className="tool-body metronome">
      <ToolActions>
        <SaveButton state={saving.state} onSave={() => void savePreset()} label="שמור את הקצב" message={saving.message} compact />
      </ToolActions>

      <div className="metronome-stage" data-running={running} data-silent={silentBar}>
        <div
          ref={swingRef}
          className={`swing ${dragging ? "is-dragging" : ""}`}
          aria-hidden="true"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            setDragging(true);
            dragWeight(event);
          }}
          onPointerMove={(event) => {
            if (dragging) dragWeight(event);
          }}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => setDragging(false)}
        >
          <div className="swing-scale">
            {MARKS.map((mark) => (
              <span key={mark} className={Math.abs(mark - bpm) < 7 ? "is-near" : ""} style={{ "--at": weightAt(mark) } as CSSProperties}>
                {mark}
              </span>
            ))}
          </div>
          <div
            className="pendulum"
            style={
              {
                transform: `rotate(${pendulumAngle}deg)`,
                transitionDuration: running ? `${beatSeconds}s` : "0.6s",
                "--at": weightAt(bpm),
              } as CSSProperties
            }
          >
            <span className="pendulum-weight" />
          </div>
        </div>

        <div className="bpm-readout">
          <button className="bpm-step" onClick={() => nudge(-1)} type="button" aria-label="הורד BPM">
            <Minus size={22} />
          </button>
          <div className="bpm-value" key={flash}>
            <strong>{bpm}</strong>
            <span>BPM · {tempoMarking(bpm)}</span>
          </div>
          <button className="bpm-step" onClick={() => nudge(1)} type="button" aria-label="העלה BPM">
            <Plus size={22} />
          </button>
        </div>

        <Fader
          className="bpm-slider"
          min={MIN_BPM}
          max={MAX_BPM}
          value={bpm}
          format={(value) => `${value} BPM`}
          onChange={setBpm}
          label="קצב"
        />

        <div className="beat-dots" role="group" aria-label={`תיבה של ${meter.beats} פעמות; לחיצה על פעמה מדגישה או משתיקה אותה`}>
          {levels.map((level, index) => (
            <button
              key={index}
              type="button"
              className={`beat-dot ${index === activeBeat ? "is-active" : ""} ${level === 2 ? "is-accent" : ""} ${level === 0 ? "is-muted" : ""}`}
              onClick={() => cycleBeat(index)}
              aria-label={`פעמה ${index + 1}: ${LEVEL_NAMES[level]}`}
              title={LEVEL_NAMES[level]}
            />
          ))}
        </div>
        <p className="beat-note">{silentBar ? "תיבה שקטה: המשיכו לבד" : "לחיצה על פעמה: מודגשת, רגילה או שקטה"}</p>

        <div className="metronome-actions">
          <button className="primary-button" onClick={toggle} type="button">
            {running ? <Pause size={20} /> : <Play size={20} />}
            {running ? "עצור" : "הפעל"}
          </button>
          <button className="secondary-button" onClick={tap} type="button">
            טאפ־טמפו{tapHint ? ` · ${tapHint}` : ""}
          </button>
        </div>
      </div>

      <div className="settings-panel">
        <div className="settings-grid">
          <div className="setting-field">
            <span>משקל</span>
            <div className="segmented-control wrap">
              {METERS.map((item) => (
                <button
                  key={item.id}
                  className={meterId === item.id ? "active" : ""}
                  onClick={() => setMeterId(item.id)}
                  type="button"
                  aria-pressed={meterId === item.id}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <div className="setting-field">
            <span>חלוקת משנה</span>
            <div className="segmented-control wrap">
              {SUBDIVISIONS.map((item) => (
                <button
                  key={item.value}
                  className={subdivision === item.value ? "active" : ""}
                  onClick={() => setSubdivision(item.value)}
                  type="button"
                  aria-pressed={subdivision === item.value}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <div className="setting-field">
            <span>צליל</span>
            <div className="segmented-control">
              {(["click", "wood", "beep"] as SoundKind[]).map((kind) => (
                <button
                  key={kind}
                  className={sound === kind ? "active" : ""}
                  onClick={() => setSound(kind)}
                  type="button"
                  aria-pressed={sound === kind}
                >
                  {kind === "click" ? "קליק" : kind === "wood" ? "עץ" : "ביפ"}
                </button>
              ))}
            </div>
          </div>
          <label className="setting-field range-field">
            <span>
              <Volume2 size={15} /> עוצמה <b>{Math.round(volume * 100)}%</b>
            </span>
            <Fader
              min={0}
              max={100}
              value={Math.round(volume * 100)}
              onChange={(next) => setVolume(next / 100)}
              label="עוצמה"
            />
          </label>
        </div>
      </div>

      <div className="settings-panel trainers">
        <div className={`trainer ${climb.on ? "is-on" : ""}`}>
          <label className="checkbox-field">
            <input type="checkbox" checked={climb.on} onChange={(event) => setClimb({ ...climb, on: event.target.checked })} />
            <span>
              <b>מאיצים לבד</b>
              <small>הקצב עולה כל כמה תיבות עד היעד, בלי לעצור את הנגינה.</small>
            </span>
          </label>
          {climb.on && (
            <div className="trainer-fields">
              <label className="range-field">
                <span>
                  מוסיפים <b>{climb.step} BPM</b>
                </span>
                <Fader min={1} max={20} value={climb.step} onChange={(step) => setClimb({ ...climb, step })} label="כמה להוסיף" />
              </label>
              <label className="range-field">
                <span>
                  כל <b>{climb.bars === 1 ? "תיבה" : `${climb.bars} תיבות`}</b>
                </span>
                <Fader min={1} max={16} value={climb.bars} onChange={(bars) => setClimb({ ...climb, bars })} label="כל כמה תיבות" />
              </label>
              <label className="range-field">
                <span>
                  עד <b>{climb.target} BPM</b>
                </span>
                <Fader min={MIN_BPM} max={MAX_BPM} value={climb.target} onChange={(target) => setClimb({ ...climb, target })} label="קצב היעד" />
              </label>
            </div>
          )}
        </div>
        <div className={`trainer ${gap ? "is-on" : ""}`}>
          <label className="checkbox-field">
            <input type="checkbox" checked={gap} onChange={(event) => setGap(event.target.checked)} />
            <span>
              <b>בודקים קצב פנימי</b>
              <small>שתי תיבות נשמעות, שתיים שקטות. חוזרים יחד רק אם שמרתם על הקצב.</small>
            </span>
          </label>
        </div>
      </div>

      <div className="preset-strip">
        <span>קצבים נפוצים</span>
        <div className="preset-row" aria-label="קצבים נפוצים">
          {[60, 80, 100, 120, 140, 160, 180].map((preset) => (
            <button
              key={preset}
              type="button"
              className={bpm === preset ? "active" : ""}
              onClick={() => setBpm(preset)}
            >
              {preset}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
