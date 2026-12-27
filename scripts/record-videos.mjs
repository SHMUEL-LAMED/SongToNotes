/**
 * Records the how-to videos in public/videos/<id>.mp4 (and the still beside
 * each, <id>.webp) by driving each tool in a real browser.
 *
 *   npx vite --port 5173            # in another terminal
 *   node scripts/record-videos.mjs ringtone beats …   # or no ids for all
 *   node scripts/record-videos.mjs --dry ringtone     # screenshots only
 *
 * What a video holds: an opening card in the tool's string colour with a
 * staff that counts in, the tool at 1280×720 in the dark theme with a cursor
 * and a caption for every step, and a closing card on the front page's green. The frames come from the browser's own screencast, so text
 * stays sharp, and the sound is what the page itself played: every Web Audio
 * context and every audio element is tapped from inside the page and mixed
 * back in time with the frames. A tool that makes no sound gets no track.
 *
 * Needs Playwright (local or global, as tests/browser-smoke.mjs) and ffmpeg.
 */
import { execFileSync, execSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

async function loadPlaywright() {
  try {
    return await import("playwright");
  } catch {
    const root = execSync("npm root -g", { encoding: "utf8" }).trim();
    return await import(pathToFileURL(`${root}/playwright/index.mjs`).href);
  }
}
const { chromium } = await loadPlaywright();

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const BASE = process.env.RECORD_BASE ?? "http://localhost:5173/SongToNotes/";
const OUT = process.env.RECORD_OUT ?? join(ROOT, "public", "videos");
mkdirSync(OUT, { recursive: true });
const W = 1280;
const H = 720;
const FPS = 25;
const SR = 44100;

const args = process.argv.slice(2);
const DRY = args.includes("--dry");
const ids = args.filter((a) => !a.startsWith("--"));

/* ------------------------------------------------------------------ */
/* Sample inputs, made once                                            */
/* ------------------------------------------------------------------ */

const WORK = mkdtempSync(join(tmpdir(), "record-videos-"));
const SONG = join(WORK, "song.wav");
const SONG2 = join(WORK, "song-2.wav");
// WebM: the open-source Chromium that records on deploy has no AAC or H.264.
const CLIP = join(WORK, "clip.webm");
function prepareInputs() {
  const demo = join(ROOT, "public", "demo.wav");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", demo, "-c:a", "pcm_s16le", SONG]);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", demo, "-af", "asetrate=44100*1.12,aresample=44100", SONG2]);
  execFileSync("ffmpeg", [
    "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=25:duration=8",
    "-i", demo, "-t", "8", "-c:v", "libvpx", "-deadline", "realtime", "-b:v", "1500k",
    "-pix_fmt", "yuv420p", "-c:a", "libopus", "-shortest", CLIP,
  ]);
}

/* ------------------------------------------------------------------ */
/* What runs inside the page: the layer on top, and the sound taps     */
/* ------------------------------------------------------------------ */

function pageSetup() {
  try {
    localStorage.setItem("musictools.whatsnew.v2026-12d", "1");
    localStorage.setItem("musictools.theme.v1", "dark");
    localStorage.setItem("musictools.shared-site.v1", String(Date.now()));
    sessionStorage.setItem("musictools.sign-in-prompt.shown.v1", "1");
  } catch {
    /* nothing to keep */
  }

  /* ---- sound: every context that reaches its speakers, and every <audio> ---- */
  const now = () => performance.timeOrigin + performance.now();
  const chunks = [];
  window.__recAudio = chunks;
  const taps = new WeakMap();
  const origConnect = AudioNode.prototype.connect;
  const tapFor = (ctx) => {
    if (taps.has(ctx)) return taps.get(ctx);
    const proc = ctx.createScriptProcessor(4096, 2, 1);
    const mute = ctx.createGain();
    mute.gain.value = 0;
    proc.onaudioprocess = (e) => {
      const b = e.inputBuffer;
      const l = b.getChannelData(0);
      const r = b.numberOfChannels > 1 ? b.getChannelData(1) : l;
      let peak = 0;
      const mono = new Float32Array(l.length);
      for (let i = 0; i < l.length; i++) {
        mono[i] = (l[i] + r[i]) / 2;
        const a = Math.abs(mono[i]);
        if (a > peak) peak = a;
      }
      if (peak < 1e-5) return;
      const at = now() + (e.playbackTime - ctx.currentTime) * 1000;
      chunks.push({ at, sr: b.sampleRate, data: mono });
    };
    origConnect.call(proc, mute);
    origConnect.call(mute, ctx.destination);
    taps.set(ctx, proc);
    return proc;
  };
  AudioNode.prototype.connect = function (dest, ...rest) {
    const out = origConnect.call(this, dest, ...rest);
    try {
      if (dest instanceof AudioDestinationNode && !(this.context instanceof OfflineAudioContext)) {
        origConnect.call(this, tapFor(this.context), rest[0] ?? 0);
      }
    } catch {
      /* the sound still plays; it just is not recorded */
    }
    return out;
  };
  const routed = new WeakSet();
  const origElementSource = AudioContext.prototype.createMediaElementSource;
  AudioContext.prototype.createMediaElementSource = function (el) {
    routed.add(el);
    return origElementSource.call(this, el);
  };
  let tapCtx = null;
  const tapped = new WeakSet();
  const origPlay = HTMLMediaElement.prototype.play;
  const tapElement = (el) => {
    if (!tapped.has(el) && el.captureStream) {
      tapped.add(el);
      const hook = () => {
        if (routed.has(el)) return;
        const stream = el.captureStream();
        const attach = () => {
          if (!stream.getAudioTracks().length || el.__recTapped) return;
          el.__recTapped = true;
          tapCtx ??= new AudioContext();
          tapCtx.resume();
          const src = tapCtx.createMediaStreamSource(stream);
          origConnect.call(src, tapFor(tapCtx));
        };
        attach();
        stream.addEventListener("addtrack", attach);
      };
      el.addEventListener("playing", hook, { once: true });
    }
  };
  HTMLMediaElement.prototype.play = function (...a) {
    tapElement(this);
    return origPlay.apply(this, a);
  };

  /* ---- the layer: cards, cursor, caption ---- */
  const css = `
  .app-notice,.ai-fab,[class*=assistant-fab]{display:none!important}
  #rec{position:fixed;inset:0;z-index:2147483647;pointer-events:none;font-family:inherit;direction:rtl}
  #rec .cur{position:fixed;left:0;top:0;width:34px;height:26px;margin:-13px 0 0 -17px;border-radius:50%;rotate:-20deg;
    border:3px solid var(--leaf);background:rgba(234,247,230,.3);box-shadow:0 0 0 2.5px var(--deep),inset 0 0 0 1.5px var(--deep);
    transition:transform .12s ease, opacity .3s;opacity:0}
  #rec .rec-card ~ .cur{opacity:0!important}
  #rec .cur.down{transform:scale(.72);background:rgba(234,247,230,.65)}
  #rec .ring{position:fixed;width:34px;height:26px;margin:-13px 0 0 -17px;border-radius:50%;rotate:-20deg;border:4px solid var(--paint);
    animation:recRing .6s ease-out forwards}
  @keyframes recRing{from{transform:scale(.6);opacity:1}to{transform:scale(3);opacity:0}}

  /* The caption is the site's light paper with the step's number on a notehead: it reads over any tool, day or night. */
  #rec .cap{position:fixed;z-index:1;left:50%;bottom:28px;transform:translate(-50%,24px);opacity:0;display:flex;align-items:center;gap:16px;
    max-width:1100px;padding:11px 30px 11px 16px;border-radius:999px;color:var(--deep);font-size:27px;font-weight:700;
    background:var(--leaf);box-shadow:0 0 0 5px var(--deep);
    transition:opacity .25s ease, transform .4s cubic-bezier(.3,1.5,.5,1);white-space:nowrap}
  #rec .cap.on{opacity:1;transform:translate(-50%,0)}
  #rec .cap b{flex:none;display:grid;place-items:center;width:58px;height:44px;border-radius:50%;rotate:-20deg;background:var(--deep);color:var(--paint)}
  #rec .cap b i{rotate:20deg;font-style:normal;font-size:25px;font-weight:900;line-height:1}

  /* The opening is the tool's own masthead at full size; the closing is the front page's green with its five strings. */
  #rec .rec-card{position:fixed;z-index:2;inset:0;overflow:hidden;background:var(--paint);color:var(--deep);transition:translate .6s cubic-bezier(.7,0,.25,1)}
  #rec .rec-card.off{translate:0 -101%}
  #rec .rec-card.outro{background:var(--bottle);color:var(--leaf);animation:recIn .6s cubic-bezier(.2,.8,.2,1) both}
  @keyframes recIn{from{translate:0 101%}to{translate:0 0}}
  #rec .words{position:absolute;inset-inline:84px;top:84px;display:grid;justify-items:start;gap:20px}
  #rec .words > *{animation:recUp .7s cubic-bezier(.2,.9,.2,1) both}
  #rec .words > :nth-child(2){animation-delay:.08s}
  #rec .words > :nth-child(3){animation-delay:.16s}
  @keyframes recUp{from{opacity:0;translate:0 46px}to{opacity:1;translate:0 0}}
  #rec .kick{font-size:25px;font-weight:700;padding:8px 24px;border-radius:999px;background:var(--deep);color:var(--paint)}
  #rec .big{font-size:200px;font-weight:900;font-stretch:62.5%;line-height:.92;letter-spacing:-.015em;white-space:nowrap}
  #rec .big em{font-style:normal;color:var(--paint)}
  #rec .sub{font-size:38px;font-weight:600;line-height:1.25}
  #rec .staff{position:absolute;inset:0;width:100%;height:100%}
  #rec .staff path{fill:none;stroke:var(--deep);stroke-linecap:round;stroke-dasharray:1400;animation:recDraw .7s cubic-bezier(.3,.7,.2,1) both,recPluck 1.1s ease-out both}
  @keyframes recDraw{from{stroke-dashoffset:-1400}to{stroke-dashoffset:0}}
  @keyframes recPluck{0%{d:var(--rest)}14%{d:var(--up)}30%{d:var(--down)}46%{d:var(--up2)}64%{d:var(--down2)}100%{d:var(--rest)}}
  #rec .staff g{transform-box:fill-box;transform-origin:50% 100%;animation:recNote .45s cubic-bezier(.3,1.7,.5,1) both}
  @keyframes recNote{from{opacity:0;transform:translateY(-70px) scale(.5)}to{opacity:1;transform:none}}
  #rec .tile{position:absolute;right:84px;width:176px;height:130px;margin-top:-65px;border-radius:50%;rotate:-20deg;display:grid;place-items:center;
    background:var(--deep);color:var(--paint);animation:recLand .7s cubic-bezier(.3,1.6,.5,1) .25s both}
  #rec .outro .tile{background:var(--paint);color:var(--deep)}
  @keyframes recLand{from{opacity:0;translate:0 -220px}to{opacity:1;translate:0 0}}
  #rec .tile svg{width:62px;height:62px;stroke:currentColor;rotate:20deg}
  `;
  const build = () => {
    if (document.getElementById("rec")) return;
    const root = document.createElement("div");
    root.id = "rec";
    root.innerHTML = `<style>${css}</style><div class="cap"><b><i>1</i></b><span></span></div><div class="cur"></div>`;
    document.documentElement.appendChild(root);
    const cur = root.querySelector(".cur");
    addEventListener("mousemove", (e) => {
      cur.style.opacity = "1";
      cur.style.left = e.clientX + "px";
      cur.style.top = e.clientY + "px";
    }, true);
    addEventListener("mousedown", (e) => {
      cur.classList.add("down");
      const ring = document.createElement("div");
      ring.className = "ring";
      ring.style.left = e.clientX + "px";
      ring.style.top = e.clientY + "px";
      root.appendChild(ring);
      setTimeout(() => ring.remove(), 700);
    }, true);
    addEventListener("mouseup", () => cur.classList.remove("down"), true);
  };
  /** Five strings across the whole frame, plucked as they are drawn. */
  const STRINGS = [496, 528, 560, 592, 624];
  const staff = (colours, notes) => {
    const line = (y, bend) => `path('M0 ${y} Q640 ${y + bend} 1280 ${y}')`;
    const strings = STRINGS.map((y, i) => {
      const swing = `--rest:${line(y, 0)};--up:${line(y, -26)};--down:${line(y, 20)};--up2:${line(y, -12)};--down2:${line(y, 7)}`;
      const colour = colours ? `stroke:${colours[i]};` : "";
      return `<path d="M0 ${y} Q640 ${y} 1280 ${y}" stroke-width="${6 - i * 0.6}" style="${colour}${swing};animation-delay:${i * 0.06}s,${0.35 + i * 0.07}s"/>`;
    }).join("");
    const heads = notes.map(({ x, y, at, colour = "var(--deep)" }) =>
      `<g style="animation-delay:${at}s"><rect x="${x + 21}" y="${y - 92}" width="6" height="88" rx="3" fill="${colour}"/><ellipse cx="${x}" cy="${y}" rx="29" ry="21" transform="rotate(-20 ${x} ${y})" fill="${colour}"/></g>`).join("");
    return `<svg class="staff" viewBox="0 0 1280 720">${strings}${heads}</svg>`;
  };
  window.__rec = {
    build,
    paint(colour) {
      build();
      document.getElementById("rec").style.setProperty("--paint", colour);
    },
    caption(n, text) {
      const cap = document.querySelector("#rec .cap");
      if (!text) {
        cap.classList.remove("on");
        return;
      }
      const swap = () => {
        cap.querySelector("b i").textContent = n;
        cap.querySelector("span").textContent = text;
        cap.classList.add("on");
      };
      if (cap.classList.contains("on")) {
        cap.classList.remove("on");
        setTimeout(swap, 300);
      } else swap();
    },
    card(kind, title, sub, icon) {
      const root = document.getElementById("rec");
      const card = document.createElement("div");
      card.className = `rec-card ${kind}`;
      const intro = kind === "intro";
      // The opening counts in, four beats from the right; the closing lands one note on every string.
      card.innerHTML = intro
        ? `<div class="words"><div class="kick">סרטון הסבר קצר</div><div class="big"></div><div class="sub"></div></div>${staff(null, [
            { x: 860, y: 592, at: 0.7 }, { x: 640, y: 560, at: 1.15 }, { x: 420, y: 528, at: 1.6 }, { x: 200, y: 560, at: 2.05 },
          ])}<div class="tile" style="top:560px">${icon}</div>`
        : `<div class="words"><div class="big"></div><div class="sub"></div></div>${staff(
            ["var(--s-notation)", "var(--s-edit)", "var(--s-create)", "var(--s-words)", "var(--s-practice)"], [
              { x: 900, y: 496, at: 0.75, colour: "var(--s-notation)" }, { x: 735, y: 528, at: 0.9, colour: "var(--s-edit)" },
              { x: 570, y: 560, at: 1.05, colour: "var(--s-create)" }, { x: 405, y: 592, at: 1.2, colour: "var(--s-words)" },
              { x: 240, y: 624, at: 1.35, colour: "var(--s-practice)" },
            ])}<div class="tile" style="top:560px">${icon}</div>`;
      const big = card.querySelector(".big");
      const cut = intro ? -1 : title.lastIndexOf(" ");
      big.textContent = cut < 0 ? title : title.slice(0, cut + 1);
      if (cut >= 0) big.appendChild(Object.assign(document.createElement("em"), { textContent: title.slice(cut + 1) }));
      card.querySelector(".sub").textContent = sub;
      root.insertBefore(card, root.firstChild.nextSibling);
      // One line, whatever the tool is called.
      const room = card.querySelector(".words").clientWidth;
      if (big.scrollWidth > room || big.offsetWidth > room) big.style.fontSize = `${Math.floor((200 * room) / Math.max(big.scrollWidth, big.offsetWidth))}px`;
      return true;
    },
    dropCard() {
      const card = document.querySelector("#rec .rec-card");
      if (!card) return;
      card.classList.add("off");
      setTimeout(() => card.remove(), 650);
    },
  };
  document.addEventListener("DOMContentLoaded", build);
}

/* ------------------------------------------------------------------ */
/* The steps of every video                                            */
/* ------------------------------------------------------------------ */

/** A step: [caption, ...actions]. Actions run in order after the caption shows. */
const S = (caption, ...actions) => ({ caption, actions });
const up = (file) => ({ upload: file });
const click = (name, opts = {}) => ({ click: name, ...opts });
const hover = (name, opts = {}) => ({ click: name, hoverOnly: true, ...opts });
const wait = (ms) => ({ wait: ms });
const type = (target, text) => ({ type: target, text });
const key = (k, times = 1, gap = 380) => ({ key: k, times, gap });
const see = (target) => ({ see: target });

/**
 * A stand-in singer for the singing trainer: the microphone becomes a soft
 * voice-like tone that reads the note on screen, starts a little flat and
 * slides into tune, so the video shows the needle settle and the note count.
 * It also plays through the speakers, so the video has the "singing" in it.
 */
function fakeSinger() {
  const LETTERS = { "דו": 0, "רה": 2, "מי": 4, "פה": 5, "סול": 7, "לה": 9, "סי": 11 };
  navigator.mediaDevices.getUserMedia = async () => {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1400;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const mic = ctx.createMediaStreamDestination();
    const out = ctx.createGain();
    out.gain.value = 0.35;
    osc.connect(lp).connect(gain);
    gain.connect(mic);
    gain.connect(out).connect(ctx.destination);
    osc.start();
    let last = "";
    let since = 0;
    setInterval(() => {
      const text = document.querySelector(".sing-target strong")?.textContent?.trim() ?? "";
      const m = /^(\S+?)([♯♭]?) (-?\d)$/.exec(text);
      const now = performance.now();
      if (text !== last) {
        last = text;
        since = now;
      }
      if (!m || LETTERS[m[1]] === undefined) {
        gain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
        return;
      }
      const midi = (Number(m[3]) + 1) * 12 + LETTERS[m[1]] + (m[2] === "♯" ? 1 : m[2] === "♭" ? -1 : 0);
      const t = now - since;
      // Wait out the reference note, come in flat, then slide into tune.
      if (t < 1300) {
        gain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
        return;
      }
      const off = t < 1900 ? -70 : t < 2500 ? -70 + ((t - 1900) / 600) * 70 : 0;
      const vib = Math.sin(now / 160) * 6;
      const hz = 440 * Math.pow(2, (midi - 69 + (off + vib) / 100) / 12);
      osc.frequency.setTargetAtTime(hz, ctx.currentTime, 0.04);
      gain.gain.setTargetAtTime(0.5, ctx.currentTime, 0.06);
    }, 40);
    return mic.stream;
  };
}

const TOOLS = {
  ringtone: {
    sub: "קטע מתוך שיר, מוכן לטלפון",
    steps: [
      S("מעלים שיר — גוררים לכאן או לוחצים לבחירה", up(SONG), wait(3500)),
      S("המערכת מוצאת לבד את הקטע הכי חזק", see(".tool-body .panel:nth-of-type(2), .tool-body section:nth-of-type(2)"), click(/הפזמון|הקטע/), wait(1500)),
      S("שומעים לפני שמורידים", click(/^נגן/), wait(4000), click(/^עצ/)),
      S("ומורידים את הצלצול לטלפון", hover(/WAV|הורד/), wait(1600)),
    ],
  },
  convert: {
    sub: "כל קובץ שמע, לפורמט שצריך",
    steps: [
      S("בוחרים קובץ שמע אחד או כמה", up(SONG), wait(2500)),
      S("בוחרים לאיזה פורמט להמיר", click(/^WAV$/), wait(900), click(/^MP3$/), wait(900)),
      S("לוחצים — וההמרה נעשית בדפדפן", click(/המר ל/), wait(4500)),
      S("הקובץ מוכן להורדה", hover(/הורד|הורדה/), wait(1800)),
    ],
  },
  video: {
    sub: "השמע מתוך סרטון, בלחיצה",
    steps: [
      S("בוחרים סרטון מהמחשב או מהטלפון", up(CLIP), wait(3000)),
      S("אפשר לצפות בו כאן", click(/^נגן/), wait(3500)),
      S("בוחרים פורמט", click(/^WAV$/), wait(700), click(/^MP3$/), wait(700)),
      S("ומחלצים את השמע", click(/חלץ את השמע/), wait(4500), hover(/הורד|הורדה/), wait(1500)),
    ],
  },
  vocals: {
    sub: "שירה לחוד, ליווי לחוד",
    steps: [
      S("מעלים שיר", up(SONG), wait(2500)),
      S("בוחרים מה לקבל — ליווי או שירה", click(/ליווי בלבד/), wait(900), click(/שירה בלבד/), wait(900), click(/ליווי בלבד/), wait(700)),
      S("השיטה הפשוטה עובדת מיד", click(/^פשוט/), wait(1200), click(/^נגן/), wait(4000), click(/^עצ/)),
      S("והשיטה המקצועית מפרידה עם בינה מלאכותית", click(/^מקצועי/), wait(900), hover(/הפרד לערוצים|הפק אינסטרומנטלי/), wait(1800)),
    ],
  },
  mixer: {
    sub: "כמה ערוצים, מיקס אחד",
    steps: [
      S("מעלים את הערוצים — כל קובץ הוא ערוץ", up([SONG, SONG2]), wait(3500)),
      S("משתיקים או מבודדים כל ערוץ", click(/סולו/), wait(900), click(/סולו/), wait(700), click(/השתק/), wait(900), click(/השתק/)),
      S("שומעים את המיקס", click(/^נגן/), wait(4000), click(/^עצ/)),
      S("ויוצרים קובץ אחד מוכן", click(/צור מיקס/), wait(4500)),
    ],
  },
  speed: {
    sub: "לאט יותר או מהר יותר — בלי לשנות את הגובה",
    steps: [
      S("מעלים שיר", up(SONG), wait(2500)),
      S("בוחרים מהירות", click(/^75%/), wait(900)),
      S("ושומעים את התוצאה", click(/^נגן/), wait(3500), click(/^125%/), wait(3000), click(/^עצ/)),
      S("שומרים את הגרסה החדשה", hover(/WAV/), wait(1800)),
    ],
  },
  tts: {
    sub: "כותבים טקסט — שומעים אותו",
    steps: [
      S("כותבים או מדביקים טקסט", type("textarea", "שלום! זה הכלי שהופך טקסט לדיבור."), wait(900)),
      S("לוחצים הקרא", click(/^הקרא/), wait(3500)),
      S("ועוצרים מתי שרוצים", click(/^עצ/), wait(1500)),
    ],
  },
  metronome: {
    sub: "קצב יציב לאימון",
    steps: [
      S("בוחרים קצב", click(/^80$/), wait(800)),
      S("ומפעילים", click(/^הפעל/), wait(3500)),
      S("משנים משקל תוך כדי", click(/^3\/4$/), wait(3000), click(/^120$/), wait(3000)),
      S("או מקישים את הקצב בעצמכם", click(/טאפ/), wait(500), click(/טאפ/), wait(500), click(/טאפ/), wait(500), click(/טאפ/), wait(2500)),
      S("ועוצרים", click(/^עצ/), wait(1200)),
    ],
  },
  tuner: {
    sub: "מכוונים כלי לפי המיקרופון",
    steps: [
      S("בוחרים כלי", click(/^גיטרה/), wait(1000)),
      S("לוחצים ומנגנים צליל", click(/התחל להאזין/), wait(5000)),
      S("המחוג מראה אם הצליל גבוה או נמוך", wait(3500)),
    ],
  },
  progressions: {
    sub: "מהלכי אקורדים שעובדים",
    steps: [
      S("בוחרים אווירה", click(/^שמח/), wait(900)),
      S("בוחרים סולם", click(/^G$/), wait(900)),
      S("ושומעים את המהלך", click(/^ניגון/), wait(5000)),
      S("לא מתאים? מהלך חדש בלחיצה", click(/מהלך חדש/), wait(4000), click(/^עצ/)),
    ],
  },
  changes: {
    sub: "מעברים מהירים בין אקורדים",
    steps: [
      S("בוחרים זוג אקורדים לתרגל", click(/^Am|^C/), wait(900)),
      S("ומתחילים את הספירה", click(/^התחלה/), wait(6500)),
      S("מחליפים אקורד בכל פעימה — וסופרים כמה הספקתם", wait(3500)),
    ],
  },
  rhythm: {
    sub: "משחק קצב שמאמן את האוזן",
    steps: [
      S("בוחרים רמה", click(/^קל/), wait(800)),
      S("מתחילים", click(/^התחל/), wait(2500)),
      S("ומקישים בדיוק בזמן", click(/הקש כאן/), wait(500), click(/הקש כאן/), wait(500), click(/הקש כאן/), wait(500), click(/הקש כאן/), wait(500), click(/הקש כאן/), wait(500), click(/הקש כאן/), wait(2000)),
    ],
  },
  ear: {
    sub: "אימון שמיעה — מרווחים ואקורדים",
    steps: [
      S("בוחרים מה לתרגל", click(/^מרווחים/), wait(900)),
      S("ומתחילים", click(/התחל תרגול/), wait(2500)),
      S("שומעים — ובוחרים את התשובה", { clickAnswer: true }, wait(2500), { clickAnswer: true }, wait(2500)),
    ],
  },
  chords: {
    sub: "האקורדים של כל שיר",
    steps: [
      S("מעלים שיר", up(SONG), wait(5000)),
      S("האקורדים מופיעים לפי הסדר", see(".chord-chip, .chip"), wait(1500)),
      S("מנגנים — והאקורד הנוכחי נדלק", click(/^נגן/), wait(5000), click(/^עצ/)),
      S("ושומרים דף אקורדים", hover(/דף אקורדים/), wait(1800)),
    ],
  },
  analyze: {
    sub: "קצב, סולם ומבנה — בשניות",
    steps: [
      S("מעלים שיר", up(SONG), wait(6000)),
      S("מקבלים קצב, סולם ומבנה", { scroll: 380 }, wait(2500), { scroll: 380 }, wait(2500)),
      S("ושומרים את הניתוח", hover(/שמור את הניתוח/), wait(1800)),
    ],
  },
  beats: {
    sub: "מכונת תופים בדפדפן",
    steps: [
      S("בוחרים סגנון מוכן", click(/^האוס/), wait(900)),
      S("ומנגנים", click(/^ניגון/), wait(3500)),
      S("מוסיפים או מוחקים צעדים בלחיצה", click(/צעד 3/), wait(700), click(/צעד 7/), wait(700), click(/צעד 11/), wait(2000)),
      S("ומחליפים סגנון תוך כדי", click(/^רוק/), wait(3500), click(/^עצ/)),
    ],
  },
  recorder: {
    sub: "אולפן הקלטות קטן בדפדפן",
    steps: [
      S("לוחצים ומקליטים ערוץ", click(/הקלט ערוץ חדש/), wait(4500), click(/^עצ/), wait(1500)),
      S("מוסיפים עוד ערוץ מעליו", click(/הקלט ערוץ חדש/), wait(3500), click(/^עצ/), wait(1500)),
      S("שומעים הכול יחד", click(/נגן הכול/), wait(4000)),
      S("ומורידים את המיקס", hover(/הורד מיקס/), wait(1800)),
    ],
  },
  denoise: {
    sub: "פחות רעש, יותר קול",
    steps: [
      S("מעלים הקלטה", up(SONG), wait(2500)),
      S("בוחרים עוצמת ניקוי", click(/^אוטומטית/), wait(900)),
      S("ומנקים", click(/נקה את ההקלטה/), wait(5000)),
      S("ושומעים את ההבדל", click(/^השמע|^נגן/), wait(4000), click(/^עצ/)),
    ],
  },
  joiner: {
    sub: "מחברים קטעים לקובץ אחד",
    steps: [
      S("מעלים את הקטעים לפי הסדר", up([SONG, SONG2]), wait(3500)),
      S("בוחרים מעבר רך ביניהם", click(/מעבר רך/), wait(900)),
      S("שומעים", click(/^נגן/), wait(4000), click(/^עצ/)),
      S("ומורידים קובץ אחד", hover(/חבר והורד|חתוך והורד/), wait(1800)),
    ],
  },
  melody: {
    sub: "מנגינות חדשות בלחיצה",
    steps: [
      S("בוחרים אווירה", click(/^שמח/), wait(900)),
      S("בוחרים סולם", click(/^D$/), wait(900)),
      S("ושומעים את המנגינה", click(/^ניגון/), wait(5000)),
      S("רוצים אחרת? מנגינה חדשה", click(/מנגינה חדשה/), wait(4000), click(/^עצ/)),
    ],
  },
  visualizer: {
    sub: "סרטון שזז לפי המוזיקה",
    steps: [
      S("מעלים שיר", up(SONG), wait(3000)),
      S("בוחרים עיצוב", click(/סטורי ניאון/), wait(1000), click(/^עיגול/), wait(1000)),
      S("ורואים תצוגה מקדימה", click(/נגן תצוגה מקדימה/), wait(5000)),
      S("ויוצרים את הסרטון", hover(/צור סרטון/), wait(1800)),
    ],
  },
  voice: {
    sub: "אפקטים מצחיקים לקול",
    steps: [
      S("מעלים או מקליטים קול", up(SONG), wait(2500)),
      S("בוחרים אפקט", click(/רובוט/), wait(900)),
      S("ושומעים", click(/^נגן/), wait(3500), click(/צ׳יפמאנק|ציפמאנק/), wait(3500), click(/^עצ/)),
    ],
  },
  speechsong: {
    sub: "דיבור שהופך לשיר",
    steps: [
      S("מעלים הקלטה של דיבור", up(SONG), wait(2500)),
      S("בוחרים סגנון", click(/^ראפ/), wait(900)),
      S("ושומעים את השיר", click(/^נגן/), wait(5000), click(/^עצ/)),
    ],
  },
  songcard: {
    sub: "כרטיס יפה לשיר שלכם",
    steps: [
      S("כותבים את שם השיר", type("input[type=text]", "השיר שלי"), wait(900)),
      S("בוחרים עיצוב", click(/^כהה/), wait(1200), click(/^תקליט/), wait(1200), click(/^צבעוני/), wait(1200)),
      S("ומורידים את הכרטיס", hover(/הורדת התמונה/), wait(1800)),
    ],
  },
  drumkit: {
    sub: "מתופפים במקלדת",
    steps: [
      S("מקישים על המקשים — או לוחצים על התופים", key("Space"), key("F"), key("Space"), key("F"), key("D"), key("F"), wait(800)),
      S("מקליטים לולאה", click(/^הקלטה/), key("Space", 1), key("F"), key("Space"), key("F"), wait(600), click(/^עצ/), wait(800)),
      S("והיא חוזרת מעצמה", wait(4500), click(/^עצ/)),
    ],
  },
  pads: {
    sub: "פדים של מפיק",
    steps: [
      S("לוחצים על הפדים", click(/קיק/), wait(400), click(/סנר|מחיאה/), wait(400), click(/קיק/), wait(400), click(/סנר|מחיאה/), wait(800)),
      S("מקליטים רצף", click(/הקלט רצף/), wait(300), key("1"), key("2"), key("1"), key("3"), wait(500), click(/^עצ/), wait(800)),
      S("ומנגנים אותו", click(/נגן רצף/), wait(4000)),
    ],
  },
  notes: {
    sub: "שיר שהופך לתווים",
    steps: [
      S("מעלים שיר", up(SONG), wait(2500)),
      S("בוחרים מה לכתוב — המנגינה או כל התווים", click(/מנגינה ראשית/), wait(900), click(/^מהיר/), wait(900)),
      S("ולוחצים", click(/הפוך את השיר לתווים/), wait(9000)),
      S("והתווים מוכנים", { scroll: 360 }, wait(3000)),
    ],
  },
  piano: {
    sub: "פסנתר על המסך",
    steps: [
      S("לוחצים על הקלידים", ...["דו 4", "דו 4", "סול 4", "סול 4", "לה 4", "לה 4", "סול 4"].flatMap((n) => [click(new RegExp("^" + n)), wait(260)]), wait(800)),
      S("או מנגנים במקלדת המחשב", key("A"), key("S"), key("D"), key("F"), key("G"), wait(1200)),
    ],
  },
  theory: {
    sub: "תאוריה שאפשר לשמוע",
    steps: [
      S("בוחרים סולם", click(/^G$/), wait(900)),
      S("ושומעים אותו", click(/השמעת הסולם/), wait(4500)),
      S("לוחצים על אקורד — ושומעים אותו", { clickNth: ".chord-card, [class*=chord] button", n: 0 }, wait(1200), { clickNth: ".chord-card, [class*=chord] button", n: 3 }, wait(1500)),
    ],
  },
  sing: {
    sub: "שרים — והאתר בודק אם זה מדויק",
    init: fakeSinger,
    steps: [
      S("בוחרים טווח קול", click(/^בינוני/), wait(800)),
      S("ותרגיל — תו בודד או סולם שלם", click(/סולם עולה/), wait(900)),
      S("מתחילים — האתר מנגן את התו", click(/^התחל/), wait(3200)),
      S("שרים — והמחוג מראה אם גבוה או נמוך", wait(5200)),
      S("מחזיקים על התו — ועוברים לבא", wait(9000)),
    ],
  },
  reading: {
    sub: "קוראים תווים — מהר יותר בכל יום",
    steps: [
      S("בוחרים מפתח ורמה", click(/^מפתח סול/), wait(700), click(/^על החמשה/), wait(800)),
      S("מתחילים", click(/התחל תרגול/), wait(1800)),
      S("תו מופיע — לוחצים על שמו", { readNote: true }, wait(1500), { readNote: true }, wait(1500)),
      S("טעיתם? רואים מיד מה נכון", { readNote: "wrong" }, wait(2400), click(/התו הבא/), wait(900)),
      S("והניקוד מתעדכן", { readNote: true }, wait(1400), { readNote: true }, wait(2400)),
    ],
  },
  chordbook: {
    sub: "כל אקורד — בגיטרה ובפסנתר",
    steps: [
      S("בוחרים תו", click(/^Gסול/), wait(900)),
      S("ואת סוג האקורד", click(/^m7/), wait(1200)),
      S("רואים איך מנגנים — בגיטרה ובפסנתר", see(".chordbook-views"), wait(2200)),
      S("ושומעים אותו", click(/נגן יחד/), wait(1800), click(/נגן בפריטה/), wait(2600)),
      S("וגם להפך: לוחצים תווים — ומגלים איזה אקורד זה", click(/מה האקורד/), wait(1000), { clickNth: "button.mini-key.is-white", n: 0 }, wait(500), { clickNth: "button.mini-key.is-white", n: 2 }, wait(500), { clickNth: "button.mini-key.is-white", n: 4 }, wait(2600)),
    ],
  },
  calculator: {
    sub: "טמפו, דיליי, תדר ומשך — בלי חשבונות",
    steps: [
      S("מקישים בקצב השיר — ומקבלים טמפו", { click: /^טאפ/, taps: 7, gap: 600 }, wait(1400)),
      S("ורואים כמה זמן נמשך כל תו — לדיליי וריוורב", see(".calc-lengths"), wait(2600)),
      S("ממירים תדר לתו", type(".calc-pitch input[type=number]", "392"), wait(1800)),
      S("ומחשבים כמה זמן יימשך שיר", type(".calc-grid > :nth-child(4) input[type=number]", "48"), wait(2400)),
    ],
  },
  songbook: {
    sub: "שירון עם אקורדים, מוכן להדפסה",
    steps: [
      S("טוענים דוגמה או כותבים שיר", click(/טען דוגמה/), wait(1500)),
      S("רואים את השירון מעוצב", click(/^תצוגה/), wait(2500)),
      S("ומדפיסים", hover(/^הדפס/), wait(1800)),
    ],
  },
};

/* ------------------------------------------------------------------ */
/* Driving the page                                                    */
/* ------------------------------------------------------------------ */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let mouse = { x: W * 0.62, y: H * 0.55 };

async function glide(page, x, y) {
  const from = { ...mouse };
  const dist = Math.hypot(x - from.x, y - from.y);
  const n = Math.max(10, Math.min(38, Math.round(dist / 18)));
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    await page.mouse.move(from.x + (x - from.x) * e, from.y + (y - from.y) * e);
    await sleep(16);
  }
  mouse = { x, y };
}

async function inView(page, loc) {
  await loc.evaluate((el) => {
    const r = el.getBoundingClientRect();
    if (r.top < 90 || r.bottom > innerHeight - 110) el.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  await sleep(750);
}

function body(page) {
  return page.locator(".tool-body");
}

async function find(page, name) {
  const b = body(page);
  const cands = [
    b.getByRole("button", { name }),
    b.getByRole("tab", { name }),
    b.getByRole("radio", { name }),
    b.getByRole("link", { name }),
    b.getByText(name),
  ];
  for (const c of cands) {
    const n = await c.count();
    for (let i = 0; i < n; i++) {
      const el = c.nth(i);
      if (await el.isVisible()) return el;
    }
  }
  return null;
}

async function act(page, a, log) {
  if (a.wait) return sleep(a.wait);
  if (a.upload) {
    const input = body(page).locator("input[type=file]").first();
    const zone = body(page).locator(".dropzone, [class*=drop]").first();
    if ((await zone.count()) && (await zone.isVisible())) {
      const box = await zone.boundingBox();
      if (box) {
        await glide(page, box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await sleep(90);
        await page.mouse.up();
      }
    }
    await input.setInputFiles(a.upload);
    return;
  }
  if (a.type) {
    const el = body(page).locator(a.type).first();
    await inView(page, el);
    const box = await el.boundingBox();
    await glide(page, box.x + box.width * 0.7, box.y + Math.min(box.height / 2, 24));
    await el.click();
    await el.fill("");
    await el.pressSequentially(a.text, { delay: 55 });
    return;
  }
  if (a.key) {
    const k = a.key === "Space" ? " " : a.key;
    for (let i = 0; i < a.times; i++) {
      await page.keyboard.press(k === " " ? "Space" : k.length === 1 ? k.toLowerCase() : k);
      await sleep(a.gap);
    }
    return;
  }
  if (a.scroll) {
    const steps = 14;
    for (let i = 0; i < steps; i++) {
      await page.mouse.wheel(0, a.scroll / steps);
      await sleep(28);
    }
    return sleep(500);
  }
  if (a.see) {
    const el = page.locator(a.see).first();
    if (await el.count()) await inView(page, el);
    return;
  }
  let el = null;
  if (a.clickAnswer) {
    const opts = body(page).locator(".ear-answers button, [class*=answer] button, [class*=choice] button, [class*=option] button");
    const n = await opts.count();
    if (n) el = opts.nth(Math.min(1, n - 1));
  } else if (a.readNote) {
    // The note on the staff, read from the component's props (letter 0–6 = C–B).
    const letter = await page.evaluate(() => {
      const svg = document.querySelector(".reading-staff");
      if (!svg) return -1;
      let f = svg[Object.keys(svg).find((k) => k.startsWith("__reactFiber$"))];
      while (f && !f.memoizedProps?.question) f = f.return;
      return f ? f.memoizedProps.question.letter : -1;
    });
    if (letter >= 0) el = body(page).locator(".reading-choice").nth(a.readNote === "wrong" ? (letter + 2) % 7 : letter);
  } else if (a.clickNth) {
    const all = body(page).locator(a.clickNth);
    if ((await all.count()) > a.n) el = all.nth(a.n);
  } else {
    el = await find(page, a.click);
  }
  if (!el) {
    log.push(`  ! not found: ${a.click ?? a.clickNth ?? "answer"}`);
    return;
  }
  await inView(page, el);
  const box = await el.boundingBox();
  if (!box) return;
  await glide(page, box.x + box.width / 2, box.y + box.height / 2);
  await sleep(220);
  if (a.hoverOnly) return;
  if (a.taps) {
    // A steady beat on one button (tap tempo), with no gliding in between.
    for (let i = 0; i < a.taps; i++) {
      await page.mouse.down();
      await sleep(90);
      await page.mouse.up();
      await sleep(a.gap - 90);
    }
    return;
  }
  await page.mouse.down();
  await sleep(90);
  await page.mouse.up();
}

/* ------------------------------------------------------------------ */
/* Recording one video                                                 */
/* ------------------------------------------------------------------ */

async function record(browser, id) {
  const spec = TOOLS[id];
  const log = [];
  const ctx = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: 1,
    permissions: ["microphone"],
    locale: "he-IL",
  });
  await ctx.addInitScript(pageSetup);
  if (spec.init) await ctx.addInitScript(spec.init);
  const page = await ctx.newPage();
  const dir = join(WORK, id);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });

  await page.goto(BASE + id, { waitUntil: "networkidle" });
  await page.waitForSelector(".tool-masthead");
  const meta = await page.evaluate(() => {
    const m = document.querySelector(".tool-masthead");
    return {
      paint: getComputedStyle(m).getPropertyValue("--string").trim() || "#f9e26b",
      title: document.querySelector(".masthead-title")?.textContent?.trim() ?? "",
      icon: document.querySelector(".masthead-icon svg")?.outerHTML ?? "",
    };
  });
  await page.evaluate(({ paint }) => document.fonts.ready.then(() => window.__rec.paint(paint)), meta);
  await page.evaluate(
    ({ title, icon, sub }) => window.__rec.card("intro", title, sub, icon),
    { ...meta, sub: spec.sub },
  );
  await page.mouse.move(mouse.x, mouse.y);

  // Frames.
  const cdp = await ctx.newCDPSession(page);
  const frames = [];
  let writing = Promise.resolve();
  if (!DRY) {
    cdp.on("Page.screencastFrame", (f) => {
      const file = join(dir, `f${String(frames.length).padStart(5, "0")}.jpg`);
      frames.push({ t: f.metadata.timestamp, file });
      writing = writing.then(() => writeFileSync(file, Buffer.from(f.data, "base64")));
      cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
    });
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  }
  const t0 = Date.now() / 1000;

  await sleep(2700);
  if (DRY) await page.screenshot({ path: join(OUT_DRY, `${id}-0.png`) });
  await page.evaluate(() => window.__rec.dropCard());
  await sleep(700);

  let n = 0;
  for (const step of spec.steps) {
    n++;
    await page.evaluate(({ n, c }) => window.__rec.caption(n, c), { n, c: step.caption });
    await sleep(1100);
    for (const a of step.actions) await act(page, a, log);
    await sleep(500);
    if (DRY) await page.screenshot({ path: join(OUT_DRY, `${id}-${n}.png`) });
  }
  await page.evaluate(() => window.__rec.caption(0, ""));
  await sleep(500);
  await page.evaluate(
    ({ icon }) => window.__rec.card("outro", "עכשיו תורכם", "חינם, ישר בדפדפן, בלי להתקין כלום", icon),
    meta,
  );
  await sleep(2900);
  if (DRY) await page.screenshot({ path: join(OUT_DRY, `${id}-outro.png`) });
  const t1 = Date.now() / 1000;

  if (DRY) {
    await ctx.close();
    log.unshift(`${id}: dry run`);
    return log;
  }
  await cdp.send("Page.stopScreencast");
  const audio = await page.evaluate(() => {
    const out = window.__recAudio.map((c) => {
      const i16 = new Int16Array(c.data.length);
      for (let i = 0; i < c.data.length; i++) i16[i] = Math.max(-1, Math.min(1, c.data[i])) * 32767;
      let s = "";
      const u8 = new Uint8Array(i16.buffer);
      for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
      return { at: c.at, sr: c.sr, b64: btoa(s) };
    });
    return out;
  });
  await writing;
  await ctx.close();

  // Assemble the frames at a steady rate.
  const start = frames[0]?.t ?? t0;
  const end = Math.max(t1, frames.at(-1).t + 0.04);
  let list = "ffconcat version 1.0\n";
  frames.forEach((f, i) => {
    const next = i + 1 < frames.length ? frames[i + 1].t : end;
    list += `file '${f.file}'\nduration ${Math.max(0.001, next - f.t).toFixed(4)}\n`;
  });
  list += `file '${frames.at(-1).file}'\n`;
  const listFile = join(dir, "list.txt");
  writeFileSync(listFile, list);
  const duration = end - start;

  // Mix the sound back in time with the frames.
  const mix = new Float32Array(Math.ceil(duration * SR) + SR);
  let peak = 0;
  for (const c of audio) {
    const buf = Buffer.from(c.b64, "base64");
    const pcm = new Int16Array(buf.buffer, buf.byteOffset, buf.length / 2);
    const offset = (c.at / 1000 - start) * SR;
    const ratio = c.sr / SR;
    const len = Math.floor(pcm.length / ratio);
    for (let i = 0; i < len; i++) {
      const j = Math.round(offset + i);
      if (j < 0 || j >= mix.length) continue;
      const s = pcm[Math.min(pcm.length - 1, Math.floor(i * ratio))] / 32767;
      mix[j] += s;
      if (Math.abs(mix[j]) > peak) peak = Math.abs(mix[j]);
    }
  }
  const mp4 = join(OUT, `${id}.mp4`);
  const vargs = ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", listFile];
  let hasAudio = false;
  if (peak > 0.003) {
    hasAudio = true;
    const scale = peak > 0.9 ? 0.9 / peak : 1;
    const wav = Buffer.alloc(44 + mix.length * 2);
    wav.write("RIFF", 0);
    wav.writeUInt32LE(36 + mix.length * 2, 4);
    wav.write("WAVEfmt ", 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(SR, 24);
    wav.writeUInt32LE(SR * 2, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write("data", 36);
    wav.writeUInt32LE(mix.length * 2, 40);
    for (let i = 0; i < mix.length; i++) wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, mix[i] * scale)) * 32767), 44 + i * 2);
    const wavFile = join(dir, "sound.wav");
    writeFileSync(wavFile, wav);
    vargs.push("-i", wavFile);
  }
  vargs.push(
    "-vf", `fps=${FPS},scale=${W}:${H}:flags=lanczos,format=yuv420p`,
    "-c:v", "libx264", "-preset", "slow", "-crf", "26", "-tune", "stillimage", "-movflags", "+faststart",
    "-t", duration.toFixed(2),
  );
  if (hasAudio) vargs.push("-c:a", "aac", "-b:a", "80k", "-ar", "44100", "-ac", "1");
  vargs.push(mp4);
  execFileSync("ffmpeg", vargs);
  // The still: a frame from the first step, just after the opening card.
  execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", "4.6", "-i", mp4, "-frames:v", "1", "-c:v", "libwebp", "-quality", "80", join(OUT, `${id}.webp`)]);
  rmSync(dir, { recursive: true, force: true });
  log.unshift(`${id}: ${duration.toFixed(1)}s, ${frames.length} frames, sound ${hasAudio ? "yes" : "no"}`);
  return log;
}

/* ------------------------------------------------------------------ */

const OUT_DRY = join(WORK, "dry");
prepareInputs();
mkdirSync(OUT_DRY, { recursive: true });
const browser = await chromium.launch({
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    "--autoplay-policy=no-user-gesture-required",
  ],
});
const list = ids.length ? ids : Object.keys(TOOLS);
for (const id of list) {
  if (!TOOLS[id]) {
    console.log(`${id}: no steps written for it`);
    process.exitCode = 1;
    continue;
  }
  mouse = { x: W * 0.62, y: H * 0.55 };
  try {
    const log = await record(browser, id);
    console.log(log.join("\n"));
    if (log.some((line) => line.includes("! not found:"))) process.exitCode = 1;
  } catch (err) {
    console.log(`${id}: FAILED — ${err.message.split("\n")[0]}`);
    process.exitCode = 1;
  }
}
await browser.close();
if (DRY) console.log(`screenshots in ${OUT_DRY}`);
else rmSync(WORK, { recursive: true, force: true });
