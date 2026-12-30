import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { checkSummary, cleanChecks, readPlan, shouldOpen, summaryBody } from "./sunday-rules.mjs";
import { chromeCommand, createSunday } from "./sunday.mjs";

const APP = "https://app.example", SUN = (h, m = 0) => new Date(2027, 0, 3, h, m);   // 3 January 2027 is a Sunday
const plan = (o = {}) => ({ on: true, time: "07:30", origin: APP, opened: "", ...o });

test("opens on Sundays from the chosen time, once, and not long after the service", () => {
  assert.equal(shouldOpen(plan(), SUN(7, 29)), false);
  assert.equal(shouldOpen(plan(), SUN(7, 30)), true);
  assert.equal(shouldOpen(plan(), SUN(9)), true);          // the computer was switched on late
  assert.equal(shouldOpen(plan(), SUN(11, 30)), false);
  assert.equal(shouldOpen(plan(), new Date(2027, 0, 4, 8)), false);
  assert.equal(shouldOpen(plan({ opened: "2027-01-03" }), SUN(8)), false);
  assert.equal(shouldOpen(plan({ opened: "2026-12-27" }), SUN(8)), true);
  assert.equal(shouldOpen(plan({ on: false }), SUN(8)), false);
  assert.equal(shouldOpen(plan({ origin: "" }), SUN(8)), false);
});

test("a damaged or foreign file is never opened", () => {
  assert.deepEqual(readPlan(null, [APP]), { on: false, time: "07:30", origin: "", opened: "" });
  assert.equal(readPlan({ on: true, time: "99:99", origin: "https://evil.example" }, [APP]).origin, "");
});

test("Chrome is found on Windows and Mac", () => {
  const env = { ProgramFiles: "C:\\Program Files", LOCALAPPDATA: "C:\\Users\\a\\AppData\\Local" };
  const [exe, words] = chromeCommand("u", "win32", env, (p) => p.startsWith("C:\\Users"));
  assert.equal(exe, "C:\\Users\\a\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe");
  assert.equal(words.at(-1), "u");
  assert.equal(chromeCommand("u", "win32", env, () => false), null);
  assert.equal(chromeCommand("u", "darwin")[0], "open");
});

test("the page is opened once and that is remembered after a restart; a failure is tried again", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sunday-")), file = path.join(dir, "s.json");
  let at = new Date(2027, 0, 2, 12), fail = true;
  const opened = [], make = () => createSunday({ file, origins: [APP], now: () => at, every: 1e6, log: () => {}, open: async (u) => { if (fail) throw new Error("no"); opened.push(u); } });
  const a = make();
  await a.start();
  assert.match(await a.save({ on: true, time: "8" }, APP), /time/);
  assert.equal(await a.save({ on: true, time: "07:30" }, APP), "");
  at = SUN(8);
  await a.look();
  assert.equal(opened.length, 0);
  fail = false;
  await a.look(); await a.look();
  assert.deepEqual(opened, [`${APP}/live/?ready=1`]);
  a.stop();
  const b = make();
  await b.start(); await b.look();
  assert.equal(opened.length, 1);
  assert.deepEqual(b.view(), { on: true, time: "07:30" });
  b.stop();
  await fs.rm(dir, { recursive: true });
});

test("switching it on during a Sunday morning does not open a second page", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sunday-")), opened = [];
  const s = createSunday({ file: path.join(dir, "s.json"), origins: [APP], now: () => SUN(9), every: 1e6, log: () => {}, open: async (u) => { opened.push(u); } });
  await s.save({ on: true, time: "07:30" }, APP);
  await s.look();
  assert.equal(opened.length, 0);
  await fs.rm(dir, { recursive: true });
});

const CHECKS = [{ label: "Camera", mark: "ok", say: "Picture is on." }, { label: "Sound", mark: "warn", say: "No sound yet. Check the mixer." }];
test("a summary must name every open check, and stay short", () => {
  assert.equal(checkSummary("Everything is ready except the sound. Check the mixer.", CHECKS), "Everything is ready except the sound. Check the mixer.");
  assert.equal(checkSummary("Everything is ready.", CHECKS), "");
  assert.equal(checkSummary("Everything is ready. You can press Record.", [CHECKS[0]]), "Everything is ready. You can press Record.");
  assert.equal(checkSummary("Sound: see https://x.example", CHECKS), "");
  assert.equal(checkSummary(`Sound ${"very ".repeat(100)}`, CHECKS), "");
  assert.equal(checkSummary("", CHECKS), "");
});
test("only the checks' plain words reach the AI", () => {
  const body = JSON.stringify(summaryBody("m", cleanChecks([{ ...CHECKS[1], more: ["Mary Tan"], extra: "secret" }]), false));
  assert.ok(body.includes("Check the mixer") && !body.includes("Mary") && !body.includes("secret"));
});
