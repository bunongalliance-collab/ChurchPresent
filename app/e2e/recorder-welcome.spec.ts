import { expect, test } from "@playwright/test";
import { stubPrograms } from "./program-stub";

// The Video screens card on the Live page: the labels, the status over the picture, and turning a screen off by its button.
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

test("the Video screens card shows its labels, the status and turns a screen off by its button", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await stubPrograms(page);
  await page.goto("/#live");
  const card = page.locator(".st-card", { has: page.getByRole("heading", { name: "Video screens" }) });
  await expect(card.getByRole("button", { name: "Logo screen" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Welcome screen" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Welcome (full screen)" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Welcome", exact: true })).toHaveCount(0);
  await expect(card.getByLabel("Welcome text")).toHaveCount(0);
  await card.getByRole("button", { name: "Logo screen" }).click();
  await expect(page.locator(".rc-overlay-top")).toContainText("Logo screen");
  await expect(page.locator(".rc-overlay-top").getByRole("button", { name: "Take off" })).toHaveCount(0);
  await card.getByRole("button", { name: "Logo screen" }).click();
  await expect(page.locator(".rc-overlay-top")).toContainText("Nothing");
  expect(errors).toEqual([]);
});
