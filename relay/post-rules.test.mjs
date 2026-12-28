import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanPostTitle, errorKind, ffmpegArgs, MAX_BYTES, prepPlan, prepReason, refuse, retryDelay, usualCodecs } from "./post-rules.mjs";

test("an MP4 Facebook takes is only repacked, at any quality; one over the size limit is made smaller", () => {
  assert.equal(prepPlan({ size: 3.6e9, seconds: 3600, name: "a.mp4" }).encode, false);
  assert.equal(prepPlan({ size: 5.7e9, seconds: 1800, name: "a.mp4" }).encode, false);   // half an hour at Highest
  const big = prepPlan({ size: 11.3e9, seconds: 3600, name: "a.mp4" });
  assert.equal(big.encode, true);
  assert.ok(big.bytes < 4e9);
});
test("WebM is always encoded, because Facebook wants MP4", () => {
  assert.equal(prepPlan({ size: 1e8, seconds: 600, name: "a.webm" }).encode, true);
});
test("a four-hour recording still fits under the limit", () => {
  assert.ok(prepPlan({ size: 45e9, seconds: 4 * 3600, name: "a.mp4" }).bytes < MAX_BYTES);
});
test("too long, empty and no disk space are refused; a normal file is taken", () => {
  const ok = { size: 1e9, seconds: 3600, name: "a.mp4", free: 1e11 };
  assert.equal(refuse(ok), "");
  assert.match(refuse({ ...ok, seconds: 5 * 3600 }), /4 hours/);
  assert.match(refuse({ ...ok, size: 0 }), /empty/);
  assert.match(refuse({ ...ok, size: NaN }), /empty/);
  assert.match(refuse({ ...ok, seconds: NaN }), /length/);
  assert.match(refuse({ ...ok, free: 2e9 }), /Not enough space/);
});
test("Facebook's errors: connect again, wait, or stop", () => {
  assert.equal(errorKind(400, { code: 190 }), "auth");
  assert.equal(errorKind(403, { code: 200 }), "auth");
  assert.equal(errorKind(400, { code: 4 }), "wait");
  assert.equal(errorKind(503, undefined), "wait");
  assert.equal(errorKind(400, { code: 6000 }), "stop");
  assert.equal(errorKind(400, { code: 100, is_transient: true }), "wait");
});
test("titles keep Vietnamese marks and Bible references", () => {
  assert.equal(cleanPostTitle("  Giăng 3:16\n Mục sư "), "Giăng 3:16 Mục sư");
});
test("the copy never writes over the source, and waits get longer up to a minute", () => {
  const a = ffmpegArgs({ encode: false }, "in", "out");
  assert.equal(a[a.indexOf("-i") + 1], "in");
  assert.equal(a.at(-1), "out");
  assert.ok(retryDelay(1) < retryDelay(3));
  assert.equal(retryDelay(50), 60_000);
});
test("an MP4 with another picture inside is encoded; another sound is not a reason", () => {
  assert.equal(usualCodecs("Stream #0:0: Video: h264 (High)\nStream #0:1: Audio: aac (LC)"), true);
  assert.equal(usualCodecs("Stream #0:0: Video: vp9 (Profile 0)\nStream #0:1: Audio: opus"), false);
  assert.equal(usualCodecs("Stream #0:0: Video: h264 (High)\nStream #0:1: Audio: opus"), true);
  assert.equal(prepPlan({ size: 1e8, seconds: 600, name: "a.mp4", usual: false }).encode, true);
});

test("a failed copy says why, without file paths", () => {
  assert.match(prepReason("av_write: No space left on device", 1).reason, /disk is full/);
  assert.match(prepReason("C:\\x\\a.mp4: Permission denied", 1).reason, /antivirus/);
  assert.match(prepReason("malloc of size 9 failed", 1).reason, /memory/);
  const own = prepReason("[mp4 @ 00007fffff4664c0] odd thing\r\nC:\\Users\\Ann\\a.source: Invalid data\r\n", 1, ["C:\\Users\\Ann\\a.source"]);
  assert.equal(own.reason, "The video tool said: odd thing | the recording: Invalid data");
  assert.equal(own.unusual, true);
  assert.match(prepReason("", 3221225477).reason, /without a message \(3221225477\)/);
});

test("encoding leaves half the processor free, and repacking leaves the disk time", () => {
  const args = (encode, cores) => ffmpegArgs({ encode, videoBps: 8e6 }, "in", "out", cores).join(" ");
  assert.equal(args(true, 8).match(/-threads 4/g).length, 2);   // reading and writing
  assert.match(args(true, 1), /-threads 1/);
  assert.match(args(false, 8), /-readrate 20 -i in -c:v copy/);
});
