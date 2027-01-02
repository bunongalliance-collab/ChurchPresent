// Keeps this computer's screens from going to sleep while a service is on them. Returns the function that lets go.
// The browser drops the lock when the window is covered or hidden, so it is asked for again when the window is back.
type Lock = { release: () => Promise<void> };

export function keepAwake(): () => void {
  const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Lock> } };
  let lock: Lock | null = null, gone = false;
  const get = () => { if (document.visibilityState === "visible") nav.wakeLock?.request("screen").then((l) => { if (gone) void l.release(); else lock = l; }).catch(() => {}); };
  get();
  document.addEventListener("visibilitychange", get);
  return () => { gone = true; document.removeEventListener("visibilitychange", get); void lock?.release().catch(() => {}); };
}
