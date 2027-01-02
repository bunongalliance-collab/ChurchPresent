import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { pickSlate } from "./pick-slate";

// Start service beside the program picker on the Live page, with stand-ins for the sign-in and the database.
// Needs any VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY; every request is answered here.
test.use({ permissions: ["camera", "microphone"], launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] } });

const CHURCH = "00000000-0000-0000-0000-00000000000a";
const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("en-CA"); };
const line = (level: number, text: string) => ({ id: text, level, text });
const LINES = { 0: [line(0, "Prelude")], 1: [line(0, "Welcome")], 2: [line(0, "Message"), line(1, "Peace")] };
const PROGRAMS = [{ id: "next", service_date: day(2), title: "Next Sunday" }, { id: "today", service_date: day(0), title: "Sunday Service" }];
interface World { elsewhere?: boolean; fail?: boolean; refuse?: boolean; popups?: boolean; theme?: string; writes: { method: string; body: Record<string, unknown> }[] }

async function open(context: BrowserContext, page: Page, w: World) {
  const user = { id: "00000000-0000-0000-0000-000000000001", email: "me@example.com", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  await context.addInitScript(({ user, theme, popups }) => {
    localStorage.setItem("theme", theme);
    const session = JSON.stringify({ access_token: "x.eyJzdWIiOiJ4In0.x", refresh_token: "r", token_type: "bearer", expires_in: 1e6, expires_at: Math.floor(Date.now() / 1000) + 1e6, user });
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k: string) { return /^sb-.*-auth-token$/.test(k) ? session : get.call(this, k); };
    // Chrome without its pop-up permission: one new window for each click
    if (!popups) { const real = window.open.bind(window); let left = 1; window.open = (...a) => (left-- > 0 ? real(...a) : null); }
  }, { user, theme: w.theme ?? "light", popups: w.popups !== false });
  await context.route("**/auth/v1/**", (r) => r.fulfill({ json: user }));
  await context.route("**/rest/v1/**", (r) => {
    const q = r.request(), url = q.url(), single = /vnd\.pgrst\.object/.test(q.headers()["accept"] ?? "");
    if (url.includes("rpc/my_churches")) return r.fulfill({ json: [{ id: CHURCH, name: "Test Church", status: "active", role: "admin", join_code: null }] });
    if (url.includes("/live_sessions")) {
      if (q.method() !== "GET") {
        w.writes.push({ method: q.method(), body: q.postDataJSON() });
        return w.refuse ? r.fulfill({ status: 403, json: { message: "not allowed" } }) : r.fulfill({ status: 201, json: [] });
      }
      const row = { church_id: CHURCH, title: "Sunday", service_date: day(0), started_at: "", active: true };
      return r.fulfill({ json: w.elsewhere ? (single ? row : [row]) : single ? null : [] });
    }
    if (url.includes("/programs")) {
      const id = new URL(url).searchParams.get("id")?.replace("eq.", "");
      if (!id) return r.fulfill({ json: PROGRAMS });
      if (w.fail && url.includes("church_id")) return r.fulfill({ status: 500, json: { message: "down" } });
      const row = { ...PROGRAMS.find((p) => p.id === id), data: { coverKind: id === "next" ? "NEXT SUNDAY" : "SUNDAY SERVICE", lines: LINES } };
      return r.fulfill({ json: single ? row : [row] });
    }
    return r.fulfill({ json: single ? null : [] });
  });
  await context.route(/127\.0\.0\.1:8787/, (r) => r.abort());
  await page.goto("/#live");
  await expect(page.locator("#rc-program option")).toHaveCount(3);
}
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const windows = (c: BrowserContext, hash: string) => c.pages().filter((p) => p.url().includes(hash));

test.describe("on a computer", () => {
  test.skip(({ isMobile }) => isMobile, "phones have no Start service");

  for (const theme of ["light", "dark"]) test(`starts the picked program, opens both windows, and ends it (${theme})`, async ({ page, context }) => {
    const errors: string[] = [];
    context.on("weberror", (e) => errors.push(e.error().message));
    const w: World = { theme, writes: [] };
    await open(context, page, w);
    const picker = (await page.locator("#rc-program").boundingBox())!, start = (await button(page, "Start service").boundingBox())!;
    expect(Math.abs(picker.y - start.y)).toBeLessThan(1);
    expect(Math.abs(picker.height - start.height)).toBeLessThan(1);
    expect(start.x).toBeGreaterThanOrEqual(picker.x + picker.width);
    await page.screenshot({ path: test.info().outputPath("before.png") });

    await page.locator("#rc-program").selectOption("next");
    await button(page, "Start service").click();
    await expect(button(page, "End service")).toBeVisible();
    await expect(page.getByText("Service running: NEXT SUNDAY")).toBeVisible();
    await expect.poll(() => windows(context, "#projector:fill").length).toBe(1);
    await expect.poll(() => windows(context, "#projector:presenter").length).toBe(1);
    await expect.poll(() => w.writes[0]?.body).toMatchObject({ church_id: CHURCH, title: "NEXT SUNDAY", service_date: day(2), active: true });
    await expect(page.getByRole("radio", { name: "This computer" })).toBeChecked();
    await expect(page.locator(".rc-follow")).toHaveClass(/on/);
    await expect(page.locator(".rc-film-tile")).not.toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: test.info().outputPath("running.png") });

    await button(page, "End service").click();
    await expect(page.getByText("Service ended.")).toBeVisible();
    await expect(button(page, "Start service")).toBeVisible();
    await expect.poll(() => w.writes.at(-1)!.body).toEqual({ active: false });
    expect(windows(context, "#projector:fill")).toHaveLength(1);   // ending does not take the slides off the projector
    expect(errors).toEqual([]);
  });

  test("a closed screen window is noticed, and opens again on the same slide", async ({ page, context }) => {
    await open(context, page, { writes: [] });
    await button(page, "Start service").click();
    await expect.poll(() => windows(context, "#projector:fill").length).toBe(1);
    const screen = windows(context, "#projector:fill")[0];
    await expect(page.locator(".rc-follow")).toHaveClass(/on/);
    await screen.keyboard.press("ArrowRight");
    await expect.poll(() => screen.evaluate(() => sessionStorage.getItem("projectorIndex"))).toBe("1");
    await page.waitForTimeout(2500);   // the next answer carries the slide
    await expect(button(page, "Open windows")).toHaveCount(0);
    await screen.close();
    await expect(button(page, "Open windows")).toBeVisible({ timeout: 12_000 });
    await expect(page.locator(".rc-follow")).toHaveText("Waiting for the screen window.");   // not "press Start service": it runs
    await button(page, "Open windows").click();
    await expect.poll(() => windows(context, "#projector:fill").length).toBe(1);
    await expect.poll(() => windows(context, "#projector:fill")[0].evaluate(() => sessionStorage.getItem("projectorIndex"))).toBe("1");
    await expect(button(page, "Open windows")).toHaveCount(0);
    expect(windows(context, "#projector:presenter")).toHaveLength(1);
  });

  test("each problem is said, and no blank window is left", async ({ page, context }) => {
    const w: World = { fail: true, writes: [] };
    await open(context, page, w);
    await page.locator("#rc-program").selectOption("");
    await button(page, "Start service").click();
    await expect(page.getByText("Pick a program first.")).toBeVisible();
    await page.locator("#rc-program").selectOption("today");
    await expect(page.getByText("Pick a program first.")).toHaveCount(0);
    await button(page, "Start service").click();
    await expect(page.getByText("The program could not be loaded.")).toBeVisible();
    await expect.poll(() => context.pages().length).toBe(1);
    expect(w.writes).toHaveLength(0);
    w.fail = false; w.refuse = true;
    await button(page, "Start service").click();
    await expect(page.getByText("Other computers could not be told (not allowed).")).toBeVisible();
    await expect(button(page, "End service")).toBeVisible();   // it still runs on this computer
  });

  test("blocked pop-ups are said, and nothing starts", async ({ page, context }) => {
    const w: World = { popups: false, writes: [] };
    await open(context, page, w);
    await button(page, "Start service").click();
    await expect(page.getByText("Allow pop-up windows for this site")).toBeVisible();
    await expect.poll(() => context.pages().length).toBe(1);
    expect(w.writes).toHaveLength(0);
  });

  test("a service on another computer is taken over only when asked", async ({ page, context }) => {
    const w: World = { elsewhere: true, writes: [] };
    await open(context, page, w);
    await expect(page.getByText("waiting for its screen")).toBeVisible();
    await button(page, "Start service").click();
    await expect(page.getByText("already running on another computer")).toBeVisible();
    expect(context.pages()).toHaveLength(1);
    await button(page, "Start here instead").click();
    await expect(button(page, "End service")).toBeVisible();
    await expect.poll(() => w.writes.length).toBe(1);
  });

  test("End service waits while recording", async ({ page, context }) => {
    await open(context, page, { writes: [] });
    await button(page, "Start service").click();
    await expect(button(page, "End service")).toBeEnabled();
    await page.evaluate(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });
    await page.getByRole("button", { name: "Start recording" }).first().click();
    await pickSlate(page, "No slate");
    await expect(button(page, "End service")).toBeDisabled();
  });
});

test("a phone keeps the picker and has no Start service", async ({ page, context, isMobile }) => {
  test.skip(!isMobile, "phones only");
  await open(context, page, { writes: [] });
  await expect(page.locator("#rc-program")).toBeVisible();
  await expect(button(page, "Start service")).toHaveCount(0);
});
