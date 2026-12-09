/**
 * Turns a spoken request — "תפתח לי את המטרונום", "אני רוצה להפריד קולות" —
 * into a search the command palette understands. Speech is wordy: filler
 * words are dropped, and the one-letter prefixes Hebrew glues to a word
 * (ה, ל, ו, ב, מ, ש, כ) are peeled off whenever the bare word is what the
 * items actually say.
 */

/** Words that carry no meaning for a search. */
const FILLER = new Set([
  "תפתח", "תפתחי", "פתח", "פתחי", "לפתוח", "תעביר", "תעבירי", "להעביר", "תביא", "תביאי", "תראה", "תראי", "להראות",
  "קח", "קחי", "תיקח", "תקח", "תן", "תני", "בבקשה", "רוצה", "רוצים", "צריך", "צריכה", "צריכים", "אפשר", "בוא", "בואו",
  "אני", "אנחנו", "לי", "לנו", "את", "של", "עם", "על", "אל", "גם", "רק", "עכשיו", "פה", "כאן", "שם", "איפה", "יש",
  "כלי", "הכלי", "לכלי", "דף", "הדף", "לדף", "עמוד", "העמוד", "לעמוד", "משהו", "מה", "איך", "זה", "הזה", "זאת",
  "open", "go", "to", "the", "please", "show", "me",
]);

const PREFIXES = ["וה", "שה", "כשה", "לה", "מה", "בה", "ה", "ל", "ו", "ב", "מ", "ש", "כ"];

export type Searchable = { label: string; hint?: string; keywords?: string };

/** Each spoken word in the form the items know it, or dropped. */
export function spokenQuery(transcript: string, items: Searchable[]): string {
  const texts = items.map((item) => `${item.label} ${item.hint ?? ""} ${item.keywords ?? ""}`.toLowerCase());
  const haystack = texts.join(" ");
  const words = transcript
    .toLowerCase()
    .replace(/[.,!?;:"'״׳()]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  const kept: string[] = [];
  for (const word of words) {
    if (FILLER.has(word)) continue;
    const forms = [word];
    for (const prefix of PREFIXES) {
      if (word.startsWith(prefix) && word.length - prefix.length >= 2) forms.push(word.slice(prefix.length));
    }
    const known = forms.find((form) => haystack.includes(form));
    if (known && !kept.includes(known)) kept.push(known);
  }
  // Every word has to fit one item: a word that fits only other items is
  // left out rather than emptying the list.
  const chosen: string[] = [];
  for (const word of kept) {
    const next = [...chosen, word];
    if (texts.some((text) => next.every((part) => text.includes(part)))) chosen.push(word);
  }
  return chosen.length ? chosen.join(" ") : transcript.trim();
}

/** The browser's speech recognition, where there is one. */
export type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

export function speechRecognition(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const scope = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}
