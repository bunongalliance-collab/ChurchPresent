import { expect, test } from "@playwright/test";

// A double click on Record, and on a slate, must open one save dialog, not two.
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

test("a double click on Record and on a slate opens one save dialog", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __saveCalls: number; showSaveFilePicker: unknown };
    w.__saveCalls = 0;
    w.showSaveFilePicker = async () => {
      w.__saveCalls += 1;
      await new Promise((r) => setTimeout(r, 400)); // the dialog stays open for a moment
      return {
        name: "test.mp4",
        createWritable: async () => ({ write: async () => {}, close: async () => {}, seek: async () => {}, truncate: async () => {} }),
      };
    };
  });
  await page.goto("/#live");
  await page.evaluate(() => localStorage.setItem("recorderIntro", JSON.stringify({ on: false, duck: false, type: "simple", style: "glass", pastor: "", introSec: 1, fadeSec: 0.2 })));
  await page.reload();
  const start = page.getByRole("button", { name: "Start recording" }).first();
  await expect(start).toBeEnabled({ timeout: 15000 });
  await start.dblclick();
  // The second click is not an answer: the question stays open
  await page.waitForTimeout(600);
  await page.getByRole("dialog", { name: "Start with a slate?" }).getByRole("button", { name: /^No slate/ }).dblclick();
  await expect(page.getByRole("button", { name: "Stop recording" }).first()).toBeVisible({ timeout: 15000 });
  expect(await page.evaluate(() => (window as unknown as { __saveCalls: number }).__saveCalls)).toBe(1);
  await page.getByRole("button", { name: "Stop recording" }).first().click();
});
