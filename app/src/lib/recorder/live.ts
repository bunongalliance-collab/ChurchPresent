// Go Live for the Recorder: sends the Recorder's picture and sound to the church computer's relay (relay/server.mjs),
// which passes them on to Facebook Live. The browser never sees the stream key.

export const RELAY_URL = "ws://127.0.0.1:8787";

export type LiveState =
  | { kind: "idle" }
  | { kind: "connecting" }
  | { kind: "live"; since: number }
  | { kind: "error"; message: string };

export interface LiveHandle { stop(): void }

const LIVE_TYPES = ["video/webm;codecs=vp8,opus", "video/webm;codecs=vp8", "video/webm"];

export function liveMime(): string {
  return LIVE_TYPES.find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t)) ?? "";
}

// Starts sending. Calls onState as the state changes. Returns a handle whose stop() ends the stream.
// canvas: the Recorder's picture. audio: the sound tracks to send along (may be empty).
export function startLive(
  canvas: HTMLCanvasElement,
  audio: MediaStreamTrack[],
  fps: number,
  videoBps: number,
  onState: (s: LiveState) => void,
): LiveHandle {
  let ws: WebSocket | null = null;
  let mr: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let stopped = false;

  const cleanup = () => {
    try { mr?.state !== "inactive" && mr?.stop(); } catch { /* already stopped */ }
    stream?.getVideoTracks().forEach((t) => t.stop());
    mr = null; stream = null;
  };

  const fail = (message: string) => {
    if (stopped) return;
    stopped = true;
    cleanup();
    try { ws?.close(); } catch { /* closed */ }
    onState({ kind: "error", message });
  };

  onState({ kind: "connecting" });
  try {
    ws = new WebSocket(RELAY_URL);
  } catch {
    fail("The relay could not be reached. Check that it is running on the church computer.");
    return { stop: () => {} };
  }
  ws.binaryType = "arraybuffer";

  ws.onopen = () => {
    const mime = liveMime();
    if (!mime) return fail("This browser cannot stream video. Use Chrome or Edge.");
    stream = canvas.captureStream(fps);
    audio.forEach((t) => stream!.addTrack(t));
    try {
      mr = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: videoBps });
    } catch {
      return fail("This browser cannot stream video. Use Chrome or Edge.");
    }
    mr.ondataavailable = (e) => {
      if (e.data.size && ws?.readyState === WebSocket.OPEN) ws.send(e.data);
    };
    mr.start(1000); // a piece every second
  };

  ws.onmessage = (ev) => {
    let msg: { type: string; message?: string; reason?: string };
    try { msg = JSON.parse(String(ev.data)); } catch { return; }
    if (msg.type === "live") onState({ kind: "live", since: Date.now() });
    else if (msg.type === "error") fail(msg.message || "The relay refused the stream.");
    else if (msg.type === "ended") fail(msg.reason ? `The stream stopped: ${msg.reason}.` : "The stream stopped.");
  };

  ws.onerror = () => fail("The relay could not be reached. Check that it is running on the church computer.");
  ws.onclose = () => { if (!stopped) fail("The stream stopped. Check the relay and the internet connection."); };

  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      cleanup();
      try { ws?.close(); } catch { /* closed */ }
      onState({ kind: "idle" });
    },
  };
}
