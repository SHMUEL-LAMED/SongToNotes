import { Hand, RotateCcw, Volume2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import {
  addTap,
  durationSeconds,
  formatClock,
  formatMs,
  midiName,
  msToHz,
  noteFromFrequency,
  noteLengthTable,
  speedChange,
  tempoForDuration,
  tempoFromTaps,
} from "../lib/musicCalc";
import { midiToFrequency } from "../lib/dsp";
import "./practice-plus.css";

const SETTINGS_KEY = "musictools.calc.v1";

function loadSaved() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null") as { bpm?: number; a4?: number } | null;
    const bpm = typeof parsed?.bpm === "number" && parsed.bpm >= 20 && parsed.bpm <= 400 ? parsed.bpm : 120;
    const a4 = typeof parsed?.a4 === "number" && parsed.a4 >= 415 && parsed.a4 <= 466 ? parsed.a4 : 440;
    return { bpm, a4 };
  } catch {
    return { bpm: 120, a4: 440 };
  }
}

function clampNumber(value: string, min: number, max: number, fallback: number) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

/**
 * Four small calculators on one page: tap tempo, note lengths in
 * milliseconds for delay and reverb, frequency ↔ note, and how long a piece
 * runs at a tempo. Nothing leaves the page.
 */
export function MusicCalcTool() {
  const [saved] = useState(loadSaved);
  const [bpm, setBpm] = useState(saved.bpm);
  const [bpmText, setBpmText] = useState(String(saved.bpm));
  const [taps, setTaps] = useState<number[]>([]);
  const [a4, setA4] = useState(saved.a4);
  const [frequency, setFrequency] = useState("440");
  const [midi, setMidi] = useState(69);
  const [bars, setBars] = useState("32");
  const [beats, setBeats] = useState("4");
  const [minutes, setMinutes] = useState("3:00");
  const [speed, setSpeed] = useState(100);
  const tapsRef = useRef<number[]>([]);
  const toneRef = useRef<{ context: AudioContext; stop: () => void } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ bpm, a4 }));
    } catch {
      // Private browsing.
    }
  }, [a4, bpm]);

  const setTempo = (value: number) => {
    const rounded = Math.round(value * 10) / 10;
    setBpm(rounded);
    setBpmText(String(rounded));
  };

  const tap = useCallback(() => {
    const next = addTap(tapsRef.current, performance.now());
    tapsRef.current = next;
    setTaps(next);
    const tempo = tempoFromTaps(next);
    if (tempo) {
      setBpm(tempo);
      setBpmText(String(tempo));
    }
  }, []);

  // The space bar taps too, unless a field or button has the focus.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target && target.closest("input, select, textarea, button, a[href], [contenteditable]")) return;
      event.preventDefault();
      tap();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tap]);

  const stopTone = useCallback(() => {
    toneRef.current?.stop();
    toneRef.current = null;
  }, []);

  useEffect(() => stopTone, [stopTone]);

  const playFrequency = (hz: number) => {
    stopTone();
    const Context = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context || !(hz > 0)) return;
    const context = new Context();
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = "triangle";
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.25, context.currentTime + 0.04);
    gain.gain.setTargetAtTime(0.0001, context.currentTime + 1.1, 0.12);
    osc.connect(gain).connect(context.destination);
    osc.start();
    osc.stop(context.currentTime + 1.8);
    const stop = () => {
      try {
        osc.stop();
      } catch {
        // Already stopped.
      }
      void context.close();
    };
    osc.onended = () => {
      void context.close();
      if (toneRef.current?.context === context) toneRef.current = null;
    };
    toneRef.current = { context, stop };
  };

  const table = noteLengthTable(bpm);
  const reading = noteFromFrequency(Number(frequency), a4);
  const midiFrequency = midiToFrequency(midi, a4);
  const barsNumber = clampNumber(bars, 0, 10_000, 0);
  const beatsNumber = clampNumber(beats, 1, 16, 4);
  const runSeconds = durationSeconds(barsNumber, beatsNumber, bpm);
  const [mm, ss] = minutes.split(":");
  const targetSeconds = (Number(mm) || 0) * 60 + (Number(ss) || 0);
  const fitTempo = tempoForDuration(barsNumber, beatsNumber, targetSeconds);
  const changed = speedChange(bpm, speed);

  return (
    <section className="tool-body calc-tool">
      <div className="calc-grid">
        <article className="ear-stage calc-card calc-tempo">
          <h2>טמפו</h2>
          <div className="calc-tempo-row">
            <label className="calc-field">
              <span>BPM</span>
              <input
                type="number"
                inputMode="decimal"
                min={20}
                max={400}
                step={0.1}
                value={bpmText}
                onChange={(event) => {
                  setBpmText(event.target.value);
                  const value = Number(event.target.value);
                  if (value >= 20 && value <= 400) setBpm(value);
                }}
                onBlur={() => setBpmText(String(bpm))}
              />
            </label>
            <button type="button" className="primary-button calc-tap" onClick={tap}>
              <Hand size={20} /> טאפ
            </button>
          </div>
          <p className="calc-note">
            {taps.length > 1 ? `${taps.length} הקשות · ${bpm} BPM` : "מקישים על „טאפ” (או על מקש הרווח) בקצב השיר."}
          </p>
          <div className="calc-nudge" role="group" aria-label="שינוי מהיר">
            {[-5, -1, 1, 5].map((delta) => (
              <button key={delta} type="button" className="secondary-button" onClick={() => setTempo(Math.min(400, Math.max(20, bpm + delta)))}>
                <bdi dir="ltr">{delta > 0 ? `+${delta}` : `−${-delta}`}</bdi>
              </button>
            ))}
            <button type="button" className="secondary-button" onClick={() => setTempo(bpm * 2)} disabled={bpm * 2 > 400}><bdi dir="ltr">×2</bdi></button>
            <button type="button" className="secondary-button" onClick={() => setTempo(bpm / 2)} disabled={bpm / 2 < 20}><bdi dir="ltr">÷2</bdi></button>
            <button type="button" className="link-button" onClick={() => { tapsRef.current = []; setTaps([]); }} disabled={!taps.length}>
              <RotateCcw size={14} /> הקשות מחדש
            </button>
          </div>
        </article>

        <article className="ear-stage calc-card calc-lengths">
          <h2>אורכי תווים ודיליי ({bpm} BPM)</h2>
          <div className="calc-table-wrap" role="region" aria-label="טבלת אורכי התווים" tabIndex={0}>
            <table className="calc-table">
              <thead>
                <tr><th scope="col">תו</th><th scope="col">רגיל</th><th scope="col">עם נקודה</th><th scope="col">טריולה</th></tr>
              </thead>
              <tbody>
                {table.map((row) => (
                  <tr key={row.id}>
                    <th scope="row">{row.label} <small dir="ltr">1/{row.id}</small></th>
                    <td><b>{formatMs(row.plain)}</b> <small>ms</small></td>
                    <td>{formatMs(row.dotted)} <small>ms</small></td>
                    <td>{formatMs(row.triplet)} <small>ms</small></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="calc-note">רבע = פעמה אחת = {formatMs(table[2].plain)} ms ({(Math.round(msToHz(table[2].plain) * 100) / 100).toString()} Hz). מתאים לכיוון זמני דיליי, ריוורב ו־LFO.</p>
        </article>

        <article className="ear-stage calc-card calc-pitch">
          <h2>תדר ותו</h2>
          <div className="calc-two">
            <label className="calc-field">
              <span>תדר (Hz)</span>
              <input type="number" inputMode="decimal" min={8} max={20000} step={0.01} value={frequency} onChange={(event) => setFrequency(event.target.value)} />
            </label>
            <div className="calc-answer" aria-live="polite">
              {reading ? (
                <>
                  <b>{reading.hebrew}</b>
                  <span dir="ltr">{reading.name} {reading.cents >= 0 ? "+" : ""}{Math.round(reading.cents)}¢</span>
                </>
              ) : (
                <span>תדר בין 8 ל־20,000</span>
              )}
            </div>
            <button type="button" className="secondary-button" onClick={() => playFrequency(Number(frequency))} disabled={!reading}>
              <Volume2 size={16} /> השמע
            </button>
          </div>
          <div className="calc-two">
            <label className="calc-field">
              <span>תו</span>
              <select value={midi} onChange={(event) => setMidi(Number(event.target.value))}>
                {Array.from({ length: 88 }, (_, index) => index + 21).map((note) => (
                  <option key={note} value={note}>{midiName(note).hebrew} · {midiName(note).name}</option>
                ))}
              </select>
            </label>
            <div className="calc-answer">
              <b dir="ltr">{(Math.round(midiFrequency * 100) / 100).toFixed(2)} Hz</b>
              <span>MIDI {midi}</span>
            </div>
            <button type="button" className="secondary-button" onClick={() => playFrequency(midiFrequency)}>
              <Volume2 size={16} /> השמע
            </button>
          </div>
          <label className="calc-field calc-inline">
            <span>כיוון „לה” (A4)</span>
            <input type="number" min={415} max={466} step={1} value={a4} onChange={(event) => setA4(clampNumber(event.target.value, 415, 466, 440))} />
            <small>Hz</small>
          </label>
        </article>

        <article className="ear-stage calc-card calc-duration">
          <h2>משך ומהירות</h2>
          <div className="calc-two">
            <label className="calc-field">
              <span>תיבות</span>
              <input type="number" inputMode="numeric" min={1} max={10000} value={bars} onChange={(event) => setBars(event.target.value)} />
            </label>
            <label className="calc-field">
              <span>פעמות בתיבה</span>
              <input type="number" inputMode="numeric" min={1} max={16} value={beats} onChange={(event) => setBeats(event.target.value)} />
            </label>
          </div>
          <p className="calc-result">ב־{bpm} BPM זה נמשך <b>{formatClock(runSeconds)}</b> דקות.</p>
          <label className="calc-field calc-inline">
            <span>כדי שיימשך</span>
            <input type="text" inputMode="numeric" value={minutes} onChange={(event) => setMinutes(event.target.value)} aria-describedby="calc-fit" placeholder="3:00" />
            <small>דקות</small>
          </label>
          <p className="calc-result" id="calc-fit">צריך טמפו של <b>{fitTempo ? Math.round(fitTempo * 10) / 10 : "—"}</b> BPM.</p>
          <label className="calc-field calc-inline">
            <span>האטה / האצה</span>
            <input type="range" min={50} max={150} step={1} value={speed} style={{ "--range-fill": `${speed - 50}%` } as CSSProperties} onChange={(event) => setSpeed(Number(event.target.value))} aria-valuetext={`${speed} אחוז`} />
            <small>{speed}%</small>
          </label>
          <p className="calc-result">
            הטמפו החדש: <b>{Math.round(changed.bpm * 10) / 10}</b> BPM. אם הגובה לא נשמר, השיר זז ב־
            <b dir="ltr">{changed.semitones >= 0 ? "+" : ""}{Math.round(changed.semitones * 10) / 10}</b> חצאי טון.
          </p>
        </article>
      </div>
    </section>
  );
}
