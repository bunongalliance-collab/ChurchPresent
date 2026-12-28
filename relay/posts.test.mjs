// The whole job against a pretend Facebook: real files, the real ffmpeg, no internet.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { createPosts } from "./posts.mjs";

const TOKEN = "PAGE-KEY-0123456789-abcdefgh";
const CHURCH = "c1";
let tmp, clip, server, base, fb;

const freshFb = () => ({ video: Buffer.alloc(0), size: 0, starts: 0, finishes: [], fail: null, status: "ready", published: false, category: true, scopes: ["pages_manage_posts"], expires: 0, chunk: 40_000 });

before(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "posts-"));
  clip = path.join(tmp, "clip.mp4");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=s=320x180:d=3:r=15", "-f", "lavfi", "-i", "sine=d=3", "-c:v", "libx264", "-c:a", "aac",
    "-movflags", "frag_keyframe+empty_moov", clip]);   // in fragments, like a browser recording
  server = http.createServer(async (req, res) => {
    const out = (code, o) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
    const chunks = []; for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks);
    if (req.method === "GET") {
      if (fb.badToken) return out(400, { error: { code: 190, message: "expired" } });
      if (req.url.startsWith("/me/accounts")) return out(200, { data: fb.accounts ?? [] });
      if (req.url.startsWith("/me")) return fb.category ? out(200, { id: "77", name: "Test Church Page", category: "Church" }) : out(400, { error: { code: 100, message: "no field category" } });
      if (req.url.startsWith("/debug_token")) return out(200, { data: { expires_at: fb.expires, scopes: fb.scopes } });
      return out(200, { published: fb.published, status: { video_status: fb.status }, permalink_url: "/77/videos/999/" });
    }
    const form = await new Response(raw, { headers: { "Content-Type": req.headers["content-type"] } }).formData();
    const f = (k) => form.get(k);
    assert.equal(f("access_token"), TOKEN);
    const phase = f("upload_phase");
    const bad = fb.fail?.(phase, fb);
    if (bad === "drop") return req.socket.destroy();
    if (bad) return out(400, { error: bad });
    const next = () => ({ start_offset: String(fb.video.length), end_offset: String(Math.min(fb.size, fb.video.length + fb.chunk)) });
    if (phase === "start") { fb.starts++; fb.size = Number(f("file_size")); fb.video = Buffer.alloc(0); return out(200, { upload_session_id: "s1", video_id: "999", ...next() }); }
    if (phase === "transfer") { assert.equal(Number(f("start_offset")), fb.video.length); fb.video = Buffer.concat([fb.video, Buffer.from(await f("video_file_chunk").arrayBuffer())]); return out(200, next()); }
    fb.finishes.push(f("title")); fb.published = true;
    if (fb.loseFinish) { fb.loseFinish = false; return req.socket.destroy(); }
    return out(200, { success: true });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server.close(); server.closeAllConnections(); await fs.rm(tmp, { recursive: true, force: true }); });

let n = 0;
async function helper(extra = {}, dir = path.join(tmp, `d${++n}`)) {
  const p = createPosts({ dir, pagesFile: path.join(dir, "pages.json"), ffmpeg: "ffmpeg", graph: base, graphVideo: base, delay: () => 20, tick: 20, processingEvery: 20, log: () => {}, ...extra });
  await p.start();
  return Object.assign(p, { dir });
}
const give = async (p, over = {}) => {
  const data = await fs.readFile(clip);
  return p.take(Readable.from([data]), { church: CHURCH, name: "John 3-16.mp4", title: "John 3:16", seconds: 3, size: data.length, ...over });
};
const until = async (ok, what) => { for (let i = 0; i < 500; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 20)); } assert.fail(`timed out: ${what}`); };
const first = (p) => p.view(CHURCH).posts[0];
const videos = async (p) => (await fs.readdir(p.dir)).filter((f) => /\.(mp4|source)$/.test(f));

test("a recording is prepared, uploaded in pieces and posted, and the copies are removed", async () => {
  fb = freshFb();
  const p = await helper();
  assert.equal((await p.connect(CHURCH, TOKEN)).ok, true);
  assert.equal((await give(p)).ok, true);
  await until(() => first(p)?.state === "posted", "posted");
  assert.deepEqual(fb.finishes, ["John 3:16"]);
  assert.equal(fb.video.length, fb.size);
  assert.ok(fb.size > fb.chunk, "more than one piece");
  assert.equal(first(p).url, "https://www.facebook.com/77/videos/999/");
  assert.deepEqual(await videos(p), []);
  const got = path.join(tmp, "got.mp4"); await fs.writeFile(got, fb.video);
  execFileSync("ffmpeg", ["-v", "error", "-xerror", "-i", got, "-f", "null", "-"]);   // what Facebook holds plays
  await p.dismiss(CHURCH, first(p).id);
  assert.equal(p.view(CHURCH).posts.length, 0);
});

test("the key is never shown, and another church sees nothing", async () => {
  fb = freshFb();
  const p = await helper();
  await p.connect(CHURCH, TOKEN); await give(p);
  assert.ok(!JSON.stringify(p.view(CHURCH)).includes(TOKEN));
  assert.deepEqual(p.view("c2"), { page: null, posts: [] });
  assert.equal(await p.cancel("c2", first(p).id), false);
  await until(() => first(p).state === "posted", "posted");
});

test("a dropped connection continues where it stopped", async () => {
  fb = freshFb();
  let drops = 0;
  fb.fail = (phase, s) => (phase === "transfer" && s.video.length > 0 && drops < 3 ? (drops++, "drop") : null);
  const p = await helper();
  await p.connect(CHURCH, TOKEN); await give(p);
  await until(() => first(p).state === "posted", "posted");
  assert.equal(drops, 3);
  assert.equal(fb.starts, 1);
  assert.equal(fb.video.length, fb.size);
});

test("a lost answer to the last step does not publish twice", async () => {
  fb = freshFb(); fb.loseFinish = true;
  const p = await helper();
  await p.connect(CHURCH, TOKEN); await give(p);
  await until(() => first(p).state === "posted", "posted");
  assert.equal(fb.finishes.length, 1);
});

test("restarting the helper continues the same upload", async () => {
  fb = freshFb();
  fb.fail = (phase, s) => (phase === "transfer" && s.video.length > 0 ? "drop" : null);
  const p = await helper({ delay: () => 60_000 });
  await p.connect(CHURCH, TOKEN); await give(p);
  await until(() => first(p).note === "offline", "offline");
  fb.fail = null;
  const q = await helper({}, p.dir);
  await until(() => first(q)?.state === "posted", "posted");
  assert.equal(fb.starts, 1);
});

test("a removed permission asks to connect again, then continues", async () => {
  fb = freshFb();
  fb.fail = (phase, s) => (phase === "transfer" && s.video.length > 0 ? { code: 190, message: "expired" } : null);
  const p = await helper();
  await p.connect(CHURCH, TOKEN); await give(p);
  await until(() => first(p).state === "failed", "failed");
  assert.match(first(p).error, /connected again/);
  assert.equal(first(p).canRetry, true);
  fb.fail = null;
  await p.connect(CHURCH, TOKEN); await p.retry(CHURCH, first(p).id);
  await until(() => first(p).state === "posted", "posted");
  assert.equal(fb.starts, 1);
});

test("a refusal says why and can be tried again from the start", async () => {
  fb = freshFb(); fb.fail = (phase) => (phase === "finish" ? { code: 6000, message: "Bad file" } : null);
  const p = await helper();
  await p.connect(CHURCH, TOKEN); await give(p);
  await until(() => first(p).state === "failed", "failed");
  assert.equal(first(p).error, "Facebook said: Bad file");
  fb.fail = null; await p.retry(CHURCH, first(p).id);
  await until(() => first(p).state === "posted", "posted");
  assert.equal(fb.starts, 2);
});

test("cancel stops the upload, removes the copies, and the next video goes up", async () => {
  fb = freshFb(); fb.fail = (phase) => (phase === "transfer" ? "drop" : null);
  const p = await helper({ delay: () => 60_000 });
  await p.connect(CHURCH, TOKEN); await give(p); await give(p, { title: "Second" });
  await until(() => first(p).note === "offline", "offline");
  fb.fail = null;
  assert.equal(await p.cancel(CHURCH, first(p).id), true);
  await until(() => first(p).state === "posted", "posted");
  assert.deepEqual(fb.finishes, ["Second"]);
  await new Promise((r) => setTimeout(r, 600));
  assert.deepEqual(await videos(p), []);
});

test("nothing is prepared or sent while live", async () => {
  fb = freshFb();
  let live = false;
  const p = await helper({ isLive: () => live });
  await p.connect(CHURCH, TOKEN);
  live = true;
  await give(p);
  await until(() => first(p).note === "live", "waits for the live");
  assert.equal(fb.starts, 0);
  live = false;
  await until(() => first(p).state === "posted", "posted");
});

test("a big recording is made smaller", async () => {
  fb = freshFb();
  const p = await helper();
  await p.connect(CHURCH, TOKEN);
  await give(p, { name: "a.webm" });   // not MP4 by name: encoded
  await until(() => first(p).state === "posted", "posted");
});

test("a recording cut short is refused and leaves nothing behind", async () => {
  fb = freshFb();
  const p = await helper();
  await p.connect(CHURCH, TOKEN);
  assert.match((await p.take(Readable.from([Buffer.from("half")]), { church: CHURCH, name: "a.mp4", title: "", seconds: 3, size: 100 })).error, /whole/);
  assert.deepEqual(await videos(p), []);
});

test("keys: a person's key, a key that can't post and an old key are refused; a short-lived key shows its end", async () => {
  const p = await helper();
  fb = freshFb(); fb.category = false;
  assert.match((await p.connect(CHURCH, "PERSON-KEY-0123456789-x")).error, /opens no Page/);
  fb.accounts = [{ id: "77", name: "One", access_token: TOKEN, tasks: ["CREATE_CONTENT"] }, { id: "78", name: "Two", access_token: TOKEN }];
  assert.match((await p.connect(CHURCH, "PERSON-KEY-0123456789-x")).error, /several Pages \(One, Two\)/);
  fb.accounts.pop();
  assert.equal((await p.connect(CHURCH, "PERSON-KEY-0123456789-x")).ok, true);
  assert.equal(p.view(CHURCH).page.name, "One");
  assert.ok((await fs.readFile(path.join(p.dir, "pages.json"), "utf8")).includes(TOKEN));   // the Page's own key is the one kept
  await p.disconnect(CHURCH);
  fb = freshFb(); fb.scopes = ["pages_show_list"];
  assert.match((await p.connect(CHURCH, TOKEN)).error, /can't post/);
  fb = freshFb(); fb.badToken = true;
  assert.match((await p.connect(CHURCH, TOKEN)).error, /did not accept/);
  assert.match((await give(p)).error, /Connect a Facebook Page/);
  fb = freshFb(); fb.expires = 1_900_000_000;
  assert.equal((await p.connect(CHURCH, TOKEN)).ok, true);
  assert.equal(p.view(CHURCH).page.expires, 1_900_000_000_000);
  await p.disconnect(CHURCH);
  assert.equal(p.view(CHURCH).page, null);
});

test("a video Facebook can't process says so", async () => {
  fb = freshFb(); fb.status = "error";
  const p = await helper();
  await p.connect(CHURCH, TOKEN); await give(p);
  await until(() => first(p).state === "failed", "failed");
  assert.match(first(p).error, /by hand/);
  assert.equal(first(p).canRetry, false);
});

// Runs prepare on a file made here, with extra ffmpeg arguments first
const other = async (p, args, name, seconds) => {
  const file = path.join(tmp, `other-${++n}-${name}`);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args, file]);
  const data = await fs.readFile(file);
  return p.take(Readable.from([data]), { church: CHURCH, name, title: "Other", seconds, size: data.length });
};

test("a picture that starts long after the sound is still prepared", async () => {
  fb = freshFb();
  const p = await helper();
  await p.connect(CHURCH, TOKEN);
  await other(p, ["-itsoffset", "8", "-f", "lavfi", "-i", "testsrc=s=320x180:d=2:r=15", "-f", "lavfi", "-i", "sine=d=10:r=48000", "-c:v", "libvpx", "-deadline", "realtime", "-c:a", "libopus"], "late.webm", 10);
  await until(() => ["posted", "failed"].includes(first(p)?.state), "ended");
  assert.equal(first(p).error, undefined);
  assert.equal(first(p).state, "posted");
});

test("a file that is not a video fails with the reason, and Try again is offered", async () => {
  fb = freshFb();
  const p = await helper();
  await p.connect(CHURCH, TOKEN);
  const data = Buffer.from("not a video ".repeat(50));
  await p.take(Readable.from([data]), { church: CHURCH, name: "x.webm", title: "x", seconds: 3, size: data.length });
  await until(() => first(p)?.state === "failed", "failed");
  assert.match(first(p).error, /could not be prepared\. The video tool said: .*Invalid data/);
  assert.ok(!first(p).error.includes(tmp));
  assert.equal(first(p).canRetry, true);
});

test("when repacking fails, the video is encoded again", async () => {
  fb = freshFb();
  const said = [];
  // Stands in for ffmpeg: refuses to repack, does everything else
  const fake = path.join(tmp, "no-copy.sh");
  await fs.writeFile(fake, '#!/bin/sh\ncase " $* " in *" -c:v copy "*) echo "Non-monotonous DTS" >&2; exit 1;; esac\nexec ffmpeg "$@"\n', { mode: 0o755 });
  const p = await helper({ ffmpeg: fake, log: (m) => said.push(m) });
  await p.connect(CHURCH, TOKEN);
  await give(p);
  await until(() => ["posted", "failed"].includes(first(p)?.state), "ended");
  assert.equal(first(p).state, "posted");
  assert.ok(said.some((m) => m.includes("encoded again")));
});

test("a stretch without sound is filled, so the sound after it stays with the picture", async () => {
  fb = freshFb();
  const p = await helper();
  await p.connect(CHURCH, TOKEN);
  await other(p, ["-i", clip, "-c", "copy", "-bsf:a", "noise=drop='between(n,40,80)'"], "hole.mp4", 3);   // about a second of sound missing
  await until(() => ["posted", "failed"].includes(first(p)?.state), "ended");
  assert.equal(first(p).state, "posted");
  const file = path.join(tmp, "posted.mp4");
  await fs.writeFile(file, fb.video);
  const at = execFileSync("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "packet=pts_time", "-of", "csv=p=0", file]).toString().split("\n").map(parseFloat).filter(Number.isFinite);
  assert.ok(at.length > 100);
  assert.ok(Math.max(...at.slice(1).map((t, i) => t - at[i])) < 0.05, "no jump in the sound");
});

test("an MP4 with an empty stretch in it is prepared", async () => {
  fb = freshFb();
  const p = await helper();
  await p.connect(CHURCH, TOKEN);
  // Puts a fragment whose tracks hold no samples before the second one. The 2018 ffmpeg stops at it with "error reading header".
  const box = (type, body) => { const b = Buffer.alloc(8 + body.length); b.writeUInt32BE(b.length, 0); b.write(type, 4, "latin1"); body.copy(b, 8); return b; };
  const boxes = (b, from = 0, to = b.length) => { const out = []; for (let o = from; o < to; o += b.readUInt32BE(o)) out.push({ at: o, type: b.toString("latin1", o + 4, o + 8), all: b.subarray(o, o + b.readUInt32BE(o)) }); return out; };
  const data = await fs.readFile(clip);
  const [moof] = boxes(data).filter((b) => b.type === "moof");
  const empty = box("moof", Buffer.concat(boxes(moof.all, 8).map((b) => b.type !== "traf" ? b.all
    : box("traf", Buffer.concat(boxes(b.all, 8).map((c) => c.type === "trun" ? box("trun", Buffer.alloc(8)) : c.all))))));
  const file = Buffer.concat([data.subarray(0, moof.at), empty, box("mdat", Buffer.alloc(0)), data.subarray(moof.at)]);
  await p.take(Readable.from([file]), { church: CHURCH, name: "gap.mp4", title: "Gap", seconds: 3, size: file.length });
  await until(() => ["posted", "failed"].includes(first(p)?.state), "ended");
  assert.equal(first(p).error, undefined);
  assert.equal(first(p).state, "posted");
});
