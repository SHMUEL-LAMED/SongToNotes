import { Play, PlayCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { downloadParts, readPartsManifest } from "../lib/textParts";
import type { ToolDefinition } from "../lib/tools";

/**
 * The video as a blob the page builds itself from the text parts the build
 * published, so a filter that blocks video files (NetFree) still lets it
 * play. Falls back to the plain file when there are no parts (dev server).
 */
async function loadVideoSource(id: string): Promise<string> {
  try {
    const name = `video-${id}`;
    const manifest = await readPartsManifest(name);
    if (manifest) {
      const blob = await downloadParts(name, manifest);
      return URL.createObjectURL(new Blob([blob], { type: "video/mp4" }));
    }
  } catch {
    // fall through to the plain file
  }
  return toolVideoUrl(id, "mp4");
}

/** Where a tool's how-to video is served from. */
function toolVideoUrl(id: string, extension: "mp4"): string {
  return `${import.meta.env.BASE_URL}videos/${id}.${extension}`;
}

/**
 * The player itself: a cover drawn in the page (no picture, which a filter
 * such as NetFree would replace with its notice) with a large play button,
 * and nothing of the video downloads until the button is pressed; then it
 * plays in place with the browser's own controls. `autoStart` loads and
 * plays at once, for a picker whose viewer has already pressed play.
 */
export function VideoPlayer({ tool, autoStart = false, onStart }: { tool: ToolDefinition; autoStart?: boolean; onStart?: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [source, setSource] = useState<string | null>(null);

  useEffect(
    () => () => {
      if (source?.startsWith("blob:")) URL.revokeObjectURL(source);
    },
    [source],
  );

  useEffect(() => {
    if (started && source) void videoRef.current?.play().catch(() => undefined);
  }, [started, source]);

  const start = useCallback(async () => {
    setLoading(true);
    const url = await loadVideoSource(tool.id);
    setLoading(false);
    setSource(url);
    setStarted(true);
    onStart?.();
  }, [onStart, tool.id]);

  const autoStarted = useRef(false);
  useEffect(() => {
    if (!autoStart || autoStarted.current) return;
    autoStarted.current = true;
    void start();
  }, [autoStart, start]);

  const Icon = tool.icon;
  return (
    <figure className={`tool-video-frame${started ? " is-started" : ""}`}>
      <video
        ref={videoRef}
        src={source ?? undefined}
        controls={started}
        playsInline
        preload="none"
        width={1280}
        height={720}
        aria-label={`סרטון הדרכה: איך משתמשים ב${tool.title}`}
      />
      {!started && (
        <div className="tool-video-cover" aria-hidden="true">
          <Icon size={34} />
          <span>{tool.title}</span>
        </div>
      )}
      {!started && (
        <button
          type="button"
          className="tool-video-play"
          onClick={() => {
            if (!loading) void start();
          }}
          disabled={loading}
          aria-busy={loading}
          aria-label={`הפעלת הסרטון: איך משתמשים ב${tool.title}`}
        >
          <span className="tool-video-play-mark">
            {loading ? <span className="tool-video-loading">טוען…</span> : <Play size={26} fill="currentColor" aria-hidden="true" />}
          </span>
        </button>
      )}
    </figure>
  );
}

/** A short how-to video at the foot of the tool, for the tools that have one. */
export function ToolVideo({ tool }: { tool: ToolDefinition }) {
  if (!tool.video) return null;
  return (
    <section className="panel tool-video" aria-labelledby="tool-video-title" style={{ "--accent-hue": tool.hue } as CSSProperties}>
      <span className="panel-num" aria-hidden="true" />
      <header className="panel-head tool-video-head">
        <span className="panel-icon tool-video-icon" aria-hidden="true">
          <PlayCircle size={16} />
        </span>
        <div className="panel-heading">
          <h2 className="panel-title" id="tool-video-title">
            איך זה עובד
          </h2>
          <p className="panel-hint">
            איך משתמשים ב<b className="tool-video-name">{tool.title}</b> — מדריך קצר בווידאו, פחות מדקה
          </p>
        </div>
      </header>
      <VideoPlayer tool={tool} />
    </section>
  );
}
