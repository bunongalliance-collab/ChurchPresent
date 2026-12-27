import { expect, test } from "@playwright/test";
import { pickSlate } from "./pick-slate";

// Ducking (Lower the mic in the intro): off by default, kept after leaving, and a recording with it on runs without errors.
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

test("Lower the mic is off by default and its choice is kept", async ({ page }) => {
  await page.goto("/#live");
  await page.evaluate(() => localStorage.removeItem("recorderIntro"));
  await page.reload();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const card = page.locator(".rc-p-intro");
  const duck = card.getByRole("switch", { name: "Lower the mic in the intro" });
  await expect(duck).toHaveAttribute("aria-checked", "false");
  await duck.click();
  await expect(duck).toHaveAttribute("aria-checked", "true");
  await page.evaluate(() => new Promise((r) => setTimeout(r, 200))); // the save runs on change
  await page.reload();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.locator(".rc-p-intro").getByRole("switch", { name: "Lower the mic in the intro" })).toHaveAttribute("aria-checked", "true");
});

test("a short recording with the intro and ducking on starts and stops without page errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // No save dialog in the test browser: the recording falls back to a download, as in recorder-phone.spec.ts
  await page.addInitScript(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });
  await page.goto("/#live");
  await page.evaluate(() => localStorage.setItem("recorderIntro", JSON.stringify({ on: true, duck: true, type: "simple", style: "glass", pastor: "", introSec: 2, fadeSec: 0.2 })));
  await page.reload();
  const start = page.getByRole("button", { name: "Start recording" }).first();
  await expect(start).toBeEnabled({ timeout: 15000 });
  await start.click();
  await pickSlate(page, "Standard");
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "Stop recording" }).first().click();
  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});
