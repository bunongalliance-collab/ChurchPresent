import { test, expect } from "@playwright/test";

// The exact saved verse slide and deck settings (copied from the user's saved deck), loaded in the presenter.
const SLIDE = {"label":"","ref":"I Y-Yôhan 1:1-5","rows":["\u00011 Nau geh bơh ntơm sa ơm, nau nĕ","hên tăng jêh, nau nĕ măt hên saơ jêh,","nau nĕ hên uănh jêh, jêh ri ti hên pah","bi jêh ma nau ngơi rêh, \u00012 nau rêh tâm","mpơl jêh. Hên saơ jêh nau rêh jêh ri"],"segs":[[{"text":"\u00011 Nau geh bơh ntơm sa ơm, nau nĕ","f":null}],[{"text":"hên tăng jêh, nau nĕ măt hên saơ jêh,","f":null}],[{"text":"nau nĕ hên uănh jêh, jêh ri ti hên pah","f":null}],[{"text":"bi jêh ma nau ngơi rêh, \u00012 nau rêh tâm","f":null}],[{"text":"mpơl jêh. Hên saơ jêh nau rêh jêh ri","f":null}]],"verse":true,"numColor":"#f2c14e","size":58,"bg":"#213648","fg":"#f5f2ea","font":"Cormorant Garamond"};

test("presenter draws the exact saved verse inside its box", async ({ page }) => {
  const deck = { font: "Cormorant Garamond", size: 60, bg: "obsidian", fg: "#f5f2ea", showLabels: true, sizes: { item: 6.2, detail: 3.6, name: 1.6, ref: 1.6 }, slideBetweenItems: true,
    slides: [SLIDE, SLIDE], outline: [{ title: "Today's Verse", first: 0, count: 2, item: "Today's Verse", detail: "I Y-Yôhan 1:1-5", label: "N'kô Trong" }] };
  await page.addInitScript((d) => { localStorage.setItem("lyricsDeck", JSON.stringify(d)); }, deck);
  await page.goto("/#projector:presenter");
  await page.waitForTimeout(2500);
  const r = await page.evaluate(() => [...document.querySelectorAll(".stage .text")].slice(0, 2).map((t) => {
    const cs = getComputedStyle(t);
    return { box: t.clientHeight, content: t.scrollHeight, width: t.clientWidth, font: cs.fontSize, lh: cs.lineHeight, pb: cs.paddingBottom, pt: cs.paddingTop, ff: cs.fontFamily.slice(0, 30) };
  }));
  for (const x of r) expect(x.content, "verse text taller than its box").toBeLessThanOrEqual(x.box + 1);
});
