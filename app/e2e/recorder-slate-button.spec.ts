import { expect, test } from "@playwright/test";
import { stubPrograms } from "./program-stub";

// The Slate button under the camera picture: each tap goes to the next slate, then off, and nothing on the page moves.
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

test("each tap goes to the next slate, then off, and the choice is kept", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await stubPrograms(page);
  await page.goto("/#live");
  const chip = page.locator(".rc-slate-chip");
  await expect(chip).toHaveAccessibleName("Intro slate: Off. Tap to change");
  await page.evaluate(() => document.fonts.ready);
  const spot = async () => {
    const b = (await chip.boundingBox())!;
    const next = (await page.locator(".rc-slate-chip + button").boundingBox())!;
    return [b.x, b.width, b.height, next.x].map(Math.round);
  };
  const start = await spot();
  for (const name of ["Broadcast", "Letterbox", "Split", "Glass", "Off", "Broadcast", "Letterbox"]) {
    await chip.click();
    await expect(chip).toHaveAccessibleName(`Intro slate: ${name}. Tap to change`);
    expect(await spot(), name).toEqual(start);
    // The words fit inside the button
    expect(await chip.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight), name).toBe(true);
  }
  // Settings shows the same choice, and it comes back after a reload
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.locator(".rc-p-intro").getByRole("switch", { name: "Intro slate" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("radio", { name: "Cinema Letterbox" })).toHaveAttribute("aria-checked", "true");
  await page.reload();
  await expect(chip).toHaveAccessibleName("Intro slate: Letterbox. Tap to change");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
