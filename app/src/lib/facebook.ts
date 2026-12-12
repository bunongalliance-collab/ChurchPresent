// Facebook sign-in and posting verses to a Facebook Page the person manages (docs/facebook-setup.md).
// Sign-in goes through Supabase's Facebook provider. Right after it, the session carries the Facebook user token
// (provider_token), which is handed once to the server (api/facebook.js). The server keeps the Page tokens
// and does the posting, so no Facebook token is kept in the browser.
import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { onAuthChange, supabase } from "./supabase";

// The Pages the person manages (business_management also finds Pages kept in a Meta business portfolio), and
// permission to post as the Page
export const FB_SCOPES = "pages_show_list,pages_read_engagement,pages_manage_posts,business_management";

// Posting straight to a Page is off for now: the Facebook app in use (a Facebook Login app) can't hold the Page
// permissions until the church passes Meta's business verification. Sign-in asks only for the public profile
// (Supabase adds email), and Share to Facebook opens Facebook's share box. Set true to bring Page posting back.
export const FB_PAGE_POSTING = false;
const signInScopes = () => (FB_PAGE_POSTING ? FB_SCOPES : "public_profile");

// Facebook sign-in is temporarily turned off everywhere: the "Continue with Facebook" buttons are hidden
// (sign-in form and the Bible reader). Set back to true to bring Facebook login back. Email sign-in is unaffected.
export const FB_LOGIN_ENABLED = false;

export interface FbPage { id: string; name: string; picture?: string | null }
export interface FbState { connected: boolean; selected: string | null; pages: FbPage[] }
type Answer<T> = { ok: true; data: T } | { ok: false; code: string; error: string };

const PENDING = "fb.connect";      // set just before going to Facebook, so the token is only sent for our own sign-in
const RETURN = "fb.returnHash";    // the page's #route, put back after Facebook sends the person back

const store = (k: string, v: string | null) => { try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* storage blocked */ } };
const read = (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } };

// True while the address holds Facebook's answer (#access_token=… or #error=…), before Supabase reads it
export const isAuthReturn = (hash: string) => /^#(access_token|error|error_code)=/.test(hash) || /[#&](access_token|error_description)=/.test(hash);

function back(): string { return `${location.origin}${location.pathname}${location.search}`; }

const facebookLinked = (s: Session | null) => !!s?.user.identities?.some((i) => i.provider === "facebook");

// Sign in with Facebook (a new account, or the one already made with this Facebook), asking for the Page permissions
export async function signInWithFacebook(): Promise<string | null> {
  if (!supabase) return "Sign-in isn't set up on this copy of the app.";
  if (FB_PAGE_POSTING) store(PENDING, "1");
  store(RETURN, location.hash);
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "facebook",
    // rerequest: ask again for any permission the person turned down last time
    options: { scopes: signInScopes(), redirectTo: back(), queryParams: { auth_type: "rerequest" } },
  });
  if (error) { store(PENDING, null); return error.message; }
  return null;
}

// Connect Facebook to the account already signed in (email accounts), or sign in with it
export async function connectFacebook(): Promise<string | null> {
  if (!supabase) return "Sign-in isn't set up on this copy of the app.";
  const { data } = await supabase.auth.getSession();
  if (!data.session || facebookLinked(data.session)) return signInWithFacebook();
  if (FB_PAGE_POSTING) store(PENDING, "1");
  store(RETURN, location.hash);
  const { error } = await supabase.auth.linkIdentity({
    provider: "facebook",
    options: { scopes: signInScopes(), redirectTo: back(), queryParams: { auth_type: "rerequest" } },
  });
  if (error) {
    store(PENDING, null);
    if (/manual linking/i.test(error.message)) return "Connecting Facebook to an email account isn't switched on yet. Ask the person who runs the app (Supabase: Authentication > Sign In / Providers > Allow manual linking), or sign out and continue with Facebook.";
    return error.message;
  }
  return null;
}

// ---------- The server (api/facebook.js) ----------
async function call<T>(body: Record<string, unknown>): Promise<Answer<T>> {
  if (!supabase) return { ok: false, code: "not_set_up", error: "Sign-in isn't set up on this copy of the app." };
  if (!navigator.onLine) return { ok: false, code: "offline", error: "You're offline. Connect to post." };
  const { data } = await supabase.auth.getSession();
  const jwt = data.session?.access_token;
  if (!jwt) return { ok: false, code: "signed_out", error: "Sign in first." };
  try {
    const r = await fetch("/api/facebook", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt}` }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => null);
    if (r.ok && j) return { ok: true, data: j as T };
    if (j?.error) return { ok: false, code: String(j.code ?? "error"), error: String(j.error) };
    if (r.status === 404) return { ok: false, code: "no_server", error: "Posting to Facebook isn't switched on yet. Ask the person who runs the app to add the server settings." };
  } catch { /* network */ }
  return { ok: false, code: "error", error: "That didn't go through. Check the connection and try again." };
}

const listeners = new Set<(s: FbState) => void>();
const tell = (s: FbState) => listeners.forEach((f) => f(s));

export async function loadFbPages(): Promise<Answer<FbState>> {
  const r = await call<FbState>({ action: "pages" });
  if (r.ok) tell(r.data);
  return r;
}
export async function chooseFbPage(pageId: string): Promise<Answer<FbState>> {
  const r = await call<FbState>({ action: "select", page_id: pageId });
  if (r.ok) tell(r.data);
  return r;
}
export async function disconnectFacebook(): Promise<Answer<FbState>> {
  const r = await call<FbState>({ action: "disconnect" });
  if (r.ok) tell(r.data);
  return r;
}
export function postToFbPage(message: string, link?: string) {
  return call<{ id: string; url: string; page: string }>({ action: "post", message, link });
}

// ---------- After Facebook sends the person back ----------
let lastConnect: Answer<FbState & { missing?: string[] }> | null = null;
let connecting: Promise<void> | null = null;
let started = false;

// Call once when an app starts, before it draws: hands the Facebook token to the server and puts the #route back
export function startFacebookReturn() {
  if (started || !supabase) return;
  started = true;
  const returning = isAuthReturn(location.hash);
  const restore = () => {
    const h = read(RETURN);
    store(RETURN, null);
    if (!isAuthReturn(location.hash) && location.hash === (h ?? "")) return;
    history.replaceState(null, "", `${location.pathname}${location.search}${h ?? ""}`);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  };
  onAuthChange((session, event) => {
    const token = session?.provider_token;
    if (token && read(PENDING) && (event === "SIGNED_IN" || event === "INITIAL_SESSION" || event === "USER_UPDATED")) {
      store(PENDING, null);
      connecting = call<FbState & { missing?: string[] }>({ action: "connect", token }).then((r) => {
        lastConnect = r;
        if (r.ok) tell(r.data);
        connecting = null;
      });
    }
    if (returning) restore();
  });
  // Facebook answered with an error (the person cancelled): Supabase won't sign in, so put the route back here
  if (returning && /error/.test(location.hash)) window.setTimeout(() => { store(PENDING, null); restore(); }, 1500);
}

// The Pages for the signed-in person, kept up to date across the app
export function useFacebook(uid: string | null) {
  const [state, setState] = useState<FbState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ code: string; error: string } | null>(null);
  const [missing, setMissing] = useState<string[]>([]);

  const refresh = useCallback(async () => {
    if (!uid || !FB_PAGE_POSTING) { setState(null); return; }
    setLoading(true);
    if (connecting) await connecting;
    if (lastConnect) {
      const c = lastConnect; lastConnect = null;
      if (!c.ok) { setError(c); setLoading(false); return; }
      setMissing(c.data.missing ?? []);
    }
    const r = await loadFbPages();
    setLoading(false);
    if (r.ok) { setState(r.data); setError(null); } else setError(r);
  }, [uid]);

  useEffect(() => {
    const f = (s: FbState) => { setState(s); setError(null); };
    listeners.add(f);
    void refresh();
    return () => { listeners.delete(f); };
  }, [refresh]);

  return { state, loading, error, missing, refresh };
}

// ---------- For people who don't manage a Page ----------
// Facebook's share box takes a link only (it no longer takes text), so the verse is copied first, ready to paste.
export async function openFacebookShareBox(text: string, link: string): Promise<boolean> {
  let copied = false;
  try { await navigator.clipboard.writeText(text); copied = true; } catch { /* not allowed here */ }
  window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`, "_blank", "noopener,width=640,height=600");
  return copied;
}

// The words of a post: the verse in quotes, then the reference
export function verseMessage(verse: string, reference: string, note = ""): string {
  const v = verse.trim().replace(/^[“”"]+|[“”"]+$/g, "");
  const ref = reference.trim();
  return `${note.trim() ? `${note.trim()}\n\n` : ""}“${v}”${ref ? `\n— ${ref}` : ""}`;
}
