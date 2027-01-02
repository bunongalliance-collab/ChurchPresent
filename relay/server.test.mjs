// The helper itself, started as on a church computer, with a pretend sign-in and a pretend Ollama: the draft of a post
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

const HERE = import.meta.dirname, ORIGIN = "http://localhost:5174", CHURCH = "c1";
const ai = { asked: [], unloads: 0, hold: false, closed: 0, reply: { title: "Faith", invitation: "Join us." } };
const servers = [];
let base, helper, dir, slow = false;

const listen = (fn) => new Promise((done) => { const s = http.createServer(fn).listen(0, "127.0.0.1", () => { servers.push(s); done(s.address().port); }); });
const json = (res, o) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(o)); };
const call = (p, body, { token = "good", signal } = {}) => fetch(`${base}${p}?church=${CHURCH}`, { signal, method: body ? "POST" : "GET", headers: { Origin: ORIGIN, Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
const until = async (fn, what) => { for (let i = 0; i < 100; i++) { if (await fn()) return; await new Promise((r) => setTimeout(r, 50)); } assert.fail(`never: ${what}`); };

before(async () => {
  const db = await listen(async (req, res) => {
    if (slow) await new Promise((r) => setTimeout(r, 400));
    if (req.headers.authorization !== "Bearer good") { res.statusCode = 401; return json(res, {}); }
    json(res, req.url.includes("my_churches") ? [{ id: CHURCH, role: "admin", status: "active" }] : { id: "u" });
  });
  const ollama = await listen(async (req, res) => {
    let b = ""; for await (const c of req) b += c;
    if (req.url === "/api/tags") return json(res, { models: [{ name: "small:1b", modified_at: "2026-01-01" }, { name: "big:cloud", modified_at: "2026-02-01" }] });
    if (req.url === "/api/show") return json(res, { capabilities: ["completion"] });
    if (req.url === "/api/generate") { ai.unloads++; return json(res, {}); }
    ai.asked.push(JSON.parse(b));
    res.on("close", () => { if (!res.writableEnded) ai.closed++; });
    while (ai.hold && !res.destroyed) await new Promise((r) => setTimeout(r, 20));
    json(res, { message: { content: JSON.stringify(ai.reply) } });
  });
  const port = await listen(() => {}); servers.pop().close();
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "helper-"));
  base = `http://127.0.0.1:${port}`;
  helper = spawn(process.execPath, [path.join(HERE, "server.mjs")], { stdio: "ignore", env: { ...process.env, RELAY_CONFIG: path.join(dir, "c.json"), RELAY_PORT: String(port), SUPABASE_URL: `http://127.0.0.1:${db}`, SUPABASE_ANON_KEY: "k", ALLOWED_ORIGINS: ORIGIN, OLLAMA_URL: `http://127.0.0.1:${ollama}` } });
  await until(() => call("/posts").then((r) => r.ok, () => false), "the helper started");
});
after(async () => { helper.kill(); for (const s of servers) { s.closeAllConnections(); s.close(); } await fs.rm(dir, { recursive: true, force: true }); });

test("a draft is written, by a model that runs here", async () => {
  assert.deepEqual((await (await call("/posts")).json()).writer, { state: "ready", model: "small:1b", models: ["small:1b"] });
  const r = await call("/posts/write", { church: "Test", items: ["Hymn: Holy"], secret: "never passed on" });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { title: "Faith", invitation: "Join us." });
  assert.equal(ai.asked.at(-1).model, "small:1b");
  assert.ok(!JSON.stringify(ai.asked.at(-1)).includes("never passed on"));
});

test("only an admin's page can ask for one", async () => {
  const n = ai.asked.length;
  assert.equal((await call("/posts/write", { items: [] }, { token: "bad" })).status, 403);
  assert.equal((await fetch(`${base}/posts/write?church=${CHURCH}`, { method: "POST", headers: { Origin: "https://evil.example", Authorization: "Bearer good" }, body: "{}" })).status, 403);
  assert.equal(ai.asked.length, n);
});

test("a recording stops the writing and frees the memory; after it, a draft is written again", async () => {
  ai.hold = true;
  const n = ai.asked.length, answer = call("/posts/write", { items: ["Hymn: Holy"] });
  await until(() => ai.asked.length > n, "asked");
  await call("/posts/recording", { on: true });
  const r = await answer;
  assert.equal(r.status, 409);
  assert.match((await r.json()).error, /recording or live/);
  await until(() => ai.unloads === 1, "unloaded");
  assert.equal((await call("/posts/write", { items: [] })).status, 409);
  ai.hold = false;
  await call("/posts/recording", { on: false });
  assert.equal((await call("/posts/write", { items: [] })).status, 200);
});

test("Stop, or closing the page, also stops Ollama", async () => {
  ai.hold = true;
  const n = ai.asked.length, closed = ai.closed, page = new AbortController();
  const answer = call("/posts/write", { items: [] }, { signal: page.signal }).catch(() => "gone");
  await until(() => ai.asked.length > n, "asked");
  page.abort();
  assert.equal(await answer, "gone");
  await until(() => ai.closed > closed, "stopped");
  ai.hold = false;
});

test("the Sunday plan is kept, for admins only, and the summary is checked", async () => {
  assert.equal((await call("/sunday", null, { token: "bad" })).status, 403);
  assert.deepEqual(await (await call("/sunday")).json(), { on: false, time: "07:30", days: [0] });
  assert.equal((await call("/sunday", { on: true, time: "nine" })).status, 400);
  // Off, so this test never opens a browser, whatever day it runs on
  assert.deepEqual(await (await call("/sunday", { on: false, time: "08:15", days: [0, 3] })).json(), { on: false, time: "08:15", days: [0, 3] });
  assert.equal(JSON.parse(await fs.readFile(path.join(dir, "sunday.json"), "utf8")).origin, ORIGIN);
  const checks = [{ label: "Sound", mark: "warn", say: "No sound yet." }];
  ai.reply = "Everything is ready.";
  assert.deepEqual(await (await call("/sunday/summary", { checks })).json(), { text: "" });
  ai.reply = "The sound needs a look.";
  assert.equal((await (await call("/sunday/summary", { checks })).json()).text.replace(/"/g, ""), "The sound needs a look.");
  const n = ai.asked.length;
  await call("/posts/recording", { on: true });
  assert.deepEqual(await (await call("/sunday/summary", { checks })).json(), { text: "" });
  assert.equal(ai.asked.length, n);
  await call("/posts/recording", { on: false });
  ai.reply = { title: "Faith", invitation: "Join us." };
});

test("Off is remembered and asks for nothing", async () => {
  const w = (await (await call("/posts/writer", { model: "" })).json()).writer;
  assert.equal(w.state, "off");
  assert.equal((await call("/posts/write", { items: [] })).status, 409);
  assert.equal(JSON.parse(await fs.readFile(path.join(dir, "post-writer.json"), "utf8")).model, "");
  assert.equal((await call("/posts/writer", { model: "big:cloud" })).status, 400);
});

test("a file that can't be saved gives a message, and the helper keeps running", async () => {
  await fs.mkdir(path.join(dir, "post-writer.json.tmp"));
  const r = await call("/posts/writer", { model: "small:1b" });
  assert.equal(r.status, 500);
  assert.match((await r.json()).error, /could not do that/);
  await fs.rmdir(path.join(dir, "post-writer.json.tmp"));
  assert.equal((await call("/posts/writer", { model: "small:1b" })).status, 200);
});

test("a long Vietnamese text fits in the address", async () => {
  const r = await fetch(`${base}/posts?church=${CHURCH}&name=a.mp4&seconds=1&text=${encodeURIComponent("ế".repeat(3000))}`, { method: "POST", headers: { Origin: ORIGIN, Authorization: "Bearer good" }, body: "x" });
  assert.equal(r.status, 400);   // no Page is connected here; 431 would mean the address was too long
});

test("a page that closes while going live, or a strange address, does not end the helper", async () => {
  const port = Number(new URL(base).port);
  const knock = (address, origin, leave) => new Promise((done) => {
    const s = net.connect(port, "127.0.0.1", () => {
      s.write(`GET ${address} HTTP/1.1\r\nHost: x\r\nOrigin: ${origin}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`);
      if (leave) setTimeout(() => { s.resetAndDestroy(); done(""); }, 100);
    });
    s.on("error", () => done("")); s.on("data", (d) => done(String(d)));
  });
  slow = true;
  await knock(`/live?church=${CHURCH}&token=good`, ORIGIN, true);
  slow = false;
  assert.match(await knock("//", "https://evil.example"), /403/);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(helper.exitCode, null);
  const { drive } = await (await call("/posts")).json();
  assert.ok(drive.free > 0);
});
