// The remote on the church's own network, with no internet. Gives phones and other computers the remote's page and
// passes messages between them and the screen window on this computer. Nothing else on this computer can be reached
// through it: stream keys, recordings and posting stay in server.mjs, which answers this computer only.
//
// It runs as its own process, started by server.mjs, so a fault here cannot stop a recording or a live stream.
//
//   GET /             the remote's page (handed over by the app, so the two always match)
//   WS  /screen       the screen window: this computer only, and only the church app's page
//   WS  /hello        the app asks whether this helper is here (same rule)
//   WS  /device       a phone or another computer: joins with the pairing code
//
// Messages: { t } is between a page and this helper; { e, p } is passed on between the screen and the devices.

import dgram from "node:dgram";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { WebSocketServer } from "ws";
import { addresses, cleanCode, createGuard, isLoopback, ownPage } from "./remote-rules.mjs";

const PORT = Number(process.env.REMOTE_PORT || 8788);
const PAGE_FILE = path.join(process.env.REMOTE_DIR || import.meta.dirname, "remote-page.html");
const ORIGINS = (process.env.ALLOWED_ORIGINS || "http://localhost:5174").split(",").map((s) => s.trim()).filter(Boolean);
const PING_MS = 2000;
const MAX_DEVICES = 60;

let page = "", small = null, pageHash = "";   // small: packed, about a third of the size, so a phone opens it sooner
const keep = (html) => { page = html; small = gzipSync(html); pageHash = createHash("sha256").update(html).digest("hex"); };
const saved = await fs.readFile(PAGE_FILE, "utf8").catch(() => "");
if (saved) keep(saved);

// ---------- The page ----------
const SECURE = { "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer", "Cache-Control": "no-cache" };
const server = http.createServer((req, res) => {
  const url = (req.url || "/").split("?")[0];
  if (req.method !== "GET" || url !== "/") { res.writeHead(404, SECURE); return res.end(); }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  if (page && /\bgzip\b/.test(req.headers["accept-encoding"] ?? "")) { res.writeHead(200, { ...SECURE, "Content-Encoding": "gzip" }); return res.end(small); }
  res.writeHead(page ? 200 : 503, SECURE);
  res.end(page || "<!doctype html><meta name=viewport content='width=device-width'><title>Phone remote</title><p style='font:18px sans-serif;padding:24px'>Open the slides on the church computer first. Then open this page again.");
});

// ---------- Where phones find this computer ----------
// A UDP socket "connected" to an outside address sends nothing: it only tells which network leads to the router
const routed = () => new Promise((done) => {
  const s = dgram.createSocket("udp4");
  const end = (ip) => { try { s.close(); } catch { /* closed */ } done(ip); };
  s.on("error", () => end(""));
  try { s.connect(53, "192.0.2.1", () => end(s.address().address)); } catch { end(""); }
});
let where = [];
async function look() {
  const next = addresses(os.networkInterfaces(), await routed()).map((a) => `${a}:${PORT}`);
  if (next.join() === where.join()) return;
  where = next;
  if (screen) tell(screen, info());
  for (const d of devices) tell(d, { t: "hosts", hosts: hosts() });
}
const hosts = () => [...where, `${os.hostname().replace(/\.local$/i, "")}.local:${PORT}`];
const info = () => ({ t: "info", hosts: where, page: pageHash });

// ---------- Messages ----------
const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 * 1024 });
const deviceWss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
const guard = createGuard();
let screen = null;
let code = "";   // the screen's pairing code; kept while the screen window reloads
const devices = new Set();
let ids = 0;

const tell = (ws, m) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); };
// Forget a device that has stopped reading, or the messages pile up in memory
const pass = (ws, raw) => { if (ws.bufferedAmount > 8 * 1024 * 1024) ws.terminate(); else if (ws.readyState === ws.OPEN) ws.send(raw); };
const parse = (raw) => { try { const m = JSON.parse(raw); return m && typeof m === "object" ? m : {}; } catch { return {}; } };

function admit(ws) {
  if (!code) return;   // no screen window yet: the device waits, and is looked at when one opens
  if (guard.blocked(ws.ip)) { tell(ws, { t: "refused", why: "wait" }); return ws.close(4003); }
  if (ws.code !== code) { guard.miss(ws.ip); tell(ws, { t: "refused", why: "code" }); return ws.close(4003); }
  if (ws.joined) return;
  ws.joined = true;
  tell(ws, { t: "joined", hosts: hosts() });
}

const alive = (ws) => { ws.beat = true; ws.on("pong", () => { ws.beat = true; }); ws.on("error", () => ws.terminate()); };

wss.on("connection", (ws) => {
  alive(ws);
  if (screen) { tell(screen, { t: "replaced" }); screen.close(4001); }   // the newest screen window is the one in use
  screen = ws;
  ws.on("message", async (raw) => {
    if (screen !== ws) return;
    const m = parse(raw);
    if (m.t === "screen") {
      code = cleanCode(m.code);
      tell(ws, info());
      for (const d of devices) if (d.code) admit(d);   // a new code sends phones with the old one away
    } else if (m.t === "page" && typeof m.html === "string" && m.html.startsWith("<!")) {
      keep(m.html);
      tell(ws, info());
      const tmp = `${PAGE_FILE}.tmp`;
      await fs.writeFile(tmp, page).then(() => fs.rename(tmp, PAGE_FILE)).catch((e) => console.log(`Remote page not kept: ${e.message}`));
    } else if (typeof m.e === "string") {
      const out = JSON.stringify({ e: m.e, p: m.p });
      for (const d of devices) if (d.joined && (m.to === undefined || m.to === d.id)) pass(d, out);
    }
  });
  ws.on("close", () => { if (screen === ws) screen = null; });
});

deviceWss.on("connection", (ws) => {
  alive(ws);
  ws.id = ++ids;
  devices.add(ws);
  ws.on("message", (raw) => {
    const m = parse(raw);
    if (m.t === "join" && !ws.code) { ws.code = String(m.code ?? "").slice(0, 16) || "-"; return admit(ws); }
    if (ws.joined && typeof m.e === "string" && screen) tell(screen, { e: m.e, p: m.p, from: ws.id });
  });
  const silent = setTimeout(() => { if (!ws.code) ws.terminate(); }, 5000);   // never said which code it has
  ws.on("close", () => { clearTimeout(silent); devices.delete(ws); });
});

server.on("upgrade", (req, socket, head) => {
  socket.on("error", () => socket.destroy());
  const deny = () => socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
  const ip = req.socket.remoteAddress ?? "", origin = req.headers.origin ?? "";
  if (req.url === "/screen" || req.url === "/hello") {
    if (!isLoopback(ip) || !ORIGINS.includes(origin)) return deny();
    if (req.url === "/hello") return deviceWss.handleUpgrade(req, socket, head, (ws) => ws.close());   // only asks if this helper is here
    return wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws));
  }
  if (req.url !== "/device" || !ownPage(origin, PORT) || devices.size >= MAX_DEVICES) return deny();
  deviceWss.handleUpgrade(req, socket, head, (ws) => { ws.ip = ip; deviceWss.emit("connection", ws); });
});

// Every 2 seconds: each page hears that this helper is here (a page that hears nothing connects again), and a
// connection that answers nothing for three rounds is closed, such as a phone that left the Wi-Fi
setInterval(() => {
  void look();
  for (const ws of [...devices, ...(screen ? [screen] : [])]) {
    ws.quiet = ws.beat ? 0 : (ws.quiet ?? 0) + 1;
    if (ws.quiet >= 3) { ws.terminate(); continue; }
    ws.beat = false;
    ws.ping();
    tell(ws, { t: "ping" });
  }
}, PING_MS);

server.on("error", (e) => {
  console.log(e.code === "EADDRINUSE" ? `The local remote can't start: another program uses port ${PORT}.` : `Local remote: ${e.message}`);
  process.exit(1);
});
// Ends with the main helper, or it would hold the port against the next one
process.on("disconnect", () => process.exit(0));

await look();
server.listen(PORT, "0.0.0.0", () => console.log(`Local remote on ${where.map((a) => `http://${a}`).join(", ") || "this computer only (no network)"}`));
