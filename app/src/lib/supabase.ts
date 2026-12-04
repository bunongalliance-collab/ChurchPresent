import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Set these in app/.env.local (not committed): VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.
// Without them the app runs in browser-only mode, the same as lyrics.html without supabase-config.js.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

// The one signed-in client for every app on this site. It keeps the default storage key (no custom storageKey), so
// the Church Tools, Nau Mpro and Nau Brah Ndu Ngơi pages on the same origin read and write one session in localStorage.
// For a shared custom domain later (jung.com), localStorage does not cross domains: the storage would need to move to
// cookies on the parent domain (a custom storage adapter passed here), and every app would switch together.
export const supabase: SupabaseClient | null = url && anonKey
  ? createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true } })
  : null;

// Shown wherever sign-in would be used when this copy of the app has no database connection
export const NOT_CONNECTED = "Sign-in isn't set up on this copy of the app. Ask the person who runs the app to add the database keys.";

// A second client that never signs in, for calls anyone may make (the Nau Mpro App's prayer requests). It doesn't wait
// for the signed-in session to load or refresh, which on phones can hold up every call for several seconds.
// Its own storage key is deliberate: supabase-js locks on the storage key, so sharing it with the signed-in client
// would make these calls wait behind a token refresh. It never writes to storage (persistSession is false).
export const publicDb: SupabaseClient | null = url && anonKey
  ? createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "sb-public" } })
  : null;

// Sign-in changes, run just after Supabase's own handler. Supabase holds a lock while it calls these handlers
// (for example while refreshing an expired token, which is common on phones after the browser pauses a tab);
// a database call made inside the handler waits for that lock and never finishes. Deferring avoids that.
export function onAuthChange(cb: (session: import("@supabase/supabase-js").Session | null, event: string) => void): () => void {
  if (!supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((event, session) => { window.setTimeout(() => cb(session, event), 0); });
  return () => data.subscription.unsubscribe();
}

// A request that gives up after ms, so a page never waits forever on a stalled connection
export function withTimeout<T>(p: PromiseLike<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const t = window.setTimeout(() => resolve(fallback), ms);
    Promise.resolve(p).then((v) => { window.clearTimeout(t); resolve(v); }, () => { window.clearTimeout(t); resolve(fallback); });
  });
}

// Every row of a list. Supabase returns at most 1000 rows per request, and the song library is larger,
// so read it in pages of 1000. The query must have a stable order (it is ordered here by id after the given order).
type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;
export async function selectAll<T>(page: (from: number, to: number) => Page<T>): Promise<{ data: T[] | null; error: { message: string } | null }> {
  const SIZE = 1000;
  const out: T[] = [];
  for (let from = 0; from < 100000; from += SIZE) {
    const { data, error } = await page(from, from + SIZE - 1);
    if (error) return { data: null, error };
    out.push(...(data ?? []));
    if (!data || data.length < SIZE) break;
  }
  return { data: out, error: null };
}
