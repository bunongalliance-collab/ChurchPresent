// Live relay: receives the Recorder's video (WebM pieces over a WebSocket) and sends it to Facebook Live as RTMPS,
// through ffmpeg. Runs on the church computer.
//
// The stream key and Page name are saved here (stream-config.json, never sent back to the browser). Only signed-in
// admins of an accepted church can save settings or go live: the browser sends its Supabase sign-in token, and this
// relay asks Supabase who it belongs to and which churches it administers.
//
// It also posts finished recordings to the church's Facebook Page (posts.mjs), opens the Live page on Sundays
// (sunday.mjs), and starts the remote for the church's own network (remote.mjs, a program of its own).
//
// Run:  cd relay && npm install && node --env-file=.env server.mjs
// Needs ffmpeg installed and on PATH.

import http from "node:http";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { ffmpegReason } from "./reason.mjs";
import { createPosts } from "./posts.mjs";
import { createWriter } from "./writer.mjs";
import { createSunday } from "./sunday.mjs";
import { checkSummary, cleanChecks, summaryBody } from "./sunday-rules.mjs";
import { applyPatch, backlogFull, keyUsable, normalize } from "./rules.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// The Windows kit sets RELAY_CONFIG to a fixed folder, so the saved key survives re-extracting the kit
const CONFIG_FILE = process.env.RELAY_CONFIG || path.join(HERE, "stream-config.json");
const PORT = Number(process.env.RELAY_PORT || 8787);
const HOST = "127.0.0.1";
const FB_URL = process.env.FB_RTMP_URL || "rtmps://live-api-s.facebook.com:443/rtmp/";
// The Windows kit ships ffmpeg.exe next to the relay; otherwise use ffmpeg on PATH
const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
// Posting uses a newer ffmpeg: the kit's older one can't open an MP4 from a browser that has an empty stretch of sound or
// picture ("error reading header"). Going live keeps the one it is known to work with.
const POST_FFMPEG = process.env.POST_FFMPEG_PATH || FFMPEG;
const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || "";
const ORIGINS = (process.env.ALLOWED_ORIGINS || "http://localhost:5174")
  .split(",").map((s) => s.trim()).filter(Boolean);

// ---------- Settings ----------
async function readConfig() {
  try { return JSON.parse(await fs.readFile(CONFIG_FILE, "utf8")); } catch { return {}; }
}

// Keys: [{ id, name, key }], plus the id of the key in use and the Page name.
// A single key saved by an older version becomes the first entry.
async function loadSettings() {
  const saved = await readConfig();
  if (!Array.isArray(saved.keys)) {
    const old = String(saved.key ?? process.env.FB_STREAM_KEY ?? "").trim();
    if (keyUsable(old)) return normalize({ keys: [{ id: "k1", name: "Stream key 1", key: old }], selected: "k1", page: saved.page ?? process.env.FB_PAGE_NAME });
  }
  return normalize({ ...saved, page: saved.page ?? process.env.FB_PAGE_NAME });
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

// Two saves at the same moment would each read the old settings and one would be lost. Saves run one after another.
let settingsQueue = Promise.resolve();
const oneAtATime = (task) => {
  const run = settingsQueue.then(task, task);
  settingsQueue = run.catch(() => {});
  return run;
};

// ---------- Admin check ----------
// Asks Supabase who the token belongs to, then whether that person is an admin of an accepted church.
async function verifyAdmin(token, churchId) {
  if (!token || !churchId || !SUPABASE_URL || !SUPABASE_ANON_KEY) return false;
  const headers = { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` };
  try {
    const who = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers });
    if (!who.ok) return who.status >= 500 ? null : false;
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/my_churches`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: "{}",
    });
    if (!res.ok) return res.status >= 500 ? null : false;
    const list = await res.json();
    return Array.isArray(list) && list.some((c) => c.id === churchId && c.role === "admin" && c.status === "active");
  } catch {
    return null; // Supabase could not be reached: not a yes, and not a no
  }
}

// The Live page asks about its uploads every few seconds, and also while the internet is down. So a yes is remembered
// for a minute, and for the rest of the service when Supabase can't be reached. A clear no is never overruled.
const yes = new Map();
async function knownAdmin(token, churchId) {
  const id = `${churchId} ${token}`;
  const at = yes.get(id) ?? 0;
  if (Date.now() - at < 60_000) return true;
  const ok = await verifyAdmin(token, churchId);
  if (ok) yes.set(id, Date.now());
  else if (ok === false) yes.delete(id);
  for (const [k, t] of yes) if (Date.now() - t > 12 * 3600_000) yes.delete(k);
  return ok ?? yes.has(id);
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

// The text under a video travels in the address, and Vietnamese letters take up to nine characters each there
const server = http.createServer({ maxHeaderSize: 65_536 }, async (req, res) => {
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
  if (url.pathname === "/posts" || url.pathname.startsWith("/posts/")) {
    // An error here (a full disk, a locked file) must not end the helper: it may be sending the live picture
    return handlePosts(req, res, url, send).catch((e) => {
      console.log(`Posts: ${e.message}`);
      if (!res.headersSent && !res.destroyed) send(500, { error: "The helper program could not do that. Check the space on this computer and try again." });
    });
  }
  if (url.pathname === "/sunday" || url.pathname === "/sunday/summary") {
    return handleSunday(req, res, url, send).catch((e) => {
      console.log(`Sunday: ${e.message}`);
      if (!res.headersSent && !res.destroyed) send(500, { error: "The helper program could not do that." });
    });
  }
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

    const result = await oneAtATime(async () => {
      const r = applyPatch(await loadSettings(), data);
      if (r.ok) await writeConfig(r.value);
      return r;
    });
    if (!result.ok) return send(400, { error: result.error });
    return send(200, publicSettings(await loadSettings()));
  }

  send(405, { error: "Method not allowed" });
});

// A long recording can take more than Node's five minutes to arrive
server.requestTimeout = 0;

// ---------- HTTP: posting recordings ----------
const posts = createPosts({
  dir: path.join(path.dirname(CONFIG_FILE), "posts"),
  pagesFile: path.join(path.dirname(CONFIG_FILE), "facebook-pages.json"),
  ffmpeg: POST_FFMPEG,
  isLive: () => streamActive,
  ...(process.env.FB_GRAPH_URL ? { graph: process.env.FB_GRAPH_URL, graphVideo: process.env.FB_GRAPH_URL } : {}),
});

// Drafts of the words under a video, by the AI on this computer (Ollama)
const writer = createWriter({
  file: path.join(path.dirname(CONFIG_FILE), "post-writer.json"),
  busy: () => posts.busy(),
  ...(process.env.OLLAMA_URL ? { url: process.env.OLLAMA_URL } : {}),
});

// The space left on the drive this program keeps its files on (on Windows, the one with the Videos folder)
async function drive() {
  const at = path.dirname(CONFIG_FILE), disk = await fs.statfs(at).catch(() => null);
  return disk ? { drive: { name: /^([a-z]):/i.exec(path.resolve(at))?.[1].toUpperCase() ?? "", free: disk.bavail * disk.bsize } } : {};
}

async function handlePosts(req, res, url, send) {
  const church = url.searchParams.get("church") || "";
  if (!(await knownAdmin(bearer(req), church))) return send(403, { error: "Sign in as an admin of this church to post recordings." });
  const answer = async () => send(200, { ...posts.view(church), writer: await writer.view(), ...(await drive()) });
  if (req.method === "GET" && url.pathname === "/posts") return answer();
  if (req.method !== "POST") return send(405, { error: "Method not allowed" });

  if (url.pathname === "/posts") {
    const r = await posts.take(req, {
      church, size: Number(req.headers["content-length"]), seconds: Number(url.searchParams.get("seconds")),
      name: path.basename(url.searchParams.get("name") || "Recording.mp4"), title: url.searchParams.get("title") || "", text: url.searchParams.get("text") || "",
    });
    return r.ok ? answer() : send(400, { error: r.error });
  }

  let body = "";
  req.setEncoding("utf8");   // a letter cut in two between pieces stays whole
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 20_000) return send(413, { error: "Too large" });
  }
  let data;
  try { data = JSON.parse(body || "{}"); } catch { return send(400, { error: "Bad request" }); }
  const id = String(data?.id ?? "");
  switch (url.pathname) {
    case "/posts/page": {
      if (data.remove === true) { await posts.disconnect(church); return answer(); }
      const r = await posts.connect(church, data.key);
      return r.ok ? answer() : send(400, { error: r.error });
    }
    case "/posts/check": {
      const no = await posts.check({ church, name: String(data.name ?? ""), seconds: Number(data.seconds), size: Number(data.size) });
      return no ? send(400, { error: no }) : answer();
    }
    case "/posts/recording": posts.recording(data.on === true); if (data.on === true) writer.halt(); return answer();
    case "/posts/writer": {
      const no = await writer.choose(data.model);
      return no ? send(400, { error: no }) : answer();
    }
    case "/posts/write": {
      const gone = new AbortController();     // the page was closed, or the person pressed Stop
      res.on("close", () => { if (!res.writableEnded) gone.abort(); });
      const r = await writer.write(data, gone.signal);
      return gone.signal.aborted ? undefined : send(r.ok ? 200 : 409, r.ok ? { title: r.title, invitation: r.invitation } : { error: r.error });
    }
    case "/posts/cancel": await posts.cancel(church, id); return answer();
    case "/posts/retry": await posts.retry(church, id); return answer();
    case "/posts/dismiss": await posts.dismiss(church, id); return answer();
    default: return send(404, { error: "Not found" });
  }
}

// ---------- HTTP: the Sunday agent ----------
const sunday = createSunday({ file: path.join(path.dirname(CONFIG_FILE), "sunday.json"), origins: ORIGINS });

async function handleSunday(req, res, url, send) {
  if (!(await knownAdmin(bearer(req), url.searchParams.get("church") || ""))) return send(403, { error: "Sign in as an admin of this church." });
  if (req.method === "GET" && url.pathname === "/sunday") return send(200, sunday.view());
  if (req.method !== "POST") return send(405, { error: "Method not allowed" });
  let body = "";
  req.setEncoding("utf8");
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 20_000) return send(413, { error: "Too large" });
  }
  let data;
  try { data = JSON.parse(body || "{}"); } catch { return send(400, { error: "Bad request" }); }
  if (url.pathname === "/sunday") {
    // The page to open is the app this was switched on from, which is one of the allowed addresses
    const no = await sunday.save(data, req.headers.origin);
    return no ? send(400, { error: no }) : send(200, sunday.view());
  }
  const checks = cleanChecks(data?.checks);
  if (!checks.length || streamActive) return send(200, { text: "" });
  const gone = new AbortController();
  res.on("close", () => { if (!res.writableEnded) gone.abort(); });
  const text = checkSummary(await writer.say((name, thinks) => summaryBody(name, checks, thinks), gone.signal), checks);
  if (!gone.signal.aborted) send(200, { text });
}

// ---------- WebSocket: going live ----------
const wss = new WebSocketServer({ noServer: true });
let streamActive = false;

server.on("upgrade", async (req, socket, head) => {
  const deny = (line) => { socket.write(`HTTP/1.1 ${line}\r\nConnection: close\r\n\r\n`); socket.destroy(); };
  const origin = req.headers.origin || "";
  // The sign-in check below takes a moment. A page that closes meanwhile drops the connection, and without this that
  // error would end the whole helper.
  socket.on("error", () => socket.destroy());
  // The origin first: any website can knock here, also with an address that can't be read
  if (!ORIGINS.includes(origin) || !/^\/live(\?|$)/.test(req.url)) return deny("403 Forbidden");
  const url = new URL(req.url, `http://${HOST}`);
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
  writer.halt();   // the live picture needs the whole computer
  // The slot is freed only when ffmpeg has really exited, so a new stream cannot start while an old one still runs
  const release = () => { streamActive = false; };

  let ff = null;
  let ended = false;
  const end = (reason) => {
    if (ended) return;
    ended = true;
    if (ff) {
      try { ff.stdin.end(); } catch { /* already closed */ }
      ff.kill("SIGINT");
      // If ffmpeg does not exit after being asked, stop it for good
      setTimeout(() => { try { ff.kill("SIGKILL"); } catch { /* gone */ } }, 5000).unref();
    }
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify({ type: "ended", reason }));
      ws.close();
    }
    console.log(`Stream ended: ${reason}`);
  };

  // Listen from the start: the browser can leave, or send its first piece, before ffmpeg is running.
  // The first piece holds the video header, so it is kept and passed on once ffmpeg starts.
  const early = [];
  ws.on("message", (data, isBinary) => {
    if (!isBinary || ended) return;
    if (!ff) return early.push(data);
    if (!ff.stdin.writable) return;
    if (backlogFull(ff.stdin.writableLength)) return end("the relay computer could not keep up with the connection");
    ff.stdin.write(data);
  });
  ws.on("close", () => end("browser disconnected"));
  ws.on("error", () => end("connection error"));

  const s = await loadSettings();
  if (ended) return release();
  const chosen = s.keys.find((k) => k.id === (keyId || s.selected));
  if (!chosen) {
    release();
    return fail("No stream key is saved. Save one in the Facebook live box on the Recorder page.");
  }
  const { key } = chosen;
  const { page } = s;

  ff = spawn(FFMPEG, [
    "-loglevel", "warning",
    "-i", "pipe:0",                       // WebM pieces from the browser
    "-c:v", "libx264", "-preset", "veryfast", "-tune", "zerolatency",
    "-b:v", "6000k", "-maxrate", "6000k", "-bufsize", "12000k",
    "-pix_fmt", "yuv420p", "-g", "60", "-r", "30",
    "-c:a", "aac", "-b:a", "128k", "-ar", "44100",
    "-f", "flv", FB_URL + key,
  ], { stdio: ["pipe", "ignore", "pipe"] });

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
  ff.on("exit", (code) => { release(); end(`ffmpeg exited (code ${code})${detail()}`); });
  ff.on("error", () => { release(); end("ffmpeg is not installed or not on PATH"); });

  for (const piece of early) {
    if (ended || !ff.stdin.writable) break;
    ff.stdin.write(piece);
  }
  early.length = 0;

  if (ended) return; // the browser left while ffmpeg was starting
  ws.send(JSON.stringify({ type: "live", page }));
  console.log("Stream started");
}

// ---------- The remote on the church's own network ----------
// On only where Install-Remote.bat was run (it leaves the file "remote-on"), because it opens a port to the network.
// It is a program of its own: it starts again by itself, and a fault in it can't touch a recording or a live stream.
const REMOTE_ON = path.join(path.dirname(CONFIG_FILE), "remote-on");
let remote = null;
let remoteAt = 0;
async function watchRemote() {
  const on = process.env.RELAY_REMOTE === "on" || await fs.access(REMOTE_ON).then(() => true, () => false);
  if (!on) { remote?.kill(); return; }
  if (remote || Date.now() - remoteAt < 2000) return;
  remoteAt = Date.now();
  // Only what it needs: no stream key and no database key
  const { PATH, SystemRoot, REMOTE_PORT, ALLOWED_ORIGINS } = process.env;
  remote = spawn(process.execPath, [path.join(HERE, "remote.mjs")], {
    stdio: ["ignore", "inherit", "inherit", "ipc"],
    env: Object.fromEntries(Object.entries({ PATH, SystemRoot, REMOTE_PORT, ALLOWED_ORIGINS, REMOTE_DIR: path.dirname(CONFIG_FILE) }).filter(([, v]) => v)),
  });
  remote.on("error", () => { remote = null; });
  remote.on("exit", () => { remote = null; });
}
setInterval(() => void watchRemote(), 1000);

await posts.start();
await writer.start();
await sunday.start();
server.listen(PORT, HOST, () => {
  console.log(`Relay listening on http://${HOST}:${PORT} (origins: ${ORIGINS.join(", ")})`);
  void watchRemote();
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) console.warn("SUPABASE_URL and SUPABASE_ANON_KEY are not set: nobody can save settings or go live.");
});
