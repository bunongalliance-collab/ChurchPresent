import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { Relay } from "./realtime-relay";

// Adding a song to the running service, from the Presenter beside the screen window, a phone, and a Presenter on
// another computer. Against a stand-in for Supabase (realtime-relay.ts), so it needs VITE_SUPABASE_URL and
// VITE_SUPABASE_ANON_KEY set to any value. The church's own Wi-Fi is in local-remote.spec.ts.
const CODE = "ABCD2345";
const song = (id: string, song_number: string, title: string, lyrics = `[V1]\n${title} line one\n\n[C]\n${title} chorus`) =>
  ({ id, song_number, title, lyrics, look: null, church_id: null, updated_at: "2026-01-01" });
const SONGS = [song("s24", "24", "Gâp tâm"), song("s245", "245", "Ơi Brah Yê-su"), song("s246", "246", "Nau mhe ueh"), song("s300", "300", "Empty hymn", "")];
const names = ["Welcome", "Prelude", "Opening Song", "Message", "Blessing"];
const deck = {
  service: true, font: "Arial", size: 60, bg: "#0b2a4a", fg: "#ffffff", showLabels: true,
  slides: [{ rows: ["Welcome"] }, { rows: ["Prelude"] }, { rows: ["Opening one"] }, { rows: ["Opening two"] }, { rows: ["Message"] }, { rows: ["Blessing"] }],
  outline: names.map((item, i) => ({ title: item, item, detail: "", first: i < 3 ? i : i + 1, count: i === 2 ? 2 : 1 })),
};
let relay: Relay;

async function songs(ctx: BrowserContext, rows: object[] = SONGS) {
  await ctx.route(/rest\/v1\/lyric_songs/, (r) => r.fulfill({ json: rows }));
}
async function openScreen(browser: Browser, opts: { deck?: object; rows?: object[]; service?: object } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await relay.join(ctx, "screen");
  await songs(ctx, opts.rows);
  await ctx.addInitScript(([d, code, svc]) => {
    if (localStorage.getItem("remoteCode")) return;
    localStorage.setItem("lyricsDeck", d); localStorage.setItem("remoteCode", code);
    if (svc) localStorage.setItem("liveService", svc);
  }, [JSON.stringify(opts.deck ?? deck), CODE, opts.service ? JSON.stringify(opts.service) : ""]);
  const screen = await ctx.newPage();
  await screen.goto("/#projector");
  await expect(counter(screen)).toHaveText(/^1 \//);
  return screen;
}
async function openPresenter(screen: Page) {
  const page = await screen.context().newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/#projector:presenter");
  await expect(page.getByText("Screen connected")).toBeVisible();
  return { page, errors };
}
async function openPhone(browser: Browser, [width, height] = [390, 844], theme = "light") {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true });
  await relay.join(ctx, "phone");
  await ctx.addInitScript((t) => localStorage.setItem("theme", t), theme);
  const page = await ctx.newPage();
  await page.goto(`/#remote:${CODE}`);
  await expect(page.getByText("Connected by internet")).toBeVisible();
  return page;
}
const counter = (p: Page) => p.locator(".counter");
const slide = (p: Page) => p.locator(".stage .text");
const open = (p: Page) => p.getByRole("button", { name: "Add a song", exact: true });
const box = (p: Page) => p.getByLabel("Song number or title");
const hit = (p: Page, title: string) => p.locator(".ads-hit", { hasText: title });
const note = (p: Page) => p.locator(".ads-note");
async function add(p: Page, typed: string, title: string) {
  await open(p).click();
  await box(p).fill(typed);
  await hit(p, title).click();
  await expect(note(p)).toContainText(title);
  await expect(box(p)).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  relay = new Relay();
  await relay.join(page.context(), "check");
  await page.goto(`/#remote:${CODE}`);
  await expect(page.locator(".rm")).toBeVisible();
  test.skip(await page.getByText("needs the app's database settings").isVisible(), "This copy of the app has no database address");
  await page.goto("about:blank");
});

test("the Presenter adds a song: the slide stays, Undo takes it out, Show now shows it, and the service goes on", async ({ browser }) => {
  const screen = await openScreen(browser);
  const { page, errors } = await openPresenter(screen);
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Next →" }).click();
  await expect(counter(screen)).toHaveText("3 / 6");

  await open(page).click();
  await expect(page.locator(".ads-help")).toHaveText("It goes after Opening Song. The screen does not change yet.");
  await box(page).fill("24");
  await expect(page.locator(".ads-hit")).toHaveCount(3);
  await box(page).fill("yesu");
  await expect(page.locator(".ads-hit")).toHaveCount(1);
  await hit(page, "Ơi Brah Yê-su").click();
  await expect(note(page)).toContainText("245. Ơi Brah Yê-su");
  await expect(note(page)).toContainText("Added after Opening Song");
  const total = Number((await counter(screen).textContent())!.split("/ ")[1]);
  expect(total).toBeGreaterThan(8);
  await expect(counter(screen)).toHaveText(`3 / ${total}`);
  await expect(slide(screen)).toHaveText("Opening one");
  await expect(page.locator(".prv-item", { hasText: "245." }).locator(".ads-tag")).toHaveText("Added");

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(note(page)).toHaveCount(0);
  await expect(counter(screen)).toHaveText("3 / 6");
  await expect(slide(screen)).toHaveText("Opening one");

  await add(page, "245", "Ơi Brah Yê-su");
  await page.getByRole("button", { name: "Show now" }).click();
  await expect(slide(screen)).toHaveText("245. Ơi Brah Yê-su");
  await expect(note(page)).toHaveCount(0);   // it has been on the screen: no more Undo
  for (let i = 0; i < total - 6; i++) await page.getByRole("button", { name: "Next →" }).click();
  await expect(slide(screen)).toHaveText("Message");
  expect(errors).toEqual([]);
});

test("typing and picking with the keyboard never move the slides, and a clicker still does", async ({ browser }) => {
  const screen = await openScreen(browser);
  const { page } = await openPresenter(screen);
  await open(page).click();
  await expect(box(page)).toBeFocused();
  await page.keyboard.type("brah blw");   // B, L and W are shortcut keys, and so is Space
  for (const key of ["End", "ArrowLeft", "Backspace", "Home", "Enter"]) await page.keyboard.press(key);
  await page.waitForTimeout(300);
  await expect(counter(screen)).toHaveText("1 / 6");
  await expect(screen.locator(".projector-blackout, .projector-waiting, .projector-logo")).toHaveCount(0);
  await page.keyboard.press("PageDown");
  await expect(counter(screen)).toHaveText("2 / 6");

  await page.keyboard.press("Escape");   // closes the picker, not the Presenter
  await expect(box(page)).toHaveCount(0);
  await expect(open(page)).toBeFocused();
  await expect(page.getByText("Screen connected")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(counter(screen)).toHaveText("3 / 6");

  await open(page).click();
  await box(page).fill("24");
  await expect(hit(page, "Gâp tâm")).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(note(page)).toContainText("24. Gâp tâm");
  await expect(counter(screen)).toHaveText(/^3 \//);
});

test("what the picker says: nothing found, a song without words, no songs on the computer", async ({ browser }) => {
  const screen = await openScreen(browser);
  const { page } = await openPresenter(screen);
  await open(page).click();
  await box(page).fill("9999");
  await expect(page.locator(".ads-help")).toHaveText("No song found for “9999”. Check the number, or type part of the title.");
  await box(page).fill("300");
  await expect(hit(page, "Empty hymn")).toContainText("No words saved");
  await expect(hit(page, "Empty hymn")).toBeDisabled();

  // Without internet the songs of the last time are there
  await screen.context().route(/rest\/v1\/lyric_songs/, (r) => r.abort());
  await expect.poll(() => screen.evaluate(() => new Promise((done) => {
    const ask = indexedDB.open("churchAppCache");
    ask.onsuccess = () => { const c = ask.result.transaction("serviceSongs").objectStore("serviceSongs").count(); c.onsuccess = () => { ask.result.close(); done(c.result); }; };
  }))).toBe(SONGS.length);
  await screen.reload();
  await expect(page.getByText("Screen connected")).toBeVisible();
  await box(page).fill("246");
  await expect(hit(page, "Nau mhe ueh")).toBeEnabled();

  const empty = await openScreen(browser, { rows: [] });
  const other = await openPresenter(empty);
  await open(other.page).click();
  await expect(other.page.locator(".ads-help")).toHaveText("The songs are not saved on the church computer yet. Connect it to the internet, then try again.");
});

test("only a service gets the button", async ({ browser }) => {
  const screen = await openScreen(browser, { deck: { ...deck, service: undefined } });
  const { page } = await openPresenter(screen);
  const phone = await openPhone(browser);
  await expect(phone.getByRole("button", { name: "Jump to an item" })).toBeVisible();
  await expect(open(page)).toHaveCount(0);
  await expect(open(phone)).toHaveCount(0);
});

test("a phone adds two songs in order, stays connected, and both windows agree", async ({ browser }) => {
  const screen = await openScreen(browser);
  const { page } = await openPresenter(screen);
  const phone = await openPhone(browser);
  await phone.getByRole("button", { name: "Next slide" }).click();
  await expect(counter(screen)).toHaveText("2 / 6");
  await add(phone, "245", "Ơi Brah Yê-su");
  await expect(note(phone)).toContainText("Added after Prelude");
  await add(phone, "24", "Gâp tâm");
  await expect(note(phone)).toContainText("Added after 245. Ơi Brah Yê-su");
  await expect(counter(screen)).toHaveText(/^2 \//);
  await expect(phone.getByText("Connected by internet")).toBeVisible();
  await expect(page.locator(".prv-item-t")).toHaveText(["Welcome", "Prelude", "Song: 245. Ơi Brah Yê-su Added", "Song: 24. Gâp tâm Added", "Opening Song", "Message", "Blessing"]);

  // Undo takes the newest first, then the one before
  await phone.getByRole("button", { name: "Undo" }).click();
  await expect(note(phone)).toContainText("245. Ơi Brah Yê-su");
  await phone.getByRole("button", { name: "Show now" }).click();
  await expect(slide(screen)).toHaveText("245. Ơi Brah Yê-su");
  await expect(note(phone)).toHaveCount(0);
  await expect(note(page)).toHaveCount(0);
});

test("lost answers: the phone says so, and trying again never adds the song twice", async ({ browser }) => {
  const screen = await openScreen(browser);
  const phone = await openPhone(browser);
  await open(phone).click();
  await box(phone).fill("245");
  await expect(hit(phone, "Ơi Brah Yê-su")).toBeVisible();
  relay.drop = (from, m) => from === "screen" && m.event !== "beat";   // the screen adds it, and nobody hears
  await hit(phone, "Ơi Brah Yê-su").click();
  await expect(phone.locator(".ads-help")).toHaveText("The song was not added. Try again.", { timeout: 6000 });
  const total = await counter(screen).textContent();
  expect(total).not.toBe("1 / 6");
  await hit(phone, "Ơi Brah Yê-su").click();
  relay.drop = null;
  await expect(note(phone)).toContainText("245. Ơi Brah Yê-su", { timeout: 6000 });
  expect(await counter(screen).textContent()).toBe(total);
});

test("a tap made on the old list moves nothing, and the phone gets the new list", async ({ browser }) => {
  const screen = await openScreen(browser);
  const { page } = await openPresenter(screen);
  const phone = await openPhone(browser);
  await phone.getByRole("button", { name: "Jump to an item" }).click();
  relay.drop = (from, m) => from === "screen" && (m.event === "state" || m.event === "beat");   // the news of the song is lost
  await add(page, "245", "Ơi Brah Yê-su");
  await phone.getByRole("button", { name: /^Message/ }).click();
  await expect(phone.locator(".rm-bar")).toHaveText("The list has just changed. Look at it, then tap again.");
  await expect(counter(screen)).toHaveText(/^1 \//);
  relay.drop = null;
  await expect(phone.locator(".rm-item", { hasText: "245." })).toBeVisible({ timeout: 6000 });
  await phone.getByRole("button", { name: /^Message/ }).click();
  await expect(slide(screen)).toHaveText("Message");
});

test("a locked phone can't add, and the song is still there when the screen window opens again", async ({ browser }) => {
  const screen = await openScreen(browser);
  const phone = await openPhone(browser);
  await add(phone, "245", "Ơi Brah Yê-su");
  const total = await counter(screen).textContent();
  await screen.reload();
  await expect(counter(screen)).toHaveText(total!);
  await expect(note(phone).getByRole("button", { name: "Undo" })).toBeEnabled();
  await screen.evaluate(() => { new BroadcastChannel("church-projector").postMessage({ type: "lock", on: true }); });
  await expect(phone.locator(".rm-bar")).toHaveText("Locked by the presenter");
  await expect(open(phone)).toBeDisabled();
  await expect(note(phone).getByRole("button", { name: "Undo" })).toBeDisabled();
});

// Every control is on the screen, can be tapped, and is large enough; nothing scrolls sideways
const off = (p: Page, root: string, min: number) => p.evaluate(([sel, size]) => [...document.querySelectorAll(`${sel} button, ${sel} input`)].filter((b) => {
  const r = b.getBoundingClientRect();
  const at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
  return r.height > 0 && (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth || !b.contains(at) || r.height < Number(size));
}).map((b) => b.textContent || b.id), [root, min] as const);

for (const theme of ["light", "dark"]) {
  test(`phone sizes and sideways: the picker and the note, ${theme}`, async ({ browser }) => {
    await openScreen(browser);
    const phone = await openPhone(browser, [390, 844], theme);
    const sizes = [[390, 844], [375, 553], [360, 640], [320, 568], [844, 390], [568, 320], [768, 1024]];
    await open(phone).click();
    await box(phone).fill("245");
    await expect(hit(phone, "Ơi Brah Yê-su")).toBeVisible();
    for (const [width, height] of sizes) {
      await phone.setViewportSize({ width, height });
      expect(await off(phone, ".rm", 44), `picker ${width}x${height}`).toEqual([]);
      expect(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `picker ${width}x${height}`).toBe(true);
    }
    await hit(phone, "Ơi Brah Yê-su").click();
    await expect(note(phone)).toBeVisible();
    for (const [width, height] of sizes) {
      await phone.setViewportSize({ width, height });
      expect(await off(phone, ".rm", 44), `note ${width}x${height}`).toEqual([]);
      await expect(phone.getByRole("button", { name: "Next slide" })).toBeInViewport({ ratio: 1 });
      expect(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `note ${width}x${height}`).toBe(true);
    }
  });
}

// Signs in as an admin of a church whose service is running
async function signIn(ctx: BrowserContext) {
  const row = (one: object) => (r: import("@playwright/test").Route) => r.fulfill({ json: /pgrst\.object/.test(r.request().headers().accept ?? "") ? one : [one] });
  await ctx.route(/rpc\/my_churches/, (r) => r.fulfill({ json: [{ id: "c1", name: "Test Church", status: "active", role: "admin", join_code: null }] }));
  await ctx.route(/rest\/v1\/live_sessions/, row({ service_date: "2026-12-27", active: true }));
  await ctx.route(/rest\/v1\/programs/, row({ id: "p1", service_date: "2026-12-27", data: { lines: { 0: [{ id: "a", level: 0, text: "Prelude" }], 2: [{ id: "b", level: 0, text: "Announcements" }] } } }));
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 86400;
  const session = { access_token: `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub: "u1", exp, role: "authenticated" })}.x`, refresh_token: "r", expires_at: exp, expires_in: 86400, token_type: "bearer", user: { id: "u1", aud: "authenticated", email: "a@example.org", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01" } };
  await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [`sb-${relay.host.split(".")[0]}-auth-token`, JSON.stringify(session)]);
}

test("followers: the Presenter on another computer and the recording's lower third get the added song", async ({ browser }) => {
  // The screen shows the same program that the other computer builds from the database
  const built = { ...deck, slides: [{ rows: ["Welcome"] }, { rows: ["Prelude"] }, { rows: ["Announcements"] }], outline: ["Welcome", "Prelude", "Announcements"].map((item, i) => ({ title: i ? item : "Welcome: Sunday, December 27, 2026", item, detail: "", first: i, count: 1 })) };
  const screen = await openScreen(browser, { deck: built, service: { churchId: "c1", title: "Sunday", serviceDate: "2026-12-27", startedAt: 1 } });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await relay.join(ctx, "presenter");
  await signIn(ctx);
  await songs(ctx);
  const other = await ctx.newPage();
  await other.goto(`/#projector:remote:${CODE}`);
  await expect(other.getByText("Screen connected")).toBeVisible({ timeout: 15_000 });

  const obs = await browser.newContext({ viewport: { width: 960, height: 540 } });
  await relay.join(obs, "obs");
  const caption = await obs.newPage();
  await caption.goto(`/#lowerthird:${CODE}`);
  await expect(caption.locator(".lt-canvas")).toHaveAttribute("aria-label", /Welcome/, { timeout: 10_000 });

  await add(other, "245", "Ơi Brah Yê-su");
  await expect(other.locator(".prv-item-t")).toHaveText([/^Welcome/, "Song: 245. Ơi Brah Yê-su Added", "Prelude", "Announcements"]);
  await expect(other.locator(".prv-next .text")).toHaveText("245. Ơi Brah Yê-su");
  await expect(other.locator(".prv-notice")).toHaveText("");
  await other.getByRole("button", { name: "Show now" }).click();
  await expect(slide(screen)).toHaveText("245. Ơi Brah Yê-su");
  await expect(other.locator(".prv-now .text")).toHaveText("245. Ơi Brah Yê-su");
  await expect(caption.locator(".lt-canvas")).toHaveAttribute("aria-label", /245\. Ơi Brah Yê-su/, { timeout: 6000 });
  // A jump from its own list lands on the same item
  await other.locator(".prv-item", { hasText: "Announcements" }).click();
  await expect(slide(screen)).toHaveText("Announcements");
});
