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
  // On a phone the custom text fields appear under the "Custom text" option
  if (test.info().project.name === "phone") await page.getByRole("radio", { name: "Custom text" }).click();
  await page.locator("#rc-custom-title").fill("Peace on Earth");
  await page.locator("#rc-custom-sub").fill("Mpăn Ta Neh");
  await page.evaluate(() => new Promise((r) => setTimeout(r, 300))); // the save runs on change

  await page.goto("/#program");
  await page.goto("/#live");
  if (test.info().project.name === "phone") await page.getByRole("radio", { name: "Custom text" }).click();
  await expect(page.locator("#rc-custom-title")).toHaveValue("Peace on Earth");
  await expect(page.locator("#rc-custom-sub")).toHaveValue("Mpăn Ta Neh");
  expect(errors).toEqual([]);
});

test("blank Noel lower third button clears the custom text", async ({ page }) => {
  await page.goto("/#live");
  if (test.info().project.name === "phone") await page.getByRole("radio", { name: "Custom text" }).click();
  await page.locator("#rc-custom-title").fill("Old text");
  await page.getByRole("button", { name: "Blank Noel lower third" }).first().click();
  if (test.info().project.name === "phone") await page.getByRole("radio", { name: "Custom text" }).click();
  await expect(page.locator("#rc-custom-title")).toHaveValue("");
});
