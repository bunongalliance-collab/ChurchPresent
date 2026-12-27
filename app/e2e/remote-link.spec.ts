import { expect, test, type Browser, type BrowserContext, type Page, type Route } from "@playwright/test";
import { Relay } from "./realtime-relay";

// The phone remote and the presenter on another computer, against a stand-in for Supabase Realtime (realtime-relay.ts).
// Needs VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to be set, to any value: nothing leaves this computer.
const CODE = "ABCD2345";
let relay: Relay;
let host = "";   // the database address the app was built with
const LABELS = ["V1", "C", "V2", "C", "V3", "V4", "B"];
const verse = "Tôn vinh Cha trên trời cao, Đấng dựng nên muôn loài vạn vật, nguyện danh Ngài được tôn cao mãi mãi, khắp đất hát mừng Ha-lê-lu-gia";
const deck = {
  font: "Arial", size: 60, bg: "#0b2a4a", fg: "#ffffff", showLabels: true,
  slides: [{ rows: ["Welcome"] }, { rows: ["Prelude"] }, ...LABELS.map((label) => ({ label, rows: [verse] })), { rows: ["Benediction"] }],
  outline: [{ title: "Welcome", first: 0, count: 1 }, { title: "Prelude", first: 1, count: 1 }, { title: "12. Hymn", first: 2, count: LABELS.length }, { title: "Benediction", first: 9, count: 1 }],
};

async function openScreen(browser: Browser, relay: Relay, service?: object) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await relay.join(ctx, "screen");
  await ctx.addInitScript(([d, code, svc]) => {
    localStorage.setItem("lyricsDeck", d);
    if (!localStorage.getItem("remoteCode")) localStorage.setItem("remoteCode", code);
    if (svc) localStorage.setItem("liveService", svc);
  }, [JSON.stringify(deck), CODE, service ? JSON.stringify(service) : ""]);
  const page = await ctx.newPage();
  await page.goto("/#projector");
  await expect(page.locator(".counter")).toHaveText("1 / 10");
  return page;
}

async function openPhone(browser: Browser, relay: Relay, name: string, opts: { clockAhead?: number; theme?: string; size?: [number, number] } = {}) {
  const [width, height] = opts.size ?? [390, 844];
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true });
  await relay.join(ctx, name);
  await ctx.addInitScript(([ahead, theme]) => {
    localStorage.setItem("theme", String(theme));
    const real = Date.now.bind(Date);
    if (ahead) Date.now = () => real() + Number(ahead);
  }, [opts.clockAhead ?? 0, opts.theme ?? "light"] as const);
  const page = await ctx.newPage();
  await page.goto(`/#remote:${CODE}`);
  await expect(page.getByText("Connected to the screen")).toBeVisible();
  return page;
}

// Signs in as an admin of a church whose service is running today. The key is named after the database address.
async function signIn(ctx: BrowserContext) {
  const row = (one: object) => (r: Route) => r.fulfill({ json: /pgrst\.object/.test(r.request().headers().accept ?? "") ? one : [one] });
  await ctx.route(/rpc\/my_churches/, (r) => r.fulfill({ json: [{ id: "c1", name: "Test Church", status: "active", role: "admin", join_code: null }] }));
  await ctx.route(/rest\/v1\/live_sessions/, row({ service_date: "2026-12-27", active: true }));
  await ctx.route(/rest\/v1\/programs/, row({ id: "p1", service_date: "2026-12-27", data: { lines: { 0: [{ id: "a", level: 0, text: "Prelude" }], 2: [{ id: "b", level: 0, text: "Announcements" }] } } }));
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 86400;
  const session = { access_token: `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub: "u1", exp, role: "authenticated" })}.x`, refresh_token: "r", expires_at: exp, expires_in: 86400, token_type: "bearer", user: { id: "u1", aud: "authenticated", app_metadata: {}, user_metadata: {} } };
  await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [`sb-${host.split(".")[0]}-auth-token`, JSON.stringify(session)]);
}

const next = (p: Page) => p.getByRole("button", { name: "Next slide" });
const counter = (s: Page) => s.locator(".counter");

// Text and background of a control, as a contrast ratio
const contrast = (p: Page, selector: string) => p.locator(selector).first().evaluate((el) => {
  const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
  let bg = el as Element | null;
  while (bg && (rgb(getComputedStyle(bg).backgroundColor)[3] ?? 1) === 0) bg = bg.parentElement;
  const lum = (c: number[]) => { const f = c.slice(0, 3).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  const [a, b] = [lum(rgb(getComputedStyle(el).color)), lum(rgb(getComputedStyle(bg!).backgroundColor))];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
});

test.beforeEach(async ({ page }) => {
  relay = new Relay();
  await relay.join(page.context(), "check");
  await page.goto(`/#remote:${CODE}`);
  await expect(page.locator(".rm")).toBeVisible();
  test.skip(await page.getByText("needs the app's database settings").isVisible(), "This copy of the app has no database address");
  await expect.poll(() => (host = relay.host || host)).not.toBe("");
  await page.goto("about:blank");
});

test("two phones whose clocks differ both move the slides", async ({ browser }) => {
  const screen = await openScreen(browser, relay);
  const ahead = await openPhone(browser, relay, "ahead", { clockAhead: 60_000 });
  const phone = await openPhone(browser, relay, "phone");
  await next(ahead).click();
  await expect(counter(screen)).toHaveText("2 / 10");
  await next(phone).click();
  await expect(counter(screen)).toHaveText("3 / 10");
});

test("the phone marks a repeated chorus, and says when it is locked, offline or not answered", async ({ browser }) => {
  const screen = await openScreen(browser, relay);
  const phone = await openPhone(browser, relay, "phone");
  for (let i = 0; i < 5; i++) await screen.keyboard.press("ArrowRight");   // V1, C, V2, then C again
  await expect(counter(screen)).toHaveText("6 / 10");
  await expect(phone.locator(".rm-sec.current")).toHaveText("C");

  const strip = phone.locator(".rm-bar");
  await expect(strip).toBeEmpty();
  relay.drop = (from, m) => from === "screen" && m.event === "ack";
  await next(phone).click();
  await expect(strip).toHaveText("The screen did not answer. Try again.", { timeout: 6000 });
  relay.drop = null;

  const lock = (on: boolean) => screen.evaluate((v) => { new BroadcastChannel("church-projector").postMessage({ type: "lock", on: v }); }, on);
  await lock(true);
  await expect(strip).toHaveText("Locked by the presenter");
  await expect(next(phone)).toBeDisabled();
  await lock(false);
  await expect(next(phone)).toBeEnabled();

  await phone.context().setOffline(true);
  await expect(strip).toHaveText("No internet on this phone");
  await expect(phone.locator(".rm-conn")).toHaveText("Not connected");
});

test("Next leaves the Welcome screen", async ({ browser }) => {
  const screen = await openScreen(browser, relay);
  const phone = await openPhone(browser, relay, "phone");
  await phone.getByRole("button", { name: "Welcome" }).click();
  await expect(screen.locator(".projector-waiting")).toBeVisible();
  await next(phone).click();
  await expect(counter(screen)).toHaveText("2 / 10");
});

test("the phone hears a closed screen within seconds, catches up on a lost message, and is not sent the service again and again", async ({ browser }) => {
  const screen = await openScreen(browser, relay);
  const phone = await openPhone(browser, relay, "phone");
  await phone.waitForTimeout(500);
  const from = relay.sent.length;
  await phone.waitForTimeout(6500);   // two hellos: answered with a small beat, not with the whole service
  expect(relay.sent.slice(from).filter((m) => m.event === "hello").length).toBeGreaterThan(0);
  expect(relay.sent.slice(from).filter((m) => m.event === "state")).toHaveLength(0);

  let lost = false;
  relay.drop = (_, m) => m.event === "state" && !lost && (lost = true);
  await screen.keyboard.press("ArrowRight");
  await expect(phone.locator(".rm-text")).toHaveText("Prelude", { timeout: 5000 });
  expect(lost).toBe(true);

  await screen.context().close();
  await expect(phone.getByText("Screen not responding")).toBeVisible({ timeout: 8000 });
});

for (const theme of ["light", "dark"]) {
  test(`every button can be read, ${theme}`, async ({ browser }) => {
    const screen = await openScreen(browser, relay);
    const phone = await openPhone(browser, relay, "phone", { theme });
    for (let i = 0; i < 2; i++) await screen.keyboard.press("ArrowRight");
    await phone.getByRole("button", { name: "Clear text" }).click();
    await expect(phone.locator(".rm-mode.on")).toHaveText("Clear text");
    await phone.waitForTimeout(700);   // the green flash is over
    await phone.getByRole("button", { name: "Jump to an item" }).click();
    for (const s of [".rm-nextbtn", ".rm-prev", ".rm-mode.on", ".rm-mode:not(.on)", ".rm-sec.current", ".rm-item.current", ".rm-item:not(.current)", ".rm-list-toggle"]) {
      expect(await contrast(phone, s), s).toBeGreaterThanOrEqual(4.5);
    }
    const bg = (s: string) => phone.locator(s).first().evaluate((e) => getComputedStyle(e).backgroundColor);
    expect(await bg(".rm-mode.on")).not.toBe(await bg(".rm-mode:not(.on)"));
  });
}

test("every control is on the screen and can be tapped on small phones and sideways", async ({ browser }) => {
  const screen = await openScreen(browser, relay);
  for (let i = 0; i < 2; i++) await screen.keyboard.press("ArrowRight");
  const phone = await openPhone(browser, relay, "phone");
  await phone.getByRole("button", { name: "Clear text" }).click();   // a longer line above the words
  await expect(phone.locator(".rm-cap")).toContainText("Text cleared");
  for (const [width, height] of [[390, 844], [390, 664], [375, 553], [360, 640], [320, 568], [844, 390], [667, 375], [568, 320], [768, 1024]]) {
    await phone.setViewportSize({ width, height });
    const hidden = () => phone.evaluate(() => [...document.querySelectorAll(".rm button")].filter((b) => {
      const r = b.getBoundingClientRect();
      const inside = r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth;
      const at = [[r.left + 8, r.top + 8], [r.right - 8, r.bottom - 8], [(r.left + r.right) / 2, (r.top + r.bottom) / 2]].every(([x, y]) => b.contains(document.elementFromPoint(x, y)));
      return !inside || !at || r.width < 44 || r.height < 44;
    }).map((b) => b.textContent));
    expect(await hidden(), `${width}x${height}`).toEqual([]);
    expect(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}x${height}`).toBe(true);
    expect(await phone.locator(".rm-bar").evaluate((e) => e.getBoundingClientRect().height), "no strip when all is well").toBe(0);
    // The open list has room for at least one item
    await phone.getByRole("button", { name: "Jump to an item" }).click();
    expect(await phone.locator(".rm-items").evaluate((e) => e.clientHeight), `list at ${width}x${height}`).toBeGreaterThanOrEqual(110);
    await phone.getByRole("button", { name: "Hide the order of worship" }).click();
  }
});

test("the presenter on another computer: keys, lock, pairing code and no stray text", async ({ browser }) => {
  const screen = await openScreen(browser, relay);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await relay.join(ctx, "presenter");
  await signIn(ctx);
  const page = await ctx.newPage();
  await page.goto(`/#projector:remote:${CODE}`);
  await expect(page.getByText("Screen connected")).toBeVisible({ timeout: 15000 });
  await expect(page.locator(".prv-notice")).toContainText("The order on this computer differs");
  expect(await page.locator(".ct-app").evaluate((e) => [...e.childNodes].filter((n) => n.nodeType === 3).length)).toBe(0);

  await page.keyboard.press("ArrowRight");
  await expect(counter(screen)).toHaveText("2 / 10");
  await page.keyboard.press("Control+c");   // copying does not clear the words on the screen
  await page.keyboard.press("PageUp");
  await expect(counter(screen)).toHaveText("1 / 10");
  expect(relay.sent.filter((m) => m.event === "cmd").map((m) => m.payload.cmd)).toEqual(["next", "prev"]);

  await page.getByRole("button", { name: "Phone remote", exact: true }).click();
  await expect(page.locator(".prv-phone-code")).toContainText("ABCD 2345");
  await expect(page.getByRole("button", { name: "New code" })).toHaveCount(0);
  await page.getByRole("button", { name: "Lock phone remote" }).click();
  await expect(page.getByRole("button", { name: "Unlock phone remote" })).toBeVisible();
  await page.getByRole("button", { name: "Next →" }).click();
  await expect(counter(screen)).toHaveText("2 / 10");

  await screen.context().close();
  await expect(page.getByText("The operator's screen is not answering.")).toBeVisible({ timeout: 8000 });
  await expect(page.getByRole("button", { name: /Open screen|Show on second/ })).toHaveCount(0);
});

// The Live page follows the running service, and the OBS caption page follows the pairing code
for (const refusePrivate of [false, true]) {
  test(`the Live page and the OBS caption follow the slides, on ${refusePrivate ? "the open channel until the database allows private ones" : "the church's private channel"}`, async ({ browser }) => {
    relay.refusePrivate = refusePrivate;
    const screen = await openScreen(browser, relay, { churchId: "c1", title: "Sunday", serviceDate: "2026-12-27", startedAt: 1 });
    const live = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await relay.join(live, "live");
    await signIn(live);
    const page = await live.newPage();
    await page.goto("/#live");
    await expect(page.getByText(/^Following/).first()).toBeVisible({ timeout: 15000 });

    const obs = await browser.newContext({ viewport: { width: 960, height: 540 } });
    await relay.join(obs, "obs");
    const caption = await obs.newPage();
    await caption.goto(`/#lowerthird:${CODE}`);
    const bar = caption.locator(".lt-canvas");
    await expect(bar).toHaveAttribute("aria-label", /Welcome/, { timeout: 10000 });

    // A lost message is caught up by the next beat, on both
    let lost = 0;
    relay.drop = (_, m) => m.event === "state" && lost < 2 && ++lost > 0;
    await screen.keyboard.press("ArrowRight");
    await expect(bar).toHaveAttribute("aria-label", /Prelude/, { timeout: 6000 });
    await expect.poll(() => relay.sent.some((m) => m.from === "live" && m.event === "hello" && m.payload.have === false)).toBe(true);

    // Still following after many seconds of beats alone
    await page.waitForTimeout(10_000);
    await expect(page.getByText(/^Following/).first()).toBeVisible();
    await expect(bar).toHaveAttribute("aria-label", /Prelude/);
    const topics = new Set(relay.sent.filter((m) => m.topic.includes("church-live-c1")).map((m) => m.topic));
    expect([...topics]).toEqual([`realtime:church-live-c1${refusePrivate ? "" : " (private)"}`]);
  });
}
