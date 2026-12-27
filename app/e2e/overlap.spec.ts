import { expect, test, type Page } from "@playwright/test";
import { pickSlate } from "./pick-slate";

// Nothing on a phone may sit on top of the open menu, and controls in the top bars may not run into each other.
test.use({ permissions: ["camera", "microphone"], launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] } });
test.skip(({ isMobile }) => !isMobile, "phone only");

// Each visible child of the bar, left to right: the gap to the next one is never negative
const overlaps = (page: Page, items: string) => page.locator(items).evaluateAll((els) => {
  const boxes = els.map((e) => ({ name: e.textContent || e.getAttribute("aria-label") || e.className, r: e.getBoundingClientRect(), cut: e.scrollWidth - e.clientWidth }))
    .filter((b) => b.r.width > 0).sort((a, b) => a.r.left - b.r.left);
  const bad = boxes.filter((b) => b.cut > 1).map((b) => `${b.name} is cut`);
  boxes.slice(1).forEach((b, i) => { if (b.r.left < boxes[i].r.right - 0.5) bad.push(`${boxes[i].name} runs into ${b.name}`); });
  if (boxes.length && boxes[boxes.length - 1].r.right > innerWidth) bad.push("past the right edge");
  return bad;
});

for (const hash of ["#lyrics-v2", "#readings-v2", "#scripture"]) {
  test(`the open menu covers the page on every step of ${hash}`, async ({ page }) => {
    await page.goto("/" + hash);
    const steps = page.locator(".lv2-steps button");
    await expect(steps).toHaveCount(4);
    for (let i = 0; i < 4; i++) {
      await steps.nth(i).tap();
      if (i === 1 || i === 2) await expect(page.locator(".fc-bar")).toBeVisible();
      await page.getByRole("button", { name: "Open menu" }).tap();
      const above = await page.locator(".tn-sheet").evaluate((sheet) => {
        const s = sheet.getBoundingClientRect(), found = new Set<string>();
        for (let x = 4; x < innerWidth; x += 12) for (let y = s.top + 4; y < Math.min(s.bottom, innerHeight) - 2; y += 12) {
          const e = document.elementFromPoint(x, y);
          // Toasts show over everything on purpose
          if (e && !e.closest(".tn-top, .toast")) found.add(e.className || e.tagName);
        }
        return [...found];
      });
      expect(above).toEqual([]);
      await page.getByRole("button", { name: "Close menu" }).tap();
    }
  });
}

for (const width of [360, 412]) {
  test(`the step names fit side by side at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 });
    for (const hash of ["#lyrics-v2", "#readings-v2", "#scripture", "#builder"]) {
      await page.goto("/" + hash);
      await expect(page.locator(".lv2-steps button")).toHaveCount(4);
      await page.evaluate(() => document.fonts.ready);
      expect(await overlaps(page, ".lv2-steps button")).toEqual([]);
    }
  });

  test(`the Live top bar fits before and during a recording at ${width}px`, async ({ page }) => {
    await page.addInitScript(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });
    await page.setViewportSize({ width, height: 780 });
    await page.goto("/#live");
    await expect(page.getByRole("button", { name: "Safe grid" })).toBeVisible();
    expect(await overlaps(page, ".st-top > *")).toEqual([]);
    await page.getByRole("button", { name: "Start recording" }).tap();
    await pickSlate(page, "No slate");
    await expect(page.getByLabel("Recording time")).toBeVisible();
    expect(await overlaps(page, ".st-top > *")).toEqual([]);
  });
}
