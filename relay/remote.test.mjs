// The local remote, started by the helper as on a church computer, with real connections
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { WebSocket } from "ws";
import { addresses, createGuard, isPrivate, ownPage } from "./remote-rules.mjs";

const APP = "https://church.example", CODE = "ABCD2345", wait = (ms) => new Promise((r) => setTimeout(r, ms));
let helper, dir, port, main;
const freePort = () => new Promise((done) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => done(p)); }); });
const until = async (fn, what, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await fn(); if (v) return v; await wait(30); } assert.fail(`never: ${what}`); };
function open(where, origin) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}${where}`, { origin });
  const got = [];
  ws.on("message", (d) => got.push(JSON.parse(d)));
  ws.on("error", () => {});
  return { ws, got, send: (m) => ws.send(JSON.stringify(m)), opened: () => until(() => ws.readyState === 1, "open"), closed: () => until(() => ws.readyState === 3, "closed"), has: (f) => until(() => got.find(f), f) };
}
const screen = async (code = CODE) => { const s = open("/screen", APP); await s.opened(); s.send({ t: "screen", code }); await s.has((m) => m.t === "info"); return s; };
const device = async (code = CODE) => { const d = open("/device", `http://127.0.0.1:${port}`); await d.opened(); d.send({ t: "join", code }); return d; };
const up = () => until(() => fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false), "the remote started");

before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "remote-"));
  port = await freePort(); main = await freePort();
  helper = spawn(process.execPath, [path.join(import.meta.dirname, "server.mjs")], { stdio: "ignore", env: { ...process.env, RELAY_CONFIG: path.join(dir, "c.json"), RELAY_PORT: String(main), REMOTE_PORT: String(port), ALLOWED_ORIGINS: APP } });
  await until(() => fetch(`http://127.0.0.1:${main}/`).then(() => true, () => false), "the helper started");
});
after(async () => { helper.kill(); await fs.rm(dir, { recursive: true, force: true }); });

test("nothing is open to the network until it is set up", async () => {
  await wait(1200);
  await assert.rejects(fetch(`http://127.0.0.1:${port}/`));
  await fs.writeFile(path.join(dir, "remote-on"), "");
  await up();
});

test("the app hands over the page, and it is kept", async () => {
  assert.equal((await fetch(`http://127.0.0.1:${port}/`)).status, 503);
  const s = await screen();
  s.send({ t: "page", html: "<!doctype html>remote" });
  await s.has((m) => m.t === "info" && m.page);
  const r = await fetch(`http://127.0.0.1:${port}/`);
  assert.equal(await r.text(), "<!doctype html>remote");
  assert.equal(r.headers.get("x-frame-options"), "DENY");
  await until(() => fs.readFile(path.join(dir, "remote-page.html"), "utf8").catch(() => ""), "kept");
  for (const p of ["/settings", "/posts", "/../c.json", "/remote-page.html"]) assert.equal((await fetch(`http://127.0.0.1:${port}${p}`)).status, 404);
  s.ws.close();
});

test("a phone with the code and the screen hear each other, and an answer goes to one phone", async () => {
  const s = await screen(), a = await device(), b = await device();
  await a.has((m) => m.t === "joined"); await b.has((m) => m.t === "joined");
  a.send({ e: "cmd", p: { id: 1, cmd: "next" } });
  const cmd = await s.has((m) => m.e === "cmd");
  assert.deepEqual(cmd.p, { id: 1, cmd: "next" });
  s.send({ e: "ack", p: { id: 1 }, to: cmd.from });
  s.send({ e: "state", p: { index: 2 } });
  await a.has((m) => m.e === "ack"); await b.has((m) => m.e === "state");
  assert.equal(b.got.some((m) => m.e === "ack"), false);
  a.ws.close(); b.ws.close(); s.ws.close();
});

test("other websites, and a page that is not the church app, are turned away", async () => {
  for (const [where, origin] of [["/screen", "https://evil.example"], ["/screen", `http://127.0.0.1:${port}`], ["/device", "https://evil.example"], ["/device", APP], ["/other", APP]]) {
    const x = open(where, origin); await x.closed(); assert.equal(x.got.length, 0);
  }
});

test("a phone that comes before the screen waits; a new code sends it away", async () => {
  const s = await screen(), d = await device();
  await d.has((m) => m.t === "joined");
  s.send({ t: "screen", code: "NEWC2345" });
  assert.equal((await d.has((m) => m.t === "refused")).why, "code");
  await d.closed();
  s.ws.close();
});

test("when the remote stops, it starts again by itself, and a waiting phone joins", async () => {
  const s = await screen();
  const pid = Number(execFileSync("pgrep", ["-P", String(helper.pid), "-f", "remote.mjs"]).toString().trim());
  process.kill(pid, "SIGKILL");
  await s.closed();
  await up();
  const d = await device();
  await wait(200);
  assert.equal(d.got.some((m) => m.t === "joined"), false);
  const s2 = await screen();
  await d.has((m) => m.t === "joined");
  assert.equal(await (await fetch(`http://127.0.0.1:${port}/`)).text(), "<!doctype html>remote");   // kept over the restart
  assert.equal((await fetch(`http://127.0.0.1:${main}/settings`, { headers: { Origin: APP } })).status, 403);   // the main helper went on
  s2.ws.close(); d.ws.close();
});

test("the newest screen window takes over", async () => {
  const a = await screen(), b = await screen();
  await a.has((m) => m.t === "replaced"); await a.closed();
  assert.equal(b.ws.readyState, 1);
  b.ws.close();
});

test("ten wrong codes, and the device waits even with the right one", async () => {
  const s = await screen();
  for (let i = 0; i < 10; i++) { const d = await device("WRNG2345"); assert.equal((await d.has((m) => m.t === "refused")).why, "code"); }
  const d = await device(); assert.equal((await d.has((m) => m.t === "refused")).why, "wait");
  s.ws.close();
});

test("the switch file turns it off, and it ends with the helper", async () => {
  await fs.rm(path.join(dir, "remote-on"));
  await until(() => fetch(`http://127.0.0.1:${port}/`).then(() => false, () => true), "closed");
  await fs.writeFile(path.join(dir, "remote-on"), "");
  await up();
  helper.kill("SIGKILL");
  await until(() => fetch(`http://127.0.0.1:${port}/`).then(() => false, () => true), "ended with the helper");
});

test("the address for phones: the network that leads to the router, never a virtual one first", () => {
  const ip = (address, internal = false) => [{ address, family: "IPv4", internal }];
  const all = { "vEthernet (WSL)": ip("172.20.0.1"), Ethernet: ip("169.254.3.4"), "Wi-Fi": ip("192.168.1.20"), Other: ip("10.0.0.5"), lo: ip("127.0.0.1", true), Public: ip("8.8.8.8") };
  assert.deepEqual(addresses(all, "192.168.1.20"), ["192.168.1.20", "10.0.0.5", "169.254.3.4", "172.20.0.1"]);
  assert.deepEqual(addresses({}, ""), []);
  assert.ok(isPrivate("172.31.0.1") && !isPrivate("172.32.0.1") && !isPrivate("100.1.1.1"));
});

test("which pages may connect, and how long a guesser waits", () => {
  for (const o of ["http://192.168.1.20:8788", "http://CHURCH-PC.local:8788", "http://church-pc:8788"]) assert.ok(ownPage(o, 8788), o);
  for (const o of ["https://192.168.1.20:8788", "http://192.168.1.20", "http://evil.example:8788", "http://192.168.1.20.evil.example:8788", "null", ""]) assert.ok(!ownPage(o, 8788), o);
  let t = 0; const g = createGuard(() => t);
  for (let i = 0; i < 10; i++) g.miss("a");
  assert.ok(g.blocked("a") && !g.blocked("b"));
  t = 60_001; assert.ok(!g.blocked("a"));
});
