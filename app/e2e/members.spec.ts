import { expect, test, type Page } from "@playwright/test";

// The Members page, with a stand-in for the database and the sign-in (needs any VITE_SUPABASE_URL and
// VITE_SUPABASE_ANON_KEY; every request is answered here, so the real database is never touched).
// The real rules on who may read are in supabase/members.sql and are not tested here.

const ME = "00000000-0000-0000-0000-000000000001", CHURCH = "00000000-0000-0000-0000-00000000000a";
type Row = Record<string, unknown> & { id: string; name: string };
const row = (id: string, name: string, more: Partial<Row> = {}): Row => ({ id, church_id: CHURCH, name, status: "Member", phone: "", email: "", birthday: null, joined: null, address: "", groups: [], household_id: null, has_photo: false, notes: "", ...more });

async function start(page: Page, who: "admin" | "pastor" | "editor", opts: { missing?: boolean; empty?: boolean } = {}) {
  const db = { rows: opts.empty ? [] : [
    row("m1", "Anna Sample", { phone: "(555) 010-0101", email: "anna@example.com", birthday: "--03-14", groups: ["Choir", "Youth"], household_id: "h1", joined: "2019-06-02" }),
    row("m2", "Ben Sample", { phone: "(555) 010-0102", household_id: "h1", groups: ["Ushers"] }),
    row("m3", "Đức Example", { status: "Visitor" }),
  ], photos: 0, failSave: false };
  const user = { id: ME, email: "me@example.com", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  await page.addInitScript((u) => {
    const session = JSON.stringify({ access_token: "x.eyJzdWIiOiJ4In0.x", refresh_token: "r", token_type: "bearer", expires_in: 1e6, expires_at: Math.floor(Date.now() / 1000) + 1e6, user: u });
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k: string) { return /^sb-.*-auth-token$/.test(k) ? session : get.call(this, k); };
  }, user);
  await page.route("**/auth/v1/**", (r) => r.fulfill({ json: user }));
  await page.route("**/api/visit", (r) => r.fulfill({ status: 204 }));
  await page.route("**/storage/v1/**", (r) => {
    if (/\/sign\//.test(r.request().url())) return r.fulfill({ json: { signedURL: "/object/sign/x?token=t" } });
    db.photos++;
    return r.fulfill({ json: { Key: "x", Id: "x" } });
  });
  await page.route("**/rest/v1/**", async (r) => {
    const req = r.request(), url = new URL(req.url()), what = url.pathname.split("/rest/v1/")[1];
    if (what === "rpc/my_churches") return r.fulfill({ json: [{ id: CHURCH, name: "Test Church", status: "active", role: who === "admin" ? "admin" : "editor", join_code: null }] });
    if (what === "church_members") return r.fulfill({ json: [{ user_id: ME, is_pastor: who === "pastor" }] });
    if (what !== "member_profiles") return r.fulfill({ json: what.startsWith("rpc/") ? null : [] });
    if (opts.missing) return r.fulfill({ status: 404, json: { message: "Could not find the table 'public.member_profiles' in the schema cache" } });
    const id = url.searchParams.get("id")?.replace(/^eq\./, ""), hit = db.rows.filter((x) => x.id === id);
    if (req.method() === "GET") return r.fulfill({ json: db.rows });
    if (db.failSave) return r.fulfill({ status: 500, json: { message: "Something broke" } });
    if (req.method() === "DELETE") db.rows = db.rows.filter((x) => x.id !== id);
    if (req.method() === "PATCH") hit.forEach((x) => Object.assign(x, req.postDataJSON()));
    if (req.method() === "POST") db.rows.push(...[req.postDataJSON()].flat().map((x: Row, i: number) => ({ ...row(`n${db.rows.length + i}`, ""), ...x })));
    return r.fulfill({ status: 200, json: hit.map((x) => ({ id: x.id })) });
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/#members");
  return { db, errors };
}
const list = (page: Page) => page.getByRole("list", { name: "Members" });
const detail = (page: Page) => page.getByRole("region", { name: "Member", exact: true });
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test("an admin finds someone and moves to their family", async ({ page, isMobile }) => {
  const { errors } = await start(page, "admin");
  await expect(page.getByText("3 people")).toBeVisible();
  await page.getByLabel("Search members").fill("5550100102");
  await expect(list(page).getByRole("button")).toHaveCount(1);
  await page.getByLabel("Search members").fill("");
  await page.getByLabel("Group").selectOption("Choir");
  await expect(list(page).getByRole("button")).toHaveCount(1);
  await page.getByLabel("Group").selectOption("");
  await list(page).getByRole("button", { name: /Anna Sample/ }).click();
  await expect(detail(page)).toContainText("March 14");
  await expect(detail(page)).toContainText("June 2, 2019");
  if (isMobile) await expect(list(page)).toBeHidden();
  await detail(page).getByRole("button", { name: "Ben Sample" }).click();
  await expect(detail(page).getByRole("heading", { name: "Ben Sample" })).toBeVisible();
  await noSideScroll(page);
  if (isMobile) { await page.getByRole("button", { name: "All members" }).click(); await expect(list(page)).toBeVisible(); }
  expect(errors).toEqual([]);
});

test("adding someone keeps the words when saving fails, then links the household and saves the photo", async ({ page }) => {
  const { db, errors } = await start(page, "admin");
  await page.getByRole("button", { name: "Add member" }).click();
  await page.getByLabel("Name (required)").fill("Hạnh Example");
  await page.getByLabel("Birth month").selectOption("February");
  await page.getByLabel("Birth day").fill("30");
  await page.getByLabel("Groups").fill("Choir, Prayer team");
  await page.getByLabel("Same household as").selectOption("Đức Example");
  const save = page.locator("form").getByRole("button", { name: "Add member" });
  await save.click();
  await expect(page.getByRole("alert")).toContainText("day that exist");
  await page.getByLabel("Birth day").fill("28");
  await page.getByLabel("Photo").setInputFiles({ name: "p.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") });
  db.failSave = true;
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Something broke");
  await expect(page.getByLabel("Name (required)")).toHaveValue("Hạnh Example");
  db.failSave = false;
  await save.click();
  await expect(detail(page).getByRole("heading", { name: "Hạnh Example" })).toBeVisible();
  const added = db.rows.find((r) => r.name === "Hạnh Example")!;
  expect(added).toMatchObject({ birthday: "--02-28", groups: ["Choir", "Prayer team"], has_photo: true });
  expect(added.household_id).toBeTruthy();
  expect(db.rows.find((r) => r.id === "m3")!.household_id).toBe(added.household_id);
  expect(db.photos).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test("editing asks before losing changes, and delete asks first", async ({ page }) => {
  const { db } = await start(page, "admin");
  await list(page).getByRole("button", { name: /Anna Sample/ }).click();
  await detail(page).getByRole("button", { name: "Edit" }).click();
  await expect(page.getByLabel("Birth month")).toHaveValue("03");
  await expect(page.getByLabel("Same household as")).toHaveValue("m2");
  await page.getByLabel("Notes").fill("Call after 6");
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByLabel("Notes")).toHaveValue("Call after 6");
  // The navbar asks too
  await page.evaluate(() => document.querySelector<HTMLAnchorElement>('a[href="#team"]')!.click());
  await page.getByRole("dialog").getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByLabel("Notes")).toHaveValue("Call after 6");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(detail(page)).toContainText("Call after 6");
  expect(db.rows[0]).toMatchObject({ notes: "Call after 6", household_id: "h1", birthday: "--03-14" });
  await detail(page).getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  expect(db.rows).toHaveLength(3);
  await detail(page).getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("2 people")).toBeVisible();
  expect(db.rows.map((r) => r.name)).toEqual(["Ben Sample", "Đức Example"]);
});

test("a CSV is matched, checked and added", async ({ page }) => {
  const { db, errors } = await start(page, "admin");
  const csv = "Full Name,Cell,DOB,Family,T-shirt\nAnna Sample,5550100101,3/14,Sample,M\nElla Lee,5550100107,7/1/2001,Lee,S\nPhúc Lee,,spring 1960,Lee,L\n,5,,,\n";
  await page.getByLabel("CSV file").setInputFiles({ name: "members.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByText("members.csv has 4 people.")).toBeVisible();
  await expect(page.getByLabel("Add Anna Sample")).not.toBeChecked();
  await expect(page.getByLabel("Add row 4")).toBeDisabled();
  await expect(page.getByText("Birthday “spring 1960” goes to notes")).toBeVisible();
  await noSideScroll(page);
  await page.getByLabel("T-shirt").selectOption("Notes");
  await page.getByRole("button", { name: "Import 2 members" }).click();
  await expect(page.getByText("5 people")).toBeVisible();
  const [ella, phuc] = db.rows.slice(-2);
  expect(ella).toMatchObject({ name: "Ella Lee", birthday: "2001-07-01", notes: "S" });
  expect(phuc.notes).toBe("L\nDOB: spring 1960");
  expect(phuc.household_id).toBe(ella.household_id);
  expect(errors).toEqual([]);
});

test("a pastor can look but not change anything", async ({ page }) => {
  await start(page, "pastor");
  await list(page).getByRole("button", { name: /Anna Sample/ }).click();
  await expect(detail(page)).toContainText("(555) 010-0101");
  for (const name of ["Edit", "Delete", "Add member", "Import CSV"]) await expect(page.getByRole("button", { name })).toHaveCount(0);
});

test("an editor sees neither the tab nor the people", async ({ page }) => {
  await start(page, "editor");
  await expect(page.getByText("Only this church's admins and pastors can see members.")).toBeVisible();
  await expect(page.locator('.tn-tabs a[href="#members"]')).toHaveCount(0);
});

test("it says what to do when the database file isn't run, and when there is no one yet", async ({ page }) => {
  await start(page, "admin", { missing: true });
  await expect(page.getByRole("alert")).toContainText("Run supabase/members.sql");
  await page.unrouteAll();
  await start(page, "admin", { empty: true });
  await page.reload();
  await expect(page.getByText("No members yet.")).toBeVisible();
});

test("fields and buttons are big enough, in light and dark", async ({ page, isMobile }) => {
  await start(page, "admin");
  await page.getByRole("button", { name: "Add member" }).click();
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    const small = await page.locator(".mb-form :is(input:not([type=file]), select)").evaluateAll((els, m) => els.filter((e) => Math.round(e.getBoundingClientRect().height) < (m ? 44 : 32) || (m && parseFloat(getComputedStyle(e).fontSize) < 16)).length, isMobile);
    expect(small).toBe(0);
    await noSideScroll(page);
  }
});

test("the Live page suggests member names for the custom title", async ({ page, isMobile }) => {
  await start(page, "admin");
  await page.goto("/#live");
  await expect(page.locator("#rc-member-names option")).toHaveCount(3);
  if (isMobile) await page.getByRole("radio", { name: "Type my own" }).click();
  await expect(page.locator("#rc-custom-title")).toHaveAttribute("list", "rc-member-names");
});

test("typing that isn't saved can be left on purpose", async ({ page }) => {
  await start(page, "admin");
  await page.getByRole("button", { name: "Add member" }).click();
  await page.getByLabel("Name (required)").fill("Draft");
  await page.evaluate(() => document.querySelector<HTMLAnchorElement>('a[href="#team"]')!.click());
  await page.getByRole("dialog").getByRole("button", { name: "Leave them" }).click();
  await expect(page).toHaveURL(/#team$/);
});
