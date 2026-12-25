import { expect, test, type Page } from "@playwright/test";
import { stubPrograms } from "./program-stub";

// Service slides: Cormorant Garamond, a fixed size for each kind of line, and nothing running off the slide
const draft = {
  church: "Montagnard Bunong Alliance Church", coverKind: "SUNDAY SERVICE", date: "2026-12-27", leader: "Druh Ndam", announcements: [], rows: [],
  lines: {
    0: [
      { id: "s", level: 0, text: "Opening Song" }, { id: "s1", level: 1, text: "100. Mpro Mro", songId: "song1" }, { id: "s2", level: 2, text: "Druh Ndam" },
      { id: "r", level: 0, text: "Scripture Reading" }, { id: "r1", level: 1, text: "Psalm 23:1–3", studyId: "s1" }, { id: "r2", level: 2, text: "Mary Tan" },
    ],
  },
};
const SONG = { id: "song1", title: "Mpro Mro", song_number: "100", look: { font: "Arial" }, lyrics: "Verse 1\nBrah Yê-su kơ lơm ia, mbĕng hom găp, Brah Huĕng Ueh ơi\nHơ-ngăn Brah Ndu Ngơi, ăn he mpơl ta nâm ƀư Nau Brah\nƯh Ởm Ỗ Ữ Ẵ Ẫ Ặ Ệ gjpqy" };

async function setUp(page: Page) {
  await stubPrograms(page);
  await page.route("**/rest/v1/lyric_songs*", (route) => route.fulfill({ json: [SONG] }));
  const study = { id: "s1", study_title: "Psalm 23", data: { font: "Arial", slides: [{ kind: "passage", title: "Psalm 23:1–3", text: "1 The Lord is my shepherd; I shall not want. 2 He maketh me to lie down in green pastures: he leadeth me beside the still waters. 3 He restoreth my soul." }] } };
  await page.route("**/rest/v1/scripture_studies*", (route) => route.fulfill({ json: [study] }));
  // Without database keys the app reads songs from this browser
  await page.addInitScript(([d, song]) => {
    localStorage.setItem("serviceProgramDraft5", JSON.stringify(d));
    localStorage.setItem("lyricsSongs", JSON.stringify([{ ...song, number: song.song_number }]));
  }, [draft, SONG] as const);
}

// Every line of the slide on screen is inside the slide
const overflow = (page: Page, scope: string) => page.locator(`${scope} .stage`).first().evaluate((stage) => {
  const box = stage.getBoundingClientRect();
  return [...stage.querySelectorAll(".text > div > div, .ref-tag, .tag")].filter((el) => {
    const r = el.getBoundingClientRect();
    return r.top < box.top - 1 || r.bottom > box.bottom + 1 || r.left < box.left - 1 || r.right > box.right + 1 || el.scrollWidth > el.clientWidth + 1;
  }).map((el) => el.textContent);
});
// A line's size as a share of its slide's width, with its font and weight
const look = (page: Page, selector: string) => page.locator(`.ss-stagewrap ${selector}`).first().evaluate((el) => {
  const s = getComputedStyle(el);
  const width = el.closest(".stage")!.clientWidth;
  return { share: Math.round((parseFloat(s.fontSize) / width) * 1000) / 10, family: s.fontFamily, weight: getComputedStyle(el.querySelector("span span") ?? el).fontWeight };
});

test("service slides use Cormorant Garamond and a size for each kind of line, and fit", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await setUp(page);
  await page.goto("/#service");
  const count = page.locator(".ss-count");
  await expect(count).toContainText("Slide 1 of");
  expect(await page.evaluate(() => [...document.fonts].some((f) => f.family.includes("Cormorant") && f.weight === "300 700" && f.status === "loaded"))).toBe(true);

  const item = await look(page, ".cat-item");
  expect(item.family).toContain("Cormorant Garamond");
  expect(item).toMatchObject({ share: 6.2, weight: "700" });
  expect(await look(page, ".cat-detail")).toMatchObject({ share: 3.6, weight: "400" });
  expect(await look(page, ".cat-name")).toMatchObject({ share: 1.6, weight: "400" });

  // Every slide fits
  const total = Number((await count.innerText()).split("of ")[1]);
  const shot = async (name: string) => {
    for (const scheme of ["light", "dark"] as const) {
      await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, scheme);
      await page.locator(".ss-stagewrap .stage").screenshot({ path: `${process.env.SHOTS ?? info.outputDir}/${info.project.name}-${name}-${scheme}.png` });
    }
  };
  let song = false, passage = false;
  for (let i = 1; i <= total; i++) {
    await expect(count).toContainText(`Slide ${i} of`);
    expect(await overflow(page, ".ss-stagewrap"), `slide ${i}`).toEqual([]);
    if (!song && await page.locator(".ss-stagewrap .tag").count()) { song = true; await page.waitForTimeout(1300); await shot("song"); }
    if (!passage && await page.locator(".ss-stagewrap .ref-tag").count()) {
      passage = true;
      expect(await look(page, ".ref-tag")).toMatchObject({ share: 1.6 });
      await page.waitForTimeout(1300);
      await shot("scripture");
    }
    if (i < total) await page.getByRole("button", { name: "Next →" }).click();
  }
  // Scripture studies load only with database keys (stubbed above); the reference's size is also checked below
  expect(song).toBe(true);
  info.annotations.push({ type: "scripture study slide checked", description: String(passage) });
  if (process.env.VITE_SUPABASE_URL) expect(passage).toBe(true);

  // No sideways scroll at this width
  expect(await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])).toEqual([page.viewportSize()!.width, page.viewportSize()!.width]);

  // The screen window shows the same font and sizes, and fits
  await page.getByRole("button", { name: "Present" }).filter({ visible: true }).first().click();
  const screen = await page.context().newPage();
  await screen.goto("/#projector");
  await expect(screen.locator(".stage .text")).toBeVisible();
  const counter = screen.locator(".counter");
  const n = Number((await counter.innerText()).split("/ ")[1]);
  await screen.keyboard.press("Home");
  for (let i = 1; i <= n; i++) {
    await expect(counter).toHaveText(`${i} / ${n}`);
    await expect(screen.locator(".rise")).toHaveCount(0);
    expect(await screen.locator(".stage").evaluate((el) => getComputedStyle(el).fontFamily)).toContain("Cormorant Garamond");
    expect(await overflow(screen, "body"), `screen slide ${i}`).toEqual([]);
    if (i < n) await screen.keyboard.press("ArrowRight");
  }
  expect(errors).toEqual([]);
});

test("a passage's reference has its own size on the screen", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lyricsDeck", JSON.stringify({
    font: "Cormorant Garamond", size: 60, bg: "obsidian", fg: "#f5f2ea", showLabels: true, sizes: { item: 6.2, detail: 3.6, name: 1.6, ref: 1.6 },
    slides: [{ rows: ["The Lord is my shepherd; I shall not want."], ref: "Psalm 23:1–3" }],
  })));
  await page.goto("/#projector");
  const tag = page.locator(".ref-tag");
  await expect(tag).toHaveText("Psalm 23:1–3");
  const share = await tag.evaluate((el) => (parseFloat(getComputedStyle(el).fontSize) / el.closest(".stage")!.clientWidth) * 100);
  expect(share).toBeCloseTo(1.6, 1);
  expect(await overflow(page, "body")).toEqual([]);
});
