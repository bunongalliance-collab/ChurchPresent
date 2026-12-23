import { expect, test, type Page } from "@playwright/test";

// The Live page on a phone: the bottom bar, the families of looks, and the message when the camera is off.
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});
const open = async (page: Page) => {
  await page.goto("/#live");
  await expect(page.locator(".rc-dock")).toBeVisible({ timeout: 20000 });
};

test.describe("with a camera", () => {
  test.beforeEach(() => { test.skip(test.info().project.name !== "phone", "phone layout"); });

  test("the bottom bar stays on screen and covers nothing at the end of the page", async ({ page }) => {
    await open(page);
    const vh = page.viewportSize()!.height;
    const inView = async () => {
      const b = (await page.getByRole("button", { name: "Start recording" }).boundingBox())!;
      expect(b.y).toBeGreaterThan(0);
      expect(b.y + b.height).toBeLessThanOrEqual(vh);
    };
    await inView();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await inView();
    const end = (await page.locator(".rc-phone > .rc-note").boundingBox())!;
    const dock = (await page.locator(".rc-dock").boundingBox())!;
    expect(end.y + end.height).toBeLessThanOrEqual(dock.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });

  test("LT in the bottom bar and the Lower third switch are the same setting", async ({ page }) => {
    await open(page);
    const sw = page.getByRole("switch", { name: "Lower third" });
    await expect(sw).toHaveAttribute("aria-checked", "true");
    await page.getByRole("button", { name: /^LT on/ }).click();
    await expect(sw).toHaveAttribute("aria-checked", "false");
    await sw.click();
    await expect(page.getByRole("button", { name: /^LT on/ })).toBeVisible();
  });

  test("every look can be reached, and changing family does not change the look in use", async ({ page }) => {
    await open(page);
    const inUse = page.locator(".rc-style > .rc-note");
    const before = await inUse.textContent();
    let count = 0;
    for (const f of ["Noel", "Rounded", "Bubble", "2026"]) {
      await page.getByRole("button", { name: f, exact: true }).click();
      count += await page.locator(".rc-style-opt").count();
    }
    expect(count).toBe(22);
    await expect(inUse).toHaveText(before!);
    await page.getByRole("button", { name: "Rounded", exact: true }).click();
    await page.getByRole("button", { name: /Crown Badge/ }).click();
    await expect(inUse).toContainText("Crown Badge");
    await page.getByRole("button", { name: /Style and color/ }).click();
    await expect(page.locator(".rc-style-opt")).toHaveCount(0);
  });

  test("recording starts and stops from the bottom bar", async ({ page }) => {
    // No save dialog, so the recording is downloaded
    await page.addInitScript(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });
    await open(page);
    await page.getByRole("button", { name: "Start recording" }).click();
    const stop = page.getByRole("button", { name: "Stop recording" });
    await expect(stop).toBeVisible();
    await expect(page.getByText(/^Recording 0:00:0[1-9]/)).toBeVisible();
    const download = page.waitForEvent("download");
    await stop.click();
    await download;
    await expect(page.getByRole("button", { name: "Start recording" })).toBeVisible();
  });
});

test("Enable camera asks for the camera again", async ({ page }) => {
  test.skip(test.info().project.name !== "phone", "phone layout");
  await page.addInitScript(() => {
    const w = window as unknown as { asked: number };
    w.asked = 0;
    navigator.mediaDevices.getUserMedia = (c) => { if (c?.video) w.asked++; return Promise.reject(new DOMException("no", "NotAllowedError")); };
  });
  await open(page);
  const enable = page.getByRole("button", { name: "Enable camera" });
  await expect(enable).toBeVisible();
  await expect(page.getByRole("button", { name: "Start recording" })).toBeDisabled();
  const asked = () => page.evaluate(() => (window as unknown as { asked: number }).asked);
  const before = await asked();
  await enable.click();
  await expect.poll(asked).toBeGreaterThan(before);
});
