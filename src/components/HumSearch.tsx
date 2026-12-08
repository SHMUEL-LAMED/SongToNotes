import { useEffect, useRef, useState } from "react";
import { decodeAudioFile, formatTime } from "../lib/audio";
import { findHum } from "../lib/humMatch";

export function HumSearch({ source, onPick }: { source: AudioBuffer; onPick: (time: number) => void }) {
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [message, setMessage] = useState("");
  const [matches, setMatches] = useState<{ time: number; score: number }[]>([]);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    const active = recorder.current;
    if (active) {
      active.onstop = null;
      if (active.state !== "inactive") active.stop();
      active.stream.getTracks().forEach((track) => track.stop());
    }
  }, []);
  async function search(file: Blob) {
    setBusy(true);
    setMatches([]);
    setMessage("מחפש קטע דומה בתוך ההקלטה…");
    try {
      const query = await decodeAudioFile(await file.arrayBuffer());
      if (query.duration > 15 || query.duration < 2) throw new Error("בחרו הקלטה באורך 2–15 שניות.");
      const found = await findHum(source, query);
      setMatches(found);
      setMessage(found.length ? "הצעות משוערות — בחרו קטע והאזינו." : "לא נמצאה התאמה ברורה. נסו זמזום נוסף.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "החיפוש נכשל.");
    } finally {
      setBusy(false);
    }
  }
  async function record() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      try {
        const active = new MediaRecorder(stream);
        recorder.current = active;
        const chunks: Blob[] = [];
        active.ondataavailable = (event) => chunks.push(event.data);
        active.onstop = () => {
          if (timer.current) clearTimeout(timer.current);
          stream.getTracks().forEach((track) => track.stop());
          setRecording(false);
          void search(new Blob(chunks, { type: active.mimeType }));
        };
        active.start();
        setRecording(true);
        setMessage("מקליט — זמזמו את המנגינה.");
        timer.current = setTimeout(() => { if (active.state === "recording") active.stop(); }, 12000);
      } catch (error) {
        stream.getTracks().forEach((track) => track.stop());
        throw error;
      }
    } catch {
      setMessage("המיקרופון אינו זמין. אפשר לבחור קובץ זמזום.");
    }
  }
  return <fieldset className="listen-trim">
    <legend>מציאת קטע לפי זמזום (ניסוי)</legend>
    <p>זמזמו מנגינה מתוך הקובץ שהעליתם. החיפוש מתבצע במכשיר.</p>
    <div className="listen-actions">
      <button type="button" className="secondary-button" disabled={busy} onClick={() => recording ? recorder.current?.stop() : void record()}>{recording ? "סיום הקלטה וחיפוש" : "הקלטת זמזום"}</button>
      <label>או בחרו הקלטת זמזום<input type="file" accept="audio/*" disabled={busy || recording} onChange={(event) => { const file = event.target.files?.[0]; if (file) void search(file); }} /></label>
    </div>
    <p role="status">{message}</p>
    {matches.map((match) => <button key={match.time} type="button" className="secondary-button" onClick={() => onPick(match.time)}>בחר קטע ב־{formatTime(match.time)}</button>)}
  </fieldset>;
}
