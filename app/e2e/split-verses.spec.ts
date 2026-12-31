import { expect, test, type Page } from "@playwright/test";

// Split verses on the Lyric page: labels a pasted song, puts the English under each part, and can be undone.
const V1 = "Mât ton nau Brah Amoh Yê-su\năn lĕ rngôch bunuyh tâm rnê", V2 = "Mâu dơi he chuêl ôh nau Păng rŏng\nmâu dơi chuêl nau Păng yỗ";
const C = "Gâp tâm rnê Păng, gâp tâm rnê Păng\nmât ton ma Biăp Ueh Brah Ndu";
const E1 = "Praise the name of Jesus\nlet all the people sing", E2 = "We can not forget His goodness\nnor forget His love";
const thumbs = (page: Page) => page.locator(".lv2-thumb-text").evaluateAll((els) => els.map((e) => (e.textContent ?? "").replace(/\uFEFF/g, "")));
const tags = (page: Page) => page.locator(".lv2-thumb-tag").allTextContents();

async function press(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole("button", { name: "More", exact: false }).filter({ hasText: /…|⋯|More/ }).first().click();
  await page.getByRole("button", { name: /^Split verses/ }).filter({ visible: true }).first().click();
}

for (const theme of ["light", "dark"]) test(`labels the verses and the chorus, with Undo (${theme})`, async ({ page, isMobile }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
  await page.goto("/#lyrics-v2");
  const song = ["Nau Mprơ", V1, C, V2, C].join("\n\n");
  await page.locator("#lyrics").fill(song);
  await press(page, isMobile);
  await expect(page.locator("#lyrics")).toHaveValue(`Verse 1\n${V1}\n\nChorus\n${C}\n\nVerse 2\n${V2}\n\nChorus\n${C}`);
  await expect(page.getByPlaceholder("Song title")).toHaveValue("Nau Mprơ");   // one line above the verses
  const said = page.getByText("2 verses and the chorus 2 times found.");
  await expect(said).toBeVisible();
  await expect.poll(() => tags(page)).toEqual(["V1", "Chorus", "V2", "Chorus"]);
  await said.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("split.png") });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const undo = page.getByRole("button", { name: "Undo Split verses" });
  if (isMobile) expect((await undo.boundingBox())!.height).toBeGreaterThanOrEqual(38);
  await undo.click();
  await expect(page.locator("#lyrics")).toHaveValue(song);
  await expect(page.getByPlaceholder("Song title")).toHaveValue("");
  await expect(said).toBeHidden();
  expect(errors).toEqual([]);
});

test("the English goes under each part, on the same slide", async ({ page, isMobile }) => {
  await page.goto("/#lyrics-v2");
  await page.locator("#lyrics").fill([V1, V2, E1, E2].join("\n\n"));
  await press(page, isMobile);
  await expect(page.getByText("with the English under each part")).toBeVisible();
  const flow = (t: string) => t.replace(/\s+/g, " ");
  await expect.poll(async () => (await thumbs(page)).map(flow)).toEqual([flow(`${V1} ${E1}`), flow(`${V2} ${E2}`)]);
  await page.locator(".lv2-thumb").first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("pair.png") });
  // Editing keeps the parts, and takes the offer to undo away
  await page.locator("#lyrics").press("End");
  await page.keyboard.type("!");
  await expect(page.getByRole("button", { name: "Undo Split verses" })).toBeHidden();
});

test("says what is missing instead of guessing", async ({ page, isMobile }) => {
  await page.goto("/#lyrics-v2");
  await page.locator("#lyrics").fill(`${V1}\n${V2}`);
  await press(page, isMobile);
  await expect(page.getByText("Put an empty line between them")).toBeVisible();
  await expect(page.locator("#lyrics")).toHaveValue(`${V1}\n${V2}`);
});
