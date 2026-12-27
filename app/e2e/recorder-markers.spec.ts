import { expect, test } from "@playwright/test";
import { pickSlate } from "./pick-slate";

// Markers and the poster: Add marker counts up while recording; Stop saves the marker list and a poster beside the recording.
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

test("markers are counted while recording, and Stop saves the marker file and the poster", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const names: string[] = [];
  page.on("download", (d) => names.push(d.suggestedFilename()));
  await page.addInitScript(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });
  await page.goto("/#live");
  await page.evaluate(() => localStorage.setItem("recorderIntro", JSON.stringify({ on: true, duck: false, type: "simple", style: "glass", pastor: "", introSec: 1, fadeSec: 0.2 })));
  await page.reload();
  const start = page.getByRole("button", { name: "Start recording" }).first();
  await expect(start).toBeEnabled({ timeout: 15000 });
  await start.click();
  await pickSlate(page, "Standard");
  const marker = page.getByRole("button", { name: /Add marker/ }).first();
  await expect(marker).toBeVisible();
  await marker.click();
  await marker.click();
  await expect(page.getByRole("button", { name: "Add marker (2)" }).first()).toBeVisible();
  await page.waitForTimeout(2000); // past the 1 second intro, so the poster is taken
  await page.getByRole("button", { name: "Stop recording" }).first().click();
  await expect.poll(() => names.some((n) => n.endsWith(".markers.json")), { timeout: 10000 }).toBe(true);
  await expect.poll(() => names.some((n) => n.endsWith(".jpg")), { timeout: 10000 }).toBe(true);
  expect(errors).toEqual([]);
});
