import { expect, test } from "@playwright/test";

// The Sunday agent is for the church computer: a phone never shows it or starts anything.
test.use({ permissions: ["camera", "microphone"], launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] } });
test.skip(({ isMobile }) => !isMobile, "phones only");
test("a phone has no Get ready, and nothing starts by itself", async ({ page, context }) => {
  await page.addInitScript(() => localStorage.setItem("sundayAgent", JSON.stringify({ on: true })));
  await page.goto("/live/?ready=1");
  await expect(page.getByRole("button", { name: "Start recording" })).toBeVisible();
  await page.waitForTimeout(3500);
  await expect(page.getByRole("button", { name: "Get ready" })).toHaveCount(0);
  expect(context.pages()).toHaveLength(1);
});
