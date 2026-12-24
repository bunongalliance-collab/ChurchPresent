import { expect, test } from "@playwright/test";

// Medium widths: the preview sits above the controls when the page is one column (960px and below), and beside them above that.
for (const width of [900, 1024, 1280]) {
  test(`preview position at ${width}px`, async ({ page }) => {
    test.skip(test.info().project.name === "phone", "the phone layout has its own order");
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/#live");
    const monitor = page.locator(".rc-monitor").first();
    const left = page.locator(".rc-left").first();
    await expect(monitor).toBeVisible();
    const m = await monitor.boundingBox();
    const l = await left.boundingBox();
    expect(m && l).toBeTruthy();
    if (width <= 960) {
      expect(m!.y).toBeLessThan(l!.y);          // above the controls
      expect(m!.width).toBeGreaterThan(width * 0.8); // full width
    } else {
      expect(Math.abs(m!.y - l!.y)).toBeLessThan(4); // side by side, both at the top
      expect(m!.x).toBeGreaterThan(l!.x + l!.width - 1);
    }
  });
}
