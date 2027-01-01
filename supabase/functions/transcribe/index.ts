/**
 * Speech to text, on the server.
 *
 * The site sends one window of a recording at a time — mono, 16 kHz, WAV —
 * and this function passes it to a speech-recognition service and hands the
 * timed text back. The service's key lives here, as a secret, and never in
 * the site; a visitor has to be signed in, and each account gets a daily
 * allowance of audio so one person cannot run up the bill.
 *
 * Settings, as function secrets (Project Settings → Edge Functions → Secrets)
 * or as rows of private.stt_settings, which only the service role reads:
 *   STT_API_KEY        the service's key — required
 *   STT_BASE_URL       an OpenAI-compatible base, default https://api.openai.com/v1
 *                      (Groq: https://api.groq.com/openai/v1)
 *   STT_MODEL          default whisper-1 (Groq: whisper-large-v3)
 *   STT_DAILY_SECONDS  audio allowed per account per day, default 4 hours
 *
 * Each window is paid for in credits (supabase/credits.sql): the "minute"
 * price for every minute of audio, counted over the day so a minute split
 * between two windows is paid once. A window the service fails on is refunded.
 */
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { charge, creditSummary, refund, refused } from "../_shared/credits.ts";
import { minutesCrossed } from "../_shared/pricing.ts";
import { wavSeconds } from "../_shared/rules.ts";

const MAX_BYTES = 25 * 1024 * 1024;
const DEFAULT_DAILY_SECONDS = 4 * 3600;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
  });
}

/**
 * Adds to the day's seconds in one step and returns the new total, so windows
 * sent side by side are all counted. `seconds` is negative to give some back.
 */
async function addSeconds(admin: SupabaseClient, userId: string, day: string, seconds: number) {
  const { data: total, error } = await admin.rpc("stt_usage_add", { p_user: userId, p_day: day, p_seconds: seconds });
  if (!error && total !== null) return Number(total);
  // A project that has not run the latest schema.sql: read, then write.
  const { data: usage } = await admin.from("stt_usage").select("seconds").eq("user_id", userId).eq("day", day).maybeSingle();
  const next = Math.max(0, Number(usage?.seconds ?? 0) + seconds);
  await admin.from("stt_usage").upsert({ user_id: userId, day, seconds: next }, { onConflict: "user_id,day" });
  return next;
}

/** Whisper names the language; the site works in ISO codes. */
const LANGUAGE_CODES: Record<string, string> = {
  hebrew: "he",
  english: "en",
  arabic: "ar",
  russian: "ru",
  french: "fr",
  spanish: "es",
  yiddish: "yi",
};

type Segment = { start: number; end: number | null; text: string };

/** A secret wins; the private table is the fallback for a project set up from the database. */
async function settings(admin: SupabaseClient) {
  const fromEnv = (name: string) => Deno.env.get(name)?.trim() || undefined;
  const { data } = await admin.rpc("stt_settings");
  const stored = new Map<string, string>((data ?? []).map((row: { key: string; value: string }) => [row.key, row.value]));
  const get = (name: string) => fromEnv(name) ?? (stored.get(name)?.trim() || undefined);
  return {
    apiKey: get("STT_API_KEY"),
    baseUrl: (get("STT_BASE_URL") ?? "https://api.openai.com/v1").replace(/\/+$/, ""),
    model: get("STT_MODEL") ?? "whisper-1",
    dailySeconds: Number(get("STT_DAILY_SECONDS")) || DEFAULT_DAILY_SECONDS,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json(405, { error: "method" });

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { apiKey, baseUrl: base, model, dailySeconds: limit } = await settings(admin);
  if (!apiKey) return json(503, { error: "not_configured" });

  const authorization = req.headers.get("Authorization") ?? "";
  const token = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!token) return json(401, { error: "signed_out" });

  const asVisitor = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authorization } },
  });
  const { data: { user }, error: userError } = await asVisitor.auth.getUser(token);
  if (userError || !user) return json(401, { error: "signed_out" });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return json(400, { error: "bad_request" });
  }
  const file = form.get("file");
  if (!(file instanceof File)) return json(400, { error: "bad_request" });
  if (file.size > MAX_BYTES) return json(413, { error: "too_large" });
  const language = typeof form.get("language") === "string" ? String(form.get("language")).trim() : "";
  // Word timestamps, for lyrics that light up word by word.
  const wantWords = form.get("words") === "1";
  const bytes = await file.arrayBuffer();
  const length = wavSeconds(bytes);
  if (length === null) return json(400, { error: "bad_request" });
  const seconds = Math.max(1, Math.round(length));

  // The daily allowance, kept with the service role so the site cannot edit it.
  // The window is counted before the work and given back if nothing comes of it.
  const day = new Date().toISOString().slice(0, 10);
  const used = Math.max(0, (await addSeconds(admin, user.id, day, seconds)) - seconds);
  if (used + seconds > limit) {
    await addSeconds(admin, user.id, day, -seconds);
    return json(429, { error: "quota", used, limit });
  }

  const paid = await charge(admin, user, wantWords ? "lyrics" : "transcript", "minute", minutesCrossed(used, seconds));
  if (!paid.ok) {
    await addSeconds(admin, user.id, day, -seconds);
    return refused(paid);
  }
  const fail = async (status: number, reply: Record<string, unknown>) => {
    await refund(admin, user, paid);
    await addSeconds(admin, user.id, day, -seconds);
    return json(status, reply);
  };

  const upstream = new FormData();
  upstream.append("file", new Blob([bytes], { type: "audio/wav" }), "audio.wav");
  upstream.append("model", model);
  upstream.append("response_format", "verbose_json");
  upstream.append("temperature", "0");
  if (wantWords) {
    upstream.append("timestamp_granularities[]", "word");
    upstream.append("timestamp_granularities[]", "segment");
  }
  if (language) upstream.append("language", language);

  let response: Response;
  try {
    response = await fetch(`${base}/audio/transcriptions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: upstream,
    });
  } catch (caught) {
    console.error("speech service unreachable", caught);
    return await fail(502, { error: "provider_unreachable" });
  }
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 300);
    console.error("speech service refused", response.status, detail);
    if (response.status === 401 || response.status === 403) return await fail(502, { error: "provider_key" });
    if (response.status === 429) return await fail(502, { error: "provider_busy" });
    if (response.status === 413) return await fail(413, { error: "too_large" });
    return await fail(502, { error: "provider_error", status: response.status });
  }

  const parsed = (await response.json().catch(() => null)) as {
    text?: string;
    language?: string;
    segments?: { start?: number; end?: number; text?: string }[];
    words?: { word?: string; start?: number; end?: number }[];
  } | null;
  if (!parsed || typeof parsed !== "object") {
    console.error("speech service sent an unreadable reply");
    return await fail(502, { error: "provider_error", status: response.status });
  }
  const words = wantWords && Array.isArray(parsed.words)
    ? parsed.words
        .map((item) => ({ word: String(item.word ?? "").trim(), start: Number(item.start) || 0, end: Number(item.end) || 0 }))
        .filter((item) => item.word.length > 0)
    : undefined;
  const segments: Segment[] = Array.isArray(parsed.segments)
    ? parsed.segments
        .map((item) => ({
          start: Number(item.start) || 0,
          end: Number.isFinite(item.end) ? Number(item.end) : null,
          text: String(item.text ?? "").trim(),
        }))
        .filter((item) => item.text.length > 0)
    : parsed.text?.trim()
      ? [{ start: 0, end: seconds, text: parsed.text.trim() }]
      : [];

  const heard = parsed.language?.toLowerCase();
  return json(200, {
    segments,
    ...(words ? { words } : {}),
    language: language || (heard ? (LANGUAGE_CODES[heard] ?? heard) : null),
    model,
    seconds,
    used: used + seconds,
    limit,
    credits: creditSummary(paid),
  });
});
