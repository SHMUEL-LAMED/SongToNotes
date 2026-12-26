import { BackToTop } from "./BackToTop";
import {
  ChevronLeft,
  Cloud,
  Ellipsis,
  Guitar,
  House,
  Keyboard,
  LayoutGrid,
  LockKeyhole,
  Menu,
  MessageSquareText,
  PanelRightClose,
  PanelRightOpen,
  Route as RouteIcon,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
  UserRound,
  X,
  Zap,
} from "lucide-react";
import { Suspense, lazy, useCallback, useEffect, useRef, useState, type CSSProperties, type PropsWithChildren, type ReactNode } from "react";
import { useAuth } from "../lib/auth";
import { strumNotes } from "../lib/pluck";
import { useFavorites, useRecentTools } from "../lib/prefs";
import { useRail } from "../lib/rail";
import type { ThemePreference } from "../lib/theme";
import { CATEGORY_LABELS, MENU_GROUPS, STRINGS, findTool, menuGroupLabel, stringOf, type ToolDefinition } from "../lib/tools";
import { setTuning, useTuning } from "../lib/tuning";
import { DESKTOP_QUERY, PHONE_QUERY, useMediaQuery } from "../lib/useMediaQuery";
import { warmTool } from "../lib/warm";
import { CreditsPill } from "./CreditsPill";
import { LogoGlyph } from "./Logo";
import type { PocketStatus } from "./Pocket";
import { DeskChip } from "./SendFile";
import { ringAll, ringString } from "../lib/ring";
import { Strings } from "./Strings";
import { ThemeToggle } from "./ThemeToggle";

const Pocket = lazy(() => import("./Pocket").then((module) => ({ default: module.Pocket })));

type Props = PropsWithChildren<{
  route: string;
  tool: ToolDefinition | null;
  /** The name of a page that is not a tool — the personal area, the admin area. */
  pageTitle?: string | null;
  /** True while the personal-area drawer is open over the page. */
  account?: boolean;
  owner: boolean;
  disabledTools: string[];
  themePreference: ThemePreference;
  onOpenAppearance: () => void;
  onNavigate: (route: string) => void;
  onOpenAccount: () => void;
  onOpenPalette: () => void;
  onOpenShortcuts: () => void;
  onOpenShare: () => void;
  /** The feedback form: a problem, an idea, anything. */
  onOpenFeedback: () => void;
  /** The page about credits and the private link. */
  onOpenCredits: () => void;
  /** The guided tour of the page on screen. */
  onOpenTour: () => void;
  /** True while that tour is running. */
  touring?: boolean;
  /** Whether the assistant is open: the phone's tab bar shows and toggles it. */
  assistantOpen?: boolean;
  /** Shows or hides the assistant, from the phone's tab bar (the floating launcher is not drawn there). */
  onToggleAssistant?: () => void;
}>;

/** What can take the keyboard inside the drawer, for keeping Tab inside it. */
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The brand's own hue, for the rows that belong to no tool (home, personal area, credits). */
const BRAND_HUE = { "--accent-hue": "var(--brand-hue, 101)" } as CSSProperties;

/** Where the five strings run along the neck, as shares of its width. */
const NECK = [0.18, 0.34, 0.5, 0.66, 0.82];
const EVEN = [0.12, 0.31, 0.5, 0.69, 0.88];

/** How long a pointer rests on a string before its tools open, and how long they wait for it to come back, in ms. */
const HOVER_OPEN = 110;
const HOVER_CLOSE = 260;

/** The timer that opens and closes a band under a resting mouse; there is one rail on the page. */
const hover: { current: number | null } = { current: null };

/**
 * The frame every page shares: the neck of the instrument. On a desktop it
 * is a narrow strip down the side with the five strings running along it, a
 * notehead on each one; resting on a notehead, or pressing it, opens that
 * string's tools in a band of its colour. It unfolds to a list of everything
 * (Ctrl+B, remembered). Between 720 and 1120 that list is a drawer opened
 * from the top bar; on a phone a tab bar sits at the bottom and the list
 * rises from it as a sheet. The top bar says where you are and carries what
 * works from anywhere. Tool pages set their hue here, so every component
 * inside takes on the tool's colour.
 *
 * What lives in two places at different widths — the search, the theme
 * button, the favourite star, the assistant's way in — is rendered in one of
 * them, chosen by the width, never hidden with CSS: the tours and the tests
 * look each one up and must find exactly one.
 */
export function AppShell({
  route,
  tool,
  pageTitle = null,
  account = false,
  owner,
  disabledTools,
  themePreference,
  onOpenAppearance,
  onNavigate,
  onOpenAccount,
  onOpenPalette,
  onOpenShortcuts,
  onOpenShare,
  onOpenFeedback,
  onOpenCredits,
  onOpenTour,
  touring = false,
  assistantOpen = false,
  onToggleAssistant,
  children,
}: Props) {
  const { user, profile } = useAuth();
  const { favorites, toggle, isFavorite } = useFavorites();
  const recent = useRecentTools();
  const tuning = useTuning();
  const contentRef = useRef<HTMLDivElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [scrolled, setScrolled] = useState(() => window.scrollY > 8);
  const desktop = useMediaQuery(DESKTOP_QUERY, true);
  const phone = useMediaQuery(PHONE_QUERY);
  const [railChoice, setRail] = useRail();
  // The rail is a desktop thing; the drawer and the sheet are always full.
  const rail = desktop && railChoice;
  const overlay = !desktop;
  const drawerOpen = overlay && navOpen;

  // The band open beside the neck: a string's tools, "שלי", or "עוד".
  // `held` is one that was pressed open, which leaving with the pointer does not close.
  const [flyout, setFlyout] = useState<{ id: string; held: boolean } | null>(null);
  const [pocket, setPocket] = useState<{ open: boolean; asked: boolean }>({ open: false, asked: false });
  const [status, setStatus] = useState<PocketStatus>({ beat: null, left: null });
  const closePocket = useCallback(() => setPocket({ open: false, asked: true }), []);

  // Grown to a desktop with the drawer open: the sidebar is in the page now,
  // and the drawer should not be waiting when the window shrinks again.
  const [wasDesktop, setWasDesktop] = useState(desktop);
  if (wasDesktop !== desktop) {
    setWasDesktop(desktop);
    setNavOpen(false);
    setFlyout(null);
  }

  useEffect(() => {
    const name = tool?.title ?? pageTitle;
    document.title = name ? `${name} — כלי מוזיקה` : "כלי מוזיקה — הסטודיו המוזיקלי שלך בדפדפן";
  }, [pageTitle, tool]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Ctrl+B (⌘B) folds the desktop sidebar to its rail and back. By the key's
  // place as well as its letter: on a Hebrew layout B types "נ".
  useEffect(() => {
    if (!desktop) return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      if (event.key !== "b" && event.key !== "B" && event.code !== "KeyB") return;
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable) return;
      event.preventDefault();
      setRail((value) => !value);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [desktop, setRail]);

  const settle = () => {
    if (hover.current !== null) window.clearTimeout(hover.current);
    hover.current = null;
  };
  useEffect(() => settle, []);

  // The open band closes on Esc (the focus goes back to its notehead) and on
  // a press anywhere else.
  const openId = flyout?.id ?? null;
  useEffect(() => {
    if (!openId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.activeElement?.closest(".flyout")) document.getElementById(`string-${openId}`)?.focus();
      setFlyout(null);
    };
    const onPointer = (event: PointerEvent) => {
      if (!(event.target instanceof Element && event.target.closest(".sidebar"))) setFlyout(null);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [openId]);

  // The drawer (and the phone's sheet) is a modal: the page under it does not
  // scroll, Tab stays inside it, Esc and the scrim close it, and focus goes
  // back to whatever opened it. It opens on its search, the first thing in it.
  useEffect(() => {
    if (!drawerOpen) return;
    const panel = sidebarRef.current;
    if (!panel) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = window.setTimeout(() => {
      (panel.querySelector<HTMLElement>(".sidebar-search") ?? panel.querySelector<HTMLElement>(FOCUSABLE))?.focus({ preventScroll: true });
    }, 0);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setNavOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((item) => item.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const inside = panel.contains(document.activeElement);
      if (event.shiftKey && (!inside || document.activeElement === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (!inside || document.activeElement === last)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = overflow;
      if (before?.isConnected && panel.contains(document.activeElement)) before.focus({ preventScroll: true });
    };
  }, [drawerOpen]);

  const go = (next: string) => {
    settle();
    setNavOpen(false);
    setFlyout(null);
    onNavigate(next);
  };
  const openPalette = () => {
    setNavOpen(false);
    setFlyout(null);
    onOpenPalette();
  };
  const closeThen = (action: () => void) => () => {
    setNavOpen(false);
    setFlyout(null);
    action();
  };

  const me = route === "me" || route.startsWith("me/");
  const home = route === "home";
  const credits = route === "credits";
  const pinned = favorites.map(findTool).filter((item): item is ToolDefinition => Boolean(item));
  const lately = recent
    .map(findTool)
    .filter((item): item is ToolDefinition => Boolean(item) && !favorites.includes(item!.id))
    .slice(0, 6);
  const here = tool ? (stringOf(tool.id)?.id ?? null) : null;
  const favorite = tool ? isFavorite(tool.id) : false;
  const firstName = user ? profile?.full_name?.split(" ")[0] || "הפרופיל שלי" : "האזור האישי";

  /** A row of the sidebar: the LED in the row's hue, the icon, the name; on the rail the name is for readers and the tooltip. */
  const navButton = ({
    key,
    label,
    icon,
    current,
    off = false,
    hint,
    hue,
    onClick,
    badge,
    warm,
    pageCurrent = true,
  }: {
    key: string;
    label: string;
    icon: ReactNode;
    current: boolean;
    off?: boolean;
    hint?: string;
    hue?: number;
    onClick: () => void;
    badge?: boolean;
    /** The tool behind the row, whose code is fetched as the pointer arrives. */
    warm?: string;
    /** The admin row is highlighted but never announced as the page. */
    pageCurrent?: boolean;
  }) => (
    <li key={key}>
      <button
        type="button"
        className={`nav-item${current ? " is-current" : ""}${off ? " is-off" : ""}`}
        style={hue === undefined ? BRAND_HUE : ({ "--accent-hue": hue } as CSSProperties)}
        aria-current={current && pageCurrent ? "page" : undefined}
        onClick={onClick}
        onPointerEnter={warm ? () => warmTool(warm) : undefined}
        title={hint}
      >
        <span className="nav-led" aria-hidden="true" />
        <span className="nav-icon" aria-hidden="true">
          {icon}
        </span>
        <span className="nav-label">{label}</span>
        {badge && <span className="nav-badge">חדש</span>}
      </button>
    </li>
  );

  const toolItem = (item: ToolDefinition, keyPrefix = "") => {
    const Icon = item.icon;
    return navButton({
      key: `${keyPrefix}${item.id}`,
      label: item.title,
      icon: <Icon size={18} />,
      // A tab of a family lights its family's row: `tool` is the page tool.
      current: tool?.id === item.id,
      off: disabledTools.includes(item.id) && !owner,
      hint: item.tagline,
      hue: item.hue,
      onClick: () => go(item.id),
      badge: item.badge === "חדש",
      warm: item.id,
    });
  };

  /** A notehead on the neck and, when it is open, the band of what it holds. */
  const neckKey = ({ id, label, face, current = false, title, band }: { id: string; label: string; face: ReactNode; current?: boolean; title: string; band: ReactNode }) => {
    const open = openId === id;
    const string = STRINGS.some((item) => item.id === id);
    const show = (held: boolean) => {
      settle();
      if (!open && string) ringString(id);
      setFlyout({ id, held });
    };
    return (
      <li
        key={id}
        className={`neck-item${string ? " is-string" : ""}`}
        data-string={string ? id : undefined}
        onPointerEnter={(event) => {
          if (event.pointerType !== "mouse") return;
          settle();
          if (!open) hover.current = window.setTimeout(() => show(false), HOVER_OPEN);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType !== "mouse") return;
          settle();
          if (open && !flyout?.held) hover.current = window.setTimeout(() => setFlyout((now) => (now?.id === id && !now.held ? null : now)), HOVER_CLOSE);
        }}
        onBlur={(event) => {
          // Tabbed out of the band and its notehead: it closes behind.
          if (open && event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setFlyout(null);
        }}
      >
        <button
          type="button"
          id={`string-${id}`}
          className={`string-key${current ? " is-current" : ""}${open ? " is-open" : ""}`}
          aria-expanded={open}
          aria-controls={open ? `flyout-${id}` : undefined}
          aria-label={title}
          onClick={() => (open && flyout?.held ? setFlyout(null) : show(true))}
        >
          <span className="string-head">
            <span>{face}</span>
          </span>
          {!string && <span className="string-word">{label}</span>}
        </button>
        {open && (
          <div className="flyout" id={`flyout-${id}`} role="group" aria-label={title}>
            {band}
          </div>
        )}
      </li>
    );
  };

  const flyTool = (item: ToolDefinition, index: number) => {
    const Icon = item.icon;
    const off = disabledTools.includes(item.id) && !owner;
    return (
      <li key={item.id} style={{ "--i": index } as CSSProperties}>
        <button
          type="button"
          className={`fly-item${tool?.id === item.id ? " is-current" : ""}${off ? " is-off" : ""}`}
          aria-current={tool?.id === item.id ? "page" : undefined}
          onClick={() => go(item.id)}
          onPointerEnter={() => warmTool(item.id)}
          onFocus={() => warmTool(item.id)}
        >
          <span className="fly-note" aria-hidden="true">
            <Icon size={17} />
          </span>
          <span className="fly-text">
            <b>{item.title}</b>
            <small>{off ? "מכובה זמנית" : item.tagline}</small>
          </span>
        </button>
      </li>
    );
  };

  const flyAction = (label: string, icon: ReactNode, className: string, onClick: () => void, index: number) => (
    <li key={label} style={{ "--i": index } as CSSProperties}>
      <button type="button" className={`fly-item is-small ${className}`} onClick={onClick}>
        <span className="fly-note" aria-hidden="true">
          {icon}
        </span>
        <span className="fly-text">
          <b>{label}</b>
        </span>
      </button>
    </li>
  );

  // The sidebar's search shows where the sidebar does in full; the top bar's
  // stands in for it beside the neck and below the desktop width (on a phone
  // the tab bar's search does).
  const sidebarSearch = (desktop && !rail) || drawerOpen;
  const topbarSearch = !phone && !(desktop && !rail);

  const railToggle = (
    <button
      type="button"
      className="rail-toggle"
      onClick={() => {
        setFlyout(null);
        setRail((value) => !value);
      }}
      aria-pressed={rail}
      aria-label={rail ? "הרחבת התפריט" : "כיווץ התפריט"}
      title={rail ? "הרחבת התפריט (Ctrl+B)" : "כיווץ התפריט (Ctrl+B)"}
    >
      {rail ? <PanelRightOpen size={18} /> : <PanelRightClose size={18} />}
    </button>
  );

  const searchField = (
    <button type="button" className="sidebar-search" onClick={openPalette}>
      <Search size={16} aria-hidden="true" />
      <span>חיפוש כלי או עבודה…</span>
      <kbd className="kbd">Ctrl K</kbd>
    </button>
  );

  return (
    <div
      className={`app ${tool ? "tool-page" : "hub-page"}`}
      style={tool ? ({ "--accent-hue": tool.hue } as CSSProperties) : undefined}
      data-nav-open={drawerOpen}
      data-rail={rail}
      data-layout={desktop ? "desktop" : phone ? "phone" : "tablet"}
    >
      {/* A link would put its target in the hash and send the router to an
          unknown route, so the skip control moves focus itself. */}
      <button type="button" className="skip-link" onClick={() => contentRef.current?.focus()}>
        דלג לתוכן
      </button>

      <aside
        ref={sidebarRef}
        className="sidebar"
        aria-label="ניווט באתר"
        data-open={drawerOpen || undefined}
        data-sheet={phone || undefined}
        role={drawerOpen ? "dialog" : undefined}
        aria-modal={drawerOpen || undefined}
        // Closed, the drawer is out of sight and out of the keyboard's way.
        inert={overlay && !navOpen}
      >
        {phone && <span className="sheet-handle" aria-hidden="true" />}

        {rail ? (
          <>
            <button className="brand brand-button neck-brand" type="button" onClick={() => go("home")} aria-label="לדף הבית" title="דף הבית">
              <span className="brand-mark">
                <LogoGlyph size={44} />
              </span>
            </button>
            <nav className="sidebar-nav neck" aria-label="כל הכלים">
              <Strings className="neck-strings" direction="down" places={NECK} weight={4} reach={9} />
              <ul className="neck-list">
                {STRINGS.map((string, index) => {
                  const items = MENU_GROUPS[index].tools.map(findTool).filter((item): item is ToolDefinition => Boolean(item));
                  return neckKey({
                    id: string.id,
                    label: string.short,
                    face: string.short,
                    title: string.label,
                    current: here === string.id,
                    band: (
                      <>
                        <h2 className="flyout-title">{string.label}</h2>
                        <ul className="fly-list" style={{ "--n": items.length } as CSSProperties}>
                          {items.map(flyTool)}
                        </ul>
                      </>
                    ),
                  });
                })}
                {neckKey({
                  id: "mine",
                  label: "שלי",
                  face: <Star size={18} aria-hidden="true" />,
                  title: "המועדפים והכלים האחרונים",
                  band: (
                    <>
                      <h2 className="flyout-title">מועדפים</h2>
                      {pinned.length > 0 ? (
                        <ul className="fly-list" style={{ "--n": pinned.length + lately.length } as CSSProperties}>
                          {pinned.map(flyTool)}
                        </ul>
                      ) : (
                        <p className="flyout-note">הכוכב שבראש כל כלי שומר אותו כאן.</p>
                      )}
                      {lately.length > 0 && (
                        <>
                          <h2 className="flyout-title is-second">פתחת לאחרונה</h2>
                          <ul className="fly-list" style={{ "--n": pinned.length + lately.length } as CSSProperties}>
                            {lately.map((item, index) => flyTool(item, index + pinned.length))}
                          </ul>
                        </>
                      )}
                    </>
                  ),
                })}
                {neckKey({
                  id: "more",
                  label: "עוד",
                  face: <Ellipsis size={18} aria-hidden="true" />,
                  title: "עוד: האזור האישי, קרדיטים, קיצורים ומשוב",
                  current: me || credits || route === "admin" || route.startsWith("admin/"),
                  band: (
                    <ul className="fly-list">
                      {[
                        flyAction("דף הבית", <House size={18} />, "", () => go("home"), 0),
                        flyAction("האזור האישי", <UserRound size={18} />, "", () => go("me"), 1),
                        flyAction("קרדיטים והזמנת חברים", <Zap size={18} />, "", () => go("credits"), 2),
                        owner && flyAction("אזור ניהול", <ShieldCheck size={18} />, "", () => go("admin"), 3),
                        flyAction("קיצורי מקלדת", <Keyboard size={18} />, "shortcuts-button", closeThen(onOpenShortcuts), 4),
                        flyAction("משוב והצעות", <MessageSquareText size={18} />, "feedback-button", closeThen(onOpenFeedback), 5),
                        flyAction("שיתוף האתר עם חברים", <Share2 size={18} />, "share-site-button", closeThen(onOpenShare), 6),
                      ]}
                    </ul>
                  ),
                })}
              </ul>
            </nav>
            <div className="sidebar-foot">
              <ThemeToggle preference={themePreference} onOpen={closeThen(onOpenAppearance)} />
              {railToggle}
            </div>
          </>
        ) : (
          <>
        {phone ? (
          // On a phone the sheet opens on its search, which stays in reach as the list scrolls.
          <div className="sidebar-head is-sheet">
            {sidebarSearch && searchField}
            <button className="icon-button sidebar-close" type="button" onClick={() => setNavOpen(false)} aria-label="סגירת התפריט">
              <X size={18} />
            </button>
          </div>
        ) : (
          <>
            <div className="sidebar-head">
              <button className="brand brand-button" type="button" onClick={() => go("home")} aria-label="לדף הבית">
                <span className="brand-mark">
                  <LogoGlyph size={40} />
                </span>
                <span className="brand-text">
                  <strong>כלי מוזיקה</strong>
                  <small>סטודיו בדפדפן</small>
                </span>
              </button>
              {desktop ? (
                railToggle
              ) : (
                <button className="icon-button sidebar-close" type="button" onClick={() => setNavOpen(false)} aria-label="סגירת התפריט">
                  <X size={18} />
                </button>
              )}
            </div>
            {sidebarSearch && searchField}
          </>
        )}

        <nav className="sidebar-nav" aria-label="כל הכלים">
          <ul className="nav-list">
            {navButton({ key: "home", label: "דף הבית", icon: <House size={18} />, current: home, onClick: () => go("home") })}
            {navButton({ key: "me", label: "האזור האישי", icon: <UserRound size={18} />, current: me, onClick: () => go("me") })}
            {navButton({ key: "credits", label: "קרדיטים והזמנת חברים", icon: <Zap size={18} />, current: credits, onClick: () => go("credits") })}
            {owner &&
              navButton({
                key: "admin",
                label: "אזור ניהול",
                icon: <ShieldCheck size={18} />,
                current: route === "admin" || route.startsWith("admin/"),
                pageCurrent: false,
                onClick: () => go("admin"),
              })}
          </ul>

          {pinned.length > 0 && (
            <section className="nav-section" aria-label="מועדפים">
              <h2 className="nav-heading">
                <Star size={12} fill="currentColor" aria-hidden="true" /> <span className="nav-heading-text">מועדפים</span>
              </h2>
              <ul className="nav-list">{pinned.map((item) => toolItem(item, "fav-"))}</ul>
            </section>
          )}

          {MENU_GROUPS.map((group) => {
            const items = group.tools.map(findTool).filter((item): item is ToolDefinition => Boolean(item));
            if (!items.length) return null;
            return (
              <section key={group.id} className="nav-section" data-string={group.id} aria-label={group.label}>
                <h2 className="nav-heading">
                  <span className="nav-heading-text">{group.label}</span>
                </h2>
                <ul className="nav-list">{items.map((item) => toolItem(item))}</ul>
              </section>
            );
          })}
        </nav>

        <div className="sidebar-foot">
          {/* On a desktop the theme lives here; below it, in the top bar (one of them, never both). */}
          {desktop && <ThemeToggle preference={themePreference} onOpen={onOpenAppearance} />}
          {phone && <ThemeToggle preference={themePreference} onOpen={closeThen(onOpenAppearance)} />}
          <button type="button" className="icon-button shortcuts-button" onClick={closeThen(onOpenShortcuts)} aria-label="קיצורי מקלדת" title="קיצורי מקלדת (?)">
            <Keyboard size={18} />
          </button>
          <button
            type="button"
            className="icon-button feedback-button"
            onClick={closeThen(onOpenFeedback)}
            aria-label="משוב והצעות"
            title="משוב והצעות: בעיה, רעיון או כל דבר אחר"
          >
            <MessageSquareText size={18} />
          </button>
          <button type="button" className="icon-button share-site-button" onClick={closeThen(onOpenShare)} aria-label="שיתוף האתר" title="שיתוף האתר עם חברים">
            <Share2 size={18} />
          </button>
        </div>
          </>
        )}
      </aside>
      <BackToTop />
      {overlay && <div className="sidebar-scrim" onClick={() => setNavOpen(false)} aria-hidden="true" />}

      <div className="main-column">
        <header className={`topbar ${scrolled ? "is-scrolled" : ""}`}>
          <div className="topbar-start">
            {overlay && !phone && (
              <button
                type="button"
                className="icon-button nav-toggle"
                onClick={() => setNavOpen(true)}
                aria-label="פתיחת התפריט"
                aria-expanded={drawerOpen}
              >
                <Menu size={20} />
              </button>
            )}
            {overlay && (
              <button className="brand brand-button topbar-brand" type="button" onClick={() => go("home")} aria-label="לדף הבית">
                <span className="brand-mark">
                  <LogoGlyph size={38} />
                </span>
              </button>
            )}
            <nav className="crumbs" aria-label="מיקום באתר">
              {home ? (
                <strong>דף הבית</strong>
              ) : (
                <>
                  {desktop && (
                    <>
                      <button type="button" onClick={() => go("home")}>
                        דף הבית
                      </button>
                      <ChevronLeft size={14} aria-hidden="true" />
                      {tool && (
                        <>
                          <span>{menuGroupLabel(tool.id) ?? CATEGORY_LABELS[tool.category]}</span>
                          <ChevronLeft size={14} aria-hidden="true" />
                        </>
                      )}
                    </>
                  )}
                  <strong>{tool?.title ?? pageTitle ?? ""}</strong>
                </>
              )}
            </nav>
            {tool && !phone && <DeskChip disabledTools={disabledTools} />}
          </div>

          {topbarSearch && (
            <button type="button" className="topbar-search" onClick={openPalette} aria-label="חיפוש" title="חיפוש (Ctrl+K)">
              <Search size={18} aria-hidden="true" />
              <span>מה מחפשים?</span>
              <kbd className="kbd">Ctrl K</kbd>
            </button>
          )}

          <div className="topbar-actions">
            {!phone && (
              <button
                type="button"
                className="strings-toggle"
                aria-pressed={tuning.sound}
                aria-label="צליל המיתרים של האתר"
                title={tuning.sound ? "המיתרים מצלצלים בלחיצה. לחצו להשתקה" : "המיתרים מושתקים. לחצו להפעלה"}
                onClick={() => {
                  const sound = !tuning.sound;
                  setTuning({ sound });
                  ringAll(sound ? 1 : 0.4);
                  if (sound) strumNotes(STRINGS.map((item) => item.midi));
                }}
              >
                <Strings places={EVEN} weight={3} reach={7} />
              </button>
            )}
            <button
              type="button"
              className={`pocket-button${status.beat !== null || status.left ? " is-running" : ""}`}
              onClick={() => setPocket((now) => ({ open: !now.open, asked: true }))}
              aria-expanded={pocket.open}
              aria-label="הכיס: מטרונום, תו לכיוון וטיימר"
              title="הכיס: מטרונום, תו לכיוון וטיימר, מכל עמוד"
            >
              <Guitar key={status.beat} size={18} aria-hidden="true" />
              <span className="pocket-button-label">{status.left ?? "כיס"}</span>
            </button>
            <button
              type="button"
              className="tour-button"
              onClick={onOpenTour}
              aria-pressed={touring}
              aria-label={tool ? `הסבר: סיור ב${tool.title}` : "הסבר: סיור בעמוד"}
              title="סיור מודרך שמסביר איך משתמשים בעמוד הזה"
            >
              <span className="tour-button-mark" aria-hidden="true">
                <RouteIcon size={16} />
              </span>
              <span className="tour-button-label">הסבר</span>
            </button>
            {/* On a phone the star sits in the tool's masthead instead. */}
            {tool && !phone && (
              <button
                type="button"
                className={`icon-button fav-toggle ${favorite ? "is-on" : ""}`}
                onClick={() => toggle(tool.id)}
                aria-pressed={favorite}
                aria-label={favorite ? `הסרת ${tool.title} מהמועדפים` : `הוספת ${tool.title} למועדפים`}
                title={favorite ? "במועדפים" : "הוספה למועדפים"}
              >
                <Star size={18} />
              </button>
            )}
            {desktop &&
              (tool?.server ? (
                <span className="privacy-pill is-server">
                  <Cloud size={14} aria-hidden="true" /> הכלי נעזר בשרת
                </span>
              ) : (
                <span className="privacy-pill">
                  <LockKeyhole size={14} aria-hidden="true" /> הקובץ נשאר אצלך
                </span>
              ))}
            {!phone && <CreditsPill current={credits} onOpen={onOpenCredits} />}
            {!desktop && !phone && <ThemeToggle preference={themePreference} onOpen={onOpenAppearance} />}
            <button
              className={`account-button ${account ? "is-current" : ""}`}
              type="button"
              onClick={onOpenAccount}
              aria-expanded={account}
              aria-label={phone || !desktop ? firstName : undefined}
            >
              {user && profile?.avatar_url ? (
                <img src={profile.avatar_url} alt="" referrerPolicy="no-referrer" />
              ) : (
                <span className="account-avatar">
                  <UserRound size={16} />
                </span>
              )}
              {desktop && (
                <span className="account-button-copy">
                  <strong>{firstName}</strong>
                </span>
              )}
            </button>
          </div>
        </header>
        {pocket.asked && (
          <Suspense fallback={null}>
            <Pocket open={pocket.open} onClose={closePocket} onStatus={setStatus} />
          </Suspense>
        )}

        {/* Moving between tools changes the hash, not the document, so a
            screen reader is told nothing on its own. This says where we landed. */}
        <p className="sr-only" role="status" aria-live="polite">
          {tool ? `${tool.title} — ${tool.tagline}` : (pageTitle ?? "דף הבית")}
        </p>

        <div className="page-content" ref={contentRef} tabIndex={-1}>
          {children}
        </div>
      </div>

      {phone && (
        <nav className="tabbar" aria-label="ניווט מהיר">
          <button type="button" className={home ? "is-current" : ""} aria-current={home ? "page" : undefined} onClick={() => go("home")}>
            <House size={22} aria-hidden="true" />
            <span className="tabbar-label">בית</span>
          </button>
          <button
            type="button"
            className={`tabbar-tools${tool ? " is-current" : ""}`}
            onClick={() => setNavOpen(true)}
            aria-expanded={drawerOpen}
            aria-haspopup="dialog"
          >
            <LayoutGrid size={22} aria-hidden="true" />
            <span className="tabbar-label">כלים</span>
          </button>
          {/* The phone's search: it stands where the top bar's does on wider screens, so it carries that name too. */}
          <button type="button" className="tabbar-search topbar-search" onClick={openPalette}>
            <Search size={22} aria-hidden="true" />
            <span className="tabbar-label">חיפוש</span>
          </button>
          {/* The assistant's way in on a phone: the floating launcher is not drawn here, so this one carries its name. */}
          <button
            type="button"
            className={`tabbar-assistant assistant-launcher${assistantOpen ? " is-current" : ""}`}
            onClick={onToggleAssistant}
            aria-expanded={assistantOpen}
            title="העוזר (Ctrl+J)"
          >
            <Sparkles size={22} aria-hidden="true" />
            <span className="tabbar-label">עוזר</span>
          </button>
          <button type="button" className={me ? "is-current" : ""} aria-current={me ? "page" : undefined} onClick={() => go("me")}>
            <UserRound size={22} aria-hidden="true" />
            <span className="tabbar-label">אישי</span>
          </button>
        </nav>
      )}
    </div>
  );
}
