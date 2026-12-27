import { expect, test, type Page } from "@playwright/test";
import { pickSlate } from "./pick-slate";
import { stubPrograms } from "./program-stub";

// NauBrah Live (/live/): the Live page as its own installable app. The sign-in and the churches are answered here
// (needs any VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY).
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

const CHURCHES = ["Example Church", "Second Example"].map((name, i) => ({ id: `00000000-0000-0000-0000-00000000000${i}`, name, status: "active", role: "admin", join_code: null }));

async function open(page: Page, signedIn: boolean, url = "/live/") {
  const user = { id: "00000000-0000-0000-0000-000000000009", email: "me@example.com", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  await page.addInitScript((u) => {
    if (!u) return;
    const session = JSON.stringify({ access_token: "x.eyJzdWIiOiJ4In0.x", refresh_token: "r", token_type: "bearer", expires_in: 1e6, expires_at: Math.floor(Date.now() / 1000) + 1e6, user: u });
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k: string) { return /^sb-.*-auth-token$/.test(k) ? session : get.call(this, k); };
  }, signedIn ? user : null);
  await page.route("**/rest/v1/**", (r) => {
    const what = new URL(r.request().url()).pathname.split("/rest/v1/")[1];
    return r.fulfill({ json: what === "rpc/my_churches" ? CHURCHES : what.startsWith("rpc/") ? null : [] });
  });
  await page.route("**/auth/v1/**", (r) => r.fulfill({ json: user }));
  await stubPrograms(page);
  await page.goto(url);
}
const live = (page: Page) => expect(page.locator(".rc-dock")).toBeVisible({ timeout: 20000 });
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 860;

test("opens straight to Live, with its own name, icon and address", async ({ page, request }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await open(page, false);
  await live(page);
  await expect(page).toHaveTitle("NauBrah Live");
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
  const m = await (await request.get((await page.locator('link[rel="manifest"]').getAttribute("href"))!)).json();
  expect(m).toMatchObject({ name: "NauBrah Live", short_name: "Live", id: "/live/", start_url: "/live/", scope: "/live/", display: "standalone" });
  for (const src of [...m.icons.map((i: { src: string }) => i.src), await page.locator('link[rel="apple-touch-icon"]').getAttribute("href")]) {
    expect((await request.get(src)).headers()["content-type"], src).toContain("image/png");
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("the menu shows only churches, the account and the full app", async ({ page, context }) => {
  await open(page, true);
  await live(page);
  await expect(page.locator(".tn-tabs")).toHaveCount(0);
  if (isPhone(page)) {
    await page.getByRole("button", { name: "Open pages menu" }).click();
    const sheet = page.locator(".tn-sheet");
    await expect(sheet.getByRole("link")).toHaveCount(1);
    await expect(sheet.getByRole("button", { name: "Sign out" })).toBeInViewport();
    await sheet.getByRole("button", { name: "Second Example" }).click();
    await expect(sheet.getByRole("button", { name: "Second Example" })).toHaveAttribute("aria-pressed", "true");
  } else {
    await page.getByRole("button", { name: "Example Church" }).click();
    await page.getByRole("menuitemradio", { name: /Second Example/ }).click();
    await expect(page.getByRole("button", { name: "Second Example" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Apps" })).toHaveCount(0);
  }
  const link = page.getByRole("link", { name: "Open full app" });
  await expect(link).toBeInViewport();
  const [full] = await Promise.all([context.waitForEvent("page"), link.click()]);
  expect(new URL(full.url()).pathname + new URL(full.url()).hash).toBe("/#lyrics-v2");
  await live(page);
});

test("someone signed out can sign in from the menu", async ({ page }) => {
  await open(page, false);
  await live(page);
  if (isPhone(page)) await page.getByRole("button", { name: "Open pages menu" }).click();
  await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
  await expect(page.getByRole("textbox", { name: "Email" })).toBeInViewport();
});

test("links to other pages open in the full app, and Live stays open", async ({ page, context }) => {
  await open(page, true);
  await live(page);
  await page.getByRole("button", { name: /^Notifications/ }).last().click();
  const [team] = await Promise.all([context.waitForEvent("page"), page.getByRole("link", { name: "Open the Team page" }).click()]);
  expect(new URL(team.url()).pathname + new URL(team.url()).hash).toBe("/#team");
  expect(new URL(page.url()).pathname).toBe("/live/");
  await live(page);
});

test("closing the app while recording asks first", async ({ page }) => {
  await page.addInitScript(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });
  await open(page, false);
  await live(page);
  const asks = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
  expect(await asks()).toBe(false);
  await page.getByRole("button", { name: "Start recording" }).click();
  await pickSlate(page, "No slate");
  await expect(page.getByRole("button", { name: "Stop recording" })).toBeVisible();
  expect(await asks()).toBe(true);
});

test("the team app lists it under Apps and keeps the Live tab", async ({ page }) => {
  await open(page, true, "/#notes");
  if (isPhone(page)) await page.getByRole("button", { name: "Open menu" }).click();
  else await page.getByRole("button", { name: "Apps" }).click();
  const app = page.getByRole(isPhone(page) ? "link" : "menuitem", { name: "NauBrah Live" });
  await app.scrollIntoViewIfNeeded();
  await expect(app).toBeInViewport();
  await expect(app).toHaveAttribute("href", "/live/");
  await expect(app).toHaveAttribute("target", "_blank");
  await expect(page.getByRole("link", { name: "Live", exact: true }).filter({ visible: true })).toHaveAttribute("href", "#live");
});
