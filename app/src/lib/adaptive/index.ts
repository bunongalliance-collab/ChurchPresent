// Suggestions for repeated form fields, learned by counting (rules.ts, supabase/adaptive.sql). Never in the way of a
// form: every call is caught, a slow or missing database only means no suggestion, and outcomes are sent after the
// save has succeeded, without anyone waiting for them.
import { supabase, withTimeout } from "../supabase";
import { saveChurchId } from "../church";
import { ADAPTIVE_ON, suggest, type AdaptiveEvent, type Arm, type Scope, type Suggestion } from "./rules";

interface Counts { arms: Arm[]; events: AdaptiveEvent[] }
const FRESH = 5 * 60000;
const cache = new Map<string, { at: number; counts: Promise<Counts | null> }>();
let missing = false;   // adaptive.sql not run yet: don't ask again until the page is reloaded

async function read(church: string, scope: Scope): Promise<Counts | null> {
  try {
    const sb = supabase!;
    const late = { data: null, error: { message: "timeout" } };
    const [arms, events] = await Promise.all([
      withTimeout<{ data: unknown; error: { message: string } | null }>(sb.from("adaptive_arms").select("context_key, value, wins, losses, updated_at")
        .eq("church_id", church).eq("scope", scope).order("updated_at", { ascending: false }).limit(1000), 8000, late),
      withTimeout<{ data: unknown; error: { message: string } | null }>(sb.from("adaptive_events").select("context_key, suggested_value, final_value, was_override, undone")
        .eq("church_id", church).eq("scope", scope).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1000), 8000, late),
    ]);
    const error = arms.error ?? events.error;
    if (error) { if (/adaptive_/.test(error.message) && /exist|schema cache/i.test(error.message)) missing = true; return null; }
    return { arms: (arms.data ?? []) as Arm[], events: (events.data ?? []) as AdaptiveEvent[] };
  } catch { return null; }
}

// The church's counts for one field, read once and kept for a few minutes. null: none, or they can't be read.
export function loadCounts(scope: Scope): Promise<Counts | null> {
  const church = saveChurchId();
  if (!ADAPTIVE_ON || !supabase || missing || !church) return Promise.resolve(null);
  const key = `${church}|${scope}`;
  const had = cache.get(key);
  if (had && Date.now() - had.at < FRESH) return had.counts;
  const counts = read(church, scope);
  cache.set(key, { at: Date.now(), counts });
  return counts;
}

export async function getSuggestion(scope: Scope, contextKey: string, allowed?: (value: string) => boolean): Promise<Suggestion | null> {
  try {
    const c = await loadCounts(scope);
    return c && suggest(scope, contextKey, c.arms, c.events, allowed);
  } catch { return null; }
}

export interface Outcome { scope: Scope; contextKey: string | null; shown: Suggestion | null; undone?: boolean; final: string }

// Call after the save succeeded. Returns at once.
export function recordOutcomes(list: Outcome[]): void {
  try {
    const church = saveChurchId();
    // A field left empty teaches nothing, unless a fill was undone
    const rows = list.filter((o) => o.contextKey && (o.final || o.undone)).map((o) => ({
      church_id: church, scope: o.scope, context_key: o.contextKey, suggested_value: o.shown?.value ?? null, shown: o.shown?.mode ?? null,
      final_value: o.final, undone: !!o.undone,
    }));
    if (!ADAPTIVE_ON || !supabase || missing || !church || !rows.length) return;
    const sb = supabase;
    window.setTimeout(() => {
      Promise.resolve(sb.from("adaptive_events").insert(rows)).then(() => { for (const r of rows) cache.delete(`${church}|${r.scope}`); }, () => { /* no hint is worth an error */ });
    }, 0);
  } catch { /* never in the way of a save */ }
}
export const recordOutcome = (o: Outcome) => recordOutcomes([o]);
