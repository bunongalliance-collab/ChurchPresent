import { expect, test } from "@playwright/test";

// Resizing across the phone breakpoint must keep the picture on screen, and the phone switches need a 44px touch area.
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

// Share of sampled pixels in the visible canvas that are not near black (0 = black screen)
async function litShare(page: import("@playwright/test").Page): Promise<number> {
  return page.evaluate(() => {
    const cs = Array.from(document.querySelectorAll<HTMLCanvasElement>("canvas.rc-canvas"));
    const c = cs.find((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    if (!c) return 0;
    const ctx = c.getContext("2d");
    if (!ctx) return 0;
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let lit = 0, n = 0;
    for (let i = 0; i < d.length; i += 4 * 211) { n++; if (d[i] + d[i + 1] + d[i + 2] > 60) lit++; }
    return lit / n;
  });
}

test("the picture stays on screen when the window is resized across the phone breakpoint", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop", "starts on desktop and resizes to phone");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/#live");
  await expect.poll(() => litShare(page), { timeout: 15000 }).toBeGreaterThan(0.05);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("button", { name: "Start recording" })).toBeVisible();
  await expect.poll(() => litShare(page), { timeout: 15000 }).toBeGreaterThan(0.05);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect.poll(() => litShare(page), { timeout: 15000 }).toBeGreaterThan(0.05);
});

test("the phone intro switch has a 44px touch area", async ({ page }) => {
  test.skip(test.info().project.name !== "phone", "phone layout only");
  await page.goto("/#live");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const sw = page.locator(".rc-p-intro").getByRole("switch", { name: "Lower the mic in the intro" });
  await sw.scrollIntoViewIfNeeded();
  await expect(sw).toBeVisible();
  const b = (await sw.boundingBox())!;
  // 19 px below the centre: outside the drawn 32 px track, inside the 44 px touch area
  const hit = await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    return el?.closest("button.rc-switch")?.getAttribute("aria-labelledby") ?? null;
  }, { x: b.x + b.width / 2, y: b.y + b.height / 2 + 19 });
  expect(hit).toBe("rc-intro-duck-label");
});
