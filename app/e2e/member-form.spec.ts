import { expect, test, type Page } from "@playwright/test";

// The member form behind a church's QR code (/member/#CODE), and the admin's side of it on the Members page. The database
// is answered here (needs any VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY); its own rules are in supabase/member-form.sql.

const ME = "00000000-0000-0000-0000-000000000001", CHURCH = "00000000-0000-0000-0000-00000000000a", CODE = "K7MP4XWQ";
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

// ---------- The form ----------
async function openForm(page: Page, opts: { code?: string; fail?: string; down?: boolean } = {}) {
  const got: Record<string, unknown>[] = [], state = { fail: opts.fail ?? "", down: !!opts.down };
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/rest/v1/rpc/**", (r) => {
    if (state.down) return r.abort();
    const body = r.request().postDataJSON();
    if (r.request().url().includes("member_form")) return r.fulfill({ json: body.form_code === CODE ? "Test Church" : null });
    if (state.fail) return r.fulfill({ status: 400, json: { message: state.fail } });
    got.push(body);
    return r.fulfill({ status: 204 });
  });
  await page.goto(`/member/#${opts.code ?? CODE}`);
  return { got, state, errors };
}

test("someone sends their information, then a child with the same address", async ({ page }) => {
  const { got, errors } = await openForm(page);
  await expect(page.getByText("Test Church", { exact: true })).toBeVisible();
  const send = page.getByRole("button", { name: "Send to the church" });
  await send.click();
  await expect(page.getByText("Type the name first.")).toBeVisible();
  await expect(page.getByLabel("Full name")).toBeFocused();
  await page.getByLabel("Full name").fill("Hạnh Example");
  await expect(page.getByText("Type the name first.")).toHaveCount(0);
  await page.getByLabel("Phone").fill("555 010 0107");
  await page.getByLabel("Month").selectOption("February");
  await page.getByLabel("Day").fill("30");
  await send.click();
  await expect(page.getByText("Choose a month and a day that exist.")).toBeVisible();
  await expect(page.getByLabel("Phone")).toHaveValue("555 010 0107");
  await page.getByLabel("Day").fill("28");
  await page.getByLabel("Address").fill("12 Example Street");
  await send.click();
  await expect(page.getByRole("heading", { name: "Thank you, Hạnh Example" })).toBeVisible();
  await page.getByRole("button", { name: "Add someone in my family" }).click();
  await expect(page.getByText("Same home as Hạnh Example")).toBeVisible();
  await expect(page.getByLabel("Phone")).toHaveValue("");
  await expect(page.getByLabel("Address")).toHaveValue("12 Example Street");
  await page.getByLabel("Full name").fill("Lan Example");
  await page.getByLabel("Visiting").check();
  await send.click();
  await expect(page.getByRole("heading", { name: "Thank you, Lan Example" })).toBeVisible();
  expect(got).toHaveLength(2);
  expect(got[0]).toMatchObject({ form_code: CODE, p_name: "Hạnh Example", p_birthday: "--02-28", p_visitor: false });
  expect(got[1]).toMatchObject({ p_name: "Lan Example", p_birthday: null, p_visitor: true, p_family: got[0].p_family });
  expect(got[1].sub_id).not.toBe(got[0].sub_id);
  // Nothing typed stays on the phone, and the prayer form's id is not used
  const kept = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(kept).not.toContain("Example");
  expect(kept).not.toContain("prayerDevice");
  expect(errors).toEqual([]);
});

test("a failed send keeps the words, and sending again uses the same entry", async ({ page, context }) => {
  const { got, state } = await openForm(page);
  await page.getByLabel("Full name").fill("Anna Sample");
  const send = page.getByRole("button", { name: "Send to the church" }), alert = page.getByRole("alert");
  await context.setOffline(true);
  await send.click();
  await expect(alert).toContainText("You're offline");
  await context.setOffline(false);
  const ids: string[] = [];
  page.on("request", (r) => { if (r.url().includes("send_member_info")) ids.push(r.postDataJSON().sub_id); });
  for (const [fail, words] of [["send_limit", "Please try again later"], ["form_closed", "This form isn't open"], ["boom", "It didn't send"]]) {
    state.fail = fail;
    await send.click();
    await expect(alert).toContainText(words);
  }
  await expect(page.getByLabel("Full name")).toHaveValue("Anna Sample");
  state.fail = "";
  await send.click();
  await expect(page.getByRole("heading", { name: "Thank you, Anna Sample" })).toBeVisible();
  expect(got).toHaveLength(1);
  expect(new Set(ids).size).toBe(1);
});

test("a wrong code says so, and no connection offers another try", async ({ page }) => {
  const { state } = await openForm(page, { code: "OLDCQDE2" });
  await expect(page.getByText("This form isn't open. Ask the church for the new code.")).toBeVisible();
  await expect(page.getByLabel("Full name")).toHaveCount(0);
  state.down = true;
  await page.goto("about:blank");
  await page.goto(`/member/#${CODE}`);
  await expect(page.getByText("The form didn't open.")).toBeVisible();
  state.down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByLabel("Full name")).toBeVisible();
});

test("the form is in Vietnamese too, fits the phone and is easy to tap, in light and dark", async ({ page }) => {
  await openForm(page);
  await page.getByRole("button", { name: "Tiếng Việt" }).click();
  await expect(page.getByRole("heading", { name: "Thông tin của bạn" })).toBeVisible();
  await expect(page.getByLabel("Tháng").locator("option").nth(3)).toHaveText("Tháng 3");
  // No English left on the page
  expect(await page.locator("main").innerText()).not.toMatch(/\b(the|name|phone|address|send|church they)\b/i);
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    const small = await page.locator("button, input:not([type=radio]), select, textarea, .mf-two label").evaluateAll((els) => els.filter((e) => Math.round(e.getBoundingClientRect().height) < 44 || parseFloat(getComputedStyle(e).fontSize) < (e.matches("button") ? 12 : 16)).map((e) => e.outerHTML.slice(0, 80)));
    expect(small).toEqual([]);
    await noSideScroll(page);
  }
  // The page scrolls to the Send button
  await page.getByRole("button", { name: "Gửi cho hội thánh" }).scrollIntoViewIfNeeded();
  await expect(page.getByRole("button", { name: "Gửi cho hội thánh" })).toBeInViewport();
});

// ---------- The admin's side ----------
type Row = Record<string, unknown> & { id: string; name: string };
const member = (id: string, name: string, more: Partial<Row> = {}): Row => ({ id, church_id: CHURCH, name, status: "Member", phone: "", email: "", birthday: null, joined: null, address: "", groups: [], household_id: null, has_photo: false, notes: "", ...more });
const sub = (id: string, name: string, more: Partial<Row> = {}): Row => ({ id, church_id: CHURCH, name, phone: "", email: "", birthday: null, address: "", status: "Member", family: null, relative_id: null, created_at: `2026-12-27T15:0${id.slice(1)}:00Z`, ...more });

async function openMembers(page: Page, who: "admin" | "pastor", opts: { missing?: boolean; code?: string | null; none?: boolean } = {}) {
  const db = {
    code: opts.code === undefined ? CODE : opts.code,
    member_profiles: [
      member("m1", "Anna Sample", { phone: "(555) 010-0101", email: "anna@example.com", birthday: "--03-14", groups: ["Choir"], status: "Elder" }),
      member("m3", "Đức Example"),
    ],
    member_submissions: opts.none ? [] : [
      sub("s1", "Anna sample", { phone: "555 010 0177", email: "ANNA@example.com", birthday: "1990-03-14", address: "12 Example Street", family: "f1" }),
      sub("s2", "Lan Sample", { birthday: "2016-08-02", address: "12 Example Street", family: "f1" }),
      sub("s3", "Duc Example", { status: "Visitor", phone: "555 010 0140" }),
    ],
    asked: [] as string[],
  };
  const user = { id: ME, email: "me@example.com", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  await page.addInitScript((u) => {
    const session = JSON.stringify({ access_token: "x.eyJzdWIiOiJ4In0.x", refresh_token: "r", token_type: "bearer", expires_in: 1e6, expires_at: Math.floor(Date.now() / 1000) + 1e6, user: u });
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k: string) { return /^sb-.*-auth-token$/.test(k) ? session : get.call(this, k); };
  }, user);
  await page.route("**/auth/v1/**", (r) => r.fulfill({ json: user }));
  await page.route("**/api/visit", (r) => r.fulfill({ status: 204 }));
  await page.route("**/rest/v1/**", async (r) => {
    const req = r.request(), url = new URL(req.url()), what = url.pathname.split("/rest/v1/")[1], how = req.method();
    if (what === "rpc/my_churches") return r.fulfill({ json: [{ id: CHURCH, name: "Test Church", status: "active", role: who === "admin" ? "admin" : "editor", join_code: null }] });
    if (what === "church_members") return r.fulfill({ json: [{ user_id: ME, is_pastor: who === "pastor" }] });
    if (what.startsWith("member_")) db.asked.push(what);
    if (what === "member_forms") {
      if (opts.missing) return r.fulfill({ status: 404, json: { message: "Could not find the table 'public.member_forms' in the schema cache" } });
      if (how === "POST") db.code = req.postDataJSON().code;
      if (how === "DELETE") db.code = null;
      return r.fulfill({ json: how === "GET" && db.code ? [{ code: db.code }] : [] });
    }
    if (what !== "member_profiles" && what !== "member_submissions") return r.fulfill({ json: what.startsWith("rpc/") ? null : [] });
    if (opts.missing && what === "member_submissions") return r.fulfill({ status: 404, json: { message: "Could not find the table 'public.member_submissions' in the schema cache" } });
    const is = (k: string) => url.searchParams.get(k)?.replace(/^eq\./, "");
    const hit = db[what].filter((x) => (!is("id") || (url.searchParams.get("id")!.startsWith("neq.") ? x.id !== is("id")!.replace("neq.", "") : x.id === is("id"))) && (!is("family") || x.family === is("family")));
    if (how === "HEAD") return r.fulfill({ status: 200, headers: { "content-range": `*/${hit.length}`, "access-control-expose-headers": "content-range" } });
    if (how === "DELETE") db[what] = db[what].filter((x) => !hit.includes(x));
    if (how === "PATCH") hit.forEach((x) => Object.assign(x, req.postDataJSON()));
    if (how === "POST") db[what].push(req.postDataJSON());
    return r.fulfill({ json: hit });
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/#members");
  return { db, errors };
}
const review = (page: Page) => page.getByRole("region", { name: "Review" });
const tabCount = (page: Page) => page.locator('.tn-tabs a[href="#members"] .tn-count');

test("an admin updates one person, adds their child to the household and discards the last", async ({ page, isMobile }) => {
  const { db, errors } = await openMembers(page, "admin");
  await expect(page.getByText("3 people sent their information.")).toBeVisible();
  if (!isMobile) await expect(tabCount(page)).toHaveText("3");
  await noSideScroll(page);
  await page.getByRole("button", { name: "Review" }).click();

  // Anna is in the list: the change shows the old value, and what is the same stays as the list has it
  await expect(page.getByLabel("Update Anna Sample")).toBeChecked();
  await expect(page.getByRole("textbox", { name: "Phone" })).toHaveValue("555 010 0177");
  await expect(review(page)).toContainText("Now in the list: (555) 010-0101");
  await expect(review(page)).toContainText("Now in the list: March 14");
  await expect(page.getByRole("textbox", { name: "Email" })).toHaveValue("anna@example.com");
  await expect(page.getByLabel("Name (required)")).toHaveValue("Anna Sample");
  await expect(page.getByLabel("Status")).toHaveValue("Elder");
  await noSideScroll(page);
  await page.getByRole("button", { name: "Save changes" }).click();

  // Lan came with Anna: new, and offered the same household
  await expect(page.getByRole("heading", { name: "Lan Sample" })).toBeVisible();
  await expect(page.getByLabel("Same household as")).toHaveValue("m1");
  await page.getByRole("button", { name: "Add member" }).click();

  // Duc may be Đức: asked, not assumed
  await expect(page.getByRole("heading", { name: "Duc Example" })).toBeVisible();
  await expect(page.getByLabel("Add as a new person")).toBeChecked();
  await page.getByLabel("Update Đức Example").check();
  await expect(page.getByLabel("Name (required)")).toHaveValue("Đức Example");
  await page.getByRole("button", { name: "Discard" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Discard" }).click();
  await expect(page.getByRole("heading", { name: "All checked" })).toBeVisible();
  await expect(tabCount(page)).toHaveCount(0);

  const [anna, duc, lan] = db.member_profiles;
  expect(anna).toMatchObject({ name: "Anna Sample", status: "Elder", phone: "555 010 0177", birthday: "1990-03-14", address: "12 Example Street", groups: ["Choir"] });
  expect(duc.phone).toBe("");
  expect(lan).toMatchObject({ name: "Lan Sample", birthday: "2016-08-02", household_id: anna.household_id });
  expect(lan.household_id).toBeTruthy();
  expect(db.member_submissions).toEqual([]);
  await page.getByRole("button", { name: "Back to members" }).click();
  await expect(page.getByText("3 people", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("someone another admin already checked is not saved twice, and typed changes are not lost by accident", async ({ page }) => {
  const { db } = await openMembers(page, "admin");
  await page.getByRole("button", { name: "Review" }).click();
  await page.getByLabel("Notes").fill("Call after 6");
  await page.getByRole("button", { name: "Back to members" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByLabel("Notes")).toHaveValue("Call after 6");
  db.member_submissions = db.member_submissions.slice(1);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Another admin already checked Anna sample.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Lan Sample" })).toBeVisible();
  expect(db.member_profiles[0].phone).toBe("(555) 010-0101");
  // Nothing was typed for Lan, so leaving asks nothing
  await page.getByRole("button", { name: "Back to members" }).click();
  await expect(page.getByText("2 people sent their information.")).toBeVisible();
});

test("the QR code is turned on, replaced and turned off", async ({ page, isMobile }) => {
  const { db, errors } = await openMembers(page, "admin", { code: null, none: true });
  await page.getByRole("button", { name: "QR code" }).click();
  await page.getByRole("button", { name: "Turn on" }).click();
  const qr = page.getByRole("img", { name: "QR code that opens the member form" });
  await expect(qr).toBeVisible();
  expect(db.code).toMatch(/^[A-Z2-9]{8}$/);
  expect((await qr.boundingBox())!.width).toBeGreaterThanOrEqual(240);
  await noSideScroll(page);
  const old = db.code;
  await page.getByRole("button", { name: "Make a new code" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Make a new code" }).click();
  await expect(page.getByText("New code made.")).toBeVisible();
  expect(db.code).not.toBe(old);
  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save picture" }).click();
  expect((await file).suggestedFilename()).toBe("member-form-qr-code.png");
  const small = await page.locator(".mb-import button").evaluateAll((els, m) => els.filter((e) => Math.round(e.getBoundingClientRect().height) < (m ? 40 : 32)).length, isMobile);
  expect(small).toBe(0);
  await page.getByRole("button", { name: "Turn off" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Turn off" }).click();
  await expect(page.getByRole("button", { name: "Turn on" })).toBeVisible();
  expect(db.code).toBeNull();
  expect(errors).toEqual([]);
});

test("the printed sheet is one page, alone on the paper", async ({ page, isMobile }) => {
  test.skip(isMobile, "the paper is the same on every device");
  await openMembers(page, "admin");
  await page.evaluate(() => { window.print = () => { document.body.dataset.printed = "1"; }; });
  await page.getByRole("button", { name: "QR code" }).click();
  await page.getByRole("button", { name: "Print the sheet" }).click();
  await expect(page.locator("body[data-printed]")).toHaveCount(1);
  const pdf = await page.pdf({ preferCSSPageSize: true });
  expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".mb-print")).toBeVisible();
  await expect(page.locator(".mb-print")).toContainText("Test Church");
  await expect(page.locator(".tn-top")).toBeHidden();
  // White paper in dark mode too, margins included
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
});

test("a pastor sees nothing new, and an app without the SQL works as before", async ({ page }) => {
  const { db } = await openMembers(page, "pastor");
  await expect(page.getByRole("list", { name: "Members" }).getByRole("button")).toHaveCount(2);
  for (const name of ["QR code", "Review"]) await expect(page.getByRole("button", { name })).toHaveCount(0);
  expect(db.asked).not.toContain("member_submissions");
  await page.unrouteAll();
  await openMembers(page, "admin", { missing: true });
  await page.reload();
  await expect(page.getByText("2 people", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Review" })).toHaveCount(0);
  await page.getByRole("button", { name: "QR code" }).click();
  await expect(page.getByRole("alert")).toContainText("Run supabase/member-form.sql");
});
