import { expect, test } from "@playwright/test";

// Create a passage on the Scripture page, then check it reaches the Live slate, and that a recording is named after it.
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

test("a passage made on Scripture appears on the Live slate and in the recording name", async ({ page }) => {
  test.setTimeout(150000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const downloads: string[] = [];
  page.on("download", (d) => downloads.push(d.suggestedFilename()));
  await page.addInitScript(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });

  // 1. Create the passage on the Scripture page: John 3:16
  await page.goto("/#scripture");
  await page.evaluate(() => sessionStorage.removeItem("scriptureDraft"));
  await page.reload();
  await page.getByLabel("Book", { exact: true }).selectOption("JHN");
  await page.getByLabel("Chapter", { exact: true }).fill("3");
  await page.getByLabel("First verse", { exact: true }).fill("16");
  await page.getByLabel("Last verse", { exact: true }).fill("16");
  await page.getByRole("button", { name: "Fetch passage" }).click();
  await expect.poll(async () => page.evaluate(() => {
    const d = JSON.parse(sessionStorage.getItem("scriptureDraft") || "{}");
    return (d.slides || []).some((s: { kind: string; text?: string }) => s.kind === "passage" && (s.text || "").length > 0);
  }), { timeout: 60000 }).toBe(true);
  const draft = await page.evaluate(() => JSON.parse(sessionStorage.getItem("scriptureDraft") || "{}"));
  const first = draft.slides.find((s: { kind: string }) => s.kind === "passage");

  // 2. Live page: the card names the verse, and the preview slate shows it
  await page.goto("/#live");
  await expect(page.getByText(`Verse on the slate: ${first.title}`)).toBeVisible({ timeout: 15000 });
  await page.getByRole("switch", { name: "Intro slate" }).first().click();
  await page.locator("#rc-intro-type").first().selectOption("full");
  await page.locator("#rc-intro-pastor").first().fill("Pastor Test");
  await page.getByRole("button", { name: "Preview Slate" }).first().click();
  await expect(page.getByRole("button", { name: "Stop Preview" }).first()).toBeVisible();
  await page.waitForTimeout(1500);
  await page.locator("canvas:not(.rc-slate-pic)").first().scrollIntoViewIfNeeded();
  await expect(page.locator("canvas:not(.rc-slate-pic)").first()).toBeVisible();

  // 3. Record a short take: the file is named after the passage and the pastor, with the date
  await page.getByRole("button", { name: "Start recording" }).first().click();
  await page.getByRole("button", { name: "Add marker" }).first().click();
  await page.waitForTimeout(11500); // the intro is 10 seconds, the poster is taken after it
  await page.getByRole("button", { name: "Stop recording" }).first().click();
  await expect.poll(() => downloads.some((n) => n.endsWith(".mp4") || n.endsWith(".webm")), { timeout: 20000 }).toBe(true);
  await expect.poll(() => downloads.some((n) => n.endsWith(".jpg")), { timeout: 20000 }).toBe(true);
  const video = downloads.find((n) => /\.(mp4|webm)$/.test(n))!;
  // The file name writes ":" as "-" (Windows and Mac file names)
  expect(video).toContain(String(first.title).replace(/:/g, "-"));
  expect(video).toContain("Pastor Test");
  expect(video).toMatch(/\d{4}-\d{2}-\d{2}/);
  expect(errors).toEqual([]);
});
