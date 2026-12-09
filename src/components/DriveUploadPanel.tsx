import { useEffect, useState } from "react";
import { CloudUpload, X } from "lucide-react";
import { useAuth } from "../lib/auth";
import { clearDrivePending, connectDrive, DriveAuthError, onDrivePending, readDrivePending, sendDriveFile, type PendingDriveFile } from "../lib/driveUpload";

export function DriveUploadPanel() {
  const { user } = useAuth();
  const [pending, setPending] = useState<PendingDriveFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [percent, setPercent] = useState(0);
  const [needsConnect, setNeedsConnect] = useState(false);
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  useEffect(() => {
    const unsubscribe = onDrivePending(value => { setPending(value); setError(""); setNeedsConnect(false); setLink(""); });
    void readDrivePending().then(value => { if (value) setPending(value); }).catch(() => undefined);
    return unsubscribe;
  }, []);
  if (!pending && !link) return null;
  const upload = async () => {
    if (!pending) return;
    setBusy(true); setError(""); setPercent(0);
    try {
      const result = await sendDriveFile(pending, setPercent);
      await clearDrivePending();
      setLink("https://drive.google.com/open?id=" + encodeURIComponent(result.id));
    } catch (caught) {
      setNeedsConnect(caught instanceof DriveAuthError);
      setError(caught instanceof Error ? caught.message : "ההעלאה נכשלה.");
    } finally { setBusy(false); }
  };
  const connect = async () => {
    if (!pending) return;
    setBusy(true); setError("");
    try { await connectDrive(pending, user?.id ?? null); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "החיבור נכשל."); setBusy(false); }
  };
  return <section role="region" aria-label="העלאה לדרייב" dir="rtl" style={{ position: "fixed", insetInlineEnd: 16, bottom: 16, width: "min(380px, calc(100% - 32px))", zIndex: 1000, padding: 20, borderRadius: 18, background: "var(--surface-solid)", border: "1px solid var(--line-strong)", boxShadow: "0 12px 40px #0004" }}>
    <button type="button" className="icon-button" disabled={busy} aria-label="סגור" onClick={() => { setLink(""); void clearDrivePending(); }}><X size={18}/></button>
    <h3><CloudUpload size={20}/> Google Drive</h3>
    {pending && <><p style={{ overflowWrap: "anywhere" }}>{pending.file.name}</p>
      <p>הקובץ יועלה לדרייב של חשבון Google שלך.</p>
      {busy && <progress max={100} value={percent} aria-label="התקדמות העלאה" />}
      {error && <p role="alert">{error}</p>}
      <button type="button" className="primary-button compact" disabled={busy} onClick={() => void (needsConnect || !user ? connect() : upload())}>{busy ? "מעבד…" : needsConnect || !user ? "חיבור לדרייב" : "העלה לדרייב"}</button>
    </>}
    {link && <p role="status">הקובץ הועלה בהצלחה. <a href={link} target="_blank" rel="noopener noreferrer">פתח בדרייב</a></p>}
  </section>;
}
