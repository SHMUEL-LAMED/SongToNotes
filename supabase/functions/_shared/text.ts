/**
 * Long texts in parts — pure, with no imports, shared by the ai function and
 * the site. A model's reply has a length of its own, so a long transcript sent
 * in one piece comes back with its end missing.
 */

/** What one reply can hold with room to spare, in characters of source. */
export const CHUNK_CHARS = 5_000;
/** What the site sends in one request: whole units of the price, and a few chunks of work. */
export const PART_CHARS = 20_000;
/** Lines of the part before that go along, so the speakers keep their names. */
export const SPEAKER_CONTEXT = 4;

/**
 * Cuts a text into pieces of at most `max` characters: at a paragraph when
 * there is one in the second half, else at a line, a sentence or a word. The
 * pieces put together are the text, character for character.
 */
export function splitText(text: string, max: number): string[] {
  const pieces: string[] = [];
  let rest = text;
  while (rest.length > max) {
    const window = rest.slice(0, max);
    let cut = max;
    for (const mark of ["\n\n", "\n", ". ", " "]) {
      const at = window.lastIndexOf(mark);
      if (at >= max / 2) {
        cut = at + mark.length;
        break;
      }
    }
    // Never between the two halves of one character.
    if (cut === max && /[\uD800-\uDBFF]/.test(rest[cut - 1])) cut -= 1;
    pieces.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest) pieces.push(rest);
  return pieces;
}

/** Puts the replies together with the space that stood between their pieces. */
export function joinReplies(pieces: string[], replies: string[]) {
  return replies
    .map((reply, index) => (index < replies.length - 1 ? reply.trim() + (/\s+$/.exec(pieces[index] ?? "")?.[0] ?? " ") : reply.trim()))
    .join("");
}

export function textLines(text: string) {
  return text.split("\n").map((line) => line.trim()).filter(Boolean);
}

/** The reply without the lines of the previous part that were sent along for context. */
export function dropContext(reply: string, context: string[], expected: number) {
  const lines = textLines(reply);
  if (!context.length || lines.length <= expected) return lines;
  let drop = 0;
  while (drop < context.length && lines.length - drop > expected) drop += 1;
  return lines.slice(drop);
}
