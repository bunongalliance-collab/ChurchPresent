import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import JSZip from "jszip";

// A typed Return is a new line on the same slide (Lyric, Readings, Scripture), and song numbers 1 to 999 are the hymn
// book's (new songs only). Sign-in and database are stood in for: nothing is read from or saved to the real one.

const ME = "00000000-0000-0000-0000-000000000001", CHURCH = "00000000-0000-0000-0000-00000000000a";
type Song = Record<string, unknown> & { id: string };
const song = (id: string, title: string, song_number: string, own: boolean, lyrics = "Words"): Song => ({ id, title, song_number, owner_id: own ? ME : null, church_id: own ? CHURCH : null, look: {}, category: "", language: "", lyrics, updated_at: "2026-12-01T00:00:00Z" });

async function start(page: Page, hash: string) {
  const db = { songs: [song("h100", "BAR ĐAH TI", "100", false, "Hymn words"), song("s1", "Silent Night", "1001", true, "First\nSecond")], posts: [] as Song[], patches: [] as Record<string, unknown>[] };
  const user = { id: ME, email: "me@example.com", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  await page.addInitScript((u) => {
    const session = JSON.stringify({ access_token: "x.eyJzdWIiOiJ4In0.x", refresh_token: "r", token_type: "bearer", expires_in: 1e6, expires_at: Math.floor(Date.now() / 1000) + 1e6, user: u });
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k: string) { return /^sb-.*-auth-token$/.test(k) ? session : get.call(this, k); };
    if (!get.call(localStorage, "app.account")) localStorage.setItem("app.account", (u as { id: string }).id);
  }, user);
  await page.route("**/auth/v1/**", (r) => r.fulfill({ json: user }));
  await page.route("**/api/visit", (r) => r.fulfill({ status: 204 }));
  await page.route("**/rest/v1/**", async (r) => {
    const req = r.request(), url = new URL(req.url()), what = url.pathname.split("/rest/v1/")[1];
    const one = /vnd\.pgrst\.object/.test(req.headers()["accept"] ?? "");
    if (what === "rpc/my_churches") return r.fulfill({ json: [{ id: CHURCH, name: "Test Church", status: "active", role: "admin", join_code: null }] });
    if (what === "lyric_songs") {
      const id = url.searchParams.get("id")?.replace(/^eq\./, "");
      if (req.method() === "POST") { const row = [req.postDataJSON()].flat()[0] as Song; db.posts.push(row); db.songs.push({ ...song(row.id, "", "", true), ...row }); return r.fulfill({ status: 201, json: [] }); }
      if (req.method() === "PATCH") { db.patches.push(req.postDataJSON()); db.songs.filter((x) => x.id === id).forEach((x) => Object.assign(x, req.postDataJSON())); return r.fulfill({ json: [{ id }] }); }
      const rows = id ? db.songs.filter((x) => x.id === id) : db.songs;
      return r.fulfill({ json: one ? rows[0] : rows });
    }
    return r.fulfill({ json: what.startsWith("rpc/") ? null : [] });
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`/${hash}`);
  return { db, errors };
}
// The slides as lists of lines, from the thumbnails (the invisible mark is taken out)
const slides = (page: Page) => page.locator(".lv2-thumb-text").evaluateAll((els) => els.map((e) => (e as HTMLElement).innerText.replace(/\uFEFF/g, "").split("\n").map((l) => l.trim()).filter(Boolean)));
const lyrics = (page: Page) => page.locator("#lyrics");
const number = (page: Page) => page.locator("#songNumber");
const note = (page: Page) => page.locator("#songNumberNote");
const save = (page: Page) => page.getByRole("button", { name: "Save Song", exact: true });
const typeLines = async (page: Page, keys: string[]) => { for (const k of keys) await (k === "Enter" || k === "Backspace" || k === "Shift+Enter" ? page.keyboard.press(k) : page.keyboard.type(k)); };
async function openSong(page: Page, title: string) {
  const toggle = page.locator(".lv2-lib-toggle");
  if (await toggle.isVisible() && (await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await page.locator(".lv2-songs .lv2-song-name", { hasText: title }).first().click();
  await expect(page.locator("#songTitle")).toHaveValue(title);
}
const loaded = async (page: Page) => expect(page.locator(".lv2-songs .lv2-song-name", { hasText: "Silent Night" }).first()).toBeAttached();

test("Lyric: Return is a new line, twice is a new slide, and it is still there after saving and reopening", async ({ page }) => {
  const { db, errors } = await start(page, "#lyrics-v2");
  await loaded(page);
  await page.fill("#songTitle", "Jingle Bells");
  await lyrics(page).click();
  await typeLines(page, ["One", "Enter", "Two"]);
  await expect.poll(() => slides(page)).toEqual([["Jingle Bells"], ["One", "Two"]]);
  await typeLines(page, ["Enter", "Enter", "Three"]);
  await expect.poll(() => slides(page)).toEqual([["Jingle Bells"], ["One", "Two"], ["Three"]]);
  expect(await lyrics(page).inputValue()).toBe("One\nTwo\n\nThree");   // the box never holds the mark
  await save(page).click();
  await expect.poll(() => db.posts.length).toBe(1);
  expect(db.posts[0].song_number).toBe("1000");   // the next free number, given by the app
  await expect(number(page)).toHaveValue("1000");
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await loaded(page);
  await openSong(page, "Jingle Bells");
  await expect.poll(() => slides(page)).toEqual([["Jingle Bells", "#1000"], ["One", "Two"], ["Three"]]);
  // Taking out the empty line brings Three back onto the slide, on its own line
  await lyrics(page).press("ControlOrMeta+End");
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Backspace");
  await expect.poll(() => slides(page)).toEqual([["Jingle Bells", "#1000"], ["One", "Two", "Three"]]);
  expect(errors).toEqual([]);
});

test("Lyric: saved and pasted lines flow as before; undo keeps typed lines", async ({ page }) => {
  await start(page, "#lyrics-v2");
  await loaded(page);
  await openSong(page, "Silent Night");
  await expect.poll(() => slides(page)).toEqual([["Silent Night", "#1001"], ["First Second"]]);
  await lyrics(page).fill("");                       // one change with several lines is a paste
  await lyrics(page).fill("One\nTwo\nThree");
  await expect.poll(async () => (await slides(page)).slice(1)).toEqual([["One Two Three"]]);
  await lyrics(page).fill("");
  await lyrics(page).click();
  await typeLines(page, ["One", "Enter", "Two"]);
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Delete");
  await expect(lyrics(page)).toHaveValue("");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await slides(page)).slice(1)).toEqual([["One", "Two"]]);
});

for (const [name, hash, box] of [["Readings", "#readings-v2", "#rv2-content"], ["Scripture", "#scripture", "#sc-text"]] as const) {
  test(`${name}: Return, Shift+Return, Return twice, paste, bold and undo`, async ({ page }) => {
    const { errors } = await start(page, hash);
    const el = page.locator(box);
    // What is presented is the same for both pages: read it from the deck the Present button makes
    const deck = async () => {
      await page.evaluate(() => { window.open = () => null; });
      await page.getByRole("button", { name: "Present", exact: true }).first().dispatchEvent("click");
      return page.evaluate(() => (JSON.parse(localStorage.getItem("lyricsDeck") || "{}").slides ?? []).map((s: { segs: { text: string }[][] }) => s.segs.map((l) => l.map((x) => x.text).join("").replace(/\uFEFF/g, ""))));
    };
    await el.click();
    await typeLines(page, ["One", "Enter", "Two", "Shift+Enter", "Three"]);
    await expect.poll(deck).toEqual([["One", "Two", "Three"]]);
    await page.keyboard.press("ControlOrMeta+a");
    await page.locator("button", { hasText: /^B$/ }).filter({ visible: true }).first().click();
    await expect(el.locator("[data-b]")).toHaveCount(3);
    await expect.poll(deck).toEqual([["One", "Two", "Three"]]);
    await el.press("ControlOrMeta+a");
    await page.keyboard.press("Delete");
    await expect(el).toHaveText("");
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(deck).toEqual([["One", "Two", "Three"]]);
    await el.press("ControlOrMeta+a");
    await page.keyboard.press("Delete");
    await typeLines(page, ["One", "Enter", "Enter", "Two"]);
    await expect.poll(deck).toEqual([["One"], ["Two"]]);
    await el.press("ControlOrMeta+a");
    await el.evaluate((node) => { const data = new DataTransfer(); data.setData("text/plain", "Red\nGreen\nBlue"); node.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })); });
    await expect.poll(deck).toEqual([["Red Green Blue"]]);
    expect(errors).toEqual([]);
  });
}

// The Keep lines button: on the row (desktop), or in the … menu (phone, closed again after each press)
async function keepButton(page: Page, phone: boolean) {
  if (!phone) return page.locator("button.fr-keep").filter({ visible: true });
  await page.getByRole("button", { name: "More options" }).filter({ visible: true }).click();
  const b = page.locator("button.fc-row", { hasText: "Keep lines" }).filter({ visible: true });
  await b.scrollIntoViewIfNeeded();
  return b;
}
const closeMenu = async (page: Page, phone: boolean) => { if (phone) await page.getByRole("button", { name: "More options" }).filter({ visible: true }).click(); };
async function inView(page: Page, b: Awaited<ReturnType<typeof keepButton>>) {
  const r = (await b.boundingBox())!, w = page.viewportSize()!;
  expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.width).toBeLessThanOrEqual(w.width); expect(r.y + r.height).toBeLessThanOrEqual(w.height);
}

test("Keep lines, Lyric: an older song follows the box, is saved that way, and goes back", async ({ page }, info) => {
  const phone = info.project.name === "phone";
  const { db, errors } = await start(page, "#lyrics-v2");
  await loaded(page);
  await openSong(page, "Silent Night");
  await lyrics(page).click();
  await expect.poll(async () => (await slides(page)).slice(1)).toEqual([["First Second"]]);
  let b = await keepButton(page, phone);
  await inView(page, b);
  await expect(b).toHaveAttribute("aria-pressed", "false");
  await b.click();
  await expect.poll(async () => (await slides(page)).slice(1)).toEqual([["First", "Second"]]);
  expect(await lyrics(page).inputValue()).toBe("First\nSecond");
  b = await keepButton(page, phone);
  await expect(b).toHaveAttribute("aria-pressed", "true");
  await b.click();
  await expect.poll(async () => (await slides(page)).slice(1)).toEqual([["First Second"]]);
  await (await keepButton(page, phone)).click();
  await save(page).click();
  await expect.poll(() => db.patches.length).toBe(1);
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await loaded(page);
  await openSong(page, "Silent Night");
  await expect.poll(async () => (await slides(page)).slice(1)).toEqual([["First", "Second"]]);
  await lyrics(page).click();   // phone: back to the Words step
  await lyrics(page).fill("Only one line");
  await expect(await keepButton(page, phone)).toBeDisabled();
  await closeMenu(page, phone);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

for (const [name, hash, box] of [["Readings", "#readings-v2", "#rv2-content"], ["Scripture", "#scripture", "#sc-text"]] as const) {
  test(`Keep lines, ${name}: pasted text follows the box, and goes back`, async ({ page }, info) => {
    const phone = info.project.name === "phone";
    const { errors } = await start(page, hash);
    const el = page.locator(box);
    const deck = async () => {
      await page.evaluate(() => { window.open = () => null; });
      await page.getByRole("button", { name: "Present", exact: true }).first().dispatchEvent("click");
      return page.evaluate(() => (JSON.parse(localStorage.getItem("lyricsDeck") || "{}").slides ?? []).map((s: { segs: { text: string }[][] }) => s.segs.map((l) => l.map((x) => x.text).join("").replace(/\uFEFF/g, ""))));
    };
    await el.click();
    await el.evaluate((node) => { const data = new DataTransfer(); data.setData("text/plain", "Red\nGreen\n\nBlue"); node.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })); });
    await expect.poll(deck).toEqual([["Red Green"], ["Blue"]]);
    let b = await keepButton(page, phone);
    await inView(page, b);
    await page.screenshot({ path: info.outputPath("off.png") });
    await b.click();
    await expect.poll(deck).toEqual([["Red", "Green"], ["Blue"]]);
    b = await keepButton(page, phone);
    await expect(b).toHaveAttribute("aria-pressed", "true");
    await page.screenshot({ path: info.outputPath("on.png") });
    await b.click();
    await expect.poll(deck).toEqual([["Red Green"], ["Blue"]]);
    if (name === "Scripture") {   // a custom slide keeps its lines by itself, so it has no button
      await page.getByRole("button", { name: "+ Custom" }).first().dispatchEvent("click");
      await expect(page.locator("button.fr-keep")).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });
}

test("a reading's typed line shows in Service Slides and the PowerPoint", async ({ page }) => {
  await start(page, "#readings-v2");
  await page.locator("#rv2-content").click();
  await typeLines(page, ["Lord hear us", "Enter", "Amen"]);
  await expect.poll(() => slides(page)).toEqual([["Lord hear us", "Amen"]]);
  const wait = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PowerPoint" }).last().dispatchEvent("click");
  const zip = await JSZip.loadAsync(readFileSync(await (await wait).path()));
  const xml = await zip.file("ppt/slides/slide1.xml")!.async("string");
  expect(xml).not.toContain("\uFEFF");
  expect(xml.split("</a:p>").map((p) => [...p.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).join("")).filter(Boolean)).toEqual(["Lord hear us", "Amen"]);
  await page.getByRole("button", { name: /Add to Presentation/ }).first().dispatchEvent("click");
  await page.evaluate(() => {
    const id = JSON.parse(localStorage.getItem("addedReadingsLog")!)[0].id;
    localStorage.setItem("serviceProgramDraft5", JSON.stringify({ church: "Test Church", coverKind: "SUNDAY SERVICE", date: "2026-12-27", leader: "", announcements: [], rows: [],
      lines: { 0: [{ id: "r", level: 0, text: "Reading" }, { id: "r1", level: 1, text: "Prayer", readingId: id }] } }));
  });
  await page.goto("/#service");
  const stage = page.locator(".ss-stagewrap .stage .text > div > div");
  await expect(page.locator(".ss-count")).toContainText("Slide 1 of");
  for (let i = 0; i < 6 && !(await stage.allInnerTexts()).join().includes("Amen"); i++) await page.keyboard.press("ArrowRight");
  expect((await stage.allInnerTexts()).map((t) => t.replace(/\uFEFF/g, "").trim())).toEqual(["Lord hear us", "Amen"]);
});

test("a hymn's number is refused with the next free one, and nothing typed is lost", async ({ page }) => {
  const { db, errors } = await start(page, "#lyrics-v2");
  await loaded(page);
  await page.fill("#songTitle", "Jingle Bells");
  await number(page).fill("100");
  await lyrics(page).fill("Dashing through the snow");
  await expect(note(page)).toContainText("100 is “Bar Đah Ti” in the hymn book.");
  await expect(number(page)).toHaveAttribute("aria-invalid", "true");
  await save(page).click();
  await page.getByRole("button", { name: "Next Song" }).dispatchEvent("click");
  await page.getByRole("button", { name: /Add to Presentation/ }).first().dispatchEvent("click");
  await page.waitForTimeout(300);
  expect(db.posts).toEqual([]);
  await expect(lyrics(page)).toHaveValue("Dashing through the snow");
  await expect(page.locator("body")).toContainText("Not saved. 100 is “Bar Đah Ti” in the hymn book. Try 1000.");
  await expect(page.locator("body")).not.toContainText("Paste lyrics and sign in first");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await number(page).fill("700");
  await expect(note(page)).toContainText("Numbers 1 to 999 are for the hymn book.");
  await number(page).fill("1001");
  await expect(note(page)).toContainText("1001 is already “Silent Night” in your church’s songs.");
  await note(page).getByRole("button", { name: "Use 1000" }).click();
  await expect(note(page)).toHaveCount(0);
  await save(page).click();
  await expect.poll(() => db.posts.map((p) => p.song_number)).toEqual(["1000"]);
  expect(errors).toEqual([]);
});

test("a copy of a hymn keeps its number, and saved songs are left alone", async ({ page }) => {
  const { db } = await start(page, "#lyrics-v2");
  await loaded(page);
  await openSong(page, "BAR ĐAH TI");
  await page.waitForTimeout(700);
  await expect(note(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Copy to my church" }).click();
  await expect.poll(() => db.posts.map((p) => p.song_number)).toEqual(["100"]);
  await openSong(page, "Silent Night");
  await lyrics(page).fill("New words");
  await number(page).fill("100");   // even a repeated number: only new songs are checked
  await page.waitForTimeout(700);
  await expect(note(page)).toHaveCount(0);
  await save(page).click();
  await expect.poll(() => db.patches.length).toBe(1);
  expect(db.patches[0].song_number).toBe("100");
});
