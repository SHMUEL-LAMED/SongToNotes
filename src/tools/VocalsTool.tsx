import { uploadToDrive } from "../lib/driveUpload";
import { Cpu, Download, Headphones, Layers, MicVocal, Minus, Pause, Play, Plus, Sparkles, Square, Volume2, VolumeX, Wand2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AiError, separateOnServer, separationAvailability } from "../lib/aiApi";
import { decodeAudioFile } from "../lib/audio";
import { useAuth } from "../lib/auth";
import { creditsLabel } from "../lib/credits";
import { useCredits } from "../lib/creditsContext";
import { AudioPicker, useAudioFile } from "../components/AudioPicker";
import { SaveButton } from "../components/SaveButton";
import { ShareButton } from "../components/ShareButton";
import { Transport } from "../components/Transport";
import {
  describeSeparationError,
  SeparationError,
  prefetchSeparationModel,
  separateStems,
  type SeparationProgress,
} from "../lib/stemSeparation";
import { changeSpeedAndPitch, channelsToBuffer } from "../lib/dsp";
import { downloadFile, safeFilename } from "../lib/export";
import { useOfferResult } from "../lib/currentFile";
import type { SeparateTarget } from "../lib/separate";
import { useAssistantTool } from "../lib/useAssistantTool";
import { useSaveWork } from "../lib/useSaveWork";
import { useSeparation } from "../lib/useSeparation";
import { encodeWav } from "../lib/wav";
import { handOffTo } from "../lib/handoff";
import { MixPlayer, audibleTracks, mixDuration, renderMix, type MixTrack } from "../lib/mixer";
import type { SavedWork } from "../lib/works";
import { Fader } from "../ui";

const STEM_NAMES: Record<string, string> = { vocals: "שירה", drums: "תופים", bass: "בס", other: "שאר הכלים", guitar: "גיטרה", piano: "פסנתר", no_vocals: "ליווי" };
/** One of the five strings to a stem. Neighbours differ; of six stems the piano shares the voice's, four rows away. */
const STEM_COLORS: Record<string, string> = { vocals: "var(--s-words)", drums: "var(--s-notation)", bass: "var(--s-practice)", guitar: "var(--s-edit)", piano: "var(--s-words)", other: "var(--s-create)" };

/**
 * The parts people ask for most, one tap each: which stems go into the file.
 * A part the separation did not give (guitar and piano come only from the
 * server) is simply left out; a pick with none of its parts is not offered.
 */
const STEM_PICKS: { id: string; label: string; note: string; stems: string[] }[] = [
  { id: "backing", label: "ליווי מלא", note: "בלי שירה", stems: ["drums", "bass", "other", "guitar", "piano"] },
  { id: "chords", label: "בס ואקורדים", note: "בלי שירה ותופים", stems: ["bass", "other", "guitar", "piano"] },
  { id: "vocals", label: "רק שירה", note: "אקפלה", stems: ["vocals"] },
  { id: "drums", label: "רק תופים", note: "לתרגול קצב", stems: ["drums"] },
];

/** How far the key can be moved, in semitones, either way. */
const MAX_SHIFT = 6;

function shiftLabel(semitones: number) {
  if (semitones === 0) return "הטון המקורי";
  const size = Math.abs(semitones) === 1 ? "חצי טון" : Math.abs(semitones) === 2 ? "טון" : `־${Math.abs(semitones) / 2} טונים`;
  return `${semitones > 0 ? "גבוה" : "נמוך"} ב${size}`;
}

function sharedContext() {
  const Context =
    window.AudioContext ||
    (window as typeof window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  return Context ? new Context() : null;
}

type Props = {
  /**
   * A saved separation the personal area asked this tool to open. The song
   * itself was never stored, so the settings are restored and the visitor is
   * asked for the file again.
   */
  initial?: SavedWork | null;
};

function readSavedStems(work: SavedWork | null | undefined) {
  const tracks = work?.payload.tracks;
  if (!Array.isArray(tracks)) return null;
  const saved: Record<string, { gain: number; pan: number; muted: boolean; solo: boolean }> = {};
  for (const item of tracks) {
    if (!item || typeof item !== "object") continue;
    const { id, gain, pan, muted, solo } = item as Record<string, unknown>;
    if (typeof id !== "string") continue;
    saved[id] = {
      gain: typeof gain === "number" ? Math.max(0, Math.min(2, gain)) : 1,
      pan: typeof pan === "number" ? Math.max(-1, Math.min(1, pan)) : 0,
      muted: muted === true,
      solo: solo === true,
    };
  }
  return Object.keys(saved).length ? saved : null;
}

function readInitial(work: SavedWork | null | undefined) {
  const payload = work?.payload ?? {};
  return {
    target: payload.target === "vocals" ? ("vocals" as const) : ("instrumental" as const),
    strength:
      typeof payload.strength === "number"
        ? Math.max(0, Math.min(100, Math.round(payload.strength)))
        : 100,
    keepBass: typeof payload.keepBass === "boolean" ? payload.keepBass : true,
  };
}

/**
 * Turns a song into a backing track, or into the voice alone.
 *
 * The fast path reads the stereo image bin by bin — see {@link ../lib/separate}
 * for why that is a different thing from subtracting one channel from the
 * other. The AI path sends the song to the site's server, where a real
 * separation network runs ({@link ../lib/aiApi}); nothing is fetched onto
 * the device. It is the only option that works on a mono recording or on a
 * mix where the singer is not centred. Until the server has a key, the same
 * network can still run in the browser, at the cost of a large download.
 */
export function VocalsTool({ initial = null }: Props) {
  const { audio, error, setError, isLoading, load, clear } = useAudioFile();
  const [restored] = useState(() => readInitial(initial));
  const [target, setTarget] = useState<SeparateTarget>(restored.target);
  const [strength, setStrength] = useState(restored.strength);
  const [keepBass, setKeepBass] = useState(restored.keepBass);
  const [compare, setCompare] = useState(false);
  const [context] = useState(sharedContext);
  const { user } = useAuth();
  const { rules } = useCredits();
  // The server said no for want of credits: the separation can still run here, for free.
  const [outOfCredits, setOutOfCredits] = useState(false);
  const separation = useSeparation(context);
  const aiAbortRef = useRef<AbortController | null>(null);
  // `true` means the free on-device Demucs model is used. `null` is while the
  // very small availability check is still pending.
  const [serverMissing, setServerMissing] = useState<boolean | null>(null);
  // Simple: the voice or the backing track. Pro: every part the model finds,
  // each on its own fader, mixed live and rendered together.
  // A saved mix that was moved keeps its key, so saving it again keeps it too.
  const [semitones, setSemitones] = useState(() => {
    const saved = initial?.payload.semitones;
    return typeof saved === "number" ? Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, Math.round(saved))) : 0;
  });
  const [mode, setMode] = useState<"simple" | "pro">(initial?.payload.mode === "pro" ? "pro" : "simple");
  const [stems, setStems] = useState<{ key: string; tracks: MixTrack[] } | null>(null);
  const [stemsPlaying, setStemsPlaying] = useState(false);
  const [stemsRendering, setStemsRendering] = useState(false);
  const stemsPlayerRef = useRef<MixPlayer | null>(null);
  // Fader positions from a saved pro-mode work, applied once the stems are back.
  const savedStemsRef = useRef<Record<string, { gain: number; pan: number; muted: boolean; solo: boolean }> | null>(readSavedStems(initial));
  const saving = useSaveWork();
  const resetSave = saving.reset;

  // The result is stored with the settings that produced it, so a stale
  // rendering is never shown next to controls that have already moved on.
  const [rendered, setRendered] = useState<{
    key: string;
    buffer: AudioBuffer;
    wasMono: boolean;
  } | null>(null);
  // The AI's two tracks for the song on screen, kept until the song changes
  // or the tool is left: flipping between karaoke and voice, or a look at
  // pro mode, only picks which one is shown — it never throws a separation
  // away. Either track may be missing (the server sends only the one asked
  // for); the other is fetched when it is asked for.
  const [aiTracks, setAiTracks] = useState<{
    url: string;
    vocals: AudioBuffer | null;
    instrumental: AudioBuffer | null;
  } | null>(null);
  // "Show the quick separation" puts the AI result aside without dropping it.
  const [showFast, setShowFast] = useState(false);
  const [aiStatus, setAiStatus] = useState<string | null>(null);
  const [aiProgress, setAiProgress] = useState(0);
  const [aiBusy, setAiBusy] = useState(false);

  // A closed context throws when closed again, which React's development
  // double mount does on the way out — an unhandled rejection every visit.
  useEffect(() => () => {
    if (context && context.state !== "closed") void context.close();
  }, [context]);
  useEffect(() => {
    const player = new MixPlayer();
    player.onEnd = () => setStemsPlaying(false);
    stemsPlayerRef.current = player;
    return () => player.dispose();
  }, []);
  useEffect(() => {
    stemsPlayerRef.current?.setTracks(stems?.tracks ?? []);
  }, [stems]);
  useEffect(() => {
    const controller = new AbortController();
    void separationAvailability(controller.signal)
      .then(({ configured }) => setServerMissing(!configured))
      .catch(() => setServerMissing(true));
    return () => controller.abort();
  }, []);
  // The network is fetched only once the visitor has chosen the browser path:
  // it is 180MB, and the server path needs none of it.
  useEffect(() => {
    if (audio && serverMissing === true) prefetchSeparationModel();
  }, [audio, serverMissing]);

  const keepAi = useCallback(
    (url: string, tracks: { vocals: AudioBuffer | null; instrumental: AudioBuffer | null }) => {
      setAiTracks((current) => {
        const same = current?.url === url ? current : null;
        return {
          url,
          vocals: tracks.vocals ?? same?.vocals ?? null,
          instrumental: tracks.instrumental ?? same?.instrumental ?? null,
        };
      });
      setShowFast(false);
    },
    [],
  );
  const aiForSong = audio && aiTracks?.url === audio.url ? aiTracks : null;
  const aiResult = aiForSong && !showFast
    ? target === "instrumental" ? aiForSong.instrumental : aiForSong.vocals
    : null;
  const usedAi = aiResult !== null;

  const runFast = separation.run;
  const settingsKey = audio
    ? `${audio.url}|${target}|${strength}|${keepBass}`
    : "";

  useEffect(() => {
    // An AI result on screen stays there: the quick separation only runs
    // for what the AI has not produced, or when it is asked for. Pro mode
    // shows none of it, so it waits until simple mode is back on screen
    // instead of keeping a core busy for most of a minute on a long song.
    if (!audio || !settingsKey || usedAi || mode !== "simple") return;
    // The gap debounces a dragged slider, so passing through five values
    // still costs one separation rather than five.
    const timer = window.setTimeout(() => {
      void runFast(audio.buffer, {
        target,
        strength: strength / 100,
        // A voice has nothing below about 140 Hz worth keeping, and the bass
        // and kick that live down there are the last thing a backing track
        // should lose — so the band is protected when making one, and
        // discarded when isolating the singer.
        keepBelowHz: target === "instrumental" ? (keepBass ? 150 : 0) : 130,
      })
        .then((separated) =>
          setRendered({
            key: settingsKey,
            buffer: separated.buffer,
            wasMono: separated.wasMono,
          }),
        )
        .catch(() => {
          // A cancelled run belongs to settings nobody is looking at any
          // more; a failed one has already put its reason on screen.
        });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [audio, keepBass, mode, runFast, settingsKey, strength, target, usedAi]);

  // A change of settings is a different result, so the save button offers
  // to save again rather than still saying "נשמר" over a new rendering.
  useEffect(() => resetSave(), [resetSave, settingsKey, usedAi]);

  // An AI result is keyed to the settings that asked for it too, so the two
  // paths can hand their output to the same player and download button.
  const matches = !usedAi && rendered !== null && rendered.key === settingsKey;
  const result = aiResult ?? (matches ? rendered.buffer : null);
  const wasMono = matches ? rendered.wasMono : false;

  /** The server path: upload, wait, fetch the stem the visitor asked for. */
  const runAi = useCallback(async () => {
    if (!audio || !context) return;
    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;
    setAiBusy(true);
    setAiProgress(0);
    setAiStatus("מכין את ההפרדה…");
    try {
      const availability = await separationAvailability(controller.signal);
      if (!availability.configured) {
        setServerMissing(true);
        setAiStatus("ההפרדה מתבצעת בדפדפן. בפעם הראשונה נטען מודל ההפרדה…");
        const localStems = await separateStems(
          audio.buffer,
          (progress: SeparationProgress) => {
            if (controller.signal.aborted) return;
            setAiProgress(Math.round(progress.progress * 100));
            setAiStatus(progress.message);
          },
          undefined,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        keepAi(audio.url, {
          vocals: channelsToBuffer(context, localStems.vocals, localStems.sampleRate),
          instrumental: channelsToBuffer(context, localStems.instrumental, localStems.sampleRate),
        });
        setAiProgress(100);
        setAiStatus("הפרדת ה־AI הושלמה.");
        return;
      }

      const stems = await separateOnServer(
        audio.file,
        decodeAudioFile,
        (message, percent) => {
          if (controller.signal.aborted) return;
          setAiStatus(message);
          if (percent !== null) setAiProgress(percent);
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      const picked = target === "instrumental" ? stems.instrumental : stems.vocals;
      if (!picked) throw new AiError("provider_error", "השרת לא החזיר את הערוץ המבוקש.");
      keepAi(audio.url, { vocals: stems.vocals, instrumental: stems.instrumental });
      setAiProgress(100);
      setAiStatus(`ההפרדה הושלמה בשרת. נוצלו היום ${stems.used} מתוך ${stems.limit} שירים.`);
    } catch (caught) {
      if (controller.signal.aborted) return;
      if (caught instanceof AiError && caught.code === "not_configured") {
        setServerMissing(true);
        setAiStatus("ההפרדה בשרת עדיין לא הופעלה. אפשר להפריד בדפדפן — זה מוריד רשת של 180MB בפעם הראשונה.");
      } else if (caught instanceof AiError && caught.code === "credits") {
        setOutOfCredits(true);
        setAiStatus("אין מספיק קרדיטים להפרדה בשרת. אפשר להפריד כאן בדפדפן, בחינם — זה מוריד רשת של 180MB בפעם הראשונה.");
      } else if (caught instanceof AiError) {
        setAiStatus(caught.message);
      } else {
        setAiStatus(describeSeparationError(caught));
      }
    } finally {
      if (aiAbortRef.current === controller) {
        aiAbortRef.current = null;
        setAiBusy(false);
      }
    }
  }, [audio, context, keepAi, target]);

  /**
   * Pro mode: every stem, into faders. The server's model when it is set up
   * and the visitor can use it; otherwise the same four-part network the
   * simple mode uses, here in the browser — so the button always works.
   */
  const runStems = useCallback(async () => {
    if (!audio) return;
    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;
    setAiBusy(true);
    setAiProgress(0);
    setAiStatus("מכין הפרדה לערוצים…");
    const inBrowser = async (): Promise<Record<string, AudioBuffer>> => {
      if (!context) throw new SeparationError("הדפדפן הזה לא יודע לעבד שמע.");
      const local = await separateStems(
        audio.buffer,
        (progress: SeparationProgress) => {
          if (controller.signal.aborted) return;
          setAiProgress(Math.round(progress.progress * 100));
          setAiStatus(progress.message);
        },
        undefined,
        controller.signal,
      );
      return Object.fromEntries(Object.entries(local.parts).map(([name, channels]) => [name, channelsToBuffer(context, channels, local.sampleRate)]));
    };
    try {
      let separated: Record<string, AudioBuffer>;
      let done: string;
      const availability = user
        ? await separationAvailability(controller.signal).catch(() => ({ configured: false }))
        : { configured: false };
      if (controller.signal.aborted) return;
      if (!availability.configured) {
        // Only an answer from the server says it is off; a visitor who is
        // signed out never asked, and the simple mode should still try it.
        if (user) setServerMissing(true);
        separated = await inBrowser();
        done = "ההפרדה הושלמה כאן בדפדפן: 4 ערוצים.";
      } else {
        try {
          const result = await separateOnServer(
            audio.file,
            decodeAudioFile,
            (message, percent) => {
              if (controller.signal.aborted) return;
              setAiStatus(message);
              if (percent !== null) setAiProgress(percent);
            },
            controller.signal,
            "stems",
          );
          separated = result.stems;
          done = `ההפרדה הושלמה: ${Object.keys(separated).filter((name) => name !== "no_vocals").length} ערוצים. נוצלו היום ${result.used} מתוך ${result.limit} שירים.`;
        } catch (caught) {
          // No key on the server after all, or no credits left: the browser does it for free.
          if (!(caught instanceof AiError && (caught.code === "not_configured" || caught.code === "credits"))) throw caught;
          if (caught.code === "credits") setOutOfCredits(true);
          else setServerMissing(true);
          separated = await inBrowser();
          done = "ההפרדה הושלמה כאן בדפדפן, בחינם: 4 ערוצים.";
        }
      }
      if (controller.signal.aborted) return;
      const names = Object.keys(separated).filter((name) => name !== "no_vocals");
      if (!names.length) throw new AiError("provider_error", "ההפרדה לא החזירה ערוצים.");
      const order = ["vocals", "drums", "bass", "guitar", "piano", "other"];
      names.sort((a, b) => (order.indexOf(a) === -1 ? 99 : order.indexOf(a)) - (order.indexOf(b) === -1 ? 99 : order.indexOf(b)));
      const saved = savedStemsRef.current;
      savedStemsRef.current = null;
      setStems({
        key: audio.url,
        tracks: names.map((name) => ({
          id: name,
          name: STEM_NAMES[name] ?? name,
          buffer: separated[name],
          gain: saved?.[name]?.gain ?? 1,
          pan: saved?.[name]?.pan ?? 0,
          muted: saved?.[name]?.muted ?? false,
          solo: saved?.[name]?.solo ?? false,
          offset: 0,
          color: STEM_COLORS[name] ?? "var(--s-create)",
        })),
      });
      setAiProgress(100);
      setAiStatus(done);
    } catch (caught) {
      if (controller.signal.aborted) return;
      setAiStatus(caught instanceof AiError ? caught.message : describeSeparationError(caught));
    } finally {
      if (aiAbortRef.current === controller) {
        aiAbortRef.current = null;
        setAiBusy(false);
      }
    }
  }, [audio, context, user]);

  /** Silences the stem mix, and with `drop`, forgets it: the song it came from is gone. */
  const stopStems = (drop = false) => {
    stemsPlayerRef.current?.stop();
    setStemsPlaying(false);
    if (drop) setStems(null);
  };

  const updateStem = (id: string, patch: Partial<MixTrack>) =>
    setStems((current) => (current ? { ...current, tracks: current.tracks.map((track) => (track.id === id ? { ...track, ...patch } : track)) } : current));

  /**
   * A buffer as a WAV file, moved by the chosen number of semitones. The
   * tempo stays; the stretch and resample of the speed tool do the moving.
   */
  const wavFile = (buffer: AudioBuffer, name: string) => {
    const channels = semitones
      ? changeSpeedAndPitch(buffer, 1, semitones)
      : Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index));
    const base = safeFilename((audio?.file.name ?? "song").replace(/\.[^/.]+$/, ""));
    const key = semitones ? `${semitones > 0 ? "+" : ""}${semitones}st` : "";
    return new File([encodeWav({ channels, sampleRate: buffer.sampleRate })], `${[base, name, key].filter(Boolean).join("-")}.wav`, { type: "audio/wav" });
  };

  const stemFile = (track: MixTrack) => wavFile(track.buffer, track.id);

  /**
   * Renders a file off the page's own work: the key change is heavy enough
   * to hold the page for a moment, so the button shows it is working first.
   */
  const rendering = async <T,>(work: () => Promise<T> | T): Promise<T> => {
    setStemsRendering(true);
    await new Promise((resolve) => setTimeout(resolve, 30));
    try {
      return await work();
    } finally {
      setStemsRendering(false);
    }
  };

  const renderStemMix = async () => {
    if (!stems || !audio) return null;
    return rendering(async () => wavFile(await renderMix(stems.tracks), "mix"));
  };

  /** One of the quick picks: those stems only, as they stand in the mix but none muted. */
  const renderPick = async (pick: (typeof STEM_PICKS)[number]) => {
    if (!stems) return null;
    const tracks = stems.tracks.filter((track) => pick.stems.includes(track.id)).map((track) => ({ ...track, muted: false, solo: false }));
    if (!tracks.length) return null;
    return rendering(async () => wavFile(await renderMix(tracks), pick.id));
  };

  const saveStems = async () => {
    const file = await renderStemMix();
    if (!file || !audio || !stems) return null;
    return saving.save(
      {
        kind: "vocals",
        title: `${audio.file.name.replace(/\.[^/.]+$/, "")} — מיקס ערוצים`,
        sourceName: audio.file.name,
        summary: { target: "mix", usedAi: true, mode: "pro", stems: stems.tracks.length, duration: mixDuration(stems.tracks), semitones },
        payload: { mode: "pro", usedAi: true, semitones, tracks: stems.tracks.map((track) => ({ id: track.id, gain: track.gain, pan: track.pan, muted: track.muted, solo: track.solo })) },
      },
      file,
    );
  };

  /** The browser path, offered while the server has no key — or no credits are left for it. */
  const runAiInBrowser = useCallback(async () => {
    if (!audio || !context) return;
    // Cancellable like the server path. Without a controller of its own the
    // "בטל" button only hid the bar: the run went on, and minutes later wrote
    // "ההפרדה הושלמה" over "ההפרדה בוטלה" — or over the next song's status.
    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;
    setAiBusy(true);
    setAiProgress(0);
    setAiStatus("מכין את ההפרדה…");
    try {
      const report = (progress: SeparationProgress) => {
        if (controller.signal.aborted) return;
        setAiProgress(Math.round(progress.progress * 100));
        setAiStatus(progress.message);
      };
      const stems = await separateStems(audio.buffer, report, undefined, controller.signal);
      if (controller.signal.aborted) return;
      keepAi(audio.url, {
        vocals: channelsToBuffer(context, stems.vocals, stems.sampleRate),
        instrumental: channelsToBuffer(context, stems.instrumental, stems.sampleRate),
      });
      setAiProgress(100);
      setAiStatus("ההפרדה הושלמה.");
    } catch (caught) {
      if (controller.signal.aborted) return;
      setAiStatus(describeSeparationError(caught));
    } finally {
      if (aiAbortRef.current === controller) {
        aiAbortRef.current = null;
        setAiBusy(false);
      }
    }
  }, [audio, context, keepAi]);

  /**
   * Stops whatever AI run is in flight. A new song or leaving the tool must
   * not leave the old song's upload going, its status overwriting the new
   * one's, or every AI button disabled until it finishes.
   */
  const stopAi = () => {
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    setAiBusy(false);
    setAiProgress(0);
  };
  useEffect(() => () => aiAbortRef.current?.abort(), []);

  const buildFile = () => {
    if (!result || !audio) return null;
    const channels = Array.from(
      { length: result.numberOfChannels },
      (_, index) => result.getChannelData(index),
    );
    const blob = encodeWav({ channels, sampleRate: result.sampleRate });
    const base = safeFilename(audio.file.name.replace(/\.[^/.]+$/, ""));
    return new File(
      [blob],
      `${base}-${target === "instrumental" ? "karaoke" : "vocals"}.wav`,
      { type: "audio/wav" },
    );
  };

  // The karaoke track (or the voice alone), not the full song, goes on to the
  // next tool — a ringtone, the speed trainer, the chord finder.
  useOfferResult(
    result,
    `${safeFilename(audio?.file.name.replace(/\.[^/.]+$/, "") ?? "song")}-${target === "instrumental" ? "karaoke" : "vocals"}.wav`,
    () => buildFile()!,
  );

  const exportWav = (toDrive = false) => {
    const file = buildFile();
    if (!file) return;
    (toDrive ? uploadToDrive : downloadFile)(file, file.name, "audio/wav");
  };

  const saveToProfile = () => {
    const file = buildFile();
    if (!file || !audio || !result) return Promise.resolve(null);
    const base = audio.file.name.replace(/\.[^/.]+$/, "");
    return saving.save(
      {
        kind: "vocals",
        title: `${base} — ${target === "instrumental" ? "קריוקי" : "שירה בלבד"}`,
        sourceName: audio.file.name,
        summary: {
          target,
          strength,
          keepBass,
          usedAi,
          duration: result.duration,
          mono: wasMono,
        },
        payload: { target, strength, keepBass, usedAi },
      },
      file,
    );
  };

  const isMono = audio ? audio.buffer.numberOfChannels < 2 : false;
  // The separator falls back to WebAssembly where WebGPU is missing and
  // resamples the song itself, so there is nothing left to gate on.
  const busy = separation.isRunning || aiBusy;
  // The mode switch and the AI buttons wait only for the AI. The quick
  // preview is disposable and runs on its own worker; gating on it locked
  // pro mode and the AI out for most of a minute after a long song loaded.

  const stemsReady = Boolean(stems && audio && stems.key === audio.url);
  useAssistantTool("vocals", {
    state: () =>
      `הסרת שירה: ${audio ? `השיר „${audio.file.name}” (${audio.buffer.numberOfChannels === 1 ? "מונו" : "סטריאו"})` : "לא נבחר שיר (רק הגולש בוחר קובץ)"}; מצב ${mode === "simple" ? "פשוט" : "מקצועי"}; ${
        mode === "simple"
          ? `להשאיר: ${target === "instrumental" ? "ליווי בלבד (קריוקי)" : "שירה בלבד"}, עוצמת הפרדה ${strength}%${target === "instrumental" ? `, שמירת בס ${keepBass ? "פועלת" : "כבויה"}` : ""}${result ? (usedAi ? "; יש תוצאת AI" : "; יש תוצאה מהירה לפי תמונת הסטריאו") : ""}`
          : stemsReady && stems
            ? `ערוצים: ${stems.tracks.map((track) => `${track.id} (${track.name}) ${Math.round(track.gain * 100)}%${track.muted ? " מושתק" : ""}${track.solo ? " סולו" : ""}`).join(", ")}`
            : "עדיין לא הופרד לערוצים"
      }${busy ? "; עובד עכשיו" : ""}${aiStatus ? `; סטטוס: ${aiStatus}` : ""}${serverMissing === true ? "; ההפרדה בשרת לא הופעלה, הפרדת AI תרוץ בדפדפן" : ""}${!user ? "; הגולש לא מחובר (הפרדה בשרת דורשת חשבון)" : ""}.`,
    handlers: {
      "vocals.read": () => ({
        ok: true,
        message: audio ? (result ? "יש תוצאה" : "אין תוצאה עדיין") : "אין שיר",
        data: {
          file: audio?.file.name ?? null,
          mode,
          target,
          strength,
          keepBass,
          hasResult: Boolean(result),
          usedAi,
          stems: stemsReady && stems ? stems.tracks.map((track) => ({ name: track.id, label: track.name, gain: Math.round(track.gain * 100), pan: Math.round(track.pan * 100), muted: track.muted, solo: track.solo })) : null,
          busy,
          status: aiStatus,
        },
      }),
      "vocals.set": ({ mode: nextMode, target: nextTarget, strength: nextStrength, keepBass: nextKeepBass, compare: nextCompare }) => {
        if (!audio) return { ok: false, message: "אין שיר; הגולש צריך לבחור קובץ" };
        const done: string[] = [];
        if (nextMode === "simple" || nextMode === "pro") {
          if (aiBusy) return { ok: false, message: "עובד כרגע; אפשר לשנות מצב כשההפרדה תסתיים" };
          if (nextMode === "simple") stopStems();
          setMode(nextMode);
          done.push(nextMode === "simple" ? "מצב פשוט" : "מצב מקצועי");
        }
        if (nextTarget === "instrumental" || nextTarget === "vocals") {
          setTarget(nextTarget);
          done.push(nextTarget === "instrumental" ? "ליווי בלבד (קריוקי)" : "שירה בלבד");
        }
        if (typeof nextStrength === "number") {
          const clamped = Math.max(0, Math.min(100, Math.round(nextStrength)));
          setStrength(clamped);
          done.push(`עוצמת הפרדה ${clamped}%`);
        }
        if (typeof nextKeepBass === "boolean") {
          setKeepBass(nextKeepBass);
          done.push(nextKeepBass ? "שמירת בס פועלת" : "שמירת בס כבויה");
        }
        if (typeof nextCompare === "boolean") {
          setCompare(nextCompare);
          done.push(nextCompare ? "השוואה למקור" : "בלי השוואה למקור");
        }
        return done.length ? { ok: true, message: done.join(", ") } : { ok: false, message: "לא צוין מה לשנות" };
      },
      "vocals.ai": () => {
        if (!audio) return { ok: false, message: "אין שיר; הגולש צריך לבחור קובץ" };
        if (aiBusy) return { ok: false, message: "כבר עובד" };
        if (mode !== "simple") setMode("simple");
        void runAi();
        return { ok: true, message: "הפרדת ה־AI התחילה ורצה ברקע (שתיים־שלוש דקות, בדיוק מרבי); ההתקדמות מוצגת על המסך" };
      },
      "vocals.stems": () => {
        if (!audio) return { ok: false, message: "אין שיר; הגולש צריך לבחור קובץ" };
        if (aiBusy) return { ok: false, message: "כבר עובד" };
        if (!user) return { ok: false, message: "הפרדה לערוצים דורשת חשבון מחובר" };
        if (mode !== "pro") setMode("pro");
        void runStems();
        return { ok: true, message: "ההפרדה לערוצים התחילה ורצה ברקע (שתיים־שלוש דקות)" };
      },
      "vocals.stem": ({ name, gain, pan, muted, solo }) => {
        if (!stemsReady || !stems) return { ok: false, message: "אין ערוצים; vocals.stems מפריד" };
        const track = stems.tracks.find((item) => item.id === name);
        if (!track) return { ok: false, message: `אין ערוץ ${String(name)}; יש: ${stems.tracks.map((item) => item.id).join(", ")}` };
        const changes: Partial<MixTrack> = {};
        if (typeof gain === "number") changes.gain = Math.max(0, Math.min(1.5, gain / 100));
        if (typeof pan === "number") changes.pan = Math.max(-1, Math.min(1, pan / 100));
        if (typeof muted === "boolean") changes.muted = muted;
        if (typeof solo === "boolean") changes.solo = solo;
        if (!Object.keys(changes).length) return { ok: false, message: "לא צוין מה לשנות" };
        updateStem(track.id, changes);
        return { ok: true, message: `${track.name} עודכן` };
      },
      "vocals.download": () => {
        if (!result || busy) return { ok: false, message: audio ? "אין תוצאה מוכנה" : "אין שיר" };
        exportWav();
        return { ok: true, message: "קובץ ה־WAV ירד" };
      },
      "vocals.save": async () => {
        if (mode === "pro") {
          if (!stemsReady) return { ok: false, message: "אין ערוצים לשמור" };
          const saved = await saveStems();
          return saved ? { ok: true, message: "המיקס נשמר באזור האישי" } : { ok: false, message: "השמירה נכשלה" };
        }
        if (!result || busy) return { ok: false, message: audio ? "אין תוצאה מוכנה" : "אין שיר" };
        const saved = await saveToProfile();
        return saved ? { ok: true, message: "התוצאה נשמרה באזור האישי" } : { ok: false, message: "השמירה נכשלה" };
      },
      "vocals.toMixer": () => {
        if (!stemsReady || !stems) return { ok: false, message: "אין ערוצים; vocals.stems מפריד" };
        void rendering(() => stems.tracks.map(stemFile)).then((files) => handOffTo("mixer", files, "הערוצים מהסרת השירה"));
        return { ok: true, message: "הערוצים נשלחו למיקסר" };
      },
    },
  });

  return (
    <section className="tool-body vocals-tool">
      <div className="workspace-card">
        <AudioPicker
          audio={audio}
          isLoading={isLoading}
          onPick={(file) => {
            setError(null);
            setRendered(null);
            setAiTracks(null);
            stopAi();
            setAiStatus(null);
            stopStems(true);
            void load(file);
          }}
          onClear={() => {
            setRendered(null);
            setAiTracks(null);
            stopAi();
            setAiStatus(null);
            stopStems(true);
            clear();
          }}
          hint="קובץ סטריאו נותן את התוצאה הטובה ביותר"
        />
        {error && (
          <div className="error-message" role="alert">
            {error}
          </div>
        )}
        {initial && !audio && (
          <div className="notice-message" role="status">
            פתחת „{initial.title}”. ההגדרות שוחזרו; בחר את השיר שוב כדי להפיק את
            התוצאה מחדש.
          </div>
        )}
        {separation.error && !error && (
          <div className="error-message" role="alert">
            {separation.error}
          </div>
        )}
        {isMono && !usedAi && (
          <div className="notice-message" role="status">
            לקובץ מונו מומלץ לבחור בהפרדת AI.
          </div>
        )}

        {audio && (
          <>
            <div className="settings-panel">
              <div className="settings-grid">
                <div className="setting-field" data-tour="vocals-mode">
                  <span id="vocals-mode">מצב</span>
                  <div className="segmented-control" role="group" aria-labelledby="vocals-mode">
                    <button className={mode === "simple" ? "active" : ""} onClick={() => { stopStems(); setMode("simple"); }} type="button" aria-pressed={mode === "simple"} disabled={aiBusy}>
                      פשוט
                    </button>
                    <button className={mode === "pro" ? "active" : ""} onClick={() => setMode("pro")} type="button" aria-pressed={mode === "pro"} disabled={aiBusy}>
                      <Layers size={14} /> מקצועי
                    </button>
                  </div>
                  <small>{mode === "simple" ? "שירה או ליווי, בלחיצה." : "כל הערוצים בנפרד: שירה, תופים, בס ושאר הכלים — עם עוצמה, השתקה וסולו לכל אחד."}</small>
                </div>
                {mode === "simple" && (
                <>
                <div className="setting-field" data-tour="vocals-target">
                  <span id="vocals-target">מה להשאיר?</span>
                  <div
                    className="segmented-control"
                    role="group"
                    aria-labelledby="vocals-target"
                  >
                    <button
                      className={target === "instrumental" ? "active" : ""}
                      onClick={() => setTarget("instrumental")}
                      type="button"
                      aria-pressed={target === "instrumental"}
                    >
                      ליווי בלבד (קריוקי)
                    </button>
                    <button
                      className={target === "vocals" ? "active" : ""}
                      onClick={() => setTarget("vocals")}
                      type="button"
                      aria-pressed={target === "vocals"}
                    >
                      שירה בלבד
                    </button>
                  </div>
                </div>
                <label className="setting-field range-field" data-tour="vocals-strength">
                  <span>
                    עוצמת ההפרדה <b>{strength}%</b>
                  </span>
                  <Fader min={0} max={100} value={strength} onChange={setStrength} label="עוצמת ההפרדה" />
                  <small>
                    {usedAi
                      ? "חל על ההפרדה המהירה; תוצאת ה־AI נשארת כמו שהיא."
                      : "הפחת את העוצמה להשארת חלק מהצליל המקורי."}
                  </small>
                </label>
                {target === "instrumental" && (
                  <label className="checkbox-field">
                    <input
                      type="checkbox"
                      checked={keepBass}
                      onChange={(event) => setKeepBass(event.target.checked)}
                    />
                    <span>שמור על הבס והתופים</span>
                  </label>
                )}
                <label className="checkbox-field">
                  <input
                    type="checkbox"
                    checked={compare}
                    onChange={(event) => setCompare(event.target.checked)}
                  />
                  <span>השווה למקור בזמן ההשמעה</span>
                </label>
                </>
                )}
              </div>
            </div>

            {mode === "pro" && (
              <div className="vocals-pro">
                {!stems || stems.key !== audio.url ? (
                  <div className="ai-separator">
                    <div className="ai-separator-head">
                      <span className="tool-intro-icon">
                        <Layers size={20} />
                      </span>
                      <div>
                        <h3>
                          <Sparkles size={16} /> הפרדה לערוצים נפרדים
                        </h3>
                        <p>
                          שירה, תופים, בס ושאר הכלים — כל אחד לערוץ משלו.{" "}
                          {serverMissing === true || !user
                            ? "רץ כאן בדפדפן, בחינם: בפעם הראשונה יורדת רשת של כ־180MB, וההפרדה לוקחת כמה דקות."
                            : "בשרת, במודל המדויק ביותר. לוקח שתיים־שלוש דקות."}
                        </p>
                      </div>
                    </div>
                    <button className="primary-button compact" type="button" onClick={() => void runStems()} disabled={aiBusy}>
                      <Sparkles size={17} /> הפרד לערוצים
                    </button>
                    {aiBusy && (
                      <>
                        <div className="progress-track" role="progressbar" aria-label="התקדמות ההפרדה" aria-valuenow={aiProgress} aria-valuemin={0} aria-valuemax={100}>
                          <div style={{ width: `${Math.max(2, aiProgress)}%` }} />
                        </div>
                        <button type="button" className="link-button" onClick={() => { aiAbortRef.current?.abort(); aiAbortRef.current = null; setAiBusy(false); setAiStatus("ההפרדה בוטלה."); }}>
                          בטל
                        </button>
                      </>
                    )}
                    {aiStatus && (
                      <small className="ai-status" role="status">
                        {aiStatus}
                      </small>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="mixer-tracks" role="list" aria-label="ערוצים">
                      {stems.tracks.map((track) => {
                        const audible = audibleTracks(stems.tracks).includes(track);
                        return (
                          <div key={track.id} role="listitem" className={`mixer-track ${audible ? "" : "is-silent"}`} style={{ "--track": track.color } as React.CSSProperties}>
                            <div className="mixer-track-head">
                              <strong className="mixer-track-name">{track.name}</strong>
                              <button type="button" className={`mixer-toggle ${track.muted ? "active" : ""}`} onClick={() => updateStem(track.id, { muted: !track.muted })} aria-pressed={track.muted} aria-label={`השתק ${track.name}`} title="השתק (מחק מהמיקס)">
                                {track.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                              </button>
                              <button type="button" className={`mixer-toggle ${track.solo ? "active" : ""}`} onClick={() => updateStem(track.id, { solo: !track.solo })} aria-pressed={track.solo} aria-label={`סולו ${track.name}`} title="סולו">
                                <Headphones size={15} />
                              </button>
                              <><button type="button" className="link-button" disabled={stemsRendering} onClick={() => void rendering(() => stemFile(track)).then((file) => downloadFile(file, file.name, "audio/wav"))}>
                                <Download size={14} /> WAV
                              </button><button type="button" className="link-button" disabled={stemsRendering} onClick={() => void rendering(() => stemFile(track)).then((file) => uploadToDrive(file, file.name, "audio/wav"))}>העלאה לדרייב</button></>
                            </div>
                            <div className="mixer-track-controls">
                              <label>
                                <span>עוצמה {Math.round(track.gain * 100)}%</span>
                                <Fader min={0} max={150} value={Math.round(track.gain * 100)} onChange={(value) => updateStem(track.id, { gain: value / 100 })} label={`עוצמה של ${track.name}`} />
                              </label>
                              <label>
                                <span>פאן {track.pan === 0 ? "מרכז" : track.pan < 0 ? `שמאל ${Math.round(-track.pan * 100)}` : `ימין ${Math.round(track.pan * 100)}`}</span>
                                <Fader min={-100} max={100} value={Math.round(track.pan * 100)} onChange={(value) => updateStem(track.id, { pan: value / 100 })} label={`פאן של ${track.name}`} dir="ltr" />
                              </label>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="transport">
                      <button
                        className="transport-button primary"
                        type="button"
                        onClick={() => {
                          const player = stemsPlayerRef.current;
                          if (!player) return;
                          if (player.isPlaying) {
                            player.pause();
                            setStemsPlaying(false);
                          } else void player.play().then((started) => setStemsPlaying(started));
                        }}
                        aria-label={stemsPlaying ? "השהה" : "נגן"}
                      >
                        {stemsPlaying ? <Pause size={19} /> : <Play size={19} />}
                        {stemsPlaying ? "השהה" : "נגן את המיקס"}
                      </button>
                      <button className="transport-button" type="button" onClick={() => stopStems()} aria-label="עצור">
                        <Square size={16} />
                      </button>
                      <small className="ai-status">{aiStatus}</small>
                    </div>
                    <div className="stem-extras">
                      <div className="stem-key">
                        <span id="stem-key-label">
                          שינוי טון: <b>{shiftLabel(semitones)}</b>
                        </span>
                        <div className="stem-key-row">
                          <button type="button" className="icon-button" onClick={() => setSemitones((value) => Math.max(-MAX_SHIFT, value - 1))} disabled={semitones <= -MAX_SHIFT} aria-label="חצי טון למטה">
                            <Minus size={16} />
                          </button>
                          <Fader
                            min={-MAX_SHIFT}
                            max={MAX_SHIFT}
                            step={1}
                            value={semitones}
                            onChange={setSemitones}
                            label="שינוי טון"
                            aria-labelledby="stem-key-label"
                            format={shiftLabel}
                          />
                          <button type="button" className="icon-button" onClick={() => setSemitones((value) => Math.min(MAX_SHIFT, value + 1))} disabled={semitones >= MAX_SHIFT} aria-label="חצי טון למעלה">
                            <Plus size={16} />
                          </button>
                          {semitones !== 0 && (
                            <button type="button" className="link-button" onClick={() => setSemitones(0)}>
                              איפוס
                            </button>
                          )}
                        </div>
                        <small>כל קובץ שמורידים כאן יוצא בטון שבחרת, באותו קצב. הנגינה כאן נשארת בטון המקורי.</small>
                      </div>
                      <div className="stem-picks" role="group" aria-label="הורדה מהירה">
                        {STEM_PICKS.filter((pick) => stems.tracks.some((track) => pick.stems.includes(track.id))).map((pick) => (
                          <><button
                            key={pick.id}
                            type="button"
                            className="stem-pick"
                            disabled={stemsRendering}
                            onClick={() => void renderPick(pick).then((file) => file && downloadFile(file, file.name, "audio/wav"))}
                          >
                            <Download size={16} />
                            <span>
                              <b>{pick.label}</b>
                              <small>{pick.note}</small>
                            </span>
                          </button><button
                            key={pick.id}
                            type="button"
                            className="stem-pick"
                            disabled={stemsRendering}
                            onClick={() => void renderPick(pick).then((file) => file && uploadToDrive(file, file.name, "audio/wav"))}
                          >העלאה לדרייב</button></>
                        ))}
                      </div>
                    </div>
                    <div className="downloads-card">
                      <div>
                        <span className="download-icon">
                          <Download size={22} />
                        </span>
                        <div>
                          <h3>המיקס שלך</h3>
                          <p>הערוצים שהשארת, בעוצמות שבחרת{semitones ? `, ${shiftLabel(semitones)}` : ""} — כקובץ WAV אחד, או כל ערוץ בנפרד למעלה.</p>
                        </div>
                      </div>
                      <div className="download-buttons">
                        <><button type="button" disabled={stemsRendering} onClick={() => void renderStemMix().then((file) => file && downloadFile(file, file.name, "audio/wav"))}>
                          <Download size={17} />
                          <span>
                            {stemsRendering ? "מרנדר…" : "הורד מיקס"}
                            <small>WAV</small>
                          </span>
                        </button><button type="button" disabled={stemsRendering} onClick={() => void renderStemMix().then((file) => file && uploadToDrive(file, file.name, "audio/wav"))}>העלאה לדרייב</button></>
                        <button type="button" disabled={stemsRendering} onClick={() => void rendering(() => stems.tracks.map(stemFile)).then((files) => handOffTo("mixer", files, "הערוצים מהסרת השירה"))}>
                          <Layers size={17} />
                          <span>
                            למיקסר<small>עם לולאה והזזות</small>
                          </span>
                        </button>
                      </div>
                      <SaveButton state={saving.state} onSave={() => void saveStems()} disabled={stemsRendering} label="שמור את המיקס" message={saving.message} />
                    </div>
                  </>
                )}
              </div>
            )}

            {mode === "simple" && (
            <>

            {separation.isRunning ? (
              <div className="processing-box">
                <div className="processing-top">
                  <span>
                    <Wand2 size={18} /> מפריד את הצלילים…
                  </span>
                  <strong aria-live="polite">{separation.progress}%</strong>
                </div>
                <div
                  className="progress-track"
                  role="progressbar"
                  aria-label="התקדמות ההפרדה"
                  aria-valuenow={separation.progress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div style={{ width: `${separation.progress}%` }} />
                </div>
              </div>
            ) : (
              <Transport
                buffer={compare ? audio.buffer : result}
                label={
                  compare
                    ? "השמע את המקור"
                    : target === "instrumental"
                      ? "השמע את הקריוקי"
                      : "השמע את השירה"
                }
              />
            )}

            {usedAi && (
              <p className="engine-note">
                תוצאת AI. היא נשמרת עד שיוצאים מהכלי או בוחרים שיר אחר.{" "}
                <button type="button" className="link-button" onClick={() => setShowFast(true)}>
                  הצג את ההפרדה המהירה
                </button>
              </p>
            )}
            {!usedAi && aiForSong && (aiForSong.vocals || aiForSong.instrumental) && (
              <p className="engine-note">
                {showFast
                  ? "מוצגת ההפרדה המהירה. תוצאת ה־AI נשמרה."
                  : `ל${target === "instrumental" ? "ליווי" : "שירה"} עוד אין תוצאת AI; לחץ על הכפתור למטה.`}{" "}
                {showFast && (
                  <button type="button" className="link-button" onClick={() => setShowFast(false)}>
                    חזרה לתוצאת ה־AI
                  </button>
                )}
              </p>
            )}
            {!usedAi && result && !wasMono && (
              <p className="engine-note is-slow">
                זו תצוגה מהירה המבוססת על מיקום השירה בסטריאו. לתוצאה שמפרידה באמת בין הקול
                למוזיקה, לחץ על הפרדה מלאה עם AI.
              </p>
            )}
            {wasMono && !usedAi && (
              <p className="engine-note is-slow">
                תוצאת ההפרדה חלקית.
              </p>
            )}

            <div className="ai-separator" data-tour="vocals-ai">
              <div className="ai-separator-head">
                <span className="tool-intro-icon">
                  <Cpu size={20} />
                </span>
                <div>
                  <h3>
                    <Sparkles size={16} /> הפרדה מלאה עם AI
                  </h3>
                  <p>
                    {serverMissing === true
                      ? "מודל Demucs אמיתי מפריד את הקול, התופים, הבס ושאר המוזיקה בדפדפן. בפעם הראשונה יורדים כ־180MB; כדאי להשאיר את הכרטיסייה פתוחה. אין צורך להתחבר."
                      : serverMissing === false
                        ? `נעשית בשרת של האתר במודל ההפרדה המדויק ביותר, ועובדת גם בטלפון. לוקח בדרך כלל שתיים־שלוש דקות.${rules.enabled && rules.prices.separate > 0 ? ` עולה ${creditsLabel(rules.prices.separate)} לשיר.` : ""}${!user ? " צריך להתחבר לחשבון." : ""}`
                        : "בודק את מנוע ההפרדה הזמין…"}
                  </p>
                </div>
              </div>
              <>
                <button
                  className="primary-button compact"
                  type="button"
                  // Once the page has said the separation runs here, the click
                  // goes straight to it: asking the server again would stop a
                  // signed-out visitor at a sign-in the text says is not needed.
                  onClick={serverMissing === true ? runAiInBrowser : runAi}
                  disabled={aiBusy}
                >
                  <Sparkles size={17} />
                  {target === "instrumental"
                    ? "הפק אינסטרומנטלי עם AI"
                    : "הפק שירה בלבד עם AI"}
                </button>
                {serverMissing === true && !aiBusy && aiStatus?.includes("נכשלה") && (
                  <button className="link-button" type="button" onClick={runAiInBrowser} disabled={aiBusy}>
                    <Cpu size={14} /> נסה שוב את מודל ה־AI בדפדפן
                  </button>
                )}
                {outOfCredits && serverMissing !== true && !aiBusy && (
                  <button
                    className="link-button"
                    type="button"
                    onClick={() => {
                      setOutOfCredits(false);
                      void runAiInBrowser();
                    }}
                    disabled={aiBusy}
                  >
                    <Cpu size={14} /> הפרדה בדפדפן, בלי קרדיטים
                  </button>
                )}
                {aiBusy && (
                  <button
                    className="link-button"
                    type="button"
                    onClick={() => {
                      aiAbortRef.current?.abort();
                      aiAbortRef.current = null;
                      setAiBusy(false);
                      setAiStatus("ההפרדה בוטלה.");
                    }}
                  >
                    בטל
                  </button>
                )}
                {aiBusy && (
                  <div
                    className="progress-track"
                    role="progressbar"
                    aria-label="התקדמות הפרדת ה־AI"
                    aria-valuenow={aiProgress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div style={{ width: `${Math.max(2, aiProgress)}%` }} />
                  </div>
                )}
              </>
              {aiStatus && (
                <small className="ai-status" role="status">
                  {aiStatus}
                </small>
              )}
            </div>

            <div className="downloads-card" data-tour="vocals-download">
              <div>
                <span className="download-icon">
                  <Download size={22} />
                </span>
                <div>
                  <h3>הורדת התוצאה</h3>
                  <p>קובץ WAV.</p>
                </div>
              </div>
              <div className="download-buttons">
                <><button onClick={() => exportWav()} type="button" disabled={!result || busy}>
                  <MicVocal size={17} />
                  <span>
                    WAV
                    <small>
                      {target === "instrumental" ? "גרסת קריוקי" : "השירה בלבד"}
                    </small>
                  </span>
                </button><button onClick={() => exportWav(true)} type="button" disabled={!result || busy}>העלאה לדרייב</button></>
                <ShareButton
                  build={buildFile}
                  title={target === "instrumental" ? "גרסת קריוקי" : "השירה בלבד"}
                />
              </div>
              <SaveButton
                state={saving.state}
                onSave={() => void saveToProfile()}
                disabled={!result || busy}
                message={saving.message}
              />
            </div>
            </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
