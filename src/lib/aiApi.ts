/**
 * The site's side of the server AI: the language model (tidying, summary,
 * translation, the assistant) and vocal separation. Both run in Supabase
 * functions that hold the keys; the browser sends the work and shows the
 * result, and nothing is installed or fetched onto the device.
 */
import { announceCredits, announceCreditsFrom, announceEmpty } from "./credits";
import { PART_CHARS, SPEAKER_CONTEXT, joinReplies, splitText, textLines } from "../../supabase/functions/_shared/text";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, getSupabase } from "./supabase";

const FUNCTIONS = `${SUPABASE_URL}/functions/v1`;

export class AiError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const MESSAGES: Record<string, string> = {
  signed_out: "כדי להשתמש ב־AI צריך להתחבר לחשבון. ההתחברות חינמית ולוקחת רגע.",
  not_configured: "היכולת הזאת עדיין לא הופעלה באתר. מנהל האתר צריך להזין מפתח לשירות.",
  quota: "נגמרה המכסה היומית של החשבון לפעולה הזאת. אפשר להמשיך מחר.",
  credits: "אין מספיק קרדיטים לפעולה הזאת. הקרדיטים היומיים מתחדשים בחצות — ואפשר לקבל עוד כבר עכשיו, בהזמנת חברים מדף „הקרדיטים שלי”.",
  too_large: "הטקסט או הקובץ גדולים מדי לשליחה.",
  provider_key: "השירות דחה את המפתח של האתר. מנהל האתר צריך לבדוק אותו.",
  provider_credit: "נגמר האשראי של האתר בשירות ההפרדה. מנהל האתר צריך לטעון אותו.",
  provider_busy: "השירות עמוס כרגע. המתן דקה ונסה שוב.",
  provider_unreachable: "לא הצלחנו להגיע לשירות. נסה שוב בעוד רגע.",
  provider_error: "השירות החזיר שגיאה. נסה שוב בעוד רגע.",
  storage: "לא הצלחנו להעלות את הקובץ לשרת. נסה שוב.",
  network: "החיבור לשרת נכשל. בדוק את האינטרנט ונסה שוב.",
  cancelled: "בוטל.",
  timeout: "השירות לא סיים בזמן. נסה שוב, או שלח טקסט קצר יותר.",
  not_found: "לא זוהה שיר בקטע הזה. נסה קטע ארוך יותר או ברור יותר.",
};

export function describeAiError(code: string, status?: number) {
  return MESSAGES[code] ?? `הפעולה נכשלה${status ? ` (${status})` : ""}. נסה שוב בעוד רגע.`;
}

/**
 * The account's token. A token the browser kept past its expiry is the
 * usual reason a signed-in visitor got "sign in first": `fresh` asks the
 * auth server for a new one, which is what the retry after a 401 does.
 */
async function token(fresh = false) {
  const auth = (await getSupabase()).auth;
  if (fresh) {
    const { data } = await auth.refreshSession().catch(() => ({ data: { session: null } }));
    if (data.session?.access_token) return data.session.access_token;
  }
  const { data } = await auth.getSession();
  const session = data.session;
  if (!session?.access_token) throw new AiError("signed_out", MESSAGES.signed_out);
  // Expired or about to: refresh before asking, rather than after a refusal.
  if (!fresh && session.expires_at && session.expires_at * 1000 - Date.now() < 30_000) return token(true);
  return session.access_token;
}

/** Whether a refusal is one a fresh token could turn into an answer. */
function staleToken(status: number) {
  return status === 401;
}

/** One call to a site function; the error, if any, comes back ready to show. */
async function call<T>(name: string, init: RequestInit & { query?: Record<string, string> } = {}, retried = false): Promise<T> {
  const access = await token(retried);
  const query = init.query ? `?${new URLSearchParams(init.query)}` : "";
  let response: Response;
  try {
    response = await fetch(`${FUNCTIONS}/${name}${query}`, {
      ...init,
      headers: {
        ...(init.headers ?? {}),
        Authorization: `Bearer ${access}`,
        apikey: SUPABASE_PUBLISHABLE_KEY,
      },
    });
  } catch (caught) {
    if (caught instanceof DOMException && caught.name === "AbortError") {
      throw new AiError("cancelled", MESSAGES.cancelled);
    }
    throw new AiError("network", MESSAGES.network);
  }
  if (staleToken(response.status) && !retried && !(init.body instanceof FormData)) return call<T>(name, init, true);
  const body = (await response.json().catch(() => null)) as (T & { error?: string; credits?: unknown }) | null;
  if (!response.ok) {
    const code = body?.error ?? (response.status === 401 ? "signed_out" : "http");
    if (code === "credits") announceEmpty(body?.credits);
    throw new AiError(code, describeAiError(code, response.status));
  }
  if (body?.credits) announceCredits(body.credits);
  return body as T;
}

/** A refusal from a function that answers with a stream or a file: its code, and the credits it names. */
async function refusal(response: Response) {
  const body = (await response.json().catch(() => null)) as { error?: string; credits?: unknown } | null;
  const code = body?.error ?? (response.status === 401 ? "signed_out" : "http");
  if (code === "credits") announceEmpty(body?.credits);
  return new AiError(code, describeAiError(code, response.status));
}

// ---------------------------------------------------------------------------
// The language model
// ---------------------------------------------------------------------------

export type LyricGloss = { transliteration: string; translation: string };

/**
 * The model's answer to "lyrics": one "transliteration || translation" line
 * per line of the song. Null when the lines do not match up, so the page
 * never pins a translation to the wrong line.
 */
export function parseLyricGloss(reply: string, lines: string[]): LyricGloss[] | null {
  const out = reply.replace(/\r/g, "").split("\n").map((line) => line.trim());
  while (out.length && !out[0]) out.shift();
  while (out.length && !out[out.length - 1]) out.pop();
  const split = (raw: string): LyricGloss => {
    const [left, ...rest] = raw.split("||");
    return rest.length ? { transliteration: left.trim(), translation: rest.join("||").trim() } : { transliteration: "", translation: left.trim() };
  };
  const blank = { transliteration: "", translation: "" };
  if (out.length === lines.length) return out.map((raw) => (raw ? split(raw) : blank));
  // The model dropped (or added) blank lines: line the sung lines up in order.
  const answers = out.filter(Boolean);
  if (answers.length !== lines.filter((line) => line.trim()).length) return null;
  let cursor = 0;
  return lines.map((line) => (line.trim() ? split(answers[cursor++]) : blank));
}

export type AiAction = "polish" | "summarize" | "translate" | "speakers" | "explain" | "lyrics" | "chat";
export type ChatMessage = { role: "user" | "assistant"; content: string };
/** Answer only; write a plan and wait; or carry the task out as an agent. */
export type AssistantMode = "question" | "plan" | "execute";
export type AssistantAction = { type: "navigate"; route: string };
export type AiReply = {
  text: string;
  model: string;
  tokens: number;
  used: number;
  limit: number;
  action?: AssistantAction | null;
  /** The model ran out of room before the end. */
  truncated?: boolean;
};

/** Tidies, summarises or translates a text; explains a song; translates lyrics line by line. */
export function transformText(
  action: Exclude<AiAction, "chat">,
  text: string,
  options: { language?: string; signal?: AbortSignal; before?: string[] } = {},
) {
  return call<AiReply>("ai", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, text, language: options.language, before: options.before }),
    signal: options.signal,
  });
}

export type LongReply = {
  text: string;
  /** The source from where the work stopped, when a later part failed. */
  rest: string;
  problem: string | null;
  truncated: boolean;
};

/**
 * The same for a text of any length: in parts, one after the other, each one
 * small enough for the server to finish. When a later part fails, what was
 * done so far comes back with the rest of the source, not an error.
 */
export async function transformLong(
  action: "polish" | "translate" | "speakers",
  text: string,
  options: { language?: string; signal?: AbortSignal; onPart?: (done: number, total: number) => void } = {},
): Promise<LongReply> {
  const parts = splitText(text, PART_CHARS);
  const done: string[] = [];
  const lines: string[] = [];
  let truncated = false;
  const sofar = () => (action === "speakers" ? lines.join("\n") : joinReplies(parts.slice(0, done.length), done));
  for (const [index, part] of parts.entries()) {
    options.onPart?.(index, parts.length);
    try {
      // Beside the text, not in it: the price is of the text alone.
      const before = action === "speakers" && lines.length ? lines.slice(-SPEAKER_CONTEXT) : undefined;
      const reply = await transformText(action, action === "speakers" ? part.trim() : part, { language: options.language, signal: options.signal, before });
      truncated ||= Boolean(reply.truncated);
      if (action === "speakers") lines.push(...textLines(reply.text));
      done.push(reply.text);
    } catch (caught) {
      if (!done.length || options.signal?.aborted) throw caught;
      return {
        text: sofar(),
        rest: parts.slice(index).join(""),
        problem: caught instanceof Error ? caught.message : "החיבור נכשל.",
        truncated,
      };
    }
  }
  return { text: sofar(), rest: "", problem: null, truncated };
}

/** What the page tells the model about itself before each reply. */
export type ChatContext = {
  /** A few lines about what is on screen, from the mounted tools. */
  state?: string;
  /** The actions the site offers, as the model reads them; only in execute mode. */
  catalog?: string;
  /** The tools the site has today, one line each, so the model's list is never stale. */
  tools?: string;
};

export type ChatOptions = {
  /** The tool the visitor is looking at, so the answer can be about it. */
  tool?: string | null;
  detailed?: boolean;
  mode?: AssistantMode;
  context?: ChatContext;
  signal?: AbortSignal;
  /** Told which model is answering, as soon as the reply starts. */
  onModel?: (model: string) => void;
  /** The conversation's id: the server charges a conversation once, on its first message. */
  chat?: string;
};

/** The assistant's next reply to a conversation, all at once. */
export function chat(messages: ChatMessage[], options: ChatOptions = {}) {
  return call<AiReply & { tools?: string[] }>("ai", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "chat", messages, tool: options.tool ?? undefined, detailed: options.detailed ?? false, mode: options.mode ?? "question", context: options.context, chat: options.chat }),
    signal: options.signal,
  });
}

/**
 * The same reply as it is written: `onDelta` gets each piece of text and
 * the promise resolves with the whole. Falls back to one reply when the
 * server does not stream.
 */
export async function chatStream(
  messages: ChatMessage[],
  options: ChatOptions,
  onDelta: (piece: string) => void,
  retried = false,
): Promise<string> {
  const access = await token(retried);
  let response: Response;
  try {
    response = await fetch(`${FUNCTIONS}/ai`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${access}`,
        apikey: SUPABASE_PUBLISHABLE_KEY,
      },
      body: JSON.stringify({
        action: "chat",
        messages,
        tool: options.tool ?? undefined,
        detailed: options.detailed ?? false,
        mode: options.mode ?? "question",
        context: options.context,
        chat: options.chat,
        stream: true,
      }),
      signal: options.signal,
    });
  } catch (caught) {
    if (caught instanceof DOMException && caught.name === "AbortError") throw new AiError("cancelled", MESSAGES.cancelled);
    throw new AiError("network", MESSAGES.network);
  }
  if (staleToken(response.status) && !retried) return chatStream(messages, options, onDelta, true);
  if (!response.ok) throw await refusal(response);
  announceCreditsFrom(response);
  const answering = response.headers.get("X-Model");
  if (answering) options.onModel?.(answering);
  const type = response.headers.get("Content-Type") ?? "";
  if (!type.includes("text/event-stream") || !response.body) {
    const body = (await response.json()) as AiReply;
    onDelta(body.text);
    return body.text;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let whole = "";
  let streamError: string | null = null;
  const take = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) return;
    const data = trimmed.slice(5).trim();
    if (!data || data === "[DONE]") return;
    try {
      const parsed = JSON.parse(data) as {
        choices?: { delta?: { content?: string | null; text?: string }; text?: string; message?: { content?: string } }[];
        error?: { message?: string } | string;
      };
      // An error the service sent inside the stream, after the 200 — the
      // reason a reply sometimes came back blank.
      if (parsed.error && !parsed.choices) {
        streamError = typeof parsed.error === "string" ? parsed.error : parsed.error.message ?? "error";
        return;
      }
      const choice = parsed.choices?.[0];
      const piece = choice?.delta?.content ?? choice?.delta?.text ?? choice?.text ?? choice?.message?.content;
      if (piece) {
        whole += piece;
        onDelta(piece);
      }
    } catch {
      // A partial or keep-alive line; the next chunk completes it.
    }
  };
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      lines.forEach(take);
    }
    pending += decoder.decode();
    if (pending.trim()) take(pending);
  } catch (caught) {
    if (caught instanceof DOMException && caught.name === "AbortError") throw new AiError("cancelled", MESSAGES.cancelled);
    // The connection dropped mid-reply: what arrived is kept when it is
    // something, and the whole is asked for again when it is nothing.
    if (whole.trim()) return whole;
    throw new AiError("network", MESSAGES.network);
  }
  if (whole.trim()) return whole;
  if (options.signal?.aborted) throw new AiError("cancelled", MESSAGES.cancelled);
  // Nothing came through the stream (the service broke off, or answered with
  // an error inside it): one plain, unstreamed request, which the server
  // routes past the broken service. A conversation already paid for is not
  // charged again.
  if (streamError) console.warn("the assistant's stream carried an error:", streamError);
  const plain = await chat(messages, options);
  onDelta(plain.text);
  return plain.text;
}

// ---------------------------------------------------------------------------
// Vocal separation
// ---------------------------------------------------------------------------

export type SeparationJob = { id: string; used: number; limit: number };
export type SeparationStatus =
  | { status: "starting" | "processing" | "queued"; percent: number | null }
  | { status: "done"; vocals: string | null; instrumental: string | null; stems?: Record<string, string> }
  | { status: "failed"; message: string };

/** Checks whether server-side separation is configured without uploading the song. */
export function separationAvailability(signal?: AbortSignal) {
  return call<{ configured: boolean }>("separate", {
    method: "GET",
    query: { availability: "1" },
    signal,
  });
}

/** Sends the song up and starts the job. */
export function startSeparation(file: File, signal?: AbortSignal, mode: "vocals" | "stems" = "vocals") {
  const form = new FormData();
  form.append("file", file, file.name);
  form.append("mode", mode);
  return call<SeparationJob>("separate", { method: "POST", body: form, signal });
}

export function separationStatus(id: string, signal?: AbortSignal) {
  return call<SeparationStatus>("separate", { method: "GET", query: { id }, signal });
}

/** A finished stem, as decoded audio. */
export async function fetchStem(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  const access = await token();
  const response = await fetch(`${FUNCTIONS}/separate?${new URLSearchParams({ fetch: url })}`, {
    headers: { Authorization: `Bearer ${access}`, apikey: SUPABASE_PUBLISHABLE_KEY },
    signal,
  }).catch(() => {
    throw new AiError("network", MESSAGES.network);
  });
  if (!response.ok) throw new AiError("provider_error", MESSAGES.provider_error);
  return response.arrayBuffer();
}

/**
 * Runs a whole separation: upload, wait, fetch. Reports what it is doing;
 * resolves with the decoded stems the visitor asked for.
 */
export async function separateOnServer(
  file: File,
  decode: (bytes: ArrayBuffer) => Promise<AudioBuffer>,
  report: (message: string, percent: number | null) => void,
  signal?: AbortSignal,
  mode: "vocals" | "stems" = "vocals",
): Promise<{ vocals: AudioBuffer | null; instrumental: AudioBuffer | null; stems: Record<string, AudioBuffer>; used: number; limit: number }> {
  report("שולח את השיר לשרת…", 5);
  const job = await startSeparation(file, signal, mode);
  report("השרת מפריד את השירה מהליווי…", 10);
  const startedAt = Date.now();
  for (;;) {
    if (signal?.aborted) throw new AiError("cancelled", MESSAGES.cancelled);
    await new Promise((resolve) => setTimeout(resolve, 2500));
    const state = await separationStatus(job.id, signal);
    if (state.status === "done") {
      report("מוריד את התוצאה…", 90);
      if (mode === "stems") {
        const entries = Object.entries(state.stems ?? {});
        const decoded = await Promise.all(entries.map(([, url]) => fetchStem(url, signal).then(decode)));
        const stems: Record<string, AudioBuffer> = {};
        entries.forEach(([name], index) => {
          stems[name] = decoded[index];
        });
        report("ההפרדה הושלמה.", 100);
        return { vocals: stems.vocals ?? null, instrumental: null, stems, used: job.used, limit: job.limit };
      }
      const [vocals, instrumental] = await Promise.all([
        state.vocals ? fetchStem(state.vocals, signal).then(decode) : Promise.resolve(null),
        state.instrumental ? fetchStem(state.instrumental, signal).then(decode) : Promise.resolve(null),
      ]);
      report("ההפרדה הושלמה.", 100);
      return { vocals, instrumental, stems: {}, used: job.used, limit: job.limit };
    }
    if (state.status === "failed") {
      throw new AiError("provider_error", state.message ? `ההפרדה נכשלה: ${state.message}` : MESSAGES.provider_error);
    }
    // Without a percentage from the model, the wait itself is the progress:
    // the accurate settings take two or three minutes a song, so the bar
    // creeps toward the end over about that long.
    const elapsed = (Date.now() - startedAt) / 1000;
    const guessed = Math.min(85, 10 + Math.round(elapsed * 0.45));
    report(
      state.status === "starting" || state.status === "queued" ? "ממתין לתור בשרת…" : "השרת מפריד את השירה מהליווי…",
      state.percent !== null ? 10 + Math.round(state.percent * 0.75) : guessed,
    );
  }
}

// ---------------------------------------------------------------------------
// Text to speech
// ---------------------------------------------------------------------------

/** What a visitor sees when the server has no voice yet: what the site needs, and what works meanwhile. */
const NO_VOICE =
  "הקראה לקובץ עדיין לא הופעלה באתר. מנהל האתר צריך להוסיף מפתח של Google Gemini (GEMINI_API_KEY), שאפשר לקבל בחינם. בינתיים אפשר להקשיב בדפדפן.";

/**
 * A spoken recording of the text, as a file, from the server's voice: a WAV
 * from Google's voice, or what a service set up with TTS_API_KEY sends (an
 * MP3 unless asked for a WAV). The file's type says which.
 */
export async function speakToFile(
  text: string,
  options: { voice?: string; speed?: number; format?: "mp3" | "wav"; signal?: AbortSignal } = {},
): Promise<File> {
  const access = await token();
  let response: Response;
  try {
    response = await fetch(`${FUNCTIONS}/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${access}`, apikey: SUPABASE_PUBLISHABLE_KEY },
      // The audio comes back as base64 in JSON: some filtered connections
      // (NetFree, for one) hold back a reply that is an audio file.
      body: JSON.stringify({ text, voice: options.voice, speed: options.speed, format: options.format ?? "mp3", encoding: "base64" }),
      signal: options.signal,
    });
  } catch (caught) {
    if (caught instanceof DOMException && caught.name === "AbortError") throw new AiError("cancelled", MESSAGES.cancelled);
    throw new AiError("network", MESSAGES.network);
  }
  if (!response.ok) {
    const error = await refusal(response);
    throw error.code === "not_configured" ? new AiError(error.code, NO_VOICE) : error;
  }
  announceCreditsFrom(response);
  let bytes: ArrayBuffer;
  let type = response.headers.get("Content-Type") ?? "";
  try {
    if (/json/i.test(type)) {
      const answer = (await response.json()) as { audio?: unknown; type?: unknown };
      if (typeof answer.audio !== "string" || !answer.audio) throw new AiError("provider_error", MESSAGES.provider_error);
      bytes = Uint8Array.from(atob(answer.audio), (char) => char.charCodeAt(0)).buffer;
      type = typeof answer.type === "string" ? answer.type : "";
    } else {
      // A server from before the JSON reply sends the file itself.
      bytes = await response.arrayBuffer();
    }
  } catch (caught) {
    if (caught instanceof AiError) throw caught;
    if (caught instanceof DOMException && caught.name === "AbortError") throw new AiError("cancelled", MESSAGES.cancelled);
    throw new AiError("network", MESSAGES.network);
  }
  const wav = /wav/i.test(type);
  return new File([bytes], wav ? "speech.wav" : "speech.mp3", { type: wav ? "audio/wav" : "audio/mpeg" });
}

// ---------------------------------------------------------------------------
// Song identification
// ---------------------------------------------------------------------------

export type Identification =
  | { found: false; used: number; limit: number }
  | {
      found: true;
      artist: string | null;
      title: string | null;
      album: string | null;
      releaseDate: string | null;
      label: string | null;
      timecode: string | null;
      // youtube: the song's video (a watch address, never a search); absent from an older server.
      links: { song: string | null; appleMusic: string | null; spotify: string | null; deezer: string | null; youtube?: string | null };
      artwork: string | null;
      used: number;
      limit: number;
    };

export function identifyAvailability(signal?: AbortSignal) {
  return call<{ configured: boolean }>("identify", { method: "GET", query: { availability: "1" }, signal });
}

/**
 * The song's video, looked up again from its page on AudD (lis.tn) — for an
 * identification whose page did not answer in time. Free, and null when the
 * page has no video.
 */
export async function findSongVideo(songPage: string, signal?: AbortSignal) {
  const { youtube } = await call<{ youtube?: unknown }>("identify", { method: "GET", query: { video: songPage }, signal });
  return typeof youtube === "string" ? youtube : null;
}

/** Asks the recognition service about a clip of a few seconds. */
export function identifySong(clip: Blob, signal?: AbortSignal) {
  const form = new FormData();
  form.append("file", clip, "clip.wav");
  return call<Identification>("identify", { method: "POST", body: form, signal });
}
