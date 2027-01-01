import { DriveUploadPanel } from "./components/DriveUploadPanel";
import { CircleSlash, Info, Keyboard, MessageSquareText, Palette, PowerOff, Route as RouteIcon, Share2, Sparkles, UserRound, Wrench, House, Zap } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { AccountDrawer } from "./components/AccountDrawer";
import { AppNotices } from "./components/AppNotices";
import { AppShell } from "./components/AppShell";
import { AppearanceDialog } from "./components/AppearanceDialog";
import { CommandPalette, type CommandItem } from "./components/CommandPalette";
import { CreditNotices } from "./components/CreditNotices";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Home } from "./components/Home";
import { LogoGlyph } from "./components/Logo";
import { SharePage } from "./components/SharePage";
import { SharePrompt, ShareSiteDialog } from "./components/SiteShare";
import { ShortcutsDialog } from "./components/ShortcutsDialog";
import { WhatsNew } from "./components/WhatsNew";
import { WorkWatch } from "./components/WorkWatch";
import { GlobalDrop } from "./components/GlobalDrop";
import { SignInPrompt } from "./components/SignInPrompt";
import { SiteFooter } from "./components/SiteFooter";
import { ToolPromo } from "./components/ToolPromo";
import { ToolFrame } from "./components/ToolFrame";
import { FeedbackDialog } from "./components/FeedbackDialog";
import { useAssistantTool } from "./lib/useAssistantTool";
import { useIdle } from "./lib/useIdle";
import { isAdmin } from "./lib/admin";
import { SECTIONS as ADMIN_SECTIONS } from "./components/admin/sections";
import { setSignedIn, startAnalytics, trackLeave, trackView } from "./lib/analytics";
import { useAuth } from "./lib/auth";
import { balanceOf, referralLink, untilReset } from "./lib/credits";
import { useCredits } from "./lib/creditsContext";
import { turnPage } from "./lib/pageTurn";
import { useRoute } from "./lib/router";
import { useSiteControl } from "./lib/siteControl";
import { langForModel } from "./lib/i18n";
import { recordToolVisit, useRecentTools } from "./lib/prefs";
import { useCommandKey } from "./lib/useCommandKey";
import { setWarmer } from "./lib/warm";
import { ASSISTANT_TARGET, useToolPromo } from "./lib/toolPromo";
import { ACCENT_CHOICES, useAccent, useTheme, type ThemePreference } from "./lib/theme";
import { createShare, shareTokenFromRoute } from "./lib/share";
import { useSharePrompt } from "./lib/siteShare";
import { useSignInPrompt } from "./lib/signInPrompt";
import { TOOLS, findAnyTool, findTool, pageToolOf } from "./lib/tools";
import type { DetectedNote } from "./lib/types";
import { TRASH_DAYS, pushToTrash, removeFromTrash } from "./lib/trash";
import { KIND_LABELS, KIND_TOOL, deleteWork, describeWork, listWorks, renameWork, syncLocalWorks, type SavedWork } from "./lib/works";
import { normalizeSettings, type PendingTranscription, type Settings } from "./tools/settings";

// Every tool is its own chunk: the hub downloads only the shell, and a
// tool's code arrives the first time somebody opens it.
// The assistant and the tours are large and never needed for the first
// paint: they load once the page is idle, or the moment they are asked for.
const AiAssistant = lazy(() => import("./components/AiAssistant").then((module) => ({ default: module.AiAssistant })));
const TourLayer = lazy(() => import("./components/TourLayer"));
/**
 * How each tool's code is fetched: once to show it, and ahead of time for the
 * tools this visitor opened last, so going back to them is instant.
 */
const TOOL_LOADERS = {
  analyze: () => import("./tools/AnalyzeTool").then((module) => ({ default: module.AnalyzeTool })),
  beats: () => import("./tools/BeatMakerTool").then((module) => ({ default: module.BeatMakerTool })),
  chords: () => import("./tools/ChordsTool").then((module) => ({ default: module.ChordsTool })),
  convert: () => import("./tools/ConvertTool").then((module) => ({ default: module.ConvertTool })),
  identify: () => import("./tools/IdentifyTool").then((module) => ({ default: module.IdentifyTool })),
  tts: () => import("./tools/TtsTool").then((module) => ({ default: module.TtsTool })),
  lyrics: () => import("./tools/LyricsTool").then((module) => ({ default: module.LyricsTool })),
  mixer: () => import("./tools/MixerTool").then((module) => ({ default: module.MixerTool })),
  pads: () => import("./tools/PadTool").then((module) => ({ default: module.PadTool })),
  rhythm: () => import("./tools/RhythmTool").then((module) => ({ default: module.RhythmTool })),
  video: () => import("./tools/VideoTool").then((module) => ({ default: module.VideoTool })),
  songbook: () => import("./tools/SongbookTool").then((module) => ({ default: module.SongbookTool })),
  ear: () => import("./tools/EarTrainingTool").then((module) => ({ default: module.EarTrainingTool })),
  metronome: () => import("./tools/MetronomeTool").then((module) => ({ default: module.MetronomeTool })),
  progressions: () => import("./tools/ProgressionTool").then((module) => ({ default: module.ProgressionTool })),
  changes: () => import("./tools/ChangesTool").then((module) => ({ default: module.ChangesTool })),
  piano: () => import("./tools/PianoTool").then((module) => ({ default: module.PianoTool })),
  ringtone: () => import("./tools/RingtoneTool").then((module) => ({ default: module.RingtoneTool })),
  speed: () => import("./tools/SpeedTool").then((module) => ({ default: module.SpeedTool })),
  theory: () => import("./tools/TheoryTool").then((module) => ({ default: module.TheoryTool })),
  transcript: () => import("./tools/TranscriptTool").then((module) => ({ default: module.TranscriptTool })),
  tuner: () => import("./tools/TunerTool").then((module) => ({ default: module.TunerTool })),
  vocals: () => import("./tools/VocalsTool").then((module) => ({ default: module.VocalsTool })),
  recorder: () => import("./tools/RecorderTool").then((module) => ({ default: module.RecorderTool })),
  denoise: () => import("./tools/DenoiseTool").then((module) => ({ default: module.DenoiseTool })),
  joiner: () => import("./tools/JoinerTool").then((module) => ({ default: module.JoinerTool })),
  melody: () => import("./tools/MelodyTool").then((module) => ({ default: module.MelodyTool })),
  visualizer: () => import("./tools/VisualizerTool").then((module) => ({ default: module.VisualizerTool })),
  voice: () => import("./tools/VoiceTool").then((module) => ({ default: module.VoiceTool })),
  songcard: () => import("./tools/SongCardTool").then((module) => ({ default: module.SongCardTool })),
  drumkit: () => import("./tools/DrumKitTool").then((module) => ({ default: module.DrumKitTool })),
  speechsong: () => import("./tools/SpeechSongTool").then((module) => ({ default: module.SpeechSongTool })),
  reading: () => import("./tools/NoteReadingTool").then((module) => ({ default: module.NoteReadingTool })),
  chordbook: () => import("./tools/ChordBookTool").then((module) => ({ default: module.ChordBookTool })),
  calculator: () => import("./tools/MusicCalcTool").then((module) => ({ default: module.MusicCalcTool })),
  sing: () => import("./tools/SingTrainerTool").then((module) => ({ default: module.SingTrainerTool })),
  notes: () => import("./tools/TranscriberTool").then((module) => ({ default: module.TranscriberTool })),
};

// A tool's code is fetched as the pointer reaches its name (see lib/warm.ts).
setWarmer((id) => {
  const loaders: Record<string, (() => Promise<unknown>) | undefined> = TOOL_LOADERS;
  void loaders[id]?.().catch(() => undefined);
});

const AnalyzeTool = lazy(TOOL_LOADERS["analyze"]);
const BeatMakerTool = lazy(TOOL_LOADERS["beats"]);
const ChordsTool = lazy(TOOL_LOADERS["chords"]);
const ConvertTool = lazy(TOOL_LOADERS["convert"]);
const IdentifyTool = lazy(TOOL_LOADERS["identify"]);
const TtsTool = lazy(TOOL_LOADERS["tts"]);
const LyricsTool = lazy(TOOL_LOADERS["lyrics"]);
const MixerTool = lazy(TOOL_LOADERS["mixer"]);
const PadTool = lazy(TOOL_LOADERS["pads"]);
const RhythmTool = lazy(TOOL_LOADERS["rhythm"]);
const VideoTool = lazy(TOOL_LOADERS["video"]);
const SongbookTool = lazy(TOOL_LOADERS["songbook"]);
const EarTrainingTool = lazy(TOOL_LOADERS["ear"]);
const MetronomeTool = lazy(TOOL_LOADERS["metronome"]);
const ProgressionTool = lazy(TOOL_LOADERS["progressions"]);
const ChangesTool = lazy(TOOL_LOADERS["changes"]);
const PianoTool = lazy(TOOL_LOADERS["piano"]);
const RingtoneTool = lazy(TOOL_LOADERS["ringtone"]);
const SpeedTool = lazy(TOOL_LOADERS["speed"]);
const TheoryTool = lazy(TOOL_LOADERS["theory"]);
const TranscriptTool = lazy(TOOL_LOADERS["transcript"]);
const TunerTool = lazy(TOOL_LOADERS["tuner"]);
const VocalsTool = lazy(TOOL_LOADERS["vocals"]);
const RecorderTool = lazy(TOOL_LOADERS["recorder"]);
const DenoiseTool = lazy(TOOL_LOADERS["denoise"]);
const JoinerTool = lazy(TOOL_LOADERS["joiner"]);
const MelodyTool = lazy(TOOL_LOADERS["melody"]);
const VisualizerTool = lazy(TOOL_LOADERS["visualizer"]);
const VoiceTool = lazy(TOOL_LOADERS["voice"]);
const SongCardTool = lazy(TOOL_LOADERS["songcard"]);
const DrumKitTool = lazy(TOOL_LOADERS["drumkit"]);
const SpeechSongTool = lazy(TOOL_LOADERS["speechsong"]);
const NoteReadingTool = lazy(TOOL_LOADERS["reading"]);
const ChordBookTool = lazy(TOOL_LOADERS["chordbook"]);
const MusicCalcTool = lazy(TOOL_LOADERS["calculator"]);
const SingTrainerTool = lazy(TOOL_LOADERS["sing"]);

// The transcriber pulls in the engraver and, through it, the biggest slice of
// the bundle. Splitting it out keeps the hub and the lighter tools quick to
// open for someone who never asks for sheet music.
const ASSISTANT_OPEN_KEY = "musictools.assistant.open.v1";

const TranscriberTool = lazy(TOOL_LOADERS["notes"]);

// The admin area is a page one account ever opens; splitting it out keeps it
// out of everybody else's download.
const AdminPanel = lazy(() =>
  import("./components/AdminPanel").then((module) => ({ default: module.AdminPanel })),
);

// The personal area's full page carries the gallery, the charts and the ZIP
// writer; the drawer is enough for a quick look, so the page loads on demand.
const MePage = lazy(() =>
  import("./components/MePage").then((module) => ({ default: module.MePage })),
);

// The credits page explains the rules and holds the private link; it is
// opened now and then, so it loads on demand too.
const CreditsPage = lazy(() =>
  import("./components/CreditsPage").then((module) => ({ default: module.CreditsPage })),
);

/**
 * A saved transcription or piano recording, in the shape the transcriber
 * starts from. Anything that is not a list of notes opens as an empty page
 * rather than crashing the engraver.
 */
function toPendingTranscription(work: SavedWork): PendingTranscription {
  const notes = Array.isArray(work.payload.notes)
    ? (work.payload.notes as unknown[]).filter(
        (note): note is DetectedNote =>
          typeof note === "object" &&
          note !== null &&
          typeof (note as DetectedNote).midi === "number" &&
          typeof (note as DetectedNote).start === "number" &&
          typeof (note as DetectedNote).duration === "number",
      )
    : [];
  return {
    title: work.title,
    notes,
    analysisOffset: Number(work.payload.analysisOffset) || 0,
    settings: normalizeSettings(work.payload.settings as Partial<Settings> | undefined),
  };
}

function WorkspaceApp() {
  const { route, navigate } = useRoute();
  const { user, loading: authLoading } = useAuth();
  const credit = useCredits();
  const theme = useTheme();
  // A saved work the personal area asked a tool to open. The key bumps with
  // every opening so the tool remounts and starts from that work instead of
  // merging it into whatever is on screen; the route it was opened for keeps
  // an old choice from reappearing when the tool is visited on its own.
  const [pending, setPending] = useState<{ key: number; work: SavedWork; route: string } | null>(
    null,
  );
  const [shellError, setShellError] = useState<string | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  // The assistant stays docked across visits once it was left open, on a
  // screen wide enough to hold it beside the page.
  const [assistantOpen, setAssistantOpenState] = useState(() => {
    try {
      return localStorage.getItem(ASSISTANT_OPEN_KEY) === "1" && window.matchMedia("(min-width: 1100px)").matches;
    } catch {
      return false;
    }
  });
  const setAssistantOpen = useCallback((value: boolean | ((open: boolean) => boolean)) => {
    setAssistantOpenState((current) => {
      const next = typeof value === "function" ? value(current) : value;
      try {
        localStorage.setItem(ASSISTANT_OPEN_KEY, next ? "1" : "0");
      } catch {
        // Fine.
      }
      return next;
    });
  }, []);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  // The guided tour, and the page it was opened on: moving to another page ends it.
  const [tourRoute, setTourRoute] = useState<string | null>(null);
  const assistantReady = useIdle(1500);
  const recentToolIds = useRecentTools();
  // Once the page is idle, the code of the tools opened last is fetched, so
  // the next one opens at once instead of waiting on the network.
  useEffect(() => {
    if (!assistantReady) return;
    const loaders: Record<string, (() => Promise<unknown>) | undefined> = TOOL_LOADERS;
    for (const id of recentToolIds.slice(0, 3)) void loaders[id]?.().catch(() => undefined);
    // Only the list at the first quiet moment matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assistantReady]);
  const { accent, setAccent } = useAccent();
  const [paletteWorks, setPaletteWorks] = useState<SavedWork[]>([]);
  const control = useSiteControl();
  const owner = isAdmin(user);

  // A hidden tool is an unknown address to visitors; the owner can still open it.
  const tool = findTool(route) ?? (owner ? findAnyTool(route) : null);
  const shareToken = shareTokenFromRoute(route);
  // The admin area is not a tool: it never appears in the hub, and the page
  // behind the route refuses anybody but the owner — as does the server.
  // `#/admin` and `#/admin/feedback`: the admin area, opened on one of its parts.
  const admin = route === "admin" || route.startsWith("admin/");
  const adminSection = admin ? route.slice(6) || null : null;
  // `#/me` and `#/me/links`: the personal area, opened on one of its tabs.
  const me = route === "me" || route.startsWith("me/");
  const meTab = me ? route.slice(3) || null : null;
  // `#/credits`: the credits, the private link and how it all works.
  const credits = route === "credits";
  // A tool the admin switched off is shown as such, not opened; the owner
  // still gets in, to see that it is really off.
  const toolOff = Boolean(tool && control.disabledTools.includes(tool.id) && !owner);
  // Maintenance closes everything but the door the owner uses to reopen it.
  const closed = control.maintenance && !owner && !admin;
  // A visitor without an account is invited to open one, once a visit, a few
  // seconds in — never over another window, a tour, a closed site, the admin
  // area or beside the invitation a friend's link already brought.
  const signInPrompt = useSignInPrompt({
    paused:
      paletteOpen ||
      shortcutsOpen ||
      appearanceOpen ||
      accountOpen ||
      shareOpen ||
      feedbackOpen ||
      closed ||
      admin ||
      tourRoute !== null ||
      Boolean(credit.invite),
    signedIn: Boolean(user),
    loading: authLoading,
  });
  // Every ten minutes on screen, a request to pass the site on — never over
  // another dialog, a closed site or the admin area.
  const sharePrompt = useSharePrompt({
    paused: paletteOpen || shortcutsOpen || appearanceOpen || accountOpen || signInPrompt.open || closed || admin,
    sharing: shareOpen,
  });
  // Once a visit, after a little while on screen, an invitation to one of the
  // tools that are not only for musicians, taking turns — never to the tool on
  // screen or one that is off, over a dialog, or beside the request to share
  // or a word about credits.
  const creditNotice = Boolean(credit.invite || credit.welcome || credit.empty);
  const toolPromo = useToolPromo({
    paused:
      paletteOpen || shortcutsOpen || appearanceOpen || accountOpen || shareOpen || feedbackOpen || signInPrompt.open || closed || admin || sharePrompt.open || creditNotice,
    current: tool?.id ?? null,
    disabledTools: control.disabledTools,
  });

  // An unknown hash — a stale bookmark, a typo — lands on the hub rather
  // than an empty page. Replacing, not pushing: a pushed entry left Back on
  // the bad address, which pushed home again, so Back could never leave.
  useEffect(() => {
    if (route !== "home" && !tool && !shareToken && !admin && !me && !credits) navigate("home", { replace: true });
  }, [admin, credits, me, navigate, route, shareToken, tool]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [route]);

  // The tools opened last come back on the home page and in the palette.
  useEffect(() => {
    if (tool) recordToolVisit(tool.id);
  }, [tool]);

  // "?" anywhere outside a text field opens the shortcuts sheet; Ctrl+J,
  // from anywhere, shows or hides the assistant.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && (event.key === "j" || event.key === "J" || event.code === "KeyJ")) {
        event.preventDefault();
        setAssistantOpen((open) => !open);
        return;
      }
      if (event.key !== "?" || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) return;
      event.preventDefault();
      setShortcutsOpen((open) => !open);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setAssistantOpen]);

  // What the site counts about itself: which page was opened and for how
  // long. The route is all it is told — never what was done there.
  useEffect(() => startAnalytics(), []);
  useEffect(() => {
    setSignedIn(Boolean(user));
  }, [user]);
  useEffect(() => {
    const page = shareToken ? "share" : route;
    trackView(page);
    const opened = Date.now();
    return () => trackLeave(page, (Date.now() - opened) / 1000);
  }, [route, shareToken]);

  const openPalette = useCallback(() => {
    setPaletteOpen(true);
    void listWorks(user?.id ?? null)
      .then((list) => setPaletteWorks(list.slice(0, 60)))
      .catch(() => setPaletteWorks([]));
  }, [user]);
  useCommandKey(openPalette);
  // "/" anywhere outside a text field opens the search too, as on most sites
  // (on a Hebrew layout the same key types ".", so the key's place counts).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      if (event.key !== "/" && event.code !== "Slash") return;
      const target = event.target as HTMLElement | null;
      if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      openPalette();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openPalette]);
  const closeShortcuts = useCallback(() => setShortcutsOpen(false), []);
  const closeAppearance = useCallback(() => setAppearanceOpen(false), []);
  const closeShare = useCallback(() => setShareOpen(false), []);
  const closeFeedback = useCallback(() => setFeedbackOpen(false), []);
  const openTour = useCallback(() => {
    setPaletteOpen(false);
    setShortcutsOpen(false);
    setAccountOpen(false);
    setTourRoute(route);
  }, [route]);
  const closeTour = useCallback(() => setTourRoute(null), []);
  const openFeedback = useCallback(() => setFeedbackOpen(true), []);

  // Signing in uploads whatever this device saved while signed out, so the
  // personal area is complete on the first visit rather than after one.
  useEffect(() => {
    if (!user) return;
    void syncLocalWorks(user.id).catch(() => undefined);
  }, [user]);

  const go = useCallback(
    (next: string) =>
      turnPage(() => {
        setPending(null);
        navigate(next);
      }),
    [navigate],
  );

  const openWork = useCallback(
    (work: SavedWork) => {
      const target = KIND_TOOL[work.kind];
      setAccountOpen(false);
      turnPage(() => {
        setPending((current) => ({ key: (current?.key ?? 0) + 1, work, route: target }));
        navigate(target);
      });
    },
    [navigate],
  );

  // What the assistant may do on the site itself, from any page.
  useAssistantTool("site", {
    state: () =>
      `האתר: הגולש ${user ? "מחובר לחשבון" : "לא מחובר (בלי חשבון אין שמירה לענן ואין שירותי שרת)"}; העמוד הפתוח: ${tool ? `${tool.title} (${tool.id})` : credits ? "דף הקרדיטים והזמנת חברים" : "דף הבית עם כל הכלים"}; ערכת נושא: ${theme.preference}; שפת הממשק: ${langForModel()} (ענה בשפה הזאת); צבע: ${accent.hue === null ? "ברירת מחדל" : ACCENT_CHOICES.find((item) => item.hue === accent.hue)?.label ?? accent.hue}${accent.everywhere ? " בכל הכלים" : ""}; האזור האישי ${accountOpen ? "פתוח" : "סגור"}${credit.status ? `; קרדיטים זמינים: ${balanceOf(credit.status)} (${credit.status.dailyLeft} מהקצבה היומית ו־${credit.status.bonus} בונוס)` : ""}.`,
    handlers: {
      "credits.open": () => {
        go("credits");
        return { ok: true, message: "דף הקרדיטים נפתח" };
      },
      "credits.read": () => {
        const { rules, status } = credit;
        const prices = Object.entries(rules.prices).map(([key, price]) => `${key}=${price}`).join(", ");
        if (!status) {
          return {
            ok: true,
            message: user ? "הקרדיטים עוד נטענים" : "הגולש לא מחובר: קרדיטים וקישור אישי ניתנים אחרי התחברות",
            data: { signedIn: Boolean(user), rules: { daily: rules.daily, signupBonus: rules.signupBonus, friendDaily: rules.friendDaily, friendDailyMax: rules.friendDailyMax, welcomeBonus: rules.welcomeBonus, visitBonus: rules.visitBonus, visitDailyMax: rules.visitDailyMax, prices } },
          };
        }
        return {
          ok: true,
          message: `${balanceOf(status)} קרדיטים זמינים`,
          data: {
            available: balanceOf(status),
            dailyLeft: status.dailyLeft,
            dailyAllowance: status.allowance,
            bonus: status.bonus,
            renewsIn: untilReset(status.resetsAt),
            friendsJoined: status.friends,
            linkVisits: status.visits,
            earned: status.earned,
            privateLink: referralLink(status.code),
            prices,
          },
        };
      },
      navigate: ({ tool: target }) => {
        const id = String(target);
        if (id === "home") {
          go("home");
          return { ok: true, message: "דף הבית נפתח" };
        }
        const found = findTool(id);
        if (!found) return { ok: false, message: `אין כלי בשם ${id}` };
        go(found.id);
        return { ok: true, message: `${found.title} נפתח` };
      },
      "account.open": () => {
        setAccountOpen(true);
        return { ok: true, message: "האזור האישי נפתח" };
      },
      "account.close": () => {
        setAccountOpen(false);
        return { ok: true, message: "האזור האישי נסגר" };
      },
      "theme.color": ({ color, everywhere }) => {
        if (color === "default") {
          setAccent({ hue: null, everywhere: false });
          return { ok: true, message: "הצבע חזר לברירת המחדל" };
        }
        const found = ACCENT_CHOICES.find((item) => item.label === color || String(item.hue) === String(color));
        if (!found) return { ok: false, message: `הצבעים: ${ACCENT_CHOICES.map((item) => item.label).join(", ")} או default` };
        setAccent({ hue: found.hue, everywhere: Boolean(everywhere) });
        return { ok: true, message: `צבע האתר: ${found.label}${everywhere ? ", בכל הכלים" : ""}` };
      },
      "theme.set": ({ theme: choice }) => {
        theme.setPreference(choice as ThemePreference);
        return { ok: true, message: choice === "dark" ? "ערכת נושא כהה" : choice === "light" ? "ערכת נושא בהירה" : "ערכת נושא לפי המערכת" };
      },
      "works.list": async ({ kind, query, limit }) => {
        const all = await listWorks(user?.id ?? null);
        const needle = typeof query === "string" ? query.trim().toLowerCase() : "";
        const items = all
          .filter((work) => (!kind || work.kind === kind) && (!needle || `${work.title} ${work.sourceName ?? ""} ${KIND_LABELS[work.kind]}`.toLowerCase().includes(needle)))
          .slice(0, Math.max(1, Math.min(60, Number(limit) || 25)));
        return {
          ok: true,
          message: all.length ? `${items.length} מתוך ${all.length} עבודות שמורות` : "עדיין אין עבודות שמורות",
          data: {
            total: all.length,
            items: items.map((work) => ({
              id: work.id,
              kind: work.kind,
              kindLabel: KIND_LABELS[work.kind],
              title: work.title,
              description: describeWork(work),
              createdAt: work.createdAt.slice(0, 16),
              hasFile: Boolean(work.fileName),
            })),
          },
        };
      },
      "works.open": async ({ id }) => {
        const work = (await listWorks(user?.id ?? null)).find((item) => item.id === id);
        if (!work) return { ok: false, message: "לא נמצאה עבודה עם המזהה הזה; works.list נותן את המזהים" };
        openWork(work);
        return { ok: true, message: `„${work.title}” נפתח ב${findTool(KIND_TOOL[work.kind])?.title ?? "כלי"}` };
      },
      "works.rename": async ({ id, title }) => {
        const work = (await listWorks(user?.id ?? null)).find((item) => item.id === id);
        if (!work) return { ok: false, message: "לא נמצאה עבודה עם המזהה הזה" };
        await renameWork(work, String(title), user?.id ?? null);
        return { ok: true, message: `השם שונה ל„${String(title).trim().slice(0, 120)}”` };
      },
      "works.delete": async ({ id }) => {
        const work = (await listWorks(user?.id ?? null)).find((item) => item.id === id);
        if (!work) return { ok: false, message: "לא נמצאה עבודה עם המזהה הזה" };
        // Through the recycle bin, like a delete in the personal area.
        pushToTrash(work, user?.id ?? null);
        try {
          await deleteWork(work, user?.id ?? null);
        } catch (caught) {
          removeFromTrash(work.id, user?.id ?? null);
          throw caught;
        }
        return { ok: true, message: `„${work.title}” עבר לסל המיחזור ל־${TRASH_DAYS} ימים` };
      },
      "works.link": async ({ id }) => {
        const work = (await listWorks(user?.id ?? null)).find((item) => item.id === id);
        if (!work) return { ok: false, message: "לא נמצאה עבודה עם המזהה הזה" };
        if (!user || work.localOnly) return { ok: false, message: "קישור ציבורי אפשרי רק לעבודה שעלתה לפרופיל של חשבון מחובר" };
        const url = await createShare(work);
        return { ok: true, message: "נוצר קישור ציבורי", data: { url } };
      },
    },
  });

  const commands = useMemo<CommandItem[]>(() => {
    const items: CommandItem[] = [
      { id: "page:home", label: "דף הבית", group: "דפים", icon: <House size={15} />, run: () => go("home") },
      { id: "page:me", label: "האזור האישי", hint: "הגלריה, התובנות, הקבצים והקישורים", group: "דפים", icon: <UserRound size={15} />, run: () => go("me") },
      { id: "page:tour", label: "הסבר: סיור בעמוד הזה", hint: "מה יש כאן ואיך משתמשים בזה, צעד אחרי צעד", group: "דפים", icon: <RouteIcon size={15} />, keywords: "הסבר סיור מדריך עזרה הדרכה איך tour help guide", run: openTour },
      { id: "page:shortcuts", label: "קיצורי מקלדת", hint: "או ? מכל מקום", group: "דפים", icon: <Keyboard size={15} />, run: () => setShortcutsOpen(true) },
      { id: "page:appearance", label: "מראה וצבעים", hint: "בהיר או כהה, וצבע האתר", group: "דפים", icon: <Palette size={15} />, run: () => setAppearanceOpen(true) },
      { id: "page:share", label: "שיתוף האתר", hint: "קישור לחברים, בוואטסאפ או בכל מקום", group: "דפים", icon: <Share2 size={15} />, run: () => setShareOpen(true) },
      { id: "page:credits", label: "קרדיטים והזמנת חברים", hint: "היתרה, הקישור האישי ואיך מקבלים עוד", group: "דפים", icon: <Zap size={15} />, keywords: "קרדיטים קישור הזמנה חברים בונוס credits invite referral", run: () => go("credits") },
      { id: "page:feedback", label: "משוב והצעות", hint: "בעיה, רעיון או כל דבר אחר", group: "דפים", icon: <MessageSquareText size={15} />, run: () => setFeedbackOpen(true) },
    ];
    if (owner) {
      items.push({ id: "page:admin", label: "אזור ניהול", group: "דפים", icon: <Wrench size={15} />, run: () => go("admin") });
      for (const part of ADMIN_SECTIONS) {
        if (part.id === "overview") continue;
        items.push({
          id: `page:admin/${part.id}`,
          label: `אזור ניהול: ${part.label}`,
          hint: part.lead,
          group: "דפים",
          icon: <Wrench size={15} />,
          run: () => go(`admin/${part.id}`),
        });
      }
    }
    for (const item of TOOLS) {
      const Icon = item.icon;
      items.push({
        id: `tool:${item.id}`,
        label: item.title,
        hint: item.tagline,
        group: "כלים",
        icon: <Icon size={15} />,
        keywords: item.tags.join(" "),
        run: () => go(item.id),
      });
    }
    for (const work of paletteWorks) {
      items.push({
        id: `work:${work.id}`,
        label: work.title,
        hint: `${KIND_LABELS[work.kind]} · ${describeWork(work)}`,
        group: "מה ששמרת",
        icon: <Sparkles size={15} />,
        run: () => openWork(work),
      });
    }
    return items;
  }, [go, openTour, openWork, owner, paletteWorks]);

  const opened = pending && pending.route === route ? pending : null;
  const initialFor = (kind: SavedWork["kind"]) =>
    opened && opened.work.kind === kind ? opened.work : null;
  // Each tool remounts when a new work is opened for it, and otherwise keeps
  // its state across renders.
  const keyFor = (kind: SavedWork["kind"]) => (opened && initialFor(kind) ? opened.key : 0);

  // A tool renders only when the site is open and the tool is switched on.
  const shown = tool && !closed && !toolOff ? tool.id : null;
  // A tab of a tool that brings several together is shown under that tool's
  // name, colour and place in the menu; the tab itself is the tool it was.
  const pageTool = tool ? pageToolOf(tool) : null;
  const loading = (label: string) => (
    <div className="tool-loading" role="status">
      <span className="brand-mark">
        <LogoGlyph />
      </span>
      {label}
    </div>
  );

  const home = !closed && !tool && !shareToken && !admin && !me && !credits;

  // The request to share the site, and the invitation or piece of news that is
  // up. Floating on the site's other pages; on a tool's page they would lie on the
  // tool's controls and on the home page on its opening words, so there they have
  // a place of their own: under the tool, and under the hero. In the personal
  // area, full of buttons, they close the page.
  const invitations = (
    <>
      {sharePrompt.open && (
        <SharePrompt
          onMore={() => {
            sharePrompt.close();
            setShareOpen(true);
          }}
          onClose={sharePrompt.close}
        />
      )}
      {toolPromo.promo && (
        <ToolPromo
          promo={toolPromo.promo}
          onOpen={() => {
            const target = toolPromo.accept();
            if (target === ASSISTANT_TARGET) setAssistantOpen(true);
            else if (target) go(target);
          }}
          onClose={toolPromo.dismiss}
        />
      )}
    </>
  );

  return (
    <AppShell
      route={route}
      tool={pageTool}
      pageTitle={admin ? "אזור ניהול" : me ? "האזור האישי" : credits ? "קרדיטים והזמנת חברים" : shareToken ? "עבודה משותפת" : null}
      account={accountOpen}
      owner={owner}
      disabledTools={control.disabledTools}
      themePreference={theme.preference}
      onOpenAppearance={() => setAppearanceOpen(true)}
      onNavigate={go}
      onOpenAccount={() => setAccountOpen(true)}
      onOpenPalette={openPalette}
      onOpenShortcuts={() => setShortcutsOpen(true)}
      onOpenShare={() => setShareOpen(true)}
      onOpenFeedback={openFeedback}
      onOpenCredits={() => go("credits")}
      onOpenTour={openTour}
      touring={tourRoute === route}
      assistantOpen={assistantOpen}
      onToggleAssistant={() => setAssistantOpen((open) => !open)}
    >
      <AccountDrawer
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        onOpenWork={openWork}
        onOpenPage={() => {
          setAccountOpen(false);
          go("me");
        }}
        onOpenAdmin={owner ? () => {
          setAccountOpen(false);
          go("admin");
        } : null}
        onOpenCredits={() => {
          setAccountOpen(false);
          go("credits");
        }}
        onSignInError={setShellError}
      />

      <CommandPalette open={paletteOpen} items={commands} onClose={() => setPaletteOpen(false)} />
      <ShortcutsDialog open={shortcutsOpen} onClose={closeShortcuts} />
      {!shareToken && !admin && (
        <WhatsNew paused={paletteOpen || shortcutsOpen || appearanceOpen || accountOpen || shareOpen || feedbackOpen || signInPrompt.open || sharePrompt.open || tourRoute !== null} />
      )}
      {!admin && <WorkWatch />}
      {!shareToken && !admin && <GlobalDrop current={tool && !toolOff ? tool.id : null} disabledTools={control.disabledTools} />}
      <AppearanceDialog
        open={appearanceOpen}
        onClose={closeAppearance}
        preference={theme.preference}
        onPreference={theme.setPreference}
        accent={accent}
        onAccent={setAccent}
      />
      <ShareSiteDialog open={shareOpen} onClose={closeShare} onOpenCredits={() => go("credits")} />
      <FeedbackDialog open={feedbackOpen} page={route.slice(0, 40)} onClose={closeFeedback} />
      <SignInPrompt open={signInPrompt.open} onClose={signInPrompt.close} />
      {tourRoute === route && (
        <Suspense fallback={null}>
          <TourLayer key={route} route={route} tool={tool} onClose={closeTour} />
        </Suspense>
      )}

      {control.banner && !closed && (
        <p
          className={`site-banner is-${control.bannerKind} notice notice-${control.bannerKind === "warn" ? "warning" : control.bannerKind === "good" ? "success" : "info"}`}
          role="status"
        >
          <Info size={16} aria-hidden="true" /> {control.banner}
        </p>
      )}

      {(assistantReady || assistantOpen) && (
        <Suspense fallback={null}>
          <AiAssistant
            open={assistantOpen}
            onOpen={() => setAssistantOpen(true)}
            onClose={() => setAssistantOpen(false)}
            toolId={tool?.id ?? null}
            toolTitle={tool?.title ?? null}
          />
        </Suspense>
      )}

      <AppNotices>
        <CreditNotices onOpenCredits={() => go("credits")} onSignInError={setShellError} />
        {!(shown && pageTool) && !home && !(me && !closed) && invitations}
      </AppNotices>

      {shellError && (
        <div className="shell-error error-message" role="alert">
          {shellError}
          <button type="button" className="link-button" onClick={() => setShellError(null)}>
            סגור
          </button>
        </div>
      )}

      {/* A page that fails to render — or whose code did not arrive — says so
          here, and the sidebar and the rest of the site keep working. */}
      <ErrorBoundary resetKey={route} onHome={route === "home" ? undefined : () => go("home")}>
        {closed ? (
          <div className="site-closed" role="status">
            <span className="brand-mark">
              <PowerOff size={22} />
            </span>
            <h1>האתר בתחזוקה</h1>
            <p>{control.maintenanceMessage ?? "חוזרים בעוד כמה דקות. תודה על הסבלנות."}</p>
          </div>
        ) : null}
        {!closed && shareToken && <SharePage token={shareToken} onHome={() => go("home")} />}
        {!closed && me && (
          <Suspense fallback={loading("טוען את האזור האישי…")}>
            <MePage
              onOpenWork={openWork}
              onOpenAdmin={owner ? () => go("admin") : null}
              onOpenCredits={() => go("credits")}
              onHome={() => go("home")}
              onSignInError={setShellError}
              initialTab={meTab}
              appearance={{ preference: theme.preference, onPreference: theme.setPreference, accent, onAccent: setAccent }}
              invitations={invitations}
            />
          </Suspense>
        )}
        {!closed && credits && (
          <Suspense fallback={loading("טוען את הקרדיטים…")}>
            <CreditsPage onOpen={go} onSignInError={setShellError} />
          </Suspense>
        )}
        {toolOff && tool && (
          <div className="site-closed is-tool" role="status">
            <span className="brand-mark">
              <CircleSlash size={22} />
            </span>
            <h1>{tool.title} מכובה זמנית</h1>
            <p>הכלי הזה כבוי כרגע — בדרך כלל כי שירות שהוא נשען עליו לא זמין. שאר הכלים פתוחים.</p>
            <button type="button" className="btn btn-secondary btn-md" onClick={() => go("home")}>
              לכל הכלים
            </button>
          </div>
        )}
        {admin && (
          <Suspense fallback={loading("טוען את אזור הניהול…")}>
            <AdminPanel
              section={adminSection}
              // Moving between the parts replaces the address rather than
              // stacking it, so Back leaves the admin area in one step.
              onSection={(id) => navigate(id === "overview" ? "admin" : `admin/${id}`, { replace: true })}
              onHome={() => go("home")}
            />
          </Suspense>
        )}
        {home && (
          <Home onOpen={go} onOpenWork={openWork} disabledTools={control.disabledTools} onFeedback={openFeedback} onOpenPalette={openPalette} invitations={invitations} />
        )}
        {/* Every tool page is framed alike: the masthead from the registry, the
            family's tabs, the tool's own body, and the foot (carrying the file
            on, the next tools, the video and the site's footer). */}
        {shown && pageTool && (
          <ToolFrame tool={pageTool} current={shown} onOpen={go} onFeedback={openFeedback} disabledTools={control.disabledTools} invitations={invitations}>
            {shown === "notes" && (
              <Suspense fallback={loading("טוען את מנוע התווים…")}>
                <TranscriberTool
                  key={opened && (opened.work.kind === "notes" || opened.work.kind === "piano") ? opened.key : 0}
                  initial={
                    opened && (opened.work.kind === "notes" || opened.work.kind === "piano")
                      ? toPendingTranscription(opened.work)
                      : null
                  }
                />
              </Suspense>
            )}
            <Suspense fallback={shown && shown !== "notes" ? loading("טוען את הכלי…") : null}>
              {shown === "ringtone" && <RingtoneTool />}
              {shown === "vocals" && <VocalsTool key={keyFor("vocals")} initial={initialFor("vocals")} />}
              {shown === "speed" && <SpeedTool key={keyFor("speed")} initial={initialFor("speed")} />}
              {shown === "metronome" && <MetronomeTool key={keyFor("metronome")} initial={initialFor("metronome")} />}
              {shown === "tuner" && <TunerTool key={keyFor("tuner")} initial={initialFor("tuner")} />}
              {shown === "piano" && <PianoTool />}
              {shown === "ear" && <EarTrainingTool key={keyFor("ear")} initial={initialFor("ear")} />}
              {shown === "analyze" && <AnalyzeTool key={keyFor("analysis")} initial={initialFor("analysis")} />}
              {shown === "tts" && <TtsTool key={keyFor("tts")} initial={initialFor("tts")} />}
              {shown === "identify" && <IdentifyTool key={keyFor("identify")} initial={initialFor("identify")} />}
              {shown === "lyrics" && <LyricsTool key={keyFor("lyrics")} initial={initialFor("lyrics")} />}
              {shown === "rhythm" && <RhythmTool key={keyFor("rhythm")} initial={initialFor("rhythm")} />}
              {shown === "mixer" && <MixerTool key={keyFor("mix")} initial={initialFor("mix")} />}
              {shown === "pads" && <PadTool />}
              {shown === "convert" && <ConvertTool key={keyFor("convert")} initial={initialFor("convert")} />}
              {shown === "video" && <VideoTool />}
              {shown === "chords" && <ChordsTool key={keyFor("chords")} initial={initialFor("chords")} />}
              {shown === "songbook" && <SongbookTool key={keyFor("song")} initial={initialFor("song")} />}
              {shown === "transcript" && <TranscriptTool key={keyFor("transcript")} initial={initialFor("transcript")} />}
              {shown === "beats" && <BeatMakerTool />}
              {shown === "theory" && <TheoryTool />}
              {shown === "progressions" && <ProgressionTool />}
              {shown === "changes" && <ChangesTool />}
              {shown === "recorder" && <RecorderTool />}
              {shown === "denoise" && <DenoiseTool />}
              {shown === "joiner" && <JoinerTool />}
              {shown === "melody" && <MelodyTool />}
              {shown === "visualizer" && <VisualizerTool />}
              {shown === "voice" && <VoiceTool />}
              {shown === "songcard" && <SongCardTool />}
              {shown === "drumkit" && <DrumKitTool />}
              {shown === "speechsong" && <SpeechSongTool />}
              {shown === "reading" && <NoteReadingTool />}
              {shown === "chordbook" && <ChordBookTool />}
              {shown === "calculator" && <MusicCalcTool />}
              {shown === "sing" && <SingTrainerTool />}
            </Suspense>
          </ToolFrame>
        )}

        {/* A tool that is off (or a closed site on a tool's address) still ends on the footer. */}
        {tool && !shown && <SiteFooter onOpen={go} onFeedback={openFeedback} />}
      </ErrorBoundary>
    </AppShell>
  );
}

// The studio paints at once: who is signed in comes from the session this
// browser keeps (see lib/auth.tsx), not from waiting on the client library.
export default function App() {
  return <><WorkspaceApp /><DriveUploadPanel /></>;
}
