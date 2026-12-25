import { expect, test } from "@playwright/test";

// The Live page keeps its setup (custom lower third text, lower third style, hidden) when the person leaves and comes back.
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

test("custom lower third text is still there after leaving and coming back", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/#live");
  await page.locator("#rc-custom-title").fill("Peace on Earth");
  await page.locator("#rc-custom-sub").fill("Mpăn Ta Neh");
  await page.evaluate(() => new Promise((r) => setTimeout(r, 300))); // the save runs on change

  await page.goto("/#program");
  await page.goto("/#live");
  await expect(page.locator("#rc-custom-title")).toHaveValue("Peace on Earth");
  await expect(page.locator("#rc-custom-sub")).toHaveValue("Mpăn Ta Neh");
  expect(errors).toEqual([]);
});

test("blank Noel lower third button clears the custom text", async ({ page }) => {
  await page.goto("/#live");
  await page.locator("#rc-custom-title").fill("Old text");
  await page.getByRole("button", { name: "Blank Noel lower third" }).first().click();
  await expect(page.locator("#rc-custom-title")).toHaveValue("");
});

test("the lower third choices are under the switch and applies the choice", async ({ page }) => {
  await page.goto("/#live");
  const list = page.getByRole("radiogroup", { name: "What the lower third shows" });
  await expect(list).toBeVisible();
  await expect(page.getByRole("radio", { name: "Follows the service" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("radio", { name: "Type my own" }).click();
  await expect(page.getByRole("radio", { name: "Type my own" })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("#rc-custom-title")).toBeVisible();
  // Switching the lower third off keeps the choices in view but dims and locks them
  await page.getByRole("button", { name: "Lower 3rd", exact: true }).click();
  await expect(page.locator(".rc-p-lt.off")).toBeVisible();
  await expect(list).toBeVisible();
});
