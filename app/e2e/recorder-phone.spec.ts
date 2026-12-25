import { expect, test, type Page } from "@playwright/test";

// The Live page's bar at the bottom, the families of looks, and the message when the camera is off (phone and desktop).
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});
const open = async (page: Page) => {
  await page.goto("/#live");
  await expect(page.locator(".rc-dock")).toBeVisible({ timeout: 20000 });
};

test.describe("with a camera", () => {
  test("Lower 3rd in the bottom bar and the Lower third switch are the same setting", async ({ page }) => {
    await open(page);
    const sw = page.getByRole("button", { name: "Lower 3rd", exact: true });
    const quick = page.getByRole("button", { name: "Lower 3rd" });
    await expect(sw).toHaveAttribute("aria-pressed", "true");
    await quick.click();
    await expect(sw).toHaveAttribute("aria-pressed", "false");
    await sw.click();
    await expect(quick).toHaveAttribute("aria-pressed", "true");
  });

  test("every look can be reached, and changing family does not change the look in use", async ({ page }) => {
    await open(page);
    const inUse = page.locator(".rc-inuse");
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
    await expect(page.getByLabel("Recording time")).toHaveText(/^0:00:0[1-9]/);
    const download = page.waitForEvent("download");
    await stop.click();
    await download;
    await expect(page.getByRole("button", { name: "Start recording" })).toBeVisible();
  });
});

test("Enable camera asks for the camera again", async ({ page }) => {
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
