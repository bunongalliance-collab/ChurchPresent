// The writer against a pretend Ollama: no model and no internet.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createWriter } from "./writer.mjs";

let tmp, server, url, ai;
const GOOD = { title: "Faith in the Storm", invitation: "Join us for Faith in the Storm with Jordan Lee." };
const FACTS = { sermon: "Faith in the Storm", pastor: "Jordan Lee" };
const fresh = () => ({ models: [{ name: "a:4b", modified_at: "2026-02-01" }, { name: "b:4b", modified_at: "2026-01-01" }], capabilities: ["completion"], answers: [GOOD], asked: [], unloaded: [], hang: false, dropped: 0 });

before(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "writer-"));
  server = http.createServer(async (req, res) => {
    let raw = ""; for await (const c of req) raw += c;
    const body = raw ? JSON.parse(raw) : null;
    const out = (code, o) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
    if (req.url === "/api/tags") return out(200, { models: ai.models });
    if (req.url === "/api/show") return out(200, { capabilities: ai.capabilities });
    if (req.url === "/api/generate") { ai.unloaded.push(body); return out(200, {}); }
    ai.asked.push(body);
    if (ai.fail) return out(500, { error: ai.fail });
    if (ai.hang) { res.on("close", () => ai.dropped++); return; }
    const a = ai.answers.length > 1 ? ai.answers.shift() : ai.answers[0];
    out(200, { message: { content: typeof a === "string" ? a : JSON.stringify(a) } });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server.close(); server.closeAllConnections(); await fs.rm(tmp, { recursive: true, force: true }); });

let n = 0;
const make = async (over = {}) => { const w = createWriter({ file: path.join(tmp, `${++n}`, "w.json"), url, log: () => {}, fresh: 0, ...over }); await w.start(); return w; };
const until = async (ok) => { for (let i = 0; i < 200; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 10)); } assert.fail("timed out"); };

test("the newest model writes a draft from the facts", async () => {
  ai = fresh();
  const w = await make();
  assert.deepEqual(await w.view(), { state: "ready", model: "a:4b", models: ["a:4b", "b:4b"] });
  assert.deepEqual(await w.write(FACTS), { ok: true, ...GOOD });
  assert.equal(ai.asked[0].model, "a:4b"); assert.equal("think" in ai.asked[0], false);
});

test("a chosen model is kept after a restart; off is kept too", async () => {
  ai = fresh();
  const file = path.join(tmp, "kept", "w.json");
  const w = await make({ file });
  assert.equal(await w.choose("b:4b"), "");
  assert.match(await w.choose("nope"), /not in Ollama/);
  assert.equal((await (await make({ file })).view()).model, "b:4b");
  assert.equal(await w.choose(""), "");
  const again = await make({ file });
  assert.equal((await again.view()).state, "off");
  assert.match((await again.write(FACTS)).error, /off/);
  assert.equal(ai.asked.length, 0);
});

test("a bad draft is asked for once more, then given up", async () => {
  ai = fresh(); ai.capabilities = ["completion", "thinking"];
  const bad = { title: "Mark 9:9", invitation: "x" };
  ai.answers = [bad, GOOD];
  const w = await make();
  assert.equal((await w.write(FACTS)).ok, true);
  assert.equal(ai.asked.length, 2); assert.equal(ai.asked[0].think, false);
  ai.answers = [bad]; ai.asked = [];
  assert.match((await w.write(FACTS)).error, /not in the service/);
  assert.equal(ai.asked.length, 2);
});

test("with the whole service, the last try goes without it, and each try says what was wrong", async () => {
  ai = fresh(); ai.answers = [{ title: "T", invitation: "Hear Great Is Thy Faithfulness." }, { title: "T", invitation: "Join 500 friends." }, GOOD];
  const w = await make();
  assert.equal((await w.write({ ...FACTS, service: [{ name: "Song: Great Is Thy Faithfulness", words: "Morning by morning" }] })).ok, true);
  assert.deepEqual(ai.asked.map((a) => /Morning by morning/.test(a.messages[1].content)), [true, true, false]);
  assert.match(ai.asked[1].messages[0].content, /refused because it had something that is not in the video/);
  assert.match(ai.asked[2].messages[0].content, /refused because it had a number/);
});

test("no Ollama, no model, and Ollama's own error are each said plainly", async () => {
  ai = fresh();
  const closed = await make({ url: "http://127.0.0.1:1" });
  assert.equal((await closed.view()).state, "closed");
  assert.match((await closed.write(FACTS)).error, /not running/);
  ai.models = [];
  const w = await make();
  assert.equal((await w.view()).state, "empty");
  assert.match((await w.write(FACTS)).error, /no AI model/);
  ai = fresh(); ai.fail = "model requires more system memory";
  assert.match((await w.write(FACTS)).error, /more system memory/);
});

test("a recording stops the writing at once and frees the memory", async () => {
  ai = fresh(); ai.hang = true;
  let busy = false;
  const w = await make({ busy: () => busy });
  const going = w.write(FACTS);
  await until(() => ai.asked.length === 1);
  busy = true; w.halt();
  assert.match((await going).error, /recording or live/);
  await until(() => ai.dropped === 1 && ai.unloaded.length === 1);
  assert.deepEqual(ai.unloaded[0], { model: "a:4b", keep_alive: 0 });
  w.halt();                                              // said every 10 seconds while recording: nothing left to free
  assert.match((await w.write(FACTS)).error, /recording or live/);
  assert.equal(ai.asked.length, 1); assert.equal(ai.unloaded.length, 1);
});

test("too slow, or stopped by the person, ends the question to the AI", async () => {
  ai = fresh(); ai.hang = true;
  assert.match((await (await make({ limit: 150 })).write(FACTS)).error, /too long/);
  const stop = new AbortController();
  const going = (await make()).write(FACTS, stop.signal);
  await until(() => ai.asked.length === 2);
  stop.abort();
  assert.equal((await going).ok, false);
  await until(() => ai.dropped === 2);
});
