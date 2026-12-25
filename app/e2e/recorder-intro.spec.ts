import { expect, test } from "@playwright/test";
import { stubPrograms } from "./program-stub";

// The intro slate card on the Live page: switch, type, style, seconds, Preview Slate, and the Program dropdown.
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

test("the intro card is there, starts off, and keeps its settings after leaving", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await stubPrograms(page);
  await page.goto("/#live");
  await page.evaluate(() => localStorage.removeItem("recorderIntro"));
  await page.reload();
  await page.getByRole("tab", { name: "Overlays" }).click();
  const card = page.locator(".rc-p-intro");
  await expect(card).toHaveCount(1); // one card, phone or desktop layout
  const sw = card.getByRole("switch", { name: "Intro slate" });
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await card.getByRole("radio", { name: "Glass Lower-Glow" }).click();
  await card.locator("#rc-intro-type").selectOption("simple");
  await card.locator("#rc-intro-sec").fill("12");
  await page.evaluate(() => new Promise((r) => setTimeout(r, 200))); // the save runs on change
  await page.reload(); // a fresh visit: the settings come back from this browser
  await page.getByRole("tab", { name: "Overlays" }).click();
  const again = page.locator(".rc-p-intro");
  await expect(again.getByRole("switch", { name: "Intro slate" })).toHaveAttribute("aria-checked", "true");
  await expect(again.getByRole("radio", { name: "Glass Lower-Glow" })).toHaveAttribute("aria-checked", "true");
  await expect(again.locator("#rc-intro-type")).toHaveValue("simple");
  await expect(again.locator("#rc-intro-sec")).toHaveValue("12");
  expect(errors).toEqual([]);
});

test("the four style pictures show, and tapping one selects it", async ({ page }) => {
  await stubPrograms(page);
  await page.goto("/#live");
  await page.getByRole("tab", { name: "Overlays" }).click();
  const card = page.locator(".rc-p-intro");
  const radios = card.getByRole("radio");
  await expect(radios).toHaveCount(4);
  await expect(card.locator("canvas.rc-slate-pic")).toHaveCount(4);
  await card.getByRole("radio", { name: "Kinetic Split" }).click();
  await expect(card.getByRole("radio", { name: "Kinetic Split" })).toHaveAttribute("aria-checked", "true");
  await expect(card.getByRole("radio", { name: "Editorial Broadcast" })).toHaveAttribute("aria-checked", "false");
  // each picture has something drawn on it (not blank)
  const drawn = await card.locator("canvas.rc-slate-pic").first().evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let n = 0; for (let i = 0; i < d.length; i += 4 * 97) if (d[i + 1] > 40) n++;
    return n;
  });
  expect(drawn).toBeGreaterThan(20);
});

test("Preview Slate turns on, says so, and Stop Preview turns it off", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await stubPrograms(page);
  await page.goto("/#live");
  await page.getByRole("tab", { name: "Overlays" }).click();
  const card = page.locator(".rc-p-intro");
  const btn = card.getByRole("button", { name: "Preview Slate" });
  await expect(btn).toHaveAttribute("aria-pressed", "false");
  await btn.click();
  await expect(card.getByRole("button", { name: "Stop Preview" })).toHaveAttribute("aria-pressed", "true");
  await card.getByRole("button", { name: "Stop Preview" }).click();
  await expect(card.getByRole("button", { name: "Preview Slate" })).toHaveAttribute("aria-pressed", "false");
  expect(errors).toEqual([]);
});

test("today's program is picked, and its verse and pastor show on the card", async ({ page }) => {
  await stubPrograms(page);
  await page.goto("/#live");
  await page.evaluate(() => localStorage.removeItem("recorderIntro"));
  await page.reload();
  await page.getByRole("tab", { name: "Overlays" }).click();
  const picker = page.locator("#rc-program");
  await expect(picker).toHaveValue("p-today");
  await expect(page.locator(".rc-p-intro")).toContainText("Verse on the slate: John 3:16 · Pastor: Jordan Lee, Mary Tan");
});

test("choosing None, or a program with no verse, falls back to the church name and date", async ({ page }) => {
  await stubPrograms(page);
  await page.goto("/#live");
  await page.getByRole("tab", { name: "Overlays" }).click();
  const card = page.locator(".rc-p-intro");
  await page.locator("#rc-program").selectOption("");
  await expect(card).toContainText("No program chosen: the slate shows the church name and date.");
  await page.locator("#rc-program").selectOption("p-old");
  await expect(card).toContainText("This program has no Today's Verse");
});

test("with no programs, or when the list cannot load, the card says so", async ({ page }) => {
  await stubPrograms(page, { noPrograms: true });
  await page.goto("/#live");
  await page.getByRole("tab", { name: "Overlays" }).click();
  await expect(page.locator("#rc-program")).toHaveValue("");
  await expect(page.locator(".rc-p-intro")).toContainText("No program chosen");
  await stubPrograms(page, { failList: true });
  await page.reload();
  await page.getByRole("tab", { name: "Overlays" }).click();
  await expect(page.locator("#rc-program")).toContainText("Programs could not be loaded");
});

test("on a phone the card fits the screen width and its controls are on screen", async ({ page }) => {
  test.skip(test.info().project.name !== "phone", "phone layout only");
  await stubPrograms(page);
  await page.goto("/#live");
  await page.getByRole("tab", { name: "Overlays" }).click();
  const card = page.locator(".rc-p-intro");
  await card.scrollIntoViewIfNeeded();
  const vw = page.viewportSize()!.width;
  const box = (await card.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vw);
  for (const name of ["Preview Slate"]) {
    const b = (await card.getByRole("button", { name }).boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(vw);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("the Program dropdown is in the intro card", async ({ page }) => {
  await stubPrograms(page);
  await page.goto("/#live");
  await page.getByRole("tab", { name: "Overlays" }).click();
  await expect(page.locator("#rc-program")).toHaveCount(1);
  await expect(page.locator(".rc-p-intro #rc-program")).toBeVisible();
});
