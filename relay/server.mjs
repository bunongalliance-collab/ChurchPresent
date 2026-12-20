// Live relay: receives the Recorder's video (WebM pieces over a WebSocket) and sends it to Facebook Live as RTMPS,
// through ffmpeg. Runs on the church computer.
//
// The stream key and Page name are saved here (stream-config.json, never sent back to the browser). Only signed-in
// admins of an accepted church can save settings or go live: the browser sends its Supabase sign-in token, and this
// relay asks Supabase who it belongs to and which churches it administers.
//
// Run:  cd relay && npm install && node --env-file=.env server.mjs
// Needs ffmpeg installed and on PATH.

import http from "node:http";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { WebSocketServer } from "ws";
import { ffmpegReason } from "./reason.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// The Windows kit sets RELAY_CONFIG to a fixed folder, so the saved key survives re-extracting the kit
const CONFIG_FILE = process.env.RELAY_CONFIG || path.join(HERE, "stream-config.json");
const PORT = Number(process.env.RELAY_PORT || 8787);
const HOST = "127.0.0.1";
const FB_URL = process.env.FB_RTMP_URL || "rtmps://live-api-s.facebook.com:443/rtmp/";
// The Windows kit ships ffmpeg.exe next to the relay; otherwise use ffmpeg on PATH
const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || "";
const ORIGINS = (process.env.ALLOWED_ORIGINS || "http://localhost:5174")
  .split(",").map((s) => s.trim()).filter(Boolean);
const PLACEHOLDER = "PLACEHOLDER";

// ---------- Settings ----------
async function readConfig() {
  try { return JSON.parse(await fs.readFile(CONFIG_FILE, "utf8")); } catch { return {}; }
}

const keyUsable = (key) => !!key && key !== PLACEHOLDER;
const MAX_KEYS = 20;

// Keys: [{ id, name, key }], plus the id of the key in use and the Page name.
// A single key saved by an older version becomes the first entry.
async function loadSettings() {
  const saved = await readConfig();
  let keys = Array.isArray(saved.keys) ? saved.keys : [];
  let selected = saved.selected ?? null;
  if (!keys.length && !Array.isArray(saved.keys)) {
    const old = String(saved.key ?? process.env.FB_STREAM_KEY ?? "").trim();
    if (keyUsable(old)) { keys = [{ id: "k1", name: "Stream key 1", key: old }]; selected = "k1"; }
  }
  keys = keys.filter((k) => keyUsable(k.key));
  if (!keys.some((k) => k.id === selected)) selected = keys[0]?.id ?? null;
  return { keys, selected, page: String(saved.page ?? process.env.FB_PAGE_NAME ?? "").trim() };
}

// What the browser may see: names and which one is in use, never the keys
const publicSettings = (s) => ({
  keys: s.keys.map((k) => ({ id: k.id, name: k.name, selected: k.id === s.selected })),
  page: s.page,
});

async function writeConfig(next) {
  const tmp = `${CONFIG_FILE}.tmp`;
  await fs.mkdir(path.dirname(CONFIG_FILE), { recursive: true });
  await fs.writeFile(tmp, JSON.stringify(next, null, 2), { mode: 0o600 });
  await fs.rename(tmp, CONFIG_FILE);
}

// ---------- Admin check ----------
// Asks Supabase who the token belongs to, then whether that person is an admin of an accepted church.
async function verifyAdmin(token, churchId) {
  if (!token || !churchId || !SUPABASE_URL || !SUPABASE_ANON_KEY) return false;
  const headers = { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` };
  try {
    const who = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers });
    if (!who.ok) return false;
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/my_churches`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: "{}",
    });
    if (!res.ok) return false;
    const list = await res.json();
    return Array.isArray(list) && list.some((c) => c.id === churchId && c.role === "admin" && c.status === "active");
  } catch {
    return false;
  }
}

const bearer = (req) => {
  const h = req.headers.authorization || "";
  return h.startsWith("Bearer ") ? h.slice(7) : "";
};

// ---------- HTTP: settings ----------
const corsFor = (origin) => (ORIGINS.includes(origin) ? {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Private-Network": "true",
  Vary: "Origin",
} : {});

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || "";
  const cors = corsFor(origin);
  if (!ORIGINS.includes(origin)) {
    res.writeHead(403, { "Content-Type": "text/plain" });
    return res.end("Origin not allowed");
  }
  if (req.method === "OPTIONS") {
    res.writeHead(204, cors);
    return res.end();
  }
  const send = (code, obj) => {
    res.writeHead(code, { ...cors, "Content-Type": "application/json" });
    res.end(JSON.stringify(obj));
  };

  const url = new URL(req.url, `http://${HOST}`);
  if (url.pathname !== "/settings") return send(404, { error: "Not found" });

  const church = url.searchParams.get("church") || "";
  if (!(await verifyAdmin(bearer(req), church))) {
    return send(403, { error: "Sign in as an admin of this church to change the stream settings." });
  }

  if (req.method === "GET") {
    return send(200, publicSettings(await loadSettings()));
  }

  if (req.method === "POST") {
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 10_000) return send(413, { error: "Too large" });
    }
    let data;
    try { data = JSON.parse(body || "{}"); } catch { return send(400, { error: "Bad request" }); }

    const wanted = ["key", "select", "remove", "page"].filter((f) => data[f] !== undefined);
    if (!wanted.length) return send(400, { error: "Nothing to save." });

    const s = await loadSettings();
    let { keys, selected, page } = s;
    if (typeof data.key === "string" && data.key.trim()) {
      const k = data.key.trim();
      if (!/^\S{8,500}$/.test(k)) return send(400, { error: "That does not look like a stream key. Copy the whole key again." });
      if (keys.length >= MAX_KEYS) return send(400, { error: `You can save up to ${MAX_KEYS} keys. Remove one first.` });
      const name = (typeof data.name === "string" && data.name.trim().slice(0, 60)) || `Stream key ${keys.length + 1}`;
      const id = randomUUID().slice(0, 8);
      keys = [...keys, { id, name, key: k }];
      selected = selected ?? id;
    }
    if (typeof data.select === "string") {
      if (!keys.some((k) => k.id === data.select)) return send(400, { error: "That key is not saved." });
      selected = data.select;
    }
    if (typeof data.remove === "string") {
      keys = keys.filter((k) => k.id !== data.remove);
      if (selected === data.remove) selected = keys[0]?.id ?? null;
    }
    if (typeof data.page === "string") page = data.page.trim().slice(0, 100);

    await writeConfig({ keys, selected, page });
    return send(200, publicSettings(await loadSettings()));
  }

  send(405, { error: "Method not allowed" });
});

// ---------- WebSocket: going live ----------
const wss = new WebSocketServer({ noServer: true });
let streamActive = false;

server.on("upgrade", async (req, socket, head) => {
  const deny = (line) => { socket.write(`HTTP/1.1 ${line}\r\nConnection: close\r\n\r\n`); socket.destroy(); };
  const origin = req.headers.origin || "";
  const url = new URL(req.url, `http://${HOST}`);
  if (url.pathname !== "/live" || !ORIGINS.includes(origin)) return deny("403 Forbidden");
  const ok = await verifyAdmin(url.searchParams.get("token") || "", url.searchParams.get("church") || "");
  if (!ok) return deny("403 Forbidden");
  const keyId = url.searchParams.get("key") || "";
  wss.handleUpgrade(req, socket, head, (ws) => startStream(ws, keyId));
});

async function startStream(ws, keyId) {
  const fail = (message) => {
    try { ws.send(JSON.stringify({ type: "error", message })); } catch { /* closed */ }
    ws.close();
  };
  if (streamActive) return fail("Another stream is already running on this computer.");
  streamActive = true;

  const s = await loadSettings();
  const chosen = s.keys.find((k) => k.id === (keyId || s.selected));
  if (!chosen) {
    streamActive = false;
    return fail("No stream key is saved. Save one in the Facebook live box on the Recorder page.");
  }
  const { key } = chosen;
  const { page } = s;

  const ff = spawn(FFMPEG, [
    "-loglevel", "warning",
    "-i", "pipe:0",                       // WebM pieces from the browser
    "-c:v", "libx264", "-preset", "veryfast", "-tune", "zerolatency",
    "-b:v", "6000k", "-maxrate", "6000k", "-bufsize", "12000k",
    "-pix_fmt", "yuv420p", "-g", "60", "-r", "30",
    "-c:a", "aac", "-b:a", "128k", "-ar", "44100",
    "-f", "flv", FB_URL + key,
  ], { stdio: ["pipe", "ignore", "pipe"] });

  let ended = false;
  const end = (reason) => {
    if (ended) return;
    ended = true;
    streamActive = false;
    try { ff.stdin.end(); } catch { /* already closed */ }
    ff.kill("SIGINT");
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify({ type: "ended", reason }));
      ws.close();
    }
    console.log(`Stream ended: ${reason}`);
  };

  // Keep the key out of anything printed here. The last ffmpeg message is kept, so the reason says why ffmpeg stopped.
  let recent = [];
  ff.stderr.on("data", (d) => {
    const text = String(d).split(key).join("[key]").trimEnd();
    if (!text) return;
    console.warn(text);
    recent = recent.concat(text.split("\n")).slice(-12);
  });
  const detail = () => { const r = ffmpegReason(recent); return r ? `: ${r}` : ""; };
  // When ffmpeg exits, writing to its input fails at once. Wait a moment so its exit code and message arrive first.
  ff.stdin.on("error", () => setTimeout(() => end(`ffmpeg stopped reading${detail()}`), 800));
  ff.on("exit", (code) => end(`ffmpeg exited (code ${code})${detail()}`));
  ff.on("error", () => end("ffmpeg is not installed or not on PATH"));

  ws.on("message", (data, isBinary) => {
    if (!isBinary || ended || !ff.stdin.writable) return;
    // If ffmpeg falls behind, drop the piece rather than grow memory without limit
    if (ff.stdin.writableLength > 8 * 1024 * 1024) {
      ws.send(JSON.stringify({ type: "warn", message: "The relay computer is falling behind; some video was dropped." }));
      return;
    }
    ff.stdin.write(data);
  });
  ws.on("close", () => end("browser disconnected"));
  ws.on("error", () => end("connection error"));

  ws.send(JSON.stringify({ type: "live", page }));
  console.log("Stream started");
}

server.listen(PORT, HOST, () => {
  console.log(`Relay listening on http://${HOST}:${PORT} (origins: ${ORIGINS.join(", ")})`);
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) console.warn("SUPABASE_URL and SUPABASE_ANON_KEY are not set: nobody can save settings or go live.");
});
