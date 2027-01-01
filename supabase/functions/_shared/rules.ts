/**
 * Small decisions the functions make about what a browser sent them — pure,
 * with no imports, so the site's own tests check them.
 */

/** Whether a stored path is inside the account's own folder. */
export function ownsPath(userId: string, path: unknown): path is string {
  return typeof path === "string" && Boolean(userId) && path.startsWith(`${userId}/`) && !path.split("/").includes("..");
}

/** Whether a link with this expiry still opens. */
export function isLive(share: { revoked_at: string | null; expires_at: string | null }, now: number) {
  if (share.revoked_at) return false;
  return !share.expires_at || new Date(share.expires_at).getTime() >= now;
}

/** Bytes in a second of what the site sends: 16 kHz, mono, 16-bit. */
const SITE_BYTES_PER_SECOND = 32_000;

/**
 * Seconds of audio in a WAV file, or null when it is not one. The header is
 * the sender's word, so it can only make the clip longer than the site's own
 * format says it is, never shorter.
 */
export function wavSeconds(bytes: ArrayBuffer): number | null {
  if (bytes.byteLength < 44) return null;
  const view = new DataView(bytes);
  const tag = (at: number) => String.fromCharCode(...new Uint8Array(bytes, at, 4));
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE" || tag(12) !== "fmt ") return null;
  const pcm = view.getUint16(20, true) === 1;
  const channels = view.getUint16(22, true);
  const sampleRate = view.getUint32(24, true);
  const bits = view.getUint16(34, true);
  if (!pcm || !channels || !sampleRate || !bits) return null;
  const body = bytes.byteLength - 44;
  return Math.max(body / (sampleRate * channels * (bits / 8)), body / SITE_BYTES_PER_SECOND);
}

/** The uploaded song behind a separation job, when it is this account's: read from the signed URL the job was given. */
export function separationUpload(userId: string, audio: unknown, bucket = "works"): string | null {
  if (typeof audio !== "string") return null;
  try {
    const marker = `/object/sign/${bucket}/`;
    const { pathname } = new URL(audio);
    const at = pathname.indexOf(marker);
    if (at < 0) return null;
    const path = decodeURIComponent(pathname.slice(at + marker.length));
    return ownsPath(userId, path) && path.startsWith(`${userId}/separate/`) ? path : null;
  } catch {
    return null;
  }
}

/**
 * The words in a streamed reply, counted as it goes by: the text inside the
 * events, not the JSON around it.
 */
export function streamCounter() {
  let pending = "";
  let characters = 0;
  const take = (line: string) => {
    const data = line.trim().replace(/^data:\s*/, "");
    if (data === line.trim() || !data || data === "[DONE]") return;
    try {
      const choice = JSON.parse(data)?.choices?.[0];
      const piece = choice?.delta?.content ?? choice?.delta?.text ?? choice?.text ?? choice?.message?.content;
      if (typeof piece === "string") characters += piece.length;
    } catch {
      // Not an event of words.
    }
  };
  return {
    push(text: string) {
      pending += text;
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      lines.forEach(take);
    },
    /** How many characters of reply there were, once the stream is over. */
    end() {
      take(pending);
      pending = "";
      return characters;
    },
  };
}

/**
 * Passes a reply through as it arrives and reports its length exactly once,
 * however it ends: finished, broken, or stopped by the visitor. Stopping also
 * ends the read in progress, so both paths run for the same stream.
 */
export function meterStream(body: ReadableStream<Uint8Array>, onEnd: (characters: number) => Promise<void>) {
  const counter = streamCounter();
  const decoder = new TextDecoder();
  const reader = body.getReader();
  let ended: Promise<void> | null = null;
  const end = () => (ended ??= onEnd(counter.end()));
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done } = await reader.read();
        if (!done) {
          counter.push(decoder.decode(value, { stream: true }));
          controller.enqueue(value);
          return;
        }
        await end();
        controller.close();
      } catch (caught) {
        await end();
        controller.error(caught);
      }
    },
    async cancel(reason) {
      await reader.cancel(reason).catch(() => undefined);
      await end();
    },
  });
}
