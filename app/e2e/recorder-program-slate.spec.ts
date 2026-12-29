import { expect, test } from "@playwright/test";
import { pickSlate } from "./pick-slate";
import { stubPrograms } from "./program-stub";

// The slate and the recording take the verse and pastor from today's program (its Today's Verse and Who names).
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

test("the slate and the recording name come from today's program", async ({ page }) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const downloads: string[] = [];
  page.on("download", (d) => downloads.push(d.suggestedFilename()));
  await page.addInitScript(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });
  await stubPrograms(page);
  await page.goto("/#live");
  await page.evaluate(() => localStorage.setItem("recorderIntro", JSON.stringify({ on: true, duck: false, type: "full", style: "broadcast", introSec: 10, fadeSec: 1 })));
  await page.reload();
  await expect(page.locator(".rc-p-intro")).toContainText("Verse on the slate: John 3:16 · Pastor: Jordan Lee, Mary Tan");

  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Preview Slate" }).first().click();
  await page.waitForTimeout(1500);
  const stage = page.locator("canvas:not(.rc-slate-pic)").first();
  await stage.scrollIntoViewIfNeeded();
  await stage.screenshot({ path: test.info().outputPath("program-slate.png") });
  await page.getByRole("button", { name: "Stop Preview" }).first().click();
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Start recording" }).first().click();
  await pickSlate(page, "Pastor");
  await page.waitForTimeout(11500); // past the 10 second intro: the poster is taken
  await page.getByRole("button", { name: "Stop recording" }).first().click();
  await expect.poll(() => downloads.some((n) => n.endsWith(".mp4") || n.endsWith(".webm")), { timeout: 20000 }).toBe(true);
  const video = downloads.find((n) => /\.(mp4|webm)$/.test(n))!;
  expect(video).toContain("John 3-16 - Jordan Lee, Mary Tan - ");
  expect(video).toMatch(/\d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}\.(mp4|webm)$/);
  expect(errors).toEqual([]);
});
