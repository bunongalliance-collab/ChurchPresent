import { expect, test, type Page } from "@playwright/test";

// The date box in the bar above the brochure. Signed in with a stand-in; the programs are kept in this test.
const CHURCH = "00000000-0000-0000-0000-00000000000a";
async function open(page: Page, theme = "light") {
  const user = { id: "00000000-0000-0000-0000-000000000001", email: "me@example.com", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  const rows = ["2099-01-04", "2099-01-11"].map((d, i) => ({ id: `p${i}`, service_date: d, title: "Sunday Service", updated_at: `v${i}`, updated_by: user.id, updated_by_email: user.email, owner_id: user.id, church_id: CHURCH, data: { date: d, coverKind: "Sunday Service", lines: { 0: [{ id: "a", level: 0, text: "Prelude" }] } } }));
  const saves: string[] = [];
  await page.addInitScript(({ user, theme }) => {
    localStorage.setItem("theme", theme);
    const session = JSON.stringify({ access_token: "x.eyJzdWIiOiJ4In0.x", refresh_token: "r", token_type: "bearer", expires_in: 1e6, expires_at: Math.floor(Date.now() / 1000) + 1e6, user });
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k: string) { return /^sb-.*-auth-token$/.test(k) ? session : get.call(this, k); };
  }, { user, theme });
  await page.route("**/auth/v1/**", (r) => r.fulfill({ json: user }));
  await page.route("**/rest/v1/**", (r) => {
    const q = r.request(), url = new URL(q.url()), single = /vnd\.pgrst\.object/.test(q.headers()["accept"] ?? "");
    if (url.pathname.endsWith("rpc/my_churches")) return r.fulfill({ json: [{ id: CHURCH, name: "Test Church", status: "active", role: "admin", join_code: null }] });
    if (url.pathname.endsWith("/programs")) {
      const row = rows.find((x) => `eq.${x.id}` === url.searchParams.get("id"));
      if (q.method() === "PATCH" && row) { Object.assign(row, q.postDataJSON(), { updated_at: `s${saves.length}` }); saves.push(row.service_date); }
      return r.fulfill({ json: row ? (single ? row : [row]) : rows });
    }
    return r.fulfill({ json: [] });
  });
  await page.goto("/#program");
  const bar = page.getByRole("region", { name: "Which program" });
  await expect(bar.getByLabel("Program date")).toHaveValue("2099-01-04", { timeout: 15_000 });
  return { bar, box: bar.getByLabel("Program date"), saves };
}

for (const theme of ["light", "dark"]) test(`the date is changed in the bar, saved, and shown in the brochure (${theme})`, async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const { bar, box, saves } = await open(page, theme);
  await box.fill("2098-12-30");
  await expect(page.getByLabel("Service date")).toHaveValue("2098-12-30");
  await expect.poll(() => saves.at(-1)).toBe("2098-12-30");
  await expect(bar.locator(".pgb-cur")).toContainText("30");
  await page.getByLabel("Service date").fill("2098-12-31");   // the brochure's own box still works
  await expect(box).toHaveValue("2098-12-31");
  const b = (await box.boundingBox())!;
  expect(b.x >= 0 && b.x + b.width <= page.viewportSize()!.width).toBe(true);
  expect(b.height).toBeGreaterThanOrEqual((await bar.locator(".pgb-cur").boundingBox())!.height);   // never smaller than the button beside it
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: test.info().outputPath("bar.png") });
  expect(errors).toEqual([]);
});

test("a date another program has is not used, and that program can be opened", async ({ page }) => {
  const { bar, box, saves } = await open(page);
  await box.fill("2099-01-11");
  await expect(bar.getByRole("alert")).toContainText("already a program");
  await page.screenshot({ path: test.info().outputPath("taken.png") });
  await expect(page.getByLabel("Service date")).toHaveValue("2099-01-04");
  await bar.getByRole("button", { name: /^Keep/ }).click();
  await expect(box).toHaveValue("2099-01-04");
  await box.fill("2099-01-11");
  await bar.getByRole("button", { name: "Open that program" }).click();
  await expect(bar.getByRole("alert")).toHaveCount(0);
  await expect(page.getByLabel("Service date")).toHaveValue("2099-01-11");
  expect(saves.filter((d) => d !== "2099-01-04")).toEqual([]);
});

test("a cleared or half-typed date changes nothing", async ({ page }) => {
  const { box, saves } = await open(page);
  await box.fill("");
  await box.fill("0020-01-05");
  await box.blur();
  await expect(box).toHaveValue("2099-01-04");
  await expect(page.getByLabel("Service date")).toHaveValue("2099-01-04");
  await page.waitForTimeout(2000);
  expect(saves.filter((d) => d !== "2099-01-04")).toEqual([]);
});
