import { ChevronLeft, Clapperboard, FileAudio, RotateCcw, Search, UploadCloud } from "lucide-react";
import { useEffect, useState, type CSSProperties, type DragEvent } from "react";
import { deleteFile, getFile } from "../lib/fileStore";
import { createDemoAudio } from "../lib/demoAudio";
import { handOffTo } from "../lib/handoff";
import { TOOLS } from "../lib/tools";
import { formatBytes, validateAudioFile } from "./AudioPicker";

const ACCEPT = "audio/*,video/*,.mp3,.wav,.ogg,.flac,.m4a,.aac,.opus,.webm,.mp4,.mov,.mkv,.aif,.aiff";

/** Where the service worker leaves a file shared to the app. */
const SHARED_ID = "shared-in";

function isVideo(file: File) {
  return file.type.startsWith("video/") || /\.(mp4|mov|mkv|webm|avi|m4v)$/i.test(file.name);
}

/** The formats named under the drop zone (any audio or video is taken). */
const FORMATS = "MP3 · WAV · M4A · FLAC · MP4 · MOV";

/**
 * The home page's front door, a deck beside the headline: drop any song,
 * recording or video and pick what to do with it. The file is handed to the
 * chosen tool through the same hand-off the tools use among themselves; it
 * waits on the device until a tool is chosen.
 */
export function QuickStart({
  disabledTools = [],
  onOther,
}: {
  disabledTools?: string[];
  /** "כלי אחר…": the search, for a tool that is not in the list. */
  onOther?: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [sending, setSending] = useState<string | null>(null);

  const choose = (candidate?: File | null) => {
    if (!candidate) return;
    const limit = 4 * 1024 * 1024 * 1024;
    // Empty and oversized files are refused whatever they are; only the
    // audio-type check is waived for a video.
    const problem =
      candidate.size === 0
        ? "הקובץ ריק."
        : candidate.size > limit
          ? // Isolated left to right, or the page shows "MB 800".
            `הקובץ גדול מ־\u2066${formatBytes(limit)}\u2069.`
          : isVideo(candidate)
            ? null
            : validateAudioFile(candidate, limit);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setFile(candidate);
  };

  // A file shared to the installed app from another app (see public/sw.js)
  // waits under one id; it is taken once and offered here like a dropped file.
  useEffect(() => {
    let cancelled = false;
    void getFile(SHARED_ID)
      .then((shared) => {
        // Taken only by the mount that shows it: a mount that is already
        // gone (React's development double run, a quick click away) used to
        // delete the file and drop it, so the shared song never appeared.
        if (!shared || cancelled) return;
        void deleteFile(SHARED_ID).catch(() => undefined);
        choose(shared);
      })
      // No file store in this browser (blocked storage): nothing was shared.
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // Once, when the home page opens.
  }, []);

  const tryDemo = () => {
    setDemoLoading(true);
    setError(null);
    try {
      choose(createDemoAudio());
    } catch {
      setError("לא הצלחנו לטעון את הדוגמה. נסו שוב או בחרו קובץ.");
    } finally {
      setDemoLoading(false);
    }
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    choose(event.dataTransfer.files?.[0]);
  };

  const send = (tool: string) => {
    if (!file || sending) return;
    setSending(tool);
    void handOffTo(tool, file, file.name).catch(() => {
      setSending(null);
      setError("לא הצלחנו להעביר את הקובץ. נסו לפתוח את הכלי ולבחור אותו שם.");
    });
  };

  const video = file ? isVideo(file) : false;
  const actions = [
    ...(video ? [{ id: "video", title: "וידאו לאודיו", quick: "חילוץ הצליל", icon: Clapperboard, hue: 40 }] : []),
    ...TOOLS.filter((tool) => tool.quick).map((tool) => ({ id: tool.id, title: tool.title, quick: tool.quick!, icon: tool.icon, hue: tool.hue })),
  ].filter((action) => !disabledTools.includes(action.id));

  const head = (
    <div className="deck-head">
      <span className="deck-kicker">התחלה מהירה</span>
    </div>
  );

  if (file) {
    return (
      <div className="quick-start deck is-chosen" data-running="true">
        {head}
        <div className="quick-file">
          <span className="quick-file-icon" aria-hidden="true">
            {video ? <Clapperboard size={20} /> : <FileAudio size={20} />}
          </span>
          <div className="quick-file-text">
            <strong>{file.name}</strong>
            <small>
              {/* A Latin unit in a Hebrew line has to be isolated, or it reads "KB 5". */}
              <bdi dir="ltr" className="quick-file-size">
                {formatBytes(file.size)}
              </bdi>{" "}
              · {video ? "סרטון" : "קובץ שמע"} · מחכה במכשיר עד שתבחרו
            </small>
          </div>
          <button type="button" className="icon-button quick-file-change" onClick={() => setFile(null)} aria-label="בחירת קובץ אחר" title="קובץ אחר">
            <RotateCcw size={16} />
          </button>
        </div>
        <p className="quick-question">מה לעשות עם הקובץ?</p>
        <div className="quick-actions">
          {actions.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.id}
                type="button"
                className={`quick-action ${sending === action.id ? "is-sending" : ""}`}
                style={{ "--accent-hue": action.hue } as CSSProperties}
                onClick={() => send(action.id)}
                disabled={Boolean(sending)}
              >
                <span className="led quick-action-led" aria-hidden="true" />
                <span className="quick-action-icon" aria-hidden="true">
                  <Icon size={18} />
                </span>
                <span className="quick-action-text">
                  <b>{action.quick}</b>
                  <small>{action.title}</small>
                </span>
                <ChevronLeft size={16} className="quick-action-go" aria-hidden="true" />
              </button>
            );
          })}
          {onOther && (
            <button type="button" className="quick-action quick-other" onClick={onOther} disabled={Boolean(sending)}>
              <span className="quick-action-icon" aria-hidden="true">
                <Search size={18} />
              </span>
              <span className="quick-action-text">
                <b>כלי אחר…</b>
              </span>
              <ChevronLeft size={16} className="quick-action-go" aria-hidden="true" />
            </button>
          )}
        </div>
        {error && (
          <p className="error-message" role="alert">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="quick-start deck">
      {head}
      <label
        className={`quick-drop ${dragging ? "is-dragging" : ""}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(event) => {
          // Moving over the text inside the box fires dragleave on the box;
          // only leaving the box itself ends the highlight, or it flickers.
          if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
          setDragging(false);
        }}
        onDrop={onDrop}
      >
        <span className="signal-art" aria-hidden="true">
          <span className="signal-bars">
            {Array.from({ length: 39 }, (_, index) => {
              const envelope = 0.24 + 0.76 * Math.abs(Math.sin(index * 0.24));
              const height = Math.round(10 + 78 * envelope * (0.28 + 0.72 * Math.abs(Math.sin(index * 2.39))));
              return <i key={index} style={{ "--signal-h": `${height}%`, "--signal-delay": `${index * 22}ms` } as CSSProperties} />;
            })}
          </span>
          <span className="signal-orbit signal-orbit-outer" />
          <span className="signal-orbit signal-orbit-inner" />
          <span className="quick-drop-icon"><UploadCloud size={28} /></span>
        </span>
        <strong>גררו שיר, הקלטה או סרטון לכאן</strong>
        <span>או לחצו לבחירת קובץ — ונציע מה אפשר לעשות איתו</span>
        <span className="quick-formats" dir="ltr" aria-hidden="true">
          {FORMATS}
        </span>
        <input
          className="native-file-input"
          type="file"
          accept={ACCEPT}
          aria-label="בחירת קובץ שמע או וידאו"
          onChange={(event) => {
            choose(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </label>
      <button type="button" className="quick-demo" disabled={demoLoading} onClick={() => void tryDemo()}>
        {demoLoading ? "טוען דוגמה…" : "נסו עכשיו עם קטע לדוגמה"}
      </button>
      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
