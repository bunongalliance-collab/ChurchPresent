import { expect, test, type Page } from "@playwright/test";

// Go live with a stand-in for the sign-in and the relay: the saved key is used, the page asks first, shows LIVE, and Stop live ends it.
// Needs any VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY; every request is answered here.
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});
const CHURCH = "00000000-0000-0000-0000-00000000000a";

async function signIn(page: Page, keys: { id: string; name: string; selected: boolean }[]) {
  const user = { id: "00000000-0000-0000-0000-000000000001", email: "me@example.com", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  await page.addInitScript((u) => {
    const session = JSON.stringify({ access_token: "x.eyJzdWIiOiJ4In0.x", refresh_token: "r", token_type: "bearer", expires_in: 1e6, expires_at: Math.floor(Date.now() / 1000) + 1e6, user: u });
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k: string) { return /^sb-.*-auth-token$/.test(k) ? session : get.call(this, k); };
  }, user);
  await page.route("**/auth/v1/**", (r) => r.fulfill({ json: user }));
  await page.route("**/rest/v1/**", (r) => r.fulfill({ json: r.request().url().includes("rpc/my_churches") ? [{ id: CHURCH, name: "Test Church", status: "active", role: "admin", join_code: null }] : [] }));
  await page.route("**/settings?**", (r) => r.fulfill({ json: { keys, page: "Test Page" } }));
}

test("going live asks first, streams with the saved key, and stops", async ({ page }) => {
  let url = "", pieces = 0;
  await signIn(page, [{ id: "k1", name: "Sunday main", selected: true }]);
  await page.routeWebSocket(/\/live\?/, (ws) => {
    url = ws.url();
    ws.onMessage(() => { pieces++; });
    ws.send(JSON.stringify({ type: "live", page: "Test Page" }));
  });
  await page.goto("/#live");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.locator("#rc-keypick")).toHaveValue("k1");
  await page.getByRole("button", { name: "Go live", exact: true }).click();
  await expect(page.getByText("Going live on Test Page.")).toBeVisible();
  expect(url).toBe("");
  await page.getByRole("button", { name: "Confirm: go live on Facebook" }).click();
  await expect(page.getByLabel("Time live")).toBeVisible();
  await expect.poll(() => pieces, { timeout: 15000 }).toBeGreaterThan(0);
  expect(url).toContain("key=k1");
  expect(url).toContain(`church=${CHURCH}`);
  // Leaving asks first while the stream runs
  await page.getByRole("button", { name: "Open pages menu" }).click();
  await page.locator(".st-nav").getByRole("link", { name: "Program", exact: true }).click();
  await page.getByRole("button", { name: "Stay on this page" }).click();
  await page.keyboard.press("Escape");
  await page.screenshot({ path: test.info().outputPath("live.png") });
  await page.getByRole("button", { name: "Stop live" }).click();
  await expect(page.getByText("Standby")).toBeVisible();
});

test("with no saved key, Go live opens the key field", async ({ page }) => {
  await signIn(page, []);
  await page.goto("/#live");
  await expect(page.locator("#rc-fbkey")).toBeAttached();
  await expect(page.locator("#rc-fbpage")).toHaveValue("Test Page");
  await page.getByRole("button", { name: "Go live", exact: true }).click();
  await expect(page.locator("#rc-fbkey")).toBeFocused();
});
