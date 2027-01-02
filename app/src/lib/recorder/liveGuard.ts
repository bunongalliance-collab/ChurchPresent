// Guards the Live page while it is streaming or recording: moving to another page asks first.
// The Live page registers its stop function here; the warning dialog
// (components/LeaveWarning.tsx) shows the question and calls back into this file.

type Listener = () => void;

export type Running = "live" | "recording" | "both";

let running: Running = "live";
let stopLive: (() => void) | null = null;
let pendingHref: string | null = null;
const listeners = new Set<Listener>();

function notify() {
  for (const l of listeners) l();
}

/** Live page: pass the stop function while streaming or recording, or null when it does neither. */
export function setLiveGuard(stop: (() => void) | null, what: Running = "live") {
  stopLive = stop;
  running = what;
  if (!stop && pendingHref !== null) {
    pendingHref = null;
    notify();
  }
}

/** What the question is about. */
export const runningNow = (): Running => running;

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

/** "Stop and leave": stops the stream and the recording, clears the guard and returns the page to open. */
export function confirmLeave(): string | null {
  const href = pendingHref;
  const stop = stopLive;
  pendingHref = null;
  stopLive = null;
  stop?.();
  notify();
  return href;
}

/** "Stay on this page": closes the question and keeps everything running. */
export function cancelLeave() {
  if (pendingHref === null) return;
  pendingHref = null;
  notify();
}

export function subscribeLeave(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
