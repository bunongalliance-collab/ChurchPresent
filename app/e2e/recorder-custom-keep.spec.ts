import { expect, test } from "@playwright/test";

// Show/Hide Lower Third turns the lower third on in one click, and stays on when the operator changes page.
test.use({ permissions: ["camera", "microphone"], launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] } });

test("Show/Hide Lower Third shows the lower third at once and stays on after changing page", async ({ page }) => {
  await page.goto("/#live");
  const lower = page.getByRole("button", { name: "Lower 3rd", exact: true });
  await expect(lower).toBeAttached({ timeout: 20000 });
  if ((await lower.getAttribute("aria-pressed")) === "true") await lower.click();
  await expect(lower).toHaveAttribute("aria-pressed", "false");

  await page.locator("#rc-custom-title").fill("Peace on Earth");
  await page.getByRole("button", { name: "Show/Hide Lower Third" }).click();
  await expect(page.getByRole("button", { name: "Show/Hide Lower Third" })).toHaveAttribute("aria-pressed", "true");
  await expect(lower).toHaveAttribute("aria-pressed", "true");

  await page.goto("/#projector");
  await page.goto("/#live");
  await expect(page.getByRole("button", { name: "Show/Hide Lower Third" })).toHaveAttribute("aria-pressed", "true", { timeout: 20000 });
  await expect(page.locator("#rc-custom-title")).toHaveValue("Peace on Earth");
});
