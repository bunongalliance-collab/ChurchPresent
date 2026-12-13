// Live relay: receives the Recorder's video (WebM pieces over a WebSocket) and sends it to Facebook Live
// as RTMPS, through ffmpeg. Runs on the church computer. The stream key is read from .env and never sent to the browser.
//
// Run:  cd relay && npm install && node --env-file=.env server.mjs
// Needs ffmpeg installed and on PATH.

import { spawn } from "node:child_process";
import { WebSocketServer } from "ws";

const PORT = Number(process.env.RELAY_PORT || 8787);
const HOST = "127.0.0.1";
const KEY = (process.env.FB_STREAM_KEY || "").trim();
const FB_URL = process.env.FB_RTMP_URL || "rtmps://live-api-s.facebook.com:443/rtmp/";
const ORIGINS = (process.env.ALLOWED_ORIGINS || "http://localhost:5174")
  .split(",").map((s) => s.trim()).filter(Boolean);

if (!KEY || KEY === "PLACEHOLDER") {
  console.warn("FB_STREAM_KEY is not set (or is the placeholder). The relay will start, but streams will be refused.");
}

const wss = new WebSocketServer({
  host: HOST,
  port: PORT,
  verifyClient: ({ origin }, done) => {
    // Only the church app's pages may connect
    if (ORIGINS.includes(origin)) return done(true);
    console.warn(`Refused connection from origin: ${origin || "(none)"}`);
    done(false, 403, "Origin not allowed");
  },
});

console.log(`Relay listening on ws://${HOST}:${PORT} (origins: ${ORIGINS.join(", ")})`);

wss.on("connection", (ws) => {
  if (!KEY || KEY === "PLACEHOLDER") {
    ws.send(JSON.stringify({ type: "error", message: "The stream key is not set on the relay computer." }));
    ws.close();
    return;
  }

  // One live stream at a time
  if (wss.clients.size > 2) {
    ws.send(JSON.stringify({ type: "error", message: "Another stream is already running." }));
    ws.close();
    return;
  }

  const ff = spawn("ffmpeg", [
    "-loglevel", "warning",
    "-i", "pipe:0",                       // WebM pieces from the browser
    "-c:v", "libx264", "-preset", "veryfast", "-tune", "zerolatency",
    "-b:v", "6000k", "-maxrate", "6000k", "-bufsize", "12000k",
    "-pix_fmt", "yuv420p", "-g", "60", "-r", "30",
    "-c:a", "aac", "-b:a", "128k", "-ar", "44100",
    "-f", "flv", FB_URL + KEY,
  ], { stdio: ["pipe", "inherit", "pipe"] });

  let ended = false;
  const end = (reason) => {
    if (ended) return;
    ended = true;
    try { ff.stdin.end(); } catch { /* already closed */ }
    ff.kill("SIGINT");
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type: "ended", reason }));
    if (ws.readyState === ws.OPEN) ws.close();
    console.log(`Stream ended: ${reason}`);
  };

  ff.stderr.on("data", (d) => console.warn(String(d).trimEnd()));
  ff.stdin.on("error", () => end("ffmpeg stopped reading"));
  ff.on("exit", (code) => end(`ffmpeg exited (code ${code})`));
  ff.on("error", () => end("ffmpeg is not installed or not on PATH"));

  ws.on("message", (data, isBinary) => {
    if (!isBinary || ended) return;
    if (!ff.stdin.writable) return;
    // Backpressure: if ffmpeg falls behind, drop the piece rather than grow memory without limit
    if (ff.stdin.writableLength > 8 * 1024 * 1024) {
      ws.send(JSON.stringify({ type: "warn", message: "The relay computer is falling behind; some video was dropped." }));
      return;
    }
    ff.stdin.write(data);
  });

  ws.on("close", () => end("browser disconnected"));
  ws.on("error", () => end("connection error"));

  ws.send(JSON.stringify({ type: "live" }));
  console.log("Stream started");
});
