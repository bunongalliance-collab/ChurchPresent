import { expect, test, type Page } from "@playwright/test";
import { pickSlate } from "./pick-slate";
import { stubPrograms } from "./program-stub";

// The church's name on the Live page's video screens: from the church chosen in the navbar, wrapped when long.
// The sign-in and the churches are answered here (needs any VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY).
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

const ME = "00000000-0000-0000-0000-000000000001";
type Church = { id: string; name: string };
const A: Church = { id: "00000000-0000-0000-0000-00000000000a", name: "Example Church of Hope" };
const B: Church = { id: "00000000-0000-0000-0000-00000000000b", name: "Hội Thánh Tin Lành Bunong Đăk Nông Và Các Buôn Làng Lân Cận Hiệp Nhất Trong Đức Chúa Giê-xu Tại Charlotte North Carolina" };

async function start(page: Page, churches: Church[] | null, hash = "#live") {
  const db = { churches: churches ?? [], down: false };
  const user = { id: ME, email: "me@example.com", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  await page.addInitScript((u) => {
    if (u) {
      const session = JSON.stringify({ access_token: "x.eyJzdWIiOiJ4In0.x", refresh_token: "r", token_type: "bearer", expires_in: 1e6, expires_at: Math.floor(Date.now() / 1000) + 1e6, user: u });
      const get = Storage.prototype.getItem;
      Storage.prototype.getItem = function (k: string) { return /^sb-.*-auth-token$/.test(k) ? session : get.call(this, k); };
    }
    // The Welcome screens are heavy to draw without a graphics card: two pictures a second are enough here
    const Real = window.Worker;
    window.Worker = class extends Real {
      set onmessage(f: ((e: MessageEvent) => void) | null) {
        let last = 0;
        super.onmessage = f && ((e) => { if (performance.now() - last > 500) { last = performance.now(); f(e); } });
      }
    };
    // Every text drawn on the video picture, and how far left and right it reaches
    const w = window as unknown as { drawn: { text: string; left: number; right: number }[] };
    w.drawn = [];
    const fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t: string, x: number, y: number) {
      if (this.canvas.classList.contains("rc-canvas")) {
        const m = this.measureText(t);
        w.drawn.push({ text: t, left: x - m.actualBoundingBoxLeft, right: x + m.actualBoundingBoxRight });
        if (w.drawn.length > 400) w.drawn.shift();
      }
      fill.call(this, t, x, y);
    };
  }, churches ? user : null);
  await page.route("**/rest/v1/**", (r) => {
    const what = new URL(r.request().url()).pathname.split("/rest/v1/")[1];
    if (what === "rpc/my_churches") return db.down ? r.fulfill({ status: 500, json: { message: "down" } }) : r.fulfill({ json: db.churches.map((c) => ({ ...c, status: "active", role: "admin", join_code: null })) });
    return r.fulfill({ json: what.startsWith("rpc/") ? null : [] });
  });
  await page.route("**/auth/v1/**", (r) => r.fulfill({ json: user }));
  await stubPrograms(page);
  await page.goto(`/${hash}`);
  return db;
}
// What the picture says now
async function words(page: Page) {
  await page.evaluate(() => { (window as unknown as { drawn: unknown[] }).drawn.length = 0; });
  await page.waitForTimeout(1200);
  return page.evaluate(() => {
    const d = (window as unknown as { drawn: { text: string; left: number; right: number }[] }).drawn;
    const c = document.querySelector<HTMLCanvasElement>(".rc-canvas")!;
    return { text: [...new Set(d.map((x) => x.text))].join(" "), inside: d.every((x) => x.left >= 0 && x.right <= c.width) };
  });
}
const screens = (page: Page) => page.locator(".st-card", { has: page.getByRole("heading", { name: "Video screens" }) });

for (const church of [A, B]) {
  test(`every screen shows the whole name inside the picture: ${church.name.length} letters`, async ({ page }) => {
    await start(page, [church]);
    for (const name of ["Logo screen", "Welcome screen", "Welcome (full screen)"]) {
      const b = screens(page).getByRole("button", { name, exact: true });
      await b.click();
      await page.waitForTimeout(2500);   // the words rise in
      const w = await words(page);
      expect(w.text).toContain(church.name);
      expect(w.text).not.toContain("Montagnard");
      expect(w.inside).toBe(true);
      await b.click();
    }
  });

  test(`every intro slate shows the whole name inside the picture: ${church.name.length} letters`, async ({ page }) => {
    await start(page, [church]);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const card = page.locator(".rc-p-intro");
    await card.getByRole("button", { name: "Preview Slate" }).click();
    for (const type of ["full", "simple"]) {
      await page.locator("#rc-intro-type").selectOption(type);
      for (const o of await card.getByRole("radio").all()) {
        await o.click();
        const w = await words(page);
        expect(w.text.toUpperCase()).toContain(church.name.toUpperCase());
        expect(w.inside).toBe(true);
      }
    }
  });
}

test("a screen on air keeps its name when the church is renamed; the next one has the new name", async ({ page }) => {
  const db = await start(page, [A]);
  const b = screens(page).getByRole("button", { name: "Logo screen" });
  await b.click();
  await expect.poll(async () => (await words(page)).text).toContain(A.name);
  db.churches = [{ id: A.id, name: "Renamed Church" }];
  await page.evaluate(async () => { const m = await import(/* @vite-ignore */ `${"/src/lib/church.ts"}`); await m.reloadChurches(); });
  expect((await words(page)).text).toContain(A.name);
  await b.click(); await b.click();
  await expect.poll(async () => (await words(page)).text).toContain("Renamed Church");
});

test("the vertical picture keeps a long name inside it", async ({ page }) => {
  await start(page, [B]);
  await page.getByRole("button", { name: /Change to 9:16 vertical/ }).click();
  for (const name of ["Logo screen", "Welcome (full screen)"]) {
    const b = screens(page).getByRole("button", { name });
    await b.click();
    await page.waitForTimeout(2500);
    const w = await words(page);
    expect(w.text).toContain(B.name);
    expect(w.inside).toBe(true);
    await b.click();
  }
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const card = page.locator(".rc-p-intro");
  await card.getByRole("button", { name: "Preview Slate" }).click();
  await page.locator("#rc-intro-type").selectOption("simple");
  for (const o of await card.getByRole("radio").all()) {
    await o.click();
    const w = await words(page);
    expect(w.text.toUpperCase()).toContain(B.name.toUpperCase());
    expect(w.inside).toBe(true);
  }
});

test("a rename while the intro slate records waits for the next recording", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("recorderIntro", JSON.stringify({ on: true, type: "simple", style: "broadcast", introSec: 20, fadeSec: 0.2 }));
    delete (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker;   // record to a download
  });
  const db = await start(page, [A]);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("church.name"))).toBe(A.name);
  await page.getByRole("button", { name: "Start recording" }).click();
  await pickSlate(page, "Standard");
  await expect.poll(async () => (await words(page)).text).toContain(A.name);
  db.churches = [{ id: A.id, name: "Renamed Church" }];
  await page.evaluate(async () => { const m = await import(/* @vite-ignore */ `${"/src/lib/church.ts"}`); await m.reloadChurches(); });
  const w = await words(page);
  expect(w.text).toContain(A.name);
  expect(w.text).not.toContain("Renamed");
});

test("when the church cannot be loaded, the last name still shows", async ({ page }) => {
  const db = await start(page, [A]);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("church.name"))).toBe(A.name);
  db.down = true;
  await page.reload();
  await screens(page).getByRole("button", { name: "Logo screen" }).click();
  await expect.poll(async () => (await words(page)).text).toContain(A.name);
});

test("signed out: no name on the screens, nothing blocked, and the Team page says where it comes from", async ({ page }) => {
  await start(page, null);
  await screens(page).getByRole("button", { name: "Welcome (full screen)" }).click();
  await page.waitForTimeout(2500);
  const w = await words(page);
  expect(w.text).toContain("WELCOME");
  expect(w.text).not.toMatch(/church|montagnard/i);
  await page.goto("/#team");
  await expect(page.locator(".tm-name-note")).toContainText("No church name on your video?");
});

test("the Christmas 2026 Welcome screen is gone", async ({ page }) => {
  await start(page, [A]);
  await expect(screens(page).getByRole("button")).toHaveCount(3);
  await expect(screens(page).getByRole("button", { name: "Welcome", exact: true })).toHaveCount(0);
});
