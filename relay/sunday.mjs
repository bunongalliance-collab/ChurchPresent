// Opens the church app's Live page by itself on the chosen days (Sunday at first), once a day from the chosen time, or as soon as the computer is
// on after that. The page does the rest (app/src/lib/sunday). Switched on from the page's Settings by a church admin.

import { spawn } from "node:child_process";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { DEFAULT_PLAN, dayOf, daysOf, readPlan, shouldOpen, timeOk } from "./sunday-rules.mjs";

// How to open Chrome here: [program, words]. The page must open in the person's own Chrome, where they are signed in.
export function chromeCommand(url, platform = process.platform, env = process.env, exists = fsSync.existsSync) {
  const words = ["--new-window", "--start-maximized", url];
  if (platform === "darwin") return ["open", ["-na", "Google Chrome", "--args", ...words]];
  if (platform !== "win32") return ["google-chrome", words];
  const exe = [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA].filter(Boolean)
    .map((d) => path.win32.join(d, "Google", "Chrome", "Application", "chrome.exe")).find((p) => exists(p));
  return exe ? [exe, words] : null;
}

function openChrome(url) {
  const cmd = chromeCommand(url);
  if (!cmd) return Promise.reject(new Error("Google Chrome is not installed on this computer"));
  return new Promise((ok, no) => {
    const p = spawn(cmd[0], cmd[1], { detached: true, stdio: "ignore" });
    p.once("error", no);
    p.once("spawn", () => { p.unref(); ok(); });
  });
}

export function createSunday({ file, origins, open = openChrome, now = () => new Date(), every = 20_000, log = console.log }) {
  let plan = { ...DEFAULT_PLAN }, timer = null, looking = false;
  const keep = async (next) => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(`${file}.tmp`, JSON.stringify(next));
    await fs.rename(`${file}.tmp`, file);
    plan = next;
  };
  async function look() {
    if (looking || !shouldOpen(plan, now())) return;
    looking = true;
    try {
      await open(`${plan.origin}/live/?ready=1`);
      log("Sunday: opened the Live page");
      plan = { ...plan, opened: dayOf(now()) };   // also when the file can't be saved: once a day, not every 20 seconds
      await keep(plan);
    } catch (e) { log(`Sunday: the Live page did not open or was not noted (${e.message})`); } finally { looking = false; }
  }
  async function start() {
    try { plan = readPlan(JSON.parse(await fs.readFile(file, "utf8")), origins); } catch { /* not switched on yet */ }
    timer = setInterval(() => void look(), every);
    void look();
  }
  // Returns what is wrong, or ""
  async function save(v, origin) {
    if (typeof v?.on !== "boolean" || !timeOk(v.time)) return "Choose a time, such as 07:30.";
    const days = v.days === undefined ? plan.days : daysOf(v.days);
    if (!days) return "Choose at least one day.";
    const next = { ...plan, on: v.on, time: v.time, days, origin };
    if (v.on !== plan.on || v.time !== plan.time || String(days) !== String(plan.days)) {
      // A time already past today: the page it was changed on is open, so no second one. A time still to come opens it
      // then, also when it opened earlier today.
      next.opened = "";
      if (shouldOpen(next, now())) next.opened = dayOf(now());
    }
    await keep(next);
    return "";
  }
  return { start, look, save, view: () => ({ on: plan.on, time: plan.time, days: plan.days }), stop: () => clearInterval(timer) };
}
