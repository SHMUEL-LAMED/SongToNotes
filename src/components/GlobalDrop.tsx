import { ChevronLeft, Clapperboard, FileAudio, UploadCloud, X } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { handOffTo, setHandoff } from "../lib/handoff";
import { TOOLS } from "../lib/tools";
import { useModal } from "../ui/useModal";
import { formatBytes, validateAudioFile } from "./AudioPicker";

const LIMIT = 4 * 1024 * 1024 * 1024;

function isVideo(file: File) {
  return file.type.startsWith("video/") || /\.(mp4|mov|mkv|webm|avi|m4v)$/i.test(file.name);
}

function isMedia(file: File) {
  return (
    isVideo(file) ||
    file.type.startsWith("audio/") ||
    /\.(mp3|wav|ogg|oga|flac|m4a|aac|opus|webm|aif|aiff|wma)$/i.test(file.name)
  );
}

function hasFiles(event: DragEvent) {
  return Array.from(event.dataTransfer?.types ?? []).includes("Files");
}

function isTyping(target: EventTarget | null) {
  const element = target as HTMLElement | null;
  return Boolean(element && (/^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName) || element.isContentEditable));
}

/**
 * A song can come in from anywhere on the site: dragged onto any page (not
 * only onto a drop box), or pasted with Ctrl+V. A file dropped outside a drop
 * box used to make the browser leave the site and play it; now a glowing
 * frame shows the whole page takes it, and a short sheet asks what to do with
 * it — in the tool that is open, or in any tool that takes a song. Drop boxes
 * keep their own files: they handle the drop first and this one stands aside.
 */
export function GlobalDrop({ current, disabledTools = [] }: { current: string | null; disabledTools?: readonly string[] }) {
  const [dragging, setDragging] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const depth = useRef(0);
  const panelRef = useRef<HTMLDivElement>(null);

  const close = () => {
    setFile(null);
    setError(null);
    setSending(null);
  };
  useModal(Boolean(file || error), panelRef, close);

  useEffect(() => {
    const take = (candidate: File | undefined | null) => {
      if (!candidate) return;
      if (!isMedia(candidate)) {
        setFile(null);
        setError("אפשר להכניס כאן רק קובץ שמע או סרטון.");
        return;
      }
      const problem =
        candidate.size === 0
          ? "הקובץ ריק."
          : candidate.size > LIMIT
            ? `הקובץ גדול מ־⁦${formatBytes(LIMIT)}⁩.`
            : isVideo(candidate)
              ? null
              : validateAudioFile(candidate, LIMIT);
      setError(problem);
      setFile(problem ? null : candidate);
    };

    const onEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth.current += 1;
      setDragging(true);
    };
    const onOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      // Without this the browser would open the file in place of the site.
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    };
    const onLeave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      depth.current = 0;
      setDragging(false);
      if (!hasFiles(event)) return;
      // A drop box on the page took it already.
      if (event.defaultPrevented) return;
      event.preventDefault();
      take(event.dataTransfer?.files?.[0]);
    };
    const onPaste = (event: ClipboardEvent) => {
      if (isTyping(event.target)) return;
      const pasted = Array.from(event.clipboardData?.files ?? []).find(isMedia);
      if (!pasted) return;
      event.preventDefault();
      take(pasted);
    };
    // The drag can end outside the window (Esc, a drop on the desktop).
    const reset = () => {
      depth.current = 0;
      setDragging(false);
    };

    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    window.addEventListener("dragend", reset);
    window.addEventListener("blur", reset);
    window.addEventListener("paste", onPaste);

    // The installed app is offered in the computer's "Open with" menu for
    // audio and video files; a file opened that way arrives here.
    type LaunchParams = { files?: { getFile: () => Promise<File> }[] };
    const launch = (window as Window & { launchQueue?: { setConsumer: (consumer: (params: LaunchParams) => void) => void } }).launchQueue;
    launch?.setConsumer((params) => {
      const handle = params.files?.[0];
      if (handle) void handle.getFile().then(take, () => setError("לא הצלחנו לפתוח את הקובץ."));
    });

    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("dragend", reset);
      window.removeEventListener("blur", reset);
      window.removeEventListener("paste", onPaste);
    };
  }, []);

  const here = current ? TOOLS.find((tool) => tool.id === current && tool.quick && !disabledTools.includes(tool.id)) : undefined;
  const video = file ? isVideo(file) : false;
  const actions = [
    ...(video && current !== "video" ? [{ id: "video", title: "וידאו לאודיו", quick: "חילוץ הצליל", icon: Clapperboard, hue: 40 }] : []),
    ...TOOLS.filter((tool) => tool.quick && tool.id !== here?.id).map((tool) => ({
      id: tool.id,
      title: tool.title,
      quick: tool.quick!,
      icon: tool.icon,
      hue: tool.hue,
    })),
  ].filter((action) => !disabledTools.includes(action.id));

  const send = (tool: string) => {
    if (!file || sending) return;
    setSending(tool);
    const done =
      tool === here?.id
        ? // The tool is already open: the file waits for it, and the page
          // opens it afresh so the tool picks it up as it starts.
          setHandoff(file, file.name, tool).then(() => window.location.reload())
        : handOffTo(tool, file, file.name).then(close);
    void done.catch(() => {
      setSending(null);
      setError("לא הצלחנו להעביר את הקובץ. נסו לפתוח את הכלי ולבחור אותו שם.");
    });
  };

  return (
    <>
      <div className={`global-drop-frame ${dragging ? "is-on" : ""}`} aria-hidden="true">
        <div className="global-drop-label">
          <UploadCloud size={22} />
          <span>שחררו את הקובץ בכל מקום בעמוד</span>
        </div>
      </div>

      {(file || error) && (
        <div className="dialog-overlay" role="presentation" onMouseDown={close}>
          <div
            ref={panelRef}
            className="dialog global-drop-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="global-drop-title"
            tabIndex={-1}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <button type="button" className="icon-button dialog-close" onClick={close} aria-label="סגירה">
              <X size={18} />
            </button>
            <h2 id="global-drop-title">{file ? "מה לעשות עם הקובץ?" : "הקובץ לא נקלט"}</h2>
            {file && (
              <div className="global-drop-file">
                <span className="global-drop-file-icon" aria-hidden="true">
                  {video ? <Clapperboard size={20} /> : <FileAudio size={20} />}
                </span>
                <div>
                  <strong>{file.name}</strong>
                  <small>
                    <bdi dir="ltr">{formatBytes(file.size)}</bdi> · {video ? "סרטון" : "קובץ שמע"} · נשאר במכשיר שלכם
                  </small>
                </div>
              </div>
            )}
            {error && (
              <p className="error-message" role="alert">
                {error}
              </p>
            )}
            {file && (
              <div className="global-drop-actions">
                {here && (
                  <button
                    type="button"
                    className="global-drop-action is-here"
                    style={{ "--accent-hue": here.hue } as CSSProperties}
                    onClick={() => send(here.id)}
                    disabled={Boolean(sending)}
                  >
                    <span className="global-drop-action-icon" aria-hidden="true">
                      <here.icon size={18} />
                    </span>
                    <span className="global-drop-action-text">
                      <b>לפתוח כאן</b>
                      <small>{here.title}</small>
                    </span>
                    <ChevronLeft size={16} aria-hidden="true" />
                  </button>
                )}
                {actions.map((action) => {
                  const Icon = action.icon;
                  return (
                    <button
                      key={action.id}
                      type="button"
                      className={`global-drop-action ${sending === action.id ? "is-sending" : ""}`}
                      style={{ "--accent-hue": action.hue } as CSSProperties}
                      onClick={() => send(action.id)}
                      disabled={Boolean(sending)}
                    >
                      <span className="global-drop-action-icon" aria-hidden="true">
                        <Icon size={18} />
                      </span>
                      <span className="global-drop-action-text">
                        <b>{action.quick}</b>
                        <small>{action.title}</small>
                      </span>
                      <ChevronLeft size={16} aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
