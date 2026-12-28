import { expect, test, type Page } from "@playwright/test";
import { SONG_CATEGORIES } from "../src/lib/songOptions";

// Form suggestions learned by counting (lib/adaptive): filled in with Undo, a button, or nothing. Sign-in and database
// are stood in for: nothing is read from or saved to the real one.

const ME = "00000000-0000-0000-0000-000000000001", CHURCH = "00000000-0000-0000-0000-00000000000a";
const VIETNAMESE = "Chúa là ánh sáng của lòng con\nChúa là sức mạnh của đời con";
type Row = Record<string, unknown>;
interface Counted { scope: string; key: string; value: string; times: number }

async function start(page: Page, hash: string, counted: Counted[] = [], opt: { tables?: "missing" | "slow"; song?: Row; published?: string[] } = {}) {
  const db = { events: [] as Row[], saved: [] as Row[] };
  const user = { id: ME, email: "me@example.com", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  await page.addInitScript((u) => {
    const session = JSON.stringify({ access_token: "x.eyJzdWIiOiJ4In0.x", refresh_token: "r", token_type: "bearer", expires_in: 1e6, expires_at: Math.floor(Date.now() / 1000) + 1e6, user: u });
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k: string) { return /^sb-.*-auth-token$/.test(k) ? session : get.call(this, k); };
    if (!get.call(localStorage, "app.account")) localStorage.setItem("app.account", u.id);
  }, user);
  await page.route("**/auth/v1/**", (r) => r.fulfill({ json: user }));
  await page.route("**/api/visit", (r) => r.fulfill({ status: 204 }));
  await page.route("**/rest/v1/**", async (r) => {
    const req = r.request(), url = new URL(req.url()), what = url.pathname.split("/rest/v1/")[1], method = req.method();
    const one = /vnd\.pgrst\.object/.test(req.headers()["accept"] ?? "");
    const scope = url.searchParams.get("scope")?.replace(/^eq\./, "");
    if (what.startsWith("adaptive_")) {
      if (opt.tables === "missing") return r.fulfill({ status: 404, json: { message: `Could not find the table 'public.${what}' in the schema cache` } });
      if (opt.tables === "slow") return;   // never answers
      if (method === "POST") { db.events.push(...[req.postDataJSON()].flat()); return r.fulfill({ status: 201, json: [] }); }
      const mine = counted.filter((c) => c.scope === scope);
      if (what === "adaptive_arms") return r.fulfill({ json: mine.map((c) => ({ context_key: c.key, value: c.value, wins: c.times, losses: 0, updated_at: new Date().toISOString() })) });
      return r.fulfill({ json: mine.flatMap((c) => Array.from({ length: c.times }, () => ({ context_key: c.key, suggested_value: null, final_value: c.value, was_override: false, undone: false }))) });
    }
    if (method === "POST" && !what.startsWith("rpc/")) { db.saved.push(...[req.postDataJSON()].flat()); return r.fulfill({ status: 201, json: [] }); }
    const program = { id: "pr", service_date: "2027-01-03", title: "Sunday Service", updated_at: "2026-12-27T00:00:00Z", updated_by: ME, updated_by_email: "me@example.com", owner_id: ME, church_id: CHURCH, data: {} };
    if (method === "PATCH") {
      const row = { ...(what === "programs" ? program : { id: "s1" }), ...req.postDataJSON() };
      db.saved.push(req.postDataJSON());
      return r.fulfill({ json: one ? row : [row] });
    }
    const tables: Record<string, Row[]> = {
      "rpc/my_churches": [{ id: CHURCH, name: "Test Church", status: "active", role: "admin", join_code: null }],
      church_members: [{ user_id: ME, email: "me@example.com", role: "admin", is_pastor: true, added_at: "2026-01-01T00:00:00Z" }],
      saved_people: ["Ana Lee", "Ben Tan", "Cara Ortiz"].map((name, i) => ({ id: `p${i}`, name, owner_id: ME, church_id: CHURCH, created_at: `2026-01-0${i + 1}T00:00:00Z` })),
      reading_categories: ["Psalms", "Prayer", "Other"].map((name, i) => ({ id: `c${i}`, name, sort_order: i })),
      lyric_songs: opt.song ? [opt.song] : [],
      programs: [program],
      published_services: (opt.published ?? []).map((service_date) => ({ service_date })),
    };
    const rows = tables[what] ?? (what.startsWith("rpc/") ? null : []);
    return r.fulfill({ json: one ? rows?.[0] ?? null : rows });
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`/${hash}`);
  return { db, errors };
}
const filled = (page: Page, value: string) => page.locator(".adh", { hasText: `Filled in: ${value}` });
const button = (page: Page, value: string) => page.locator("button.adh-chip", { hasText: `Use ${value}` });
const language = (page: Page) => page.locator("#songLanguage");
const category = (page: Page) => page.locator("#songCategory");
const saveSong = (page: Page) => page.getByRole("button", { name: "Save Song", exact: true }).click();
const LANG: Counted = { scope: "song.language", key: "vietnamese", value: "Vietnamese", times: 4 };

test("new song: a sure language is filled in, and the save records it", async ({ page }) => {
  const { db, errors } = await start(page, "#lyrics-v2", [LANG]);
  await expect(page.locator(".adh")).toHaveCount(0);   // nothing on an empty form
  await page.fill("#lyrics", VIETNAMESE);
  await expect(language(page)).toHaveValue("Vietnamese");
  await expect(filled(page, "Vietnamese")).toBeVisible();
  // On screen, big enough to tap, and no sideways scroll
  const undo = page.getByRole("button", { name: "Undo language: Vietnamese" });
  await undo.scrollIntoViewIfNeeded();
  const box = await undo.evaluate((e) => { const r = e.closest(".adh")!.getBoundingClientRect(), b = e.getBoundingClientRect(); return { h: r.height, left: r.left, right: r.right, b: b.height, hit: e.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)), wide: document.documentElement.scrollWidth > innerWidth, w: innerWidth }; });
  expect(box.hit).toBe(true);
  expect(box.wide).toBe(false);
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(box.w);
  expect(box.h).toBeGreaterThanOrEqual(box.w < 860 ? 40 : 28);
  await saveSong(page);
  await expect.poll(() => db.events.length).toBe(1);
  expect(db.events[0]).toEqual({ church_id: CHURCH, scope: "song.language", context_key: "vietnamese", suggested_value: "Vietnamese", shown: "autofill", final_value: "Vietnamese", undone: false });
  expect(db.saved[0].language).toBe("Vietnamese");
  await expect(page.locator(".adh")).toHaveCount(0);
  await saveSong(page);   // saving again with nothing changed teaches nothing
  await expect.poll(() => db.saved.length).toBe(2);
  await page.waitForTimeout(300);
  expect(db.events.length).toBe(1);
  expect(errors).toEqual([]);
});

test("Undo empties the field, it is not filled again, and the undo is recorded", async ({ page }) => {
  const { db } = await start(page, "#lyrics-v2", [LANG]);
  await page.fill("#lyrics", VIETNAMESE);
  await page.getByRole("button", { name: "Undo language: Vietnamese" }).click();
  await expect(language(page)).toHaveValue("");
  await page.locator("#lyrics").press("End");
  await page.locator("#lyrics").pressSequentially(" ơn");
  await expect(page.locator(".adh")).toHaveCount(0);
  await expect(language(page)).toHaveValue("");
  await saveSong(page);
  await expect.poll(() => db.events.length).toBe(1);
  expect(db.events[0]).toMatchObject({ suggested_value: "Vietnamese", final_value: "", undone: true });
});

test("an untouched fill follows the lyrics, and a choice by hand is never changed", async ({ page }) => {
  await start(page, "#lyrics-v2", [LANG, { scope: "song.language", key: "plain", value: "English", times: 5 }]);
  await page.fill("#lyrics", "Amazing grace, how sweet the sound");
  await expect(language(page)).toHaveValue("English");
  await page.fill("#lyrics", VIETNAMESE);
  await expect(language(page)).toHaveValue("Vietnamese");
  await language(page).selectOption("English");
  await expect(page.locator(".adh")).toHaveCount(0);
  await page.fill("#lyrics", VIETNAMESE + "\nHa-lê-lu-gia");
  await page.waitForTimeout(300);
  await expect(language(page)).toHaveValue("English");
});

test("less sure: a button for the category, which follows the language", async ({ page }) => {
  const [a, b] = SONG_CATEGORIES;
  const { db } = await start(page, "#lyrics-v2", [LANG, { scope: "song.category", key: "vietnamese", value: a, times: 3 }, { scope: "song.category", key: "vietnamese", value: b, times: 2 }]);
  await page.fill("#lyrics", VIETNAMESE);
  await expect(button(page, a)).toBeVisible();
  await expect(category(page)).toHaveValue("");
  await button(page, a).click();
  await expect(category(page)).toHaveValue(a);
  await expect(button(page, a)).toHaveCount(0);
  await saveSong(page);
  await expect.poll(() => db.events.length).toBe(2);
  expect(db.events.find((e) => e.scope === "song.category")).toMatchObject({ context_key: "vietnamese", suggested_value: a, shown: "chip", final_value: a });
});

test("a saved song is never filled in, only offered a button", async ({ page }) => {
  const { db } = await start(page, "#lyrics-v2", [LANG], { song: { id: "s1", title: "Bài Ca", song_number: "1001", owner_id: ME, church_id: CHURCH, look: {}, category: "", language: "", lyrics: VIETNAMESE, updated_at: "2026-12-01T00:00:00Z" } });
  const toggle = page.locator(".lv2-lib-toggle");
  await expect(page.locator(".lv2-songs .lv2-song-name").first()).toBeAttached();
  if (await toggle.isVisible() && (await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await page.locator(".lv2-songs .lv2-song-name", { hasText: "Bài Ca" }).first().click();
  await expect(button(page, "Vietnamese")).toBeVisible();
  await expect(language(page)).toHaveValue("");
  expect(db.saved).toEqual([]);
  await button(page, "Vietnamese").click();
  await expect.poll(() => db.events.length).toBe(1);
  expect(db.saved).toEqual([{ language: "Vietnamese" }]);
});

for (const tables of ["missing", "slow"] as const) {
  test(`tables ${tables}: no hint, and saving works as before`, async ({ page }) => {
    const { db, errors } = await start(page, "#lyrics-v2", [LANG], { tables });
    await page.fill("#lyrics", VIETNAMESE);
    await language(page).selectOption("Vietnamese");
    await saveSong(page);
    await expect.poll(() => db.saved.length).toBe(1);
    await expect(page.locator(".adh")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test("new reading: the category follows the Bible book", async ({ page }) => {
  const { db, errors } = await start(page, "#readings-v2", [{ scope: "reading.category", key: "psalm", value: "c0", times: 3 }]);
  const select = page.getByRole("combobox", { name: "Category", exact: true });
  await expect(select.locator("option")).toHaveCount(3);
  await page.locator("#rv2-content").click();
  await page.keyboard.type("The Lord is my shepherd");
  await page.getByLabel("Subtitle").fill("Psalm 23:1-6");
  await expect(select).toHaveValue("c0");
  await expect(filled(page, "Psalms")).toBeVisible();
  await page.getByRole("button", { name: "Save Reading", exact: true }).click();
  await expect.poll(() => db.events.length).toBe(1);
  expect(db.events[0]).toMatchObject({ scope: "reading.category", context_key: "psalm", final_value: "c0", shown: "autofill" });
  expect(errors).toEqual([]);
});

test("sermon plan: the series is offered as a button, never filled in", async ({ page }) => {
  const { db, errors } = await start(page, "#pastor", [{ scope: "sermon.series", key: "any", value: "Walking with Jesus", times: 4 }]);
  await page.getByRole("button", { name: /plan/i }).first().click();
  const field = page.locator("#pl-series");
  await expect(button(page, "Walking with Jesus")).toBeVisible();
  await expect(field).toHaveValue("");
  await button(page, "Walking with Jesus").click();
  await expect(field).toHaveValue("Walking with Jesus");
  await page.locator(".ps-plan-edit").getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(() => db.events.length).toBe(1);
  expect(db.events[0]).toMatchObject({ scope: "sermon.series", final_value: "Walking with Jesus", shown: "chip" });
  expect(errors).toEqual([]);
});

test("program: the usual person is first in the Who list, and the first Publish of a date records who led", async ({ page }) => {
  const { db, errors } = await start(page, "#program", [{ scope: "program.who", key: "opening prayer", value: "Ana Lee", times: 3 }]);
  const who = page.getByRole("combobox", { name: "Opening Prayer: who leads", exact: true });
  await page.waitForLoadState("networkidle");   // the saved program replaces the rows once it has loaded
  await who.focus();
  const list = page.getByRole("listbox", { name: "Opening Prayer: who leads choices" });
  await expect(list.locator(".ot-list-group")).toHaveText(["Usually", "Everyone"]);
  await expect(list.getByRole("option")).toHaveText(["Ana Lee", "Cara Ortiz", "Ben Tan"]);
  await list.getByRole("option", { name: "Ben Tan" }).click();
  await expect(who).toHaveValue("Ben Tan");
  expect(db.events).toEqual([]);
  const publish = page.getByRole("button", { name: /^(Publish|Update)/ }).first();
  await publish.click();
  await expect.poll(() => db.events.length).toBe(1);
  expect(db.events[0]).toMatchObject({ scope: "program.who", context_key: "opening prayer", final_value: "Ben Tan", suggested_value: null });
  await expect(publish).toBeEnabled();
  await expect(page.locator(".toast-stack span")).toHaveCount(0, { timeout: 10000 });   // the message covers the button
  await publish.click();
  await page.waitForTimeout(500);
  expect(db.events.length).toBe(1);
  expect(errors).toEqual([]);
});

test("program: publishing a date that was already published records nothing", async ({ page }) => {
  const { db } = await start(page, "#program", [], { published: ["2027-01-03"] });
  const who = page.getByRole("combobox", { name: "Opening Prayer: who leads", exact: true });
  await page.waitForLoadState("networkidle");
  await who.fill("Ben Tan");
  await page.getByRole("button", { name: /^(Publish|Update)/ }).first().click();
  await expect.poll(() => db.saved.some((x) => "items" in x)).toBe(true);
  await page.waitForTimeout(300);
  expect(db.events).toEqual([]);
});
