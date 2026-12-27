import { expect, test, type Page } from "@playwright/test";
import { pickSlate } from "./pick-slate";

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

  test("recording starts and stops from the bottom bar", async ({ page }) => {
    // No save dialog, so the recording is downloaded
    await page.addInitScript(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });
    await open(page);
    await page.getByRole("button", { name: "Start recording" }).click();
    await pickSlate(page, "No slate");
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
