// Which monitor is the projector, and filling it with the screen window. Chrome lists the monitors once this site may
// place windows; other browsers have no such list, and the window stays where it opened.
// Full screen normally needs a click. relay/windows/kit/Install-Sunday.bat lifts that for this app on the church PC;
// everywhere else the first click on the window fills it.

export interface Scr { availLeft: number; availTop: number; availWidth: number; availHeight: number; isPrimary?: boolean; label?: string }
export interface ScreenList extends EventTarget { screens: Scr[]; currentScreen: Scr }
// filled: full screen on the projector. click: waiting for one click. none: no second monitor.
// choose: several monitors and none picked. denied: Chrome may not place windows. open: not in full screen (someone left it).
export type Place = "filled" | "click" | "none" | "choose" | "denied" | "open";

export const screenKey = (s: Scr) => `${s.label ?? ""}@${s.availLeft},${s.availTop}`;

// saved: the monitor picked in Settings. A monitor can come back at another position, so its name alone is enough
// when only one has it.
export function pickProjector(screens: Scr[], saved = ""): Scr | "none" | "choose" {
  if (screens.length < 2) return "none";
  const exact = saved && screens.find((s) => screenKey(s) === saved);
  if (exact) return exact;
  const name = saved.slice(0, saved.lastIndexOf("@"));
  const named = name ? screens.filter((s) => s.label === name) : [];
  if (named.length === 1) return named[0];
  const others = screens.filter((s) => !s.isPrimary);
  return others.length === 1 ? others[0] : others.length ? "choose" : "none";
}

export async function listScreens(): Promise<ScreenList | null> {
  const get = (window as unknown as { getScreenDetails?: () => Promise<ScreenList> }).getScreenDetails;
  if (!get) return null;
  try { return await get.call(window); } catch { return null; }
}

// false: only one monitor. undefined: this browser does not say.
export const hasSecondScreen = () => (window.screen as Screen & { isExtended?: boolean }).isExtended;

// Runs in the screen window. onPlace hears every change. Returns the clean-up.
export function keepOnProjector(saved: () => string, onPlace: (p: Place) => void): () => void {
  let gone = false, list: ScreenList | null = null, waiting = false, placed = false;
  const say = (p: Place) => { waiting = p === "click" || p === "denied"; placed = p === "filled"; if (!gone) onPlace(p); };
  const fill = async (clicked: boolean) => {
    list ??= await listScreens();
    if (gone) return;
    const target = list ? pickProjector(list.screens, saved()) : hasSecondScreen() === false ? "none" : null;
    if (target === "none" || target === "choose") {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      say(target);
      return;
    }
    if (target && document.fullscreenElement && list?.currentScreen === target) { say("filled"); return; }
    if (target && !document.fullscreenElement) {
      try { window.moveTo(target.availLeft, target.availTop); window.resizeTo(target.availWidth, target.availHeight); } catch { /* stays where it is */ }
    }
    // With no list the person has dragged the window to the projector: fill the monitor it is on, once clicked
    if (!target && !clicked) { say("denied"); return; }
    try {
      await document.documentElement.requestFullscreen({ navigationUI: "hide", ...(target ? { screen: target } : {}) } as FullscreenOptions);
      say("filled");
    } catch { say(clicked ? "open" : "click"); }   // refused even with a click: later clicks move the slides again
  };
  // The first click fills the window instead of moving to the next slide
  const onClick = (e: MouseEvent) => {
    if (!waiting || document.fullscreenElement) return;
    e.stopPropagation(); e.preventDefault();
    waiting = false;
    void fill(true);
  };
  const onChange = () => { if (placed && !document.fullscreenElement) say("open"); else if (document.fullscreenElement) say("filled"); };
  const onScreens = () => void fill(false);   // the projector was switched on, off or moved
  document.addEventListener("click", onClick, true);
  document.addEventListener("fullscreenchange", onChange);
  const scr = window.screen as Screen & Partial<EventTarget>;
  scr.addEventListener?.("change", onScreens);   // also when Chrome may not list the monitors
  if (hasSecondScreen() === false) say("none");   // known without asking Chrome for the list
  void fill(false).then(() => { if (!gone) list?.addEventListener("screenschange", onScreens); });
  return () => {
    gone = true;
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("fullscreenchange", onChange);
    list?.removeEventListener("screenschange", onScreens);
    scr.removeEventListener?.("change", onScreens);
  };
}
