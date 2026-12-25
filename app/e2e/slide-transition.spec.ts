import { expect, test, type Page } from "@playwright/test";
import { stubPrograms } from "./program-stub";

// Slide-in between order-of-worship items: Next and Back across an item slide; inside a song and jumps do not.
// Every animation that starts is recorded, so a "no animation" check cannot pass just because it has already ended.
const deck = {
  font: "Arial", size: 60, bg: "#0b2a4a", fg: "#ffffff", showLabels: true,
  slides: [{ rows: ["Opening Prayer"] }, { rows: ["Song one"] }, { rows: ["Song two"] }, { rows: ["Song three"] }],
  outline: [{ title: "Opening Prayer", first: 0, count: 1 }, { title: "Opening Song", first: 1, count: 3 }],
};

const record = () => {
  const w = window as unknown as { anims: string[] };
  w.anims = [];
  document.addEventListener("animationstart", (e) => { if (e.animationName.startsWith("slide-")) w.anims.push(e.animationName); }, true);
};
const anims = (page: Page) => page.evaluate(async () => {
  await new Promise((r) => setTimeout(r, 100));
  const w = window as unknown as { anims: string[] };
  return w.anims.splice(0).sort();
});
const FORWARD = ["slide-in-right", "slide-out-left"];
const BACK = ["slide-in-left", "slide-out-right"];

async function openProjector(page: Page, extra: object = {}) {
  await page.addInitScript(record);
  await page.addInitScript((d) => { localStorage.setItem("lyricsDeck", JSON.stringify(d)); }, { ...deck, ...extra });
  await page.goto("/#projector");
  await expect(page.locator(".counter")).toHaveText("1 / 4");
}
async function press(page: Page, key: string, at: number) {
  await page.keyboard.press(key);
  await expect(page.locator(".counter")).toHaveText(`${at} / 4`);
}

test("a move inside a song does not animate, a move to the next item does", async ({ page }) => {
  await openProjector(page);
  await press(page, "ArrowRight", 2);
  expect(await anims(page)).toEqual(FORWARD);
  // The classes and the leaving slide are removed when the animation ends
  await expect(page.locator(".slide-in, .slide-leaving")).toHaveCount(0);
  await expect(page.locator(".stage")).toHaveCount(1);
  await press(page, "ArrowRight", 3);
  expect(await anims(page)).toEqual([]);
  await press(page, "ArrowLeft", 2);
  expect(await anims(page)).toEqual([]);
  await press(page, "ArrowLeft", 1);
  expect(await anims(page)).toEqual(BACK);
});

test("a jump does not animate", async ({ page }) => {
  await openProjector(page);
  await press(page, "End", 4);
  expect(await anims(page)).toEqual([]);
  await press(page, "Home", 1);
  expect(await anims(page)).toEqual([]);
});

test("the setting off means no animation", async ({ page }) => {
  await openProjector(page, { slideBetweenItems: false });
  await press(page, "ArrowRight", 2);
  expect(await anims(page)).toEqual([]);
});

test("reduced motion means no animation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openProjector(page);
  await press(page, "ArrowRight", 2);
  expect(await anims(page)).toEqual([]);
  await expect(page.locator(".stage")).toHaveCount(1);
});

test("the Service Slides preview slides on Next and not on an outline click", async ({ page }) => {
  await page.addInitScript(record);
  await page.goto("/#service");
  const count = page.locator(".ss-count");
  await expect(count).toContainText("Slide 1 of");
  const wrap = page.locator(".ss-stagewrap");
  const height = (await wrap.boundingBox())!.height;
  await page.getByRole("button", { name: "Next →" }).click();
  await expect(count).toContainText("Slide 2 of");
  expect((await wrap.boundingBox())!.height).toBeCloseTo(height, 0);   // the preview keeps its size while sliding
  expect(await anims(page)).toEqual(FORWARD);
  await expect(page.locator(".ss-stagewrap .stage")).toHaveCount(1);
  // Rebuilding the preview (Refresh) is not a Next or Back step, even though the slides go away and come back
  await page.getByRole("button", { name: "Refresh" }).filter({ visible: true }).first().click();
  await page.waitForTimeout(500);
  await expect(count).toContainText("Slide 2 of");
  expect(await anims(page)).toEqual([]);
  await expect(page.locator(".slide-in, .slide-in-back")).toHaveCount(0);
  await page.locator(".ss-item").first().click();
  await expect(count).toContainText("Slide 1 of");
  expect(await anims(page)).toEqual([]);
});

test("a program with Slide between items unticked does not slide", async ({ page }) => {
  await stubPrograms(page);
  await page.addInitScript(record);
  await page.goto("/#program");
  const box = page.getByRole("checkbox", { name: "Slide between items" });
  await expect(box).toBeChecked();
  await box.uncheck();
  await page.reload();
  await expect(box).not.toBeChecked();
  await page.goto("/#service");
  const count = page.locator(".ss-count");
  await expect(count).toContainText("Slide 1 of");
  await page.getByRole("button", { name: "Next →" }).click();
  await expect(count).toContainText("Slide 2 of");
  expect(await anims(page)).toEqual([]);
  await page.getByRole("button", { name: "Present" }).filter({ visible: true }).first().click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("lyricsDeck") ?? "{}").slideBetweenItems)).toBe(false);
});
