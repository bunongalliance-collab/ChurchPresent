// What the Sunday agent knows, as the list the person reads. Pure, so every state is tested without a camera or projector.
import type { Place } from "../projectorScreen";

export type Mark = "ok" | "wait" | "warn";
// say: plain words with no names in them (this is all the AI on this computer is told). more: titles, for the person only.
export interface Check { id: string; label: string; mark: Mark; say: string; more?: string[]; fix?: "windows" | "presenter" | "here" }

export interface Known {
  online: boolean;
  signedIn: boolean;
  admin: boolean;
  program: "loading" | "none" | "error" | "ready";
  programTitle: string;
  programDate: string;               // "" for today's program, else the date of the one used instead
  slides: { count: number; warnings: string[] } | null;   // null = still being made
  changed: boolean;                 // the program changed after the service was under way
  service: "no" | "running" | "elsewhere";
  serviceError: string;
  mustChoose: boolean;               // several monitors, none picked
  blocked: boolean;                  // Chrome stopped the screen window from opening
  opened: boolean;                   // the screen window was opened by the agent
  screen: { place?: Place } | null;  // the screen window's own report; null = no answer
  presenter: "wait" | "open" | "blocked" | "closed";   // the Presenter window on this computer
  camera: { error: string; on: boolean; frames: number; height: number; fps: number; low: boolean };
  sound: { error: string; none: boolean; muted: boolean; on: boolean; asleep: boolean; heardMs: number | null };
  following: boolean;
  record: "folder" | "ask" | "off";   // off: the switch is off, so Record asks as it always did
}

export const SOUND_FRESH_MS = 10_000;

export function buildChecks(k: Known): Check[] {
  const out: Check[] = [];
  const add = (id: string, label: string, mark: Mark, say: string, more?: string[], fix?: Check["fix"]) => { out.push({ id, label, mark, say, ...(more?.length ? { more } : {}), ...(fix ? { fix } : {}) }); };

  if (!k.online) add("internet", "Internet", "warn", "No internet. It keeps trying. The camera, sound and Record still work.");
  if (!k.signedIn) add("signin", "Sign-in", "warn", "Sign in as a church admin. It continues by itself.");
  else if (!k.admin) add("signin", "Sign-in", "warn", "Only this church's admins can start the service.");

  if (k.signedIn && k.admin) {
    if (k.program === "ready") add("program", "Program", k.changed || k.programDate ? "warn" : "ok",
      k.changed ? "The program changed after the service began. The slides were left as they are."
        : k.programDate ? "None for today, so it uses the one open on the Program page." : "Today's program is here.",
      [[k.programTitle, k.programDate].filter(Boolean).join(" · ")].filter(Boolean));
    else if (k.program === "none") add("program", "Program", "warn", "No program for today, and none open on the Program page. Open or make one there.");
    else if (k.program === "error") add("program", "Program", "warn", "The program could not be read. It keeps trying.");
    else add("program", "Program", "wait", "Looking for today's program.");

    if (k.program === "ready" && k.service !== "elsewhere") {
      if (!k.slides) add("slides", "Slides", "wait", "Making the slides.");
      else if (!k.slides.count) add("slides", "Slides", "warn", "There is nothing to show yet. Add items to the order of worship.");
      else if (k.slides.warnings.length) add("slides", "Slides", "warn", k.slides.warnings.length === 1 ? "One item needs a look." : `${k.slides.warnings.length} items need a look.`, k.slides.warnings);
      else add("slides", "Slides", "ok", `${k.slides.count} slides.`);
    }
    if (k.service === "elsewhere") add("service", "Service", "warn", "Today's service was started on another computer.", undefined, "here");
    else if (k.service === "running") add("service", "Service", k.serviceError ? "warn" : "ok", k.serviceError ? "Started here, but the church team could not be told." : "Started.", k.serviceError ? [k.serviceError] : undefined);
    else if (k.program === "ready" && k.slides?.count) add("service", "Service", "wait", "Starting the service.");

    if (k.service === "running") {
      const p = k.screen?.place;
      if (k.screen && p === "filled") add("projector", "Projector", "ok", "Full screen on the projector.");
      else if (k.screen && p === "click") add("projector", "Projector", "warn", "Click the projector screen once to fill it.");
      else if (k.screen && p === "denied") add("projector", "Projector", "warn", "Drag the screen window to the projector and click it once.");
      else if (k.screen && p === "none") add("projector", "Projector", "warn", "No second screen, so the slides are in a window here. To use a projector, turn it on and set the display to Extend.");
      else if (k.mustChoose || p === "choose") add("projector", "Projector", "warn", "There is more than one other monitor. Choose the projector in Settings, Sunday agent.");
      else if (k.screen) add("projector", "Projector", "warn", "The screen window is open. Check that it fills the projector.");
      else if (k.blocked) add("projector", "Projector", "warn", "Chrome stopped the screen window from opening. Allow pop-ups for this site.", undefined, "windows");
      else if (k.opened) add("projector", "Projector", "warn", "The screen window is closed.", undefined, "windows");
      else add("projector", "Projector", "wait", "Opening the screen window.");
      if (k.presenter === "open") add("presenter", "Presenter", "ok", "Open on this computer.");
      else if (k.presenter === "blocked") add("presenter", "Presenter", "warn", "Chrome stopped it from opening. Allow pop-ups for this site.", undefined, "presenter");
      else if (k.presenter === "closed") add("presenter", "Presenter", "warn", "The Presenter window is closed.", undefined, "presenter");
      else add("presenter", "Presenter", "wait", "Opening the Presenter.");
    }
  }

  const c = k.camera;
  if (c.error) add("camera", "Camera", "warn", "The camera is not working. It keeps trying.", [c.error]);
  else if (!c.on || !c.frames) add("camera", "Camera", "wait", "Waiting for the camera's picture.");
  else if (c.low) add("camera", "Camera", "warn", "The camera sends a smaller or slower picture than the recording.");
  else add("camera", "Camera", "ok", `Picture is on${c.height ? `, ${c.height}p` : ""}${c.fps ? `, ${Math.round(c.fps)} fps` : ""}.`);

  const s = k.sound;
  if (s.none) add("sound", "Sound", "warn", "The recording is set to have no sound.");
  else if (s.error) add("sound", "Sound", "warn", "The sound input could not be opened. It keeps trying.");
  else if (s.muted) add("sound", "Sound", "warn", "The mic is muted.");
  else if (!s.on) add("sound", "Sound", "wait", "Waiting for the sound input.");
  else if (s.asleep) add("sound", "Sound", "warn", "Click anywhere on this page, so the sound level can be checked.");
  else if (s.heardMs !== null && s.heardMs <= SOUND_FRESH_MS) add("sound", "Sound", "ok", "Sound is coming in.");
  else add("sound", "Sound", "warn", s.heardMs === null ? "No sound yet. Check the mixer." : "Quiet now. Check the mixer if someone is speaking.");

  // With no screen window there is nothing to follow yet: the Projector line already says what to do
  if (k.service === "running" && k.screen) add("lower", "Lower third", k.following ? "ok" : "wait", k.following ? "Following the service." : "Waiting for the screen window.");
  if (k.record !== "off") add("folder", "Save folder", k.record === "folder" ? "ok" : "warn", k.record === "folder" ? "Record saves by itself." : "Record will ask where to save. Choose a folder in Settings, Sunday agent.");
  return out;
}

export function headline(checks: Check[]): string {
  const warn = checks.filter((c) => c.mark === "warn").length;
  if (warn) return warn === 1 ? "1 thing to check" : `${warn} things to check`;
  return checks.some((c) => c.mark === "wait") ? "Getting ready…" : "Ready to record";
}

// New slides only before anything has been shown: on the first slide, with nothing recording or live
export const mayRebuild = (o: { busy: boolean; index: number | null }) => !o.busy && (o.index === null || o.index === 0);
