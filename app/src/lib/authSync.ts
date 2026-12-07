import { supabase } from "./supabase";

// One sign-in across the apps on this site. They share the browser's localStorage (same origin), so they share the
// session under supabase-js's default key (sb-<project>-auth-token). Sign-in and sign-out in one open page reach the
// other open pages through supabase-js's own BroadcastChannel. This module covers the rest: a page that was in the
// background, and browsers without BroadcastChannel. When the saved session is gone, the page signs out locally, so
// its signed-in state clears and every listener is told (SIGNED_OUT). No network call is made: there is no token left to send.

const isSessionKey = (k: string) => k.startsWith("sb-") && k.endsWith("-auth-token");

function savedSessionExists(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && isSessionKey(k)) return true;
    }
    return false;
  } catch {
    return true;   // storage blocked: do nothing rather than sign out by mistake
  }
}

let started = false;

// Call once when an app starts. Returns a function that stops the listeners.
export function startAuthSync(): () => void {
  const client = supabase;
  if (!client || started) return () => {};
  started = true;

  // Restore the saved session at startup. This reads the browser's storage and refreshes the token only when it has
  // expired, so the first paint does not wait for the network.
  void client.auth.getSession();

  let signedIn = false;
  const { data: sub } = client.auth.onAuthStateChange((_event, session) => { signedIn = !!session; });

  const check = () => {
    if (signedIn && !savedSessionExists()) void client.auth.signOut({ scope: "local" });
  };
  const onStorage = (e: StorageEvent) => {
    if (e.storageArea !== window.localStorage) return;
    if (e.key !== null && !isSessionKey(e.key)) return;   // some other key changed: ignore (null key = storage cleared)
    check();
  };
  const onShow = () => { if (document.visibilityState === "visible") check(); };

  window.addEventListener("storage", onStorage);
  document.addEventListener("visibilitychange", onShow);
  window.addEventListener("pageshow", onShow);

  return () => {
    started = false;
    sub.subscription.unsubscribe();
    window.removeEventListener("storage", onStorage);
    document.removeEventListener("visibilitychange", onShow);
    window.removeEventListener("pageshow", onShow);
  };
}
