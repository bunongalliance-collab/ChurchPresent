// Posts finished recordings to a church's Facebook Page. The browser hands over the file; from then on this program
// does the work, so the page can be closed. Each video goes through: preparing (a clean, smaller copy), uploading
// (in pieces, so a dropped connection continues where it stopped) and Facebook's own processing.
//
// The list is saved after every step, so a restart continues it. One video goes up at a time, and nothing is prepared
// or sent while this computer is live. The Page keys stay in a file here and are never sent back to the browser.

import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { cleanPostText, cleanPostTitle, errorKind, ffmpegArgs, prepPlan, prepReason, refuse, retryDelay, usualCodecs } from "./post-rules.mjs";

const GRAPH_VERSION = "v26.0";
const ENDED = ["posted", "failed"];
const RECORDING_FOR = 25_000;      // the browser says "still recording" every 10 seconds
const PROCESSING_FOR = 60 * 60_000; // stop asking Facebook about a video after this long
const REQUEST_FOR = 10 * 60_000;

class FbError extends Error {
  constructor(status, fb) { super(fb?.message || `HTTP ${status}`); this.fb = fb || {}; this.kind = errorKind(status, fb); }
}
class Stopped extends Error {}

export function createPosts({
  dir, pagesFile, ffmpeg, isLive = () => false, fetchImpl = fetch, log = console.log,
  graph = `https://graph.facebook.com/${GRAPH_VERSION}`, graphVideo = `https://graph-video.facebook.com/${GRAPH_VERSION}`,
  delay = retryDelay, tick = 1000, processingEvery = 15_000,
}) {
  const listFile = path.join(dir, "posts.json");
  let jobs = [];
  let pages = {};
  let recordingUntil = 0;
  let running = null;      // { id, stop(): void } for the video being worked on
  let pumping = false;
  const wakers = new Set();

  const wake = () => { for (const w of [...wakers]) w(); };
  const nap = (ms) => new Promise((done) => {
    const end = () => { clearTimeout(t); wakers.delete(end); done(); };
    const t = setTimeout(end, ms); t.unref?.();
    wakers.add(end);
  });

  // ---------- Saved state ----------
  // Written to a temporary file first, one write after another, so a crash never leaves half a list
  let writing = Promise.resolve();
  const writeJson = (file, value) => {
    const text = JSON.stringify(value, null, 2);
    const task = async () => {
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(`${file}.tmp`, text, { mode: 0o600 });
      await fs.rename(`${file}.tmp`, file);
    };
    const run = writing.then(task, task);
    writing = run.catch(() => {});
    return run;
  };
  const save = () => writeJson(listFile, jobs).catch((e) => log(`Could not save the posting list: ${e.message}`));
  const readJson = async (file, fallback) => { try { return JSON.parse(await fs.readFile(file, "utf8")); } catch { return fallback; } };

  const source = (job) => path.join(dir, `${job.id}.source`);
  const ready = (job) => path.join(dir, `${job.id}.mp4`);
  const dropFiles = async (job) => { for (const f of [source(job), ready(job)]) await fs.rm(f, { force: true }).catch(() => {}); };

  async function start() {
    await fs.mkdir(dir, { recursive: true });
    pages = await readJson(pagesFile, {});
    const saved = await readJson(listFile, []);
    jobs = Array.isArray(saved) ? saved : [];
    // Files left by a hand-over that never finished
    const keep = new Set(jobs.filter((j) => j.state !== "posted").flatMap((j) => [`${j.id}.source`, `${j.id}.mp4`]));
    for (const f of await fs.readdir(dir)) if (/\.(source|mp4)$/.test(f) && !keep.has(f)) await fs.rm(path.join(dir, f), { force: true }).catch(() => {});
    void pump();
  }

  // ---------- Facebook ----------
  const call = async (url, init, signal) => {
    const limit = AbortSignal.timeout(REQUEST_FOR);
    const r = await fetchImpl(url, { ...init, signal: signal ? AbortSignal.any([signal, limit]) : limit });
    const body = await r.json().catch(() => ({}));
    if (!r.ok || body.error) throw new FbError(r.status, body.error);
    return body;
  };
  const get = (p, token, signal) => call(`${graph}${p}`, { headers: { Authorization: `Bearer ${token}` } }, signal);
  const send = (pageId, token, fields, signal) => {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, v instanceof Blob ? v : String(v));
    form.append("access_token", token);
    return call(`${graphVideo}/${pageId}/videos`, { method: "POST", body: form }, signal);
  };

  // Checks a pasted key and remembers the Page it belongs to
  async function connect(church, tokenIn) {
    let token = String(tokenIn ?? "").trim();
    if (!/^\S{20,1000}$/.test(token)) return { ok: false, error: "That does not look like an access key. Copy the whole key again." };
    let page;
    try {
      page = await get("/me?fields=id,name,category", token);   // only a Page has a category
    } catch (e) {
      if (!(e instanceof FbError)) return { ok: false, error: "Facebook could not be reached. Check the internet and try again." };
      if (e.kind === "wait") return { ok: false, error: "Facebook is busy. Try again in a minute." };
      if (e.fb.code !== 100) return { ok: false, error: "Facebook did not accept that key. It may have run out. Make a new one and paste it." };
      // The key of a person or a system user, which is what Facebook's own screens give: use the Page it opens
      const list = (await get("/me/accounts?fields=id,name,access_token,tasks&limit=100", token).catch(() => ({}))).data ?? [];
      const open = list.filter((p) => p.access_token && (!Array.isArray(p.tasks) || p.tasks.includes("CREATE_CONTENT")));
      if (!open.length) return { ok: false, error: "That key opens no Page you can post to. Give it your Page and the posting permissions, then make a new key." };
      if (open.length > 1) return { ok: false, error: `That key opens several Pages (${open.slice(0, 4).map((p) => p.name).join(", ")}). Make a key for one Page only.` };
      page = open[0]; token = page.access_token;
    }
    // Some keys work for an hour or 60 days only: say so now, not on a Sunday. No answer here is not a reason to refuse.
    let expires = null;
    try {
      const info = (await get(`/debug_token?input_token=${encodeURIComponent(token)}`, token)).data ?? {};
      if (info.expires_at) expires = info.expires_at * 1000;
      if (Array.isArray(info.scopes) && !info.scopes.includes("pages_manage_posts")) return { ok: false, error: "That key can't post. Add the pages_manage_posts permission and make a new key." };
    } catch { /* unknown */ }
    pages = { ...pages, [church]: { id: String(page.id), name: String(page.name ?? "your Page"), token, expires } };
    await writeJson(pagesFile, pages);
    return { ok: true };
  }
  async function disconnect(church) {
    const { [church]: _gone, ...rest } = pages;
    pages = rest;
    await writeJson(pagesFile, pages);
  }

  // ---------- Taking a file from the browser ----------
  // Asked before the file is sent, so a no arrives before gigabytes do
  async function check({ church, name, seconds, size }) {
    if (!pages[church]) return "Connect a Facebook Page first.";
    await fs.mkdir(dir, { recursive: true });
    const disk = await fs.statfs(dir);
    return refuse({ size, seconds, name, free: disk.bavail * disk.bsize });
  }
  async function take(req, { church, name, title, text, seconds, size }) {
    const no = await check({ church, name, seconds, size });
    if (no) return { ok: false, error: no };
    const job = {
      id: randomUUID().slice(0, 8), church, name, title: cleanPostTitle(title) || cleanPostTitle(name.replace(/\.[^.]+$/, "")), text: cleanPostText(text), seconds, size,
      state: "waiting", note: "", done: 0, total: 0, pageId: pages[church].id, page: pages[church].name, prepared: false, created: Date.now(),
    };
    let got = 0;
    const count = new Transform({ transform(chunk, _enc, next) { got += chunk.length; next(got > size ? new Error("too much") : null, chunk); } });
    try {
      await pipeline(req, count, createWriteStream(source(job)));
      if (got !== size) throw new Error("cut short");
    } catch {
      await dropFiles(job);
      return { ok: false, error: "The recording did not arrive whole. Try again." };
    }
    jobs.push(job);
    await save();
    void pump();
    return { ok: true, id: job.id };
  }

  // ---------- The work, one video at a time ----------
  const set = (job, change) => { Object.assign(job, change); };
  const hold = async (job, blocked, signal) => {
    while (blocked()) {
      if (signal.aborted) throw new Stopped();
      set(job, { state: "waiting", note: blocked() });
      await nap(tick);
    }
    if (signal.aborted) throw new Stopped();
  };
  const live = () => (isLive() ? "live" : "");
  const busy = () => live() || (Date.now() < recordingUntil ? "recording" : "");

  // Makes the copy to upload. Resolves false when a recording or a live stream started: it is made again afterwards.
  const describe = (file) => new Promise((done) => {
    const ff = spawn(ffmpeg, ["-hide_banner", "-i", file], { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
    let said = "";
    ff.stderr.on("data", (d) => { said += d; });
    ff.on("error", () => done(""));
    ff.on("close", () => done(said));
  });
  async function prepare(job, signal) {
    const plan = prepPlan({ ...job, usual: usualCodecs(await describe(source(job))) });
    if (signal.aborted) throw new Stopped();
    try { return await make(job, plan, signal); }
    catch (e) {
      if (plan.encode || !e.unusual) throw e;
      // Repacking failed on something in the file: making the picture again usually gets past it
      log("Repacking failed, so the video is encoded again.");
      return make(job, prepPlan({ ...job, usual: false }), signal);
    }
  }
  function make(job, plan, signal) {
    return new Promise((done, fail) => {
      const ff = spawn(ffmpeg, ffmpegArgs(plan, source(job), ready(job)), { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
      try { os.setPriority(ff.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not allowed here */ }
      let said = "", interrupted = false;
      const watch = setInterval(() => { if (busy()) { interrupted = true; ff.kill("SIGKILL"); } }, tick);
      const stop = () => ff.kill("SIGKILL");
      signal.addEventListener("abort", stop, { once: true });
      // Both names hold microseconds (older ffmpeg only has out_time_ms)
      ff.stdout.on("data", (d) => {
        const at = [...String(d).matchAll(/out_time_(?:us|ms)=(\d+)/g)].pop();
        if (at) set(job, { done: Math.min(job.seconds, Number(at[1]) / 1e6), total: job.seconds });
      });
      ff.stderr.on("data", (d) => { said = (said + d).slice(-2000); });
      const finish = (f) => { clearInterval(watch); signal.removeEventListener("abort", stop); f(); };
      ff.on("error", () => finish(() => fail(new Error("The video tool (ffmpeg) is missing on this computer."))));
      ff.on("close", (code, killed) => finish(() => {
        if (signal.aborted) return fail(new Stopped());
        if (interrupted) return done(false);
        if (code === 0) return done(true);
        log(`ffmpeg (${killed ?? code}): ${said.trim() || "no message"}`);
        const { reason, unusual } = prepReason(said, killed ?? code, [source(job), ready(job)]);
        fail(Object.assign(new Error(`This recording could not be prepared. ${reason}`), { unusual }));
      }));
    });
  }

  async function upload(job, token, signal) {
    const file = await fs.open(ready(job), "r");
    try {
      const { size } = await file.stat();
      if (!job.session) {
        const r = await send(job.pageId, token, { upload_phase: "start", file_size: size }, signal);
        set(job, { session: String(r.upload_session_id), videoId: String(r.video_id), from: Number(r.start_offset), to: Number(r.end_offset) });
        await save();
      }
      while (job.from < job.to) {
        await hold(job, live, signal);
        set(job, { state: "uploading", note: "", done: job.from, total: size });
        const piece = Buffer.alloc(job.to - job.from);
        const { bytesRead } = await file.read(piece, 0, piece.length, job.from);
        if (!bytesRead) throw new Error("The prepared video is damaged. Press Try again.");
        const r = await send(job.pageId, token, { upload_phase: "transfer", upload_session_id: job.session, start_offset: job.from, video_file_chunk: new Blob([piece.subarray(0, bytesRead)]) }, signal);
        const next = { from: Number(r.start_offset), to: Number(r.end_offset) };
        if (!Number.isFinite(next.from) || !Number.isFinite(next.to)) throw new Error("Facebook's answer was not understood. Press Try again.");
        set(job, { ...next, tries: 0 });
        await save();
      }
      set(job, { state: "uploading", note: "", done: size, total: size });
      // The answer to the last step was lost once: look first, so the video is not published twice
      if (job.finishing) {
        const v = await get(`/${job.videoId}?fields=published`, token, signal).catch((e) => { if (e instanceof FbError && e.kind !== "wait") return null; throw e; });
        if (v?.published === true) return;
      }
      job.finishing = true;
      await save();
      await send(job.pageId, token, { upload_phase: "finish", upload_session_id: job.session, title: job.title, description: job.text || job.title }, signal);
    } finally { await file.close(); }
  }

  async function work(job, signal) {
    if (!job.prepared) {
      for (let made = false; !made;) {
        await hold(job, busy, signal);
        set(job, { state: "preparing", note: "", done: 0, total: job.seconds });
        made = await prepare(job, signal);
      }
      set(job, { prepared: true, done: 0, total: 0 });
      await save();
      await fs.rm(source(job), { force: true }).catch(() => {});
    }
    // The key saved now is used, so connecting again repairs a video that is waiting. Never a different Page.
    const page = pages[job.church];
    if (!page || page.id !== job.pageId) throw Object.assign(new Error(), { auth: true });
    if (!job.sent) {
      await upload(job, page.token, signal);
      set(job, { sent: Date.now(), state: "processing", note: "", tries: 0 });
      await save();
      await dropFiles(job);
    }
    // Facebook gets the video ready on its side. If it won't say how that is going, the video is still posted.
    while (Date.now() - job.sent < PROCESSING_FOR) {
      let r;
      try { r = await get(`/${job.videoId}?fields=status,permalink_url`, page.token, signal); }
      catch (e) { if (signal.aborted) throw new Stopped(); if (e instanceof FbError && e.kind !== "wait") break; }
      const s = r?.status?.video_status;
      if (s === "error") throw new Error("Facebook could not process this video. Post the saved file on Facebook by hand.");
      if (r?.permalink_url) job.url = new URL(r.permalink_url, "https://www.facebook.com").href;
      if (s === "ready") break;
      await nap(processingEvery);
      if (signal.aborted) throw new Stopped();
    }
    set(job, { state: "posted", note: "", url: job.url ?? `https://www.facebook.com/${job.videoId}`, ended: Date.now() });
  }

  async function pump() {
    if (pumping) return;
    pumping = true;
    try {
      for (let job; (job = jobs.find((j) => !ENDED.includes(j.state)));) {
        const ac = new AbortController();
        running = { id: job.id, stop: () => { ac.abort(); wake(); } };
        try {
          await work(job, ac.signal);
          log(`Posted: ${job.title}`);
        } catch (e) {
          if (ac.signal.aborted || e instanceof Stopped) { /* cancelled: cancel() has removed it */ }
          else if (e.auth || (e instanceof FbError && e.kind === "auth")) set(job, { state: "failed", note: "auth", error: "Facebook needs the Page to be connected again. Do that in Settings, then press Try again." });
          else if (e instanceof FbError ? e.kind === "wait" : e instanceof TypeError || e.name === "TimeoutError" || e.name === "AbortError") {
            // No answer: the internet. A "busy" answer: Facebook. Both go on by themselves.
            set(job, { state: "waiting", note: e instanceof FbError ? "facebook" : "offline", tries: (job.tries ?? 0) + 1 });
            await save();
            await nap(delay(job.tries));
          } else {
            log(`Not posted: ${job.title}: ${e.message}`);
            set(job, { state: "failed", note: "", error: e instanceof FbError ? `Facebook said: ${e.message}` : e.message });
          }
        }
        running = null;
        await save();
      }
    } finally { pumping = false; running = null; }
  }

  // ---------- Buttons ----------
  const mine = (church, id) => jobs.find((j) => j.id === id && j.church === church);
  async function cancel(church, id) {
    const job = mine(church, id);
    if (!job || job.sent) return false;   // already on Facebook: it is deleted there
    jobs = jobs.filter((j) => j !== job);
    if (running?.id === id) running.stop();
    await save();
    // Windows keeps a file while it is open, so give the work a moment to let go
    setTimeout(() => void dropFiles(job), 500).unref();
    return true;
  }
  async function retry(church, id) {
    const job = mine(church, id);
    if (!job || job.state !== "failed" || job.sent) return false;
    // A refused upload starts again from the beginning. After a new key it continues.
    if (job.note !== "auth") set(job, { session: undefined, videoId: undefined, finishing: undefined });
    set(job, { state: "waiting", note: "", error: undefined, tries: 0 });
    await save();
    void pump();
    return true;
  }
  async function dismiss(church, id) {
    const job = mine(church, id);
    if (!job || !ENDED.includes(job.state)) return false;
    jobs = jobs.filter((j) => j !== job);
    await save();
    await dropFiles(job);
    return true;
  }

  return {
    start, check, take, connect, disconnect, cancel, retry, dismiss,
    busy: () => !!busy(),
    recording: (on) => { recordingUntil = on ? Date.now() + RECORDING_FOR : 0; wake(); },
    // What the browser may see: never a key
    view: (church) => ({
      page: pages[church] ? { name: pages[church].name, expires: pages[church].expires ?? null } : null,
      posts: jobs.filter((j) => j.church === church).map(({ id, title, page, state, note, done, total, url, error, sent }) => ({ id, title, page, state, note, done, total, url, error, canCancel: !sent && !ENDED.includes(state), canRetry: state === "failed" && !sent })),
    }),
  };
}
