import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { Relay } from "./realtime-relay";

// The remote on the church's own network, with no internet, against the real helper (relay/remote.mjs): the screen
// window talks to it, and the phone and the other computer open the page that it gives them.
const CODE = "ABCD2345";
const slides = [{ rows: ["Welcome"] }, { rows: ["Hymn line one"], label: "V1" }, { rows: ["Hymn line two"], label: "C" }, { rows: ["Blessing"] }];
const deck = { font: "Arial", size: 60, bg: "#0b2a4a", fg: "#ffffff", showLabels: true, slides,
  outline: [{ title: "Welcome", first: 0, count: 1 }, { title: "12. Hymn", first: 1, count: 2 }, { title: "Blessing", first: 3, count: 1 }] };

let port = 0, dir = "";
let helper: ChildProcess | null = null;
// A church network for the helper to find, whatever this computer is on
const NETWORK = `data:text/javascript,import os from "node:os"; os.networkInterfaces = () => ({ wifi: [{ address: "192.168.1.20", netmask: "255.255.255.0", family: "IPv4", internal: false }] });`;
const start = () => new Promise<void>((done, fail) => {
  const p = spawn("node", ["--import", NETWORK, "../relay/remote.mjs"], { env: { PATH: process.env.PATH, REMOTE_PORT: String(port), REMOTE_DIR: dir, ALLOWED_ORIGINS: "http://localhost:5173" } });
  helper = p;
  p.stdout!.on("data", (d) => { if (String(d).includes("Local remote on")) done(); });
  p.on("exit", () => fail(new Error("the helper stopped")));
});
const stop = () => new Promise<void>((done) => { if (!helper || helper.exitCode !== null || helper.signalCode) { done(); return; } helper.removeAllListeners("exit"); helper.on("exit", () => done()); helper.kill(); });
const local = (hash = "") => `http://127.0.0.1:${port}/${hash}`;

test.beforeEach(async ({}, info) => {
  port = 18800 + info.workerIndex * 2 + info.parallelIndex % 2;
  dir = mkdtempSync(path.join(tmpdir(), "remote-"));
  await start();
});
test.afterEach(async ({ browser }) => { await Promise.all(browser.contexts().map((c) => c.close())); await stop(); });

// No internet: the pairing channel never opens
const offline = (ctx: BrowserContext) => ctx.routeWebSocket(/\/realtime\/v1\//, (ws) => ws.close());

async function openScreen(browser: Browser, d: object = deck, on = true, internet = (ctx: BrowserContext): Promise<unknown> => offline(ctx)) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await internet(ctx);
  await ctx.addInitScript(([dk, code, p]) => {
    if (!localStorage.getItem("lyricsDeck")) {
      localStorage.setItem("lyricsDeck", dk);
      localStorage.setItem("remoteCode", code);
      if (p) localStorage.setItem("remoteLan", p);
    }
  }, [JSON.stringify(d), CODE, on ? String(port) : ""]);
  const screen = await ctx.newPage();
  await screen.goto("/#projector");
  await expect(screen.locator(".counter")).toHaveText(/^1 \//);
  if (on) await expect.poll(async () => (await fetch(local())).status).toBe(200);   // the page was handed over
  return screen;
}
async function openPhone(browser: Browser, hash = `#remote:${CODE}`, prepare?: (p: Page) => Promise<void>, internet = (ctx: BrowserContext): Promise<unknown> => offline(ctx)) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await internet(ctx);
  const phone = await ctx.newPage();
  const errors: string[] = [];
  phone.on("pageerror", (e) => errors.push(e.message));
  await prepare?.(phone);
  await phone.goto(local(hash));
  return { phone, errors };
}
const counter = (p: Page) => p.locator(".counter");
const next = (p: Page) => p.getByRole("button", { name: "Next slide" });

test("a phone moves the slides with no internet, and comes back by itself when the helper or the screen restarts", async ({ browser }) => {
  const screen = await openScreen(browser);
  const { phone, errors } = await openPhone(browser);
  await expect(phone.getByText("Connected on this Wi-Fi")).toBeVisible();
  await expect(phone.locator(".rm-text")).toHaveText("Welcome");
  await next(phone).tap();
  await expect(counter(screen)).toHaveText("2 / 4");
  await expect(phone.locator(".rm-text")).toHaveText("Hymn line one");

  await stop();
  await expect(phone.getByText("Reconnecting…")).toBeVisible({ timeout: 8000 });
  await expect(next(phone)).toBeDisabled();
  await screen.keyboard.press("ArrowRight");   // the keys still work
  await start();
  await expect(phone.getByText("Connected on this Wi-Fi")).toBeVisible({ timeout: 8000 });
  await expect(phone.locator(".rm-text")).toHaveText("Hymn line two");

  await screen.reload();
  await expect(phone.getByText("Connected on this Wi-Fi")).toBeVisible();
  await next(phone).tap();
  await expect(counter(screen)).toHaveText("4 / 4");
  expect(errors).toEqual([]);
});

test("every tap moves one slide, with messages lost, doubled and late", async ({ browser }, info) => {
  test.skip(info.project.name === "phone", "the same link on both");
  test.setTimeout(180_000);
  const TAPS = 500;   // about a minute
  const many = { ...deck, slides: Array.from({ length: TAPS + 1 }, (_, i) => ({ rows: [`Slide ${i + 1}`] })), outline: undefined };
  const screen = await openScreen(browser, many);
  const count = { lost: 0, doubled: 0 };
  let seed = 7;
  const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const { phone } = await openPhone(browser, undefined, async (p) => {
    await p.routeWebSocket(/\/device$/, (ws) => {
      const server = ws.connectToServer();
      const rough = (to: (m: string) => void) => (raw: string | Buffer) => {
        const m = String(raw), tap = m.includes('"cmd"') || m.includes('"ack"');
        if (!tap) { to(m); return; }
        if (chance() < 0.1) { count.lost++; return; }
        window(() => to(m));
        if (chance() < 0.1) { count.doubled++; window(() => to(m)); }
      };
      const window = (f: () => void) => setTimeout(() => { try { f(); } catch { /* closed */ } }, chance() * 30);
      ws.onMessage(rough((m) => server.send(m)));
      server.onMessage(rough((m) => ws.send(m)));
    });
  });
  await expect(phone.getByText("Connected on this Wi-Fi")).toBeVisible();
  for (let n = 5; n <= TAPS; n += 5) {
    await next(phone).evaluate((b: HTMLButtonElement) => { for (let i = 0; i < 5; i++) b.click(); });
    await expect(counter(screen)).toHaveText(`${n + 1} / ${TAPS + 1}`, { timeout: 5000 });
  }
  await phone.waitForTimeout(500);
  await expect(counter(screen)).toHaveText(`${TAPS + 1} / ${TAPS + 1}`);
  expect(count.lost).toBeGreaterThan(50);
  expect(count.doubled).toBeGreaterThan(50);
});

test("with internet too, a tap comes by both ways and is used once, and either way is enough", async ({ browser }) => {
  const relay = new Relay();
  const screen = await openScreen(browser, deck, true, (c) => relay.join(c, "screen"));
  const { phone } = await openPhone(browser, undefined, undefined, (c) => relay.join(c, "phone"));
  await expect(phone.getByText("Connected on this Wi-Fi")).toBeVisible();
  await expect.poll(() => relay.sent.some((m) => m.from === "phone")).toBe(true);
  await next(phone).tap();
  await expect(counter(screen)).toHaveText("2 / 4");
  await expect.poll(() => relay.sent.some((m) => m.from === "phone" && m.event === "cmd")).toBe(true);
  await phone.waitForTimeout(500);
  await expect(counter(screen)).toHaveText("2 / 4");

  await stop();
  await expect(phone.getByText("Connected by internet")).toBeVisible({ timeout: 10_000 });
  await next(phone).tap();
  await expect(counter(screen)).toHaveText("3 / 4");
  await expect(phone.locator(".rm-text")).toHaveText("Hymn line two");
});

test("a tap that arrives too late moves nothing, and the phone says so", async ({ browser }) => {
  const screen = await openScreen(browser);
  const held: (() => void)[] = [];
  let hold = false;
  const { phone } = await openPhone(browser, undefined, async (p) => {
    await p.routeWebSocket(/\/device$/, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((m) => { if (hold && String(m).includes('"cmd"')) held.push(() => server.send(m)); else server.send(m); });
    });
  });
  await expect(phone.getByText("Connected on this Wi-Fi")).toBeVisible();
  hold = true;
  await next(phone).tap();
  await expect(phone.getByRole("status")).toHaveText("The screen did not answer. Try again.", { timeout: 4000 });
  held.forEach((f) => f());   // the old tap comes through after all
  await phone.waitForTimeout(500);
  await expect(counter(screen)).toHaveText("1 / 4");
  hold = false;
  await next(phone).tap();
  await expect(counter(screen)).toHaveText("2 / 4");
});

test("typed address: the code form opens the remote, and says when a code is wrong", async ({ browser }) => {
  const screen = await openScreen(browser);
  const { phone } = await openPhone(browser, "");
  const open = phone.getByRole("button", { name: "Open the remote" });
  await open.tap();
  await expect(phone.getByRole("alert")).toHaveText("Type all 8 letters and numbers of the code.");
  await phone.getByLabel("Pairing code").fill("zzzz 2222");
  await open.tap();
  await expect(phone.getByRole("alert")).toContainText("This code is not in use any more");
  for (const b of [phone.getByLabel("Pairing code"), ...await phone.getByRole("button").all()]) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await phone.getByLabel("Pairing code").fill("abcd 2345");
  await open.tap();
  await expect(phone.getByText("Connected on this Wi-Fi")).toBeVisible();

  // A new code sends the phone back to the form
  await screen.evaluate(() => { localStorage.setItem("remoteCode", "WXYZ6789"); window.dispatchEvent(new StorageEvent("storage", { key: "remoteCode", newValue: "WXYZ6789" })); });
  await expect(phone.getByRole("alert")).toContainText("This code is not in use any more", { timeout: 10_000 });
});

test("the presenter on another computer shows the screen's own slides, without a sign-in", async ({ browser }) => {
  const screen = await openScreen(browser);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await offline(ctx);
  const other = await ctx.newPage();
  await other.goto(local());
  await other.getByLabel("Pairing code").fill(CODE);
  await other.getByRole("button", { name: "Open the Presenter view" }).click();
  await expect(other.getByText("Screen connected")).toBeVisible();
  await expect(other.locator(".prv-now")).toContainText("Welcome");
  await other.keyboard.press("ArrowRight");
  await expect(counter(screen)).toHaveText("2 / 4");
  await expect(other.locator(".prv-now")).toContainText("Hymn line one");

  // The lock stops phones, not the presenter
  await other.getByRole("button", { name: "Phone remote" }).click();
  await other.getByRole("button", { name: "Lock phone remote" }).click();
  const { phone } = await openPhone(browser);
  await expect(phone.getByRole("status")).toHaveText("Locked by the presenter");
  await expect(next(phone)).toBeDisabled();
  await other.getByRole("button", { name: /Blessing/ }).first().click();
  await expect(counter(screen)).toHaveText("4 / 4");

  // The slides change on the church computer: the other computer gets the new ones
  await screen.evaluate((d) => {
    localStorage.setItem("lyricsDeck", d);
    new BroadcastChannel("church-projector").postMessage({ type: "deck" });
  }, JSON.stringify({ ...deck, slides: [{ rows: ["A new first slide"] }, ...slides.slice(1)] }));
  await expect(other.locator(".prv-now")).toContainText("A new first slide", { timeout: 8000 });
});

test("the Phone remote panel: connect the helper once, scan the local address, or use the internet", async ({ browser }) => {
  const screen = await openScreen(browser, deck, false);
  // The usual port may be held by another copy of the helper: this test's own one stands in for it
  await screen.context().addInitScript((p) => {
    const Real = window.WebSocket;
    window.WebSocket = class extends Real { constructor(url: string | URL, protocols?: string | string[]) { super(String(url).replace(":8788/", `:${p}/`), protocols); } };
  }, port);
  await screen.reload();
  const presenter = await screen.context().newPage();
  await presenter.goto("/#projector:presenter");
  await expect(presenter.getByText("Screen connected")).toBeVisible();
  await presenter.getByRole("button", { name: "Phone remote" }).click();
  const panel = presenter.getByRole("region", { name: "Phone remote" });
  await expect(panel.locator(".prv-phone-link")).toContainText(`#remote:${CODE}`);

  await panel.getByRole("button", { name: "Connect" }).click();
  await expect(panel.getByText("No internet is needed.")).toBeVisible({ timeout: 10_000 });
  await expect(panel.locator(".prv-phone-link")).toContainText(`192.168.1.20:${port}`);
  await panel.getByRole("button", { name: "Phone can't connect?" }).click();
  await expect(panel.getByText("not the guest Wi-Fi")).toBeVisible();

  await panel.getByRole("button", { name: "Use the internet instead" }).click();
  await expect(panel.locator(".prv-phone-link")).toContainText("http://localhost:5173/#remote:");
  await panel.getByRole("button", { name: "Use this Wi-Fi" }).click();

  // "Phone connected" stays on, and its words can be read in light mode
  await openPhone(browser);
  const button = presenter.getByRole("button", { name: "Phone connected" });
  await expect(button).toBeVisible();
  for (let i = 0; i < 10; i++) { await presenter.waitForTimeout(500); await expect(button).toBeVisible({ timeout: 1 }); }
  const look = await button.evaluate((b) => { const c = getComputedStyle(b); return [c.color, c.backgroundColor]; });
  expect(look[0]).not.toBe(look[1]);
});

// Adding a song with no internet: the songs are the ones the screen window kept the last time it had internet
async function keepSongs(screen: Page) {
  await screen.context().route(/rest\/v1\/lyric_songs/, (r) => r.fulfill({ json: [{ id: "s245", song_number: "245", title: "Ơi Brah Yê-su", lyrics: "[V1]\nLine one\nLine two", look: null, church_id: null, updated_at: "2026-01-01" }] }));
  await screen.reload();
  await expect.poll(() => screen.evaluate(() => new Promise((done) => {
    const ask = indexedDB.open("churchAppCache");
    ask.onsuccess = () => { const c = ask.result.transaction("serviceSongs").objectStore("serviceSongs").count(); c.onsuccess = () => { ask.result.close(); done(c.result); }; };
  }))).toBe(1);
  await screen.context().route(/rest\/v1\/lyric_songs/, (r) => r.abort());
  await screen.reload();
}

test("a song is added from a phone with no internet, and every window follows", async ({ browser }) => {
  const screen = await openScreen(browser, { ...deck, service: true });
  test.skip(!process.env.VITE_SUPABASE_URL, "The songs come from the database address");
  await keepSongs(screen);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await offline(ctx);
  const other = await ctx.newPage();
  await other.goto(local(`#projector:remote:${CODE}`));
  await expect(other.getByText("Screen connected")).toBeVisible();
  const { phone, errors } = await openPhone(browser);
  await expect(phone.getByText("Connected on this Wi-Fi")).toBeVisible();

  await phone.getByRole("button", { name: "Add a song" }).tap();
  await phone.getByLabel("Song number or title").fill("yesu");
  await phone.locator(".ads-hit", { hasText: "245" }).tap();
  await expect(phone.locator(".ads-note")).toContainText("Added after Welcome");
  await expect(counter(screen)).toHaveText("1 / 6");
  await expect(other.locator(".prv-item-t").nth(1)).toHaveText("Song: 245. Ơi Brah Yê-su Added");
  await expect(other.locator(".prv-next .text")).toHaveText("245. Ơi Brah Yê-su");

  await other.getByRole("button", { name: "Undo" }).click();
  await expect(counter(screen)).toHaveText("1 / 4");
  await expect(phone.locator(".ads-note")).toHaveCount(0);

  await other.getByRole("button", { name: "Add a song" }).click();
  await other.keyboard.type("245");
  await other.locator(".ads-hit").click();
  await expect(phone.locator(".ads-note")).toBeVisible();
  await phone.getByRole("button", { name: "Show now" }).tap();
  await expect(screen.locator(".stage .text")).toHaveText("245. Ơi Brah Yê-su");
  await expect(other.locator(".prv-now .text")).toHaveText("245. Ơi Brah Yê-su");
  expect(errors).toEqual([]);
});
