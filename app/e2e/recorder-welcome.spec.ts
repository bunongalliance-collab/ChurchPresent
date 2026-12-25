import { expect, test } from "@playwright/test";
import { stubPrograms } from "./program-stub";

// The Video screens card on the Live page: the Program it uses, the Welcome text, and the preview.
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

test("the Video screens card shows the Welcome text preview, the On screen status and the labels", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await stubPrograms(page);
  await page.goto("/#live");
  await page.getByRole("tab", { name: "Overlays" }).click();
  const card = page.locator(".st-card", { has: page.getByRole("heading", { name: "Video screens" }) });
  await expect(card.getByRole("button", { name: "Logo screen" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Welcome screen" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Welcome (full screen)" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Welcome", exact: true })).toBeVisible();
  const box = card.getByLabel("Welcome text");
  await box.fill("Peace on Earth");
  await expect(card.getByText("Welcome card shows:")).toContainText("Peace on Earth");
  await card.getByRole("button", { name: "Use the Program text" }).click();
  await expect(box).toHaveValue("");
  await expect(card.getByText("Welcome card shows:")).toContainText("Welcome");
  await expect(card.getByText("On screen now:")).toContainText("Nothing");
  await card.getByRole("button", { name: "Logo screen" }).click();
  await expect(card.getByText("On screen now:")).toContainText("Logo screen");
  await card.getByRole("button", { name: "Logo screen" }).click();   // a second tap takes it off, no question asked
  await expect(card.getByText("On screen now:")).toContainText("Nothing");
  expect(errors).toEqual([]);
});
