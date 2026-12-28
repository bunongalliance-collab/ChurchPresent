import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import JSZip from "jszip";

// New slides start on the Obsidian theme on Lyric, Readings and Scripture, also in a browser that still remembers the
// old navy default. Colours someone picked stay. Nothing is read from or saved to the real database.

const OLD = { bg: "#213648", fg: "#f5f2ea" }, PICKED = { bg: "#5C1A1B", fg: "#F7F3EA" };
const PAGES = [
  { hash: "#lyrics-v2", stage: ".lv2-stage", remember: (c: typeof OLD) => ["session", "lyricsDraft", { lyrics: "Hello words", colorBg: c.bg, colorText: c.fg }] },
  { hash: "#readings-v2", stage: ".lv2-stage", remember: (c: typeof OLD) => ["session", "readingDraft", { content: "Hello words", look: c }] },
  { hash: "#scripture", stage: ".sc-big", remember: (c: typeof OLD) => ["local", "scriptureLookDefaults", c] },
] as const;

async function open(page: Page, p: (typeof PAGES)[number], colours: typeof OLD) {
  await page.route(/\/(rest|auth)\/v1\/|\/api\//, (r) => r.fulfill({ json: [] }));
  await page.addInitScript(([where, key, value]) => {
    sessionStorage.setItem("scriptureDraft", JSON.stringify({ title: "Scripture study", slides: [{ id: "a", kind: "custom", title: "", text: "Hello words" }], selectedId: "a", currentId: "" }));
    (where === "local" ? localStorage : sessionStorage).setItem(key as string, JSON.stringify(value));
  }, p.remember(colours) as unknown as [string, string, object]);
  await page.goto(`/${p.hash}`);
}
const paint = (page: Page, sel: string) => page.locator(sel).first().evaluate((e) => { const s = getComputedStyle(e); return { image: s.backgroundImage, colour: s.backgroundColor, text: s.color }; });

for (const p of PAGES) {
  test(`${p.hash}: the old default colours become Obsidian`, async ({ page }) => {
    await open(page, p, OLD);
    await expect(page.locator(p.stage).first()).toBeAttached();
    const s = await paint(page, p.stage);
    expect(s.image).toContain("rgb(20, 38, 74)");
    expect(s.text).toBe("rgb(241, 245, 249)");
  });
  test(`${p.hash}: colours someone picked are kept`, async ({ page }) => {
    await open(page, p, PICKED);
    await expect(page.locator(p.stage).first()).toBeAttached();
    expect(await paint(page, p.stage)).toEqual({ image: "none", colour: "rgb(92, 26, 27)", text: "rgb(247, 243, 234)" });
  });
}

test("Scripture: the PowerPoint file has the Obsidian colour as its background", async ({ page, isMobile }) => {
  test.skip(isMobile, "the same export on both sizes");
  await open(page, PAGES[2], OLD);
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /PowerPoint|pptx/i }).first().click()]);
  const xml = await (await JSZip.loadAsync(readFileSync((await file.path())!))).file("ppt/slides/slide1.xml")!.async("string");
  expect(xml.match(/<p:bg>.*?<\/p:bg>/)?.[0]).toContain('val="091124"');
});

test("Scripture: the slide's theme is marked, and the title box shows keyboard focus", async ({ page, isMobile }) => {
  test.skip(isMobile, "phones pick the theme in the side bar's menu");
  await open(page, PAGES[2], OLD);
  await page.locator(".fr-row").getByRole("tab", { name: "Style" }).click();
  await expect(page.locator(".fr-swatch[aria-pressed=true]")).toHaveAttribute("title", "Obsidian");
  await expect(page.locator(".fr-swatch[aria-pressed=true]")).toHaveCSS("outline-style", "solid");
  await page.locator("#sc-title").focus();
  expect(await page.locator("#sc-title").evaluate((e) => { const s = getComputedStyle(e); return [s.outlineStyle, s.outlineWidth]; })).toEqual(["solid", "2px"]);
});

test("Scripture on a phone: one set of format tools, and no sign-in box above the words", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone layout");
  await open(page, PAGES[2], OLD);
  await page.locator(".lv2-steps button", { hasText: "Words" }).tap();
  await expect(page.locator(".fc-bar")).toBeVisible();
  await expect(page.locator(".fr-row")).toBeHidden();
  await expect(page.locator(".sc-signin")).toBeHidden();
  await page.getByRole("button", { name: "More options" }).tap();
  for (const name of ["Left", "Centre", "Right"]) await expect(page.locator(".fc-sheet").getByRole("button", { name }).first()).toBeVisible();
  await expect(page.locator(".fc-sheet")).toContainText("Break");
});

for (const p of PAGES.slice(0, 2)) test(`${p.hash}: Present shows once on a wide screen`, async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop layout");
  await open(page, p, OLD);
  await expect(page.getByRole("button", { name: "Present", exact: true }).filter({ visible: true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Download PowerPoint" }).filter({ visible: true })).toHaveCount(1);
});
