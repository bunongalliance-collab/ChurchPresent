import { expect, test } from "@playwright/test";

// Show on screen turns the lower third on in one click, and stays on when the operator changes page.
test.use({ permissions: ["camera", "microphone"], launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] } });

test("Show on screen shows the lower third at once and stays on after changing page", async ({ page }) => {
  await page.goto("/#live");
  const lower = page.getByRole("button", { name: "Lower 3rd", exact: true });
  await expect(lower).toBeAttached({ timeout: 20000 });
  if ((await lower.getAttribute("aria-pressed")) === "true") await lower.click();
  await expect(lower).toHaveAttribute("aria-pressed", "false");

  await page.locator("#rc-custom-title").fill("Peace on Earth");
  await page.getByRole("button", { name: "Show on screen" }).click();
  await expect(page.getByRole("button", { name: "Take off screen" })).toBeVisible();
  await expect(lower).toHaveAttribute("aria-pressed", "true");

  await page.goto("/#projector");
  await page.goto("/#live");
  await expect(page.getByRole("button", { name: "Take off screen" })).toBeVisible({ timeout: 20000 });
  await expect(page.locator("#rc-custom-title")).toHaveValue("Peace on Earth");
});
