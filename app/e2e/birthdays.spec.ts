import { expect, test, type Page } from "@playwright/test";

// The birthday slide: its switch and list on the Program page, and its entry on Service Slides. Sign-in and database
// are stood in for, so no real birthdays are read. Who may read them is decided by supabase/members.sql, not tested here.

const ME = "00000000-0000-0000-0000-000000000001", CHURCH = "00000000-0000-0000-0000-00000000000a";
const DATE = "2026-12-27", OFF = { birthdays: false };
const LINES = { 0: [{ id: "a", level: 0, text: "Announcements" }, { id: "b", level: 0, text: "Closing Prayer" }] };
const born = (id: string, name: string, birthday: string, status = "Member") => ({ id, name, birthday, status });
const PEOPLE = [born("m1", "Anna Sample", "2017-12-23"), born("m2", "Ben Sample", "--12-27"), born("m3", "Old Sample", "1950-12-24", "Inactive"), born("m4", "June Sample", "1990-06-01")];

async function start(page: Page, hash: string, opts: { who?: "admin" | "editor"; people?: object[]; fail?: boolean; draft?: object } = {}) {
  const db = { fail: !!opts.fail, data: { date: DATE, lines: LINES, birthdays: true, ...opts.draft } as Record<string, unknown>, saved: null as Record<string, unknown> | null };
  const user = { id: ME, email: "me@example.com", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  await page.addInitScript(([u, draft, owner]) => {
    const session = JSON.stringify({ access_token: "x.eyJzdWIiOiJ4In0.x", refresh_token: "r", token_type: "bearer", expires_in: 1e6, expires_at: Math.floor(Date.now() / 1000) + 1e6, user: u });
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k: string) { return /^sb-.*-auth-token$/.test(k) ? session : get.call(this, k); };
    if (!sessionStorage.getItem("seeded")) {
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem("app.account", (u as { id: string }).id);
      localStorage.setItem("serviceProgramDraft5", JSON.stringify(draft));
      localStorage.setItem("programDraftOwner", owner as string);
    }
  }, [user, db.data, `${ME}/${CHURCH}`] as const);
  await page.route("**/auth/v1/**", (r) => r.fulfill({ json: user }));
  await page.route("**/api/visit", (r) => r.fulfill({ status: 204 }));
  await page.route("**/rest/v1/**", async (r) => {
    const req = r.request(), what = new URL(req.url()).pathname.split("/rest/v1/")[1];
    const one = /vnd\.pgrst\.object/.test(req.headers()["accept"] ?? "");
    if (what === "rpc/my_churches") return r.fulfill({ json: [{ id: CHURCH, name: "Test Church", status: "active", role: opts.who ?? "admin", join_code: null }] });
    if (what === "church_members") return r.fulfill({ json: [{ user_id: ME, is_pastor: false }] });
    if (what === "programs") {
      if (req.method() === "PATCH") { db.saved = req.postDataJSON().data; db.data = db.saved!; }
      const row = { id: "p1", service_date: db.data.date, title: "Sunday Service", updated_at: "2026-12-20T09:00:00Z", updated_by: ME, updated_by_email: "", owner_id: ME, church_id: CHURCH, data: db.data };
      return r.fulfill({ json: one ? row : [row] });
    }
    if (what === "member_profiles") return db.fail ? r.fulfill({ status: 400, json: { message: "Something broke" } }) : r.fulfill({ json: opts.who === "editor" ? [] : opts.people ?? PEOPLE });
    return r.fulfill({ json: what.startsWith("rpc/") ? null : [] });
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`/${hash}`);
  return { db, errors };
}
const toggle = (page: Page) => page.getByRole("checkbox", { name: "Birthday slide" });
const list = (page: Page) => page.getByRole("group", { name: "Birthdays this week" });
const order = (page: Page) => page.getByRole("complementary", { name: "Program order" });
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test("off by default; on lists the week, and unticking is saved without names", async ({ page }) => {
  const { db, errors } = await start(page, "#program", { draft: OFF });
  await expect(page.locator(".pgb")).toContainText(/saved/i);   // the church's program has loaded into the page
  await expect(toggle(page)).not.toBeChecked();
  await expect(list(page)).toHaveCount(0);
  await toggle(page).click();
  await expect(list(page)).toContainText("December 21–27");
  await expect(list(page).getByRole("checkbox")).toHaveCount(2);   // not Inactive, not June
  await expect(list(page)).toContainText("Anna Sample December 23 · turned 9");
  await list(page).getByRole("checkbox", { name: /Ben Sample/ }).click();
  await expect(list(page).getByRole("checkbox", { name: /Ben Sample/ })).not.toBeChecked();
  await expect.poll(() => db.saved?.birthdaysSkip).toEqual({ date: DATE, ids: ["m2"] });
  expect(db.saved!.birthdays).toBe(true);
  expect(JSON.stringify(db.saved)).not.toMatch(/Anna Sample|Ben Sample/);
  await noSideScroll(page);
  expect(errors).toEqual([]);
});

test("Service Slides shows the entry after Announcements, without the unticked person", async ({ page }) => {
  const { errors } = await start(page, "#service", { draft: { birthdaysSkip: { date: DATE, ids: ["m2"] } } });
  await expect(order(page).locator(".ss-item-name")).toHaveText(["Welcome", "Announcements", "Birthdays", "Closing Prayer"]);
  const entry = order(page).getByRole("button", { name: /^Birthdays/ });
  await expect(entry).toContainText("December 21–27");
  await expect(entry).not.toContainText("Anna");
  await entry.click();
  const slide = page.locator(".ss-stagewrap .stage");
  await expect(slide).toContainText("Happy Birthday");
  await expect(slide).toContainText("Anna Sample");
  await expect(slide).not.toContainText("Ben Sample");
  await noSideScroll(page);
  expect(errors).toEqual([]);
});

test("Start service puts the birthday slide in the deck", async ({ page }) => {
  await start(page, "#program");
  await expect(list(page).getByRole("checkbox")).toHaveCount(2);
  await page.getByRole("button", { name: "Start service" }).first().click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("lyricsDeck") ?? "")).toContain("Happy Birthday");
  const deck = JSON.parse(await page.evaluate(() => localStorage.getItem("lyricsDeck")!));
  const item = deck.outline.find((o: { item: string }) => o.item === "Birthdays");
  expect(item).toMatchObject({ detail: "December 21–27", count: 1 });
  expect(JSON.stringify(deck.outline)).not.toContain("Sample");   // the lower third reads the outline
});

test("an editor is told who can see birthdays, and gets no slide", async ({ page }) => {
  await start(page, "#program", { who: "editor" });
  await expect(list(page)).toContainText("Only admins and pastors can see birthdays");
  await page.goto("/#service");
  await expect(order(page).locator(".ss-item-name")).toHaveText(["Welcome", "Announcements", "Closing Prayer"]);
  await page.locator(".ss-warnlink:visible").first().click();
  await expect(page.getByRole("list", { name: "Things to check" })).toContainText("Birthdays: Only admins and pastors");
});

test("no birthdays that week says so, with no slide and no warning", async ({ page }) => {
  await start(page, "#program", { people: [PEOPLE[3]] });
  await expect(list(page)).toContainText("No birthdays December 21–27.");
  await page.goto("/#service");
  await expect(order(page).locator(".ss-item-name")).toHaveText(["Welcome", "Announcements", "Closing Prayer"]);
  await expect(page.locator(".ss-warnlink")).toHaveCount(0);
});

test("a failed load says so, and Try again brings the list", async ({ page }) => {
  const { db } = await start(page, "#program", { fail: true });
  await expect(list(page).getByRole("alert")).toContainText("Something broke");
  db.fail = false;
  await list(page).getByRole("button", { name: "Try again" }).click();
  await expect(list(page).getByRole("checkbox")).toHaveCount(2);
});
