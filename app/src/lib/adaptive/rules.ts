// When a form may suggest a value, from counts of what the church picked before (supabase/adaptive.sql). No AI and no
// database here: only the rules, so they can be tested. The app calls lib/adaptive/index.ts.

// Off: no hints and nothing recorded, on every page
export const ADAPTIVE_ON = true;

export type Scope = "song.language" | "song.category" | "reading.category" | "sermon.series" | "program.who";

export const RULES = {
  minEvents: 3,         // saves for the same key before anything shows
  margin: 2,            // to fill in: at least this many times the second value
  minWinRate: 0.8,      // to fill in
  maxUndoRate: 0.15,    // to fill in: under this share of the last `undoWindow` suggestions
  undoWindow: 20,
  driftWindow: 10,      // recent suggestions looked at for drift
  driftMin: 3,          // fewer than this many: too early to tell
  maxOverrideRate: 0.3, // more replaced than this: a fill drops to a button until it recovers
};
// Days until an older choice counts half. The same numbers are in adaptive_half_life in supabase/adaptive.sql.
const halfLife = (scope: Scope) => (scope === "sermon.series" ? 21 : 90);

export interface Arm { context_key: string; value: string; wins: number; losses: number; updated_at: string }
export interface AdaptiveEvent { context_key: string; suggested_value: string | null; final_value: string; was_override: boolean; undone: boolean }
export type Mode = "autofill" | "chip";
export interface Suggestion { value: string; mode: Mode }

const share = (list: AdaptiveEvent[], hit: (e: AdaptiveEvent) => boolean) => (list.length ? list.filter(hit).length / list.length : 0);

// Recent suggestions were replaced too often
export function drifted(shown: AdaptiveEvent[]): boolean {
  const recent = shown.slice(0, RULES.driftWindow);
  return recent.length >= RULES.driftMin && share(recent, (e) => e.was_override) > RULES.maxOverrideRate;
}

// The value to suggest for one key, or null when unsure. events: newest first. allowed: is the value still a choice?
export function suggest(scope: Scope, key: string, arms: Arm[], events: AdaptiveEvent[], allowed: (value: string) => boolean = () => true, now = Date.now()): Suggestion | null {
  const mine = events.filter((e) => e.context_key === key);
  if (mine.filter((e) => e.final_value && allowed(e.final_value)).length < RULES.minEvents) return null;
  const ranked = arms.filter((a) => a.context_key === key && allowed(a.value)).map((a) => {
    const fade = 0.5 ** (Math.max(0, now - Date.parse(a.updated_at)) / 86400000 / halfLife(scope));
    return { value: a.value, wins: a.wins * fade, rate: a.wins / (a.wins + a.losses || 1) };
  }).sort((a, b) => b.wins - a.wins);
  const [top, second] = ranked;
  if (!top || top.wins <= ranked.reduce((n, a) => n + a.wins, 0) / 2) return null;   // no clear favourite
  const shown = mine.filter((e) => e.suggested_value);
  const sure = top.wins >= RULES.margin * (second?.wins ?? 0) && top.rate >= RULES.minWinRate
    && share(shown.slice(0, RULES.undoWindow), (e) => e.undone) < RULES.maxUndoRate && !drifted(shown);
  return { value: top.value, mode: sure ? "autofill" : "chip" };
}

// ---------- Context keys. null: too early to suggest anything ----------

// Which kind of letters the lyrics use. Only a key: the church's own choices decide which language it means.
// Bunong is checked first, because it shares some letters with Vietnamese; ŏ ĕ ĭ ŭ ƀ are never Vietnamese.
export function lettersKey(lyrics: string): string | null {
  const text = lyrics.normalize("NFC").toLowerCase();
  if ((text.match(/\p{L}/gu) ?? []).length < 20) return null;
  return /[ŏĕĭŭƀ]/.test(text) ? "bunong" : /[\u1EA0-\u1EF9đơư]/.test(text) ? "vietnamese" : "plain";
}

// The Bible book in a reading's subtitle ("Psalm 23:1-6" -> "psalm"), or "any" without one
export function readingKey(content: string, subtitle: string): string | null {
  if (!content.trim()) return null;
  const book = subtitle.normalize("NFC").match(/^\s*((?:[1-3]\s*)?\p{L}[\p{L}\p{M}\s.'’-]*?)\s*\d/u)?.[1];
  return book ? tidyKey(book).replace(/^psalms$/, "psalm") : "any";
}

export const tidyKey = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase().slice(0, 200);
