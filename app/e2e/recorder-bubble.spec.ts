import { expect, test } from "@playwright/test";
test.use({ permissions: ["camera", "microphone"], launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] } });
test("picking a Bubble look turns the lower third on, even with no caption", async ({ page }) => {
  await page.goto("/#live");
  const sw = page.getByRole("button", { name: "Lower 3rd", exact: true });
  await expect(sw).toBeAttached({ timeout: 20000 });
  if ((await sw.getAttribute("aria-pressed")) === "true") await sw.click();
  await expect(sw).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Bubble", exact: true }).click(); // the looks are shown one family at a time
  await page.getByRole("button", { name: /Bubble · Deep Emerald/ }).first().click();
  await expect(sw).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".rc-p-lt")).not.toHaveClass(/off/);
});
