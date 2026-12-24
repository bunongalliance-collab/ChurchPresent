// One place that says what the Recorder's picture is showing over the camera.
// Stage 1: pure rules only. Nothing calls this yet, so the picture is unchanged.
//
// States, in priority order:
//   live          Go live is running (lower third follows the presentation as before)
//   record-intro  recording, and the intro slate is still playing
//   preview-slate the Preview Slate button is on (never recorded; lower third hidden)
//   none          the normal picture: camera, video cards, lower third

export type OverlayState = "none" | "preview-slate" | "record-intro" | "live";

export interface OverlayInput {
  live: boolean;          // Go live is on
  recording: boolean;     // a recording is running
  introPlaying: boolean;  // the intro slate is still on screen in the recording
  preview: boolean;       // the Preview Slate button is on
}

export function overlayState(i: OverlayInput): OverlayState {
  if (i.live) return "live";
  if (i.recording && i.introPlaying) return "record-intro";
  if (i.preview) return "preview-slate";
  return "none";
}

// Whether the lower third (name and title bar) may be drawn.
// Today's rules: LT ON (not hidden), no full-screen video card (SHOWING NOW), not black.
// The preview hides it, so the operator sees the slate alone.
export interface LowerInput {
  state: OverlayState;
  ltHidden: boolean;   // the LT ON switch is off
  cardOn: boolean;     // a full-screen video card (logo, welcome, 2026 welcome) covers the camera
  blackout: boolean;   // the presentation screen is black
}

export function lowerThirdAllowed(i: LowerInput): boolean {
  if (i.state === "preview-slate") return false;
  return !i.ltHidden && !i.cardOn && !i.blackout;
}

// Whether a full-screen video card may be drawn. Intro slates take the picture while they play,
// so a card cannot appear over them. Cards keep their current behaviour outside the intro.
export function cardAllowed(state: OverlayState): boolean {
  return state !== "record-intro";
}
