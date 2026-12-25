import { expect, test, type Page } from "@playwright/test";
import { stubPrograms } from "./program-stub";

// Text rise between order-of-worship items: on Next and Back across an item the new slide's lines rise; inside a song and on jumps they do not.
// Every animation that starts is recorded, so a "no animation" check cannot pass just because it has already ended.
const deck = {
  font: "Arial", size: 60, bg: "#0b2a4a", fg: "#ffffff", showLabels: true,
  slides: [{ rows: ["Opening Prayer"] }, { rows: ["Song one"] }, { rows: ["Song two"] }, { rows: ["Song three"] }],
  outline: [{ title: "Opening Prayer", first: 0, count: 1 }, { title: "Opening Song", first: 1, count: 3 }],
};

const record = () => {
  const w = window as unknown as { anims: string[] };
  w.anims = [];
  document.addEventListener("animationstart", (e) => { if (e.animationName.startsWith("rise-")) w.anims.push(e.animationName); }, true);
};
const anims = (page: Page) => page.evaluate(async () => {
  await new Promise((r) => setTimeout(r, 100));
  const w = window as unknown as { anims: string[] };
  return [...new Set(w.anims.splice(0))];   // one event per text line
});
const RISE = ["rise-line"];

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
  expect(await anims(page)).toEqual(RISE);
  // Only the new slide is drawn, and the class is removed when the move is over
  await expect(page.locator(".rise")).toHaveCount(0);
  await expect(page.locator(".stage")).toHaveCount(1);
  await press(page, "ArrowRight", 3);
  expect(await anims(page)).toEqual([]);
  await press(page, "ArrowLeft", 2);
  expect(await anims(page)).toEqual([]);
  await press(page, "ArrowLeft", 1);
  expect(await anims(page)).toEqual(RISE);
});

test("the lines rise from below and fade in, one after the other, and end where they were", async ({ page }) => {
  await openProjector(page, { slides: [{ rows: ["Opening Prayer"] }, { rows: ["Line one", "Line two"] }, { rows: ["Song two"] }, { rows: ["Song three"] }] });
  // The key press and the reading happen inside the page, so the reading is taken while the lines are still moving
  const during = await page.evaluate(async () => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await new Promise((r) => setTimeout(r, 150));
    return [...document.querySelectorAll(".stage .text > div > div")].map((el) => {
      const css = getComputedStyle(el);
      return { y: new DOMMatrix(css.transform).m42, opacity: Number(css.opacity), stage: getComputedStyle(el.closest(".stage")!).transform };
    });
  });
  expect(during).toHaveLength(2);
  expect(during[0].y).toBeGreaterThan(0);
  expect(during[0].opacity).toBeLessThan(1);
  expect(during[1].opacity).toBeLessThan(during[0].opacity);   // the second line starts later
  expect(during[0].stage).toBe("none");                        // the slide itself does not move
  await page.waitForTimeout(1500);
  for (const line of await page.locator(".stage .text > div > div").all()) {
    await expect(line).toHaveCSS("transform", "none");
    await expect(line).toHaveCSS("opacity", "1");
  }
  await expect(page.locator(".rise")).toHaveCount(0);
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

test("the Service Slides preview rises on Next and not on an outline click", async ({ page }) => {
  await page.addInitScript(record);
  await page.goto("/#service");
  const count = page.locator(".ss-count");
  await expect(count).toContainText("Slide 1 of");
  const wrap = page.locator(".ss-stagewrap");
  const height = (await wrap.boundingBox())!.height;
  await page.getByRole("button", { name: "Next →" }).click();
  await expect(count).toContainText("Slide 2 of");
  expect((await wrap.boundingBox())!.height).toBeCloseTo(height, 0);   // the preview keeps its size during the move
  expect(await anims(page)).toEqual(RISE);
  await expect(page.locator(".ss-stagewrap .stage")).toHaveCount(1);
  await expect(page.locator(".rise")).toHaveCount(0);
  await anims(page);   // drop the events of lines that started later
  // Rebuilding the preview (Refresh) is not a Next or Back step, even though the slides go away and come back
  await page.getByRole("button", { name: "Refresh" }).filter({ visible: true }).first().click();
  await page.waitForTimeout(500);
  await expect(count).toContainText("Slide 2 of");
  expect(await anims(page)).toEqual([]);
  await expect(page.locator(".rise")).toHaveCount(0);
  await page.locator(".ss-item").first().click();
  await expect(count).toContainText("Slide 1 of");
  expect(await anims(page)).toEqual([]);
});

test("a program with Slide between items unticked does not animate", async ({ page }) => {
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
