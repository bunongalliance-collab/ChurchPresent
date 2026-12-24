import { expect, test, type Page } from "@playwright/test";

// Layout rules that hold on every page: the navbar stays in view, the phone menu is reachable to its last button,
// controls are big enough to read and tap, dropdowns show their arrow, and each page has one main area and a heading.

const PAGES = ["#lyrics-v2", "#readings-v2", "#scripture", "#builder", "#presentations", "#program", "#service", "#thumbnail", "#prayer", "#notes", "#members", "#team", "#recorder"];
const open = async (page: Page, url: string) => { await page.goto(url); await expect(page.locator("main").first()).toBeVisible(); };

for (const hash of PAGES) {
  test(`${hash} has one main area, a page heading and no sideways scroll`, async ({ page }) => {
    await open(page, "/" + hash);
    await expect(page.locator("main")).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeAttached();
    const [content, screen] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(content).toBeLessThanOrEqual(screen);
  });
}

for (const hash of ["#program", "#thumbnail"]) {
  test(`the navbar stays at the top of ${hash} while the page scrolls`, async ({ page }) => {
    await open(page, "/" + hash);
    await page.evaluate(() => window.scrollTo(0, 900));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(400);
    const top = await page.locator(".tn-top").evaluate((e) => e.getBoundingClientRect().top);
    expect(Math.abs(top)).toBeLessThanOrEqual(1);
  });
}

test("every field on the Thumbnail page has a name", async ({ page }) => {
  await open(page, "/#thumbnail");
  for (const name of ["Sermon title", "Scripture", "Verse text", "Verse reference", "Service date", "Date", "Pastor", "Pastor name", "Style", "Photo effect"]) {
    await expect(page.getByLabel(name, { exact: true })).toBeVisible();
  }
});

test("dropdowns show an arrow with room for it", async ({ page }) => {
  await open(page, "/#thumbnail");
  const bad = await page.locator("select:visible").evaluateAll((els) => els.filter((e) => {
    const c = getComputedStyle(e);
    return c.backgroundImage === "none" || parseFloat(c.paddingRight) < 28;
  }).length);
  expect(bad).toBe(0);
});

test.describe("phone", () => {
  test.skip(({ isMobile }) => !isMobile, "phone only");

  for (const hash of ["#team", "#prayer", "#lyrics-v2"]) {
    test(`Sign in can be tapped in the menu on ${hash}`, async ({ page }) => {
      await open(page, "/" + hash);
      await page.getByRole("button", { name: "Open menu" }).tap();
      await page.locator(".tn-sheet").getByRole("button", { name: "Sign in" }).tap();
      // The form, or a note when this copy of the app has no database settings
      await expect(page.locator(".tn-sheet :is(.tn-signin, .tn-msg)")).toBeInViewport({ ratio: 0.9 });
    });
  }

  test("fields are 44px tall with 16px text, so the iPhone does not zoom, and buttons are at least 40px", async ({ page }) => {
    await open(page, "/#thumbnail");
    const fields = await page.locator("input.th-field:visible, select.th-field:visible").evaluateAll((els) => els.map((e) => [e.getBoundingClientRect().height, parseFloat(getComputedStyle(e).fontSize)]));
    expect(fields.length).toBeGreaterThan(5);
    for (const [height, font] of fields) { expect(height).toBeGreaterThanOrEqual(44); expect(font).toBeGreaterThanOrEqual(16); }
    const buttons = await page.locator("button.th-btn:visible").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    for (const height of buttons) expect(height).toBeGreaterThanOrEqual(40);
  });

  test("the step tabs fit the screen and no label is cut", async ({ page }) => {
    for (const hash of ["#lyrics-v2", "#scripture", "#service"]) {
      await open(page, "/" + hash);
      const tabs = await page.locator(".lv2-steps button").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, height: r.height, cut: e.scrollWidth > e.clientWidth + 1 }; }));
      const width = await page.evaluate(() => window.innerWidth);
      for (const t of tabs) {
        expect(t.cut).toBe(false);
        expect(t.left).toBeGreaterThanOrEqual(0);
        expect(t.right).toBeLessThanOrEqual(width);
        expect(t.height).toBeGreaterThanOrEqual(44);
      }
    }
  });

  test("the format bar does not cover the slides on the Slides step", async ({ page }) => {
    await open(page, "/#lyrics-v2");
    await page.locator(".lv2-steps button", { hasText: "Slides" }).tap();
    const bar = page.locator(".fc-bar");
    await expect(bar).toBeVisible();
    const stage = page.locator(".lf-s3 .lv2-stage").first();
    await expect(stage).toBeInViewport({ ratio: 1 });   // the carousel has finished sliding
    const [slide, tools] = [(await stage.boundingBox())!, (await bar.boundingBox())!];
    expect(slide.x).toBeGreaterThanOrEqual(tools.x + tools.width);
  });

  test("Nau Mpro gives the song search its own full-width row", async ({ page }) => {
    await page.goto("/nau-mpro/");
    const search = page.getByRole("searchbox", { name: "Search songs" });
    await expect(search).toBeVisible();
    const box = (await search.boundingBox())!;
    expect(box.width).toBeGreaterThan(page.viewportSize()!.width - 40);
    expect(box.height).toBeGreaterThanOrEqual(44);
  });
});
