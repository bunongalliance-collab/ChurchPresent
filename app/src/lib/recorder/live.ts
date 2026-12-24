// Go Live for the Recorder: sends the Recorder's picture and sound to the church computer's relay (relay/server.mjs),
// which passes them on to Facebook Live. The browser never sees the stream key. Only a signed-in church admin
// gets through: the relay checks the sign-in token it is sent.
import { RELAY_WS } from "./relay";

export type LiveState =
  | { kind: "idle" }
  | { kind: "connecting" }
  | { kind: "live"; since: number; page: string }
  | { kind: "error"; message: string };

export interface LiveHandle { stop(): void }
// keyId: which saved key to stream with (its name is shown on the Recorder; the key itself stays on the relay)
export interface LiveAuth { token: string; church: string; keyId?: string }

// Video waiting to be sent. Above this the stream stops (the relay stops at a higher limit, so this one comes first).
const LIVE_BACKLOG_LIMIT = 32 * 1024 * 1024;
const LIVE_TYPES =["video/webm;codecs=vp8,opus", "video/webm;codecs=vp8", "video/webm"];
const NOT_RUNNING = "The relay could not be reached. Check that it is running on the church computer.";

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
  auth: LiveAuth,
  onState: (s: LiveState) => void,
): LiveHandle {
  let ws: WebSocket | null = null;
  let mr: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let stopped = false;

  const cleanup = () => {
    try { if (mr && mr.state !== "inactive") mr.stop(); } catch { /* already stopped */ }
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
    const q = `church=${encodeURIComponent(auth.church)}&token=${encodeURIComponent(auth.token)}`
      + (auth.keyId ? `&key=${encodeURIComponent(auth.keyId)}` : "");
    ws = new WebSocket(`${RELAY_WS}/live?${q}`);
  } catch {
    fail(NOT_RUNNING);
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
      if (!e.data.size || ws?.readyState !== WebSocket.OPEN) return;
      // The pieces must all arrive, so none is dropped. If the connection cannot keep up, stop with a clear reason.
      if (ws.bufferedAmount > LIVE_BACKLOG_LIMIT) return fail("Your internet connection cannot keep up with the video. The stream was stopped.");
      ws.send(e.data);
    };
    mr.start(1000); // a piece every second
  };

  ws.onmessage = (ev) => {
    let msg: { type: string; message?: string; reason?: string; page?: string };
    try { msg = JSON.parse(String(ev.data)); } catch { return; }
    if (msg.type === "live") onState({ kind: "live", since: Date.now(), page: msg.page || "" });
    else if (msg.type === "error") fail(msg.message || "The relay refused the stream.");
    else if (msg.type === "ended") fail(msg.reason ? `The stream stopped: ${msg.reason}.` : "The stream stopped.");
  };

  // A refused connection (wrong account or not an admin) closes without a message: say so plainly
  ws.onerror = () => fail(NOT_RUNNING + " If it is running, sign in as a church admin and try again.");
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
