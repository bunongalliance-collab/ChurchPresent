import { test } from "node:test";
import assert from "node:assert/strict";
import { ffmpegReason } from "./reason.mjs";

test("keeps the last real error lines and drops header noise", () => {
  const lines = [
    "[vost#0:0] Error submitting a packet to the muxer: Broken pipe",
    "[out#0/flv] Error muxing a packet",
    "[flv] Failed to update header with correct duration.",
    "[flv] Failed to update header with correct filesize.",
    "[out#0/flv] Error writing trailer: Broken pipe",
  ];
  assert.equal(ffmpegReason(lines), "[vost#0:0] Error submitting a packet to the muxer: Broken pipe | [out#0/flv] Error muxing a packet | [out#0/flv] Error writing trailer: Broken pipe");
});

test("empty when ffmpeg said nothing", () => {
  assert.equal(ffmpegReason([]), "");
  assert.equal(ffmpegReason(["", "  "]), "");
});

test("caps a very long message", () => {
  assert.ok(ffmpegReason(["x".repeat(1000)]).length <= 400);
});
