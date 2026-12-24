import { test } from "node:test";
import assert from "node:assert/strict";
import { applyPatch, backlogFull, BACKLOG_LIMIT, MAX_KEYS, normalize } from "./rules.mjs";

const empty = { keys: [], selected: null, page: "" };

test("normalize drops placeholder keys and picks the first usable key", () => {
  const s = normalize({ keys: [{ id: "a", name: "x", key: "PLACEHOLDER" }, { id: "b", name: "y", key: "FB-12345678" }], selected: "a" });
  assert.deepEqual(s.keys.map((k) => k.id), ["b"]);
  assert.equal(s.selected, "b");
});

test("adding a key makes it the one in use when none was", () => {
  const r = applyPatch(empty, { key: "FB-12345678", name: "Main" });
  assert.equal(r.ok, true);
  assert.equal(r.value.keys[0].name, "Main");
  assert.equal(r.value.selected, r.value.keys[0].id);
});

test("a short or spaced key is refused", () => {
  assert.equal(applyPatch(empty, { key: "short" }).ok, false);
  assert.equal(applyPatch(empty, { key: "has space in it" }).ok, false);
});

test("selecting a key that is not saved is refused", () => {
  const r = applyPatch(empty, { select: "nope" });
  assert.equal(r.ok, false);
});

test("removing the key in use moves the choice to the first remaining key", () => {
  const cur = { keys: [{ id: "a", name: "A", key: "FB-aaaaaaaa" }, { id: "b", name: "B", key: "FB-bbbbbbbb" }], selected: "a", page: "" };
  const r = applyPatch(cur, { remove: "a" });
  assert.deepEqual(r.value.keys.map((k) => k.id), ["b"]);
  assert.equal(r.value.selected, "b");
});

test("no more than MAX_KEYS keys can be saved", () => {
  const full = { keys: Array.from({ length: MAX_KEYS }, (_, i) => ({ id: `k${i}`, name: "n", key: "FB-abcdefgh" })), selected: "k0", page: "" };
  assert.equal(applyPatch(full, { key: "FB-zzzzzzzz" }).ok, false);
});

test("page name is trimmed and capped at 100 characters", () => {
  const r = applyPatch(empty, { page: "  " + "p".repeat(150) + " " });
  assert.equal(r.value.page.length, 100);
});

test("an empty save is refused", () => {
  assert.equal(applyPatch(empty, {}).ok, false);
});

test("the backlog limit stops the stream only above the limit", () => {
  assert.equal(backlogFull(BACKLOG_LIMIT), false);
  assert.equal(backlogFull(BACKLOG_LIMIT + 1), true);
});
