import { describe, expect, it } from "vitest";
import { placeText, LYRIC_BOX_H, LYRIC_LH, LYRIC_PT, SLIDE_PAD, SLIDE_PAD_PT, buildDeck, fitLyricSize, lyricLineHeight, lyricSlides, splitRows } from "./slides";

const VERSE = [
  "Mâu dơi he chuêl ôh nau Păng rŏng, mâu dơi chuêl nau Păng yỗ.",
  "Kah gĭt ƀa-ƀơ tâm rnê lah ueh, yor lah Păng Brah toyh Ngăn.",
  "Kah gĭt ƀa-ƀơ tâm rnê lah ueh, Yor lah Păng Brah toyh Ngăn.",
];
const words = (t: string[]) => t.join(" ").split(/\s+/).filter(Boolean);
const H = LYRIC_BOX_H; // 10 px padding on every side plus the label band
const cap = Math.floor(H / (LYRIC_PT * LYRIC_LH));

describe("lyric slides", () => {
  it("gives fonts with tall accents more line spacing", () => {
    expect(lyricLineHeight("Arial")).toBe(LYRIC_LH);
    expect(lyricLineHeight("Georgia")).toBeGreaterThan(LYRIC_LH);
  });

  it("keeps every word, accent and diacritic, in order", () => {
    const { slides } = lyricSlides([VERSE], "Arial", LYRIC_PT);
    expect(slides.flatMap((s) => words([...s]))).toEqual(words(VERSE));
  });

  it("uses one fixed size on every slide and never holds more rows than fit", () => {
    const long = Array.from({ length: 9 }, (_, i) => `${VERSE[i % 3]}`);
    const { slides } = lyricSlides([long], "Arial", LYRIC_PT);
    expect(slides.length).toBeGreaterThan(1);
    for (const s of slides) {
      expect(s.size).toBe(LYRIC_PT);
      expect(s.lineH).toBe(LYRIC_LH);
      expect(s.left).toBe(true);
      expect(s.rows!).toBeLessThanOrEqual(cap);
    }
  });

  it("flows the lines of a verse together as one paragraph", () => {
    const { slides } = lyricSlides([["Brah Yê-su", "kơ lơm ia"]], "Arial", LYRIC_PT);
    expect(slides).toHaveLength(1);
    expect([...slides[0]]).toEqual(["Brah Yê-su kơ lơm ia"]);
  });

  it("keeps lyric text left-aligned inside its block, short or long", () => {
    const short = lyricSlides([["Brah Yê-su"]], "Arial", LYRIC_PT).slides[0];
    expect(short.vcenter).toBe(false);
    const long = lyricSlides([[...VERSE, ...VERSE]], "Arial", LYRIC_PT).slides[0];
    expect(long.vcenter).toBe(false);
  });

  it("fills the height inside the padding and the label band before starting a new slide", () => {
    // 70 pt at 1.15 line spacing: (540 - 16 - 24) / 80.5 = 6 rows per slide
    const { slides } = lyricSlides([[...VERSE, ...VERSE, ...VERSE, ...VERSE]], "Arial", LYRIC_PT);
    expect(slides.length).toBeGreaterThan(1);
    expect(Math.max(...slides.map((s) => (s as unknown as { rows: number }).rows))).toBe(Math.floor(LYRIC_BOX_H / (LYRIC_PT * 1.15)));
  });

  it("never leaves a single row alone on the last slide of a verse", () => {
    for (let n = 1; n <= 14; n++) {
      const lines = Array.from({ length: n }, (_, i) => VERSE[i % 3]);
      const { slides } = lyricSlides([lines], "Arial", LYRIC_PT);
      if (slides.length > 1) expect(slides[slides.length - 1].rows!).toBeGreaterThanOrEqual(2);
      expect(slides.flatMap((s) => words([...s]))).toEqual(words(lines));
    }
  });

  it("keeps a word that is wider than the slide, and warns", () => {
    const wide = "Ƀ".repeat(60);
    const { slides, tooWide } = lyricSlides([["Brah", wide, "Yê-su"]], "Arial", LYRIC_PT);
    expect(tooWide).toBe(true);
    expect(slides.flatMap((s) => words([...s]))).toEqual(["Brah", wide, "Yê-su"]);
  });

  it("keeps the title and number on their own lines of the title slide", () => {
    const deck = buildDeck({
      lyrics: "Verse 1\nBrah Yê-su kơ lơm ia\n\nChorus\nHơ-ngăn Brah", font: "Arial", perSlide: 4, removeRepeats: false,
      showTitle: true, songTitle: "Mât ton", songNumber: "4", customSize: 0, keepLines: true, fill: true,
    });
    expect([...deck.slides[0]]).toEqual(["Mât ton", "#4"]);
    expect(deck.slides.every((s) => s.size === LYRIC_PT)).toBe(true);
    expect(deck.slides.map((s) => s.label).filter(Boolean).length).toBeGreaterThan(0);
  });

  it("fit finds a size at which every verse is one slide, or 70 when they already are", () => {
    const small = fitLyricSize({ lyrics: "Verse 1\nBrah Yê-su kơ lơm ia", removeRepeats: false, font: "Arial" });
    expect(small).toBe(LYRIC_PT);
    const big = fitLyricSize({ lyrics: `Verse 1\n${[...VERSE, ...VERSE].join("\n")}`, removeRepeats: false, font: "Arial" });
    expect(big).toBeLessThan(LYRIC_PT);
    const deck = buildDeck({
      lyrics: `Verse 1\n${[...VERSE, ...VERSE].join("\n")}`, font: "Arial", perSlide: 4, removeRepeats: false,
      showTitle: false, songTitle: "", songNumber: "", customSize: big, keepLines: true, fill: true,
    });
    expect(deck.slides).toHaveLength(1);
  });
});

describe("even split and title-only slides", () => {
  const row = (endsPhrase: boolean) => ({ endsPhrase });
  const sizesOf = (cuts: [number, number][]) => cuts.map(([a, b]) => b - a);

  it("uses one inset on every page: 3% of the slide width", () => {
    expect(SLIDE_PAD).toBe("3%");
    expect(SLIDE_PAD_PT).toBeCloseTo(28.8);
  });

  it("splits 9 rows that fit 8 per slide as 5 and 4, not 8 and 1", () => {
    const rows = Array.from({ length: 9 }, () => row(false));
    expect(sizesOf(splitRows(rows, 8))).toEqual([5, 4]);
  });

  it("keeps every slide within the room and never leaves a single row when two would fit", () => {
    for (let cap = 2; cap <= 9; cap++) {
      for (let n = 1; n <= 40; n++) {
        const rows = Array.from({ length: n }, (_, i) => row(i % 3 === 2));
        const cuts = splitRows(rows, cap);
        const sizes = sizesOf(cuts);
        expect(sizes.reduce((x, y) => x + y, 0)).toBe(n);
        sizes.forEach((z) => expect(z).toBeLessThanOrEqual(cap));
        if (n >= 2 * Math.ceil(n / cap) && sizes.length > 1) sizes.forEach((z) => expect(z).toBeGreaterThanOrEqual(2));
        // ranges are contiguous and in order
        cuts.forEach(([a, b], k) => { if (k) expect(a).toBe(cuts[k - 1][1]); expect(b).toBeGreaterThan(a); });
      }
    }
  });

  it("moves a break to the end of a lyric line when one is close to the even point", () => {
    // cap 8, 10 rows: even point is row 5; row 4 (index 3) ends a lyric line, so the break goes there
    const rows = Array.from({ length: 10 }, (_, i) => row(i === 3 || i === 9));
    expect(sizesOf(splitRows(rows, 8))).toEqual([4, 6]);
  });

  it("marks title, number and heading slides as title-only, and song lines as not", () => {
    const d = buildDeck({
      lyrics: "Verse 1\n" + VERSE.join("\n"),
      font: "Arial", perSlide: 6, removeRepeats: false, showTitle: true,
      songTitle: "Brah Yê-su", songNumber: "12", customSize: 0, fill: true, keepLines: true,
    });
    expect(d.titleSlide.length).toBeGreaterThan(0);
    d.titleSlide.forEach((sl) => expect(sl.titleOnly).toBe(true));
    d.slides.slice(d.titleSlide.length).forEach((sl) => expect(sl.titleOnly).toBeFalsy());
  });
});

describe("every font size and font", () => {
  it("keeps every word, never overfills a slide, and never leaves one row alone, at each size and font", () => {
    for (const font of ["Arial", "Verdana", "Georgia", "Calibri", "Times New Roman"]) {
      for (const size of [36, 48, 58, 70]) {
        const lh = lyricLineHeight(font);
        const cap = Math.max(1, Math.floor((LYRIC_BOX_H + 0.01) / (size * lh)));
        for (let n = 1; n <= 24; n += 3) {
          const lines = Array.from({ length: n }, (_, i) => VERSE[i % 3]);
          const { slides } = lyricSlides([lines], font, size);
          expect(slides.flatMap((s) => words([...s]))).toEqual(words(lines));
          slides.forEach((s) => expect((s as unknown as { rows: number }).rows).toBeLessThanOrEqual(cap));
          if (slides.length > 1) expect((slides[slides.length - 1] as unknown as { rows: number }).rows).toBeGreaterThanOrEqual(2);
        }
      }
    }
  });
});

describe("passage slides fit at each size", () => {
  it("never holds more lines than the box takes, at several sizes", async () => {
    const { layoutPassage, SCRIPTURE_BOX_H, SCRIPTURE_BOX_W, LINE_H } = await import("./slides");
    const text = "Ngài cho tôi nằm nghỉ nơi đồng cỏ xanh tươi, dẫn tôi đi bên mé nước yên tĩnh. ".repeat(12);
    const words = text.split(/\s+/).filter(Boolean);
    for (const font of ["Arial", "Georgia"]) {
      for (const size of [28, 36, 40, 52]) {
        const { slides, tooWide } = layoutPassage(words, font, size, SCRIPTURE_BOX_W, SCRIPTURE_BOX_H);
        expect(tooWide).toEqual([]);
        const capacity = Math.max(1, Math.floor((SCRIPTURE_BOX_H + 0.01) / (size * LINE_H)));
        slides.forEach((s) => expect(s.length).toBeLessThanOrEqual(capacity));
        expect(slides.flat().join(" ").split(/\s+/).filter(Boolean)).toEqual(words);
      }
    }
  });
});

describe("placement", () => {
  it("auto: body at the left margin and in the middle, titles centred both ways", () => {
    expect(placeText(false)).toEqual({ textAlign: "left", vertical: "center" });
    expect(placeText(true)).toEqual({ textAlign: "center", vertical: "center" });
  });
  it("a chosen setting applies to body and title alike", () => {
    expect(placeText(false, "right", "top")).toEqual({ textAlign: "right", vertical: "flex-start" });
    expect(placeText(true, "left", "bottom")).toEqual({ textAlign: "left", vertical: "flex-end" });
    expect(placeText(false, "center", "middle")).toEqual({ textAlign: "center", vertical: "center" });
  });
});
