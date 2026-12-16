// Guards the Live page while it is streaming. While a stream is live or connecting, moving to
// another page asks first. The Live page registers its stop function here; the warning dialog
// (components/LeaveWarning.tsx) shows the question and calls back into this file.

type Listener = () => void;

let stopLive: (() => void) | null = null;
let pendingHref: string | null = null;
const listeners = new Set<Listener>();

function notify() {
  for (const l of listeners) l();
}

/** Live page: pass the stop function while streaming, or null when it is not. */
export function setLiveGuard(stop: (() => void) | null) {
  stopLive = stop;
  if (!stop && pendingHref !== null) {
    pendingHref = null;
    notify();
  }
}

export function isLiveGuarded(): boolean {
  return stopLive !== null;
}

/** Called when the person picks a page link. Returns true when the move must wait for an answer. */
export function requestLeave(href: string): boolean {
  if (!stopLive) return false;
  pendingHref = href;
  notify();
  return true;
}

/** The page the person was trying to reach, or null when no question is open. */
export function getPendingLeave(): string | null {
  return pendingHref;
}

/** "Stop live and leave": stops the stream, clears the guard and returns the page to open. */
export function confirmLeave(): string | null {
  const href = pendingHref;
  const stop = stopLive;
  pendingHref = null;
  stopLive = null;
  stop?.();
  notify();
  return href;
}

/** "Stay on this page": closes the question and keeps the stream running. */
export function cancelLeave() {
  if (pendingHref === null) return;
  pendingHref = null;
  notify();
}

export function subscribeLeave(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
