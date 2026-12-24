// Ducking: lowers the microphone while the intro slate plays in a recording.
// Only used when the Duck option is on. With it off, the microphone tracks go to the recording unchanged.

export const DUCK_LEVEL = 0.12; // the microphone is kept at 12% during the intro
const FADE_SECONDS = 0.08;      // a short fade, so the change is not a click

export interface Duck {
  tracks: MediaStreamTrack[];       // the ducked microphone track(s), to add to the recording
  setDucked(on: boolean): void;     // true = lower the microphone, false = full level
  close(): void;                    // release the audio context
}

// Minimal shape of the Web Audio objects used here (so the logic can be tested without a browser)
export interface AudioLike {
  state?: string;
  currentTime: number;
  resume?(): Promise<void>;
  close(): Promise<void>;
  createMediaStreamSource(s: MediaStream): { connect(n: unknown): unknown };
  createGain(): { gain: { setTargetAtTime(v: number, t: number, c: number): void }; connect(n: unknown): unknown };
  createMediaStreamDestination(): { stream: MediaStream };
}

// Returns null when the browser has no Web Audio, so the caller keeps the plain microphone.
export function makeDuck(src: MediaStream, makeCtx: () => AudioLike | null = defaultCtx): Duck | null {
  const ctx = makeCtx();
  if (!ctx) return null;
  if (ctx.state === "suspended") void ctx.resume?.();
  const source = ctx.createMediaStreamSource(src);
  const gain = ctx.createGain();
  const dest = ctx.createMediaStreamDestination();
  source.connect(gain);
  gain.connect(dest);
  gain.gain.setTargetAtTime(1, ctx.currentTime, FADE_SECONDS);
  return {
    tracks: dest.stream.getAudioTracks(),
    setDucked(on: boolean) {
      gain.gain.setTargetAtTime(on ? DUCK_LEVEL : 1, ctx.currentTime, FADE_SECONDS);
    },
    close() {
      void ctx.close();
    },
  };
}

function defaultCtx(): AudioLike | null {
  const AC = (globalThis as unknown as { AudioContext?: new () => AudioLike }).AudioContext;
  return AC ? new AC() : null;
}
