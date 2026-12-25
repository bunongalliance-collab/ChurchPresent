import { describe, expect, it } from "vitest";
import { resultFor, toProjDeck, SERVICE_FONT } from "./serviceDeck";
import { SERVICE_SIZES, textSlides } from "./servicePresentation";
import { FONTS, lyricLineHeight } from "./slides";

const lines = { 0: [
  { id: "a", level: 0, text: "Opening Prayer" }, { id: "a1", level: 1, text: "Mpro Mro 100" }, { id: "a2", level: 2, text: "Druh Ndam" },
  { id: "s", level: 0, text: "Opening Song" }, { id: "s1", level: 1, text: "Song", songId: "s1" },
  { id: "r", level: 0, text: "Reading" }, { id: "r1", level: 1, text: "Psalm 23", readingId: "r1" },
] };
const res = {
  songs: { s1: { id: "s1", title: "Song", number: "1", lyrics: "Verse 1\nBrah Yê-su", look: { font: "Arial" } } },
  songIdForLabel: () => undefined,
  readings: { r1: [{ rows: ["The Lord is", "my shepherd"], size: 60, font: "Arial" }] },
  studies: {},
};
const deck = () => toProjDeck(resultFor({ church: "Church", coverKind: "SUNDAY SERVICE", date: "2026-11-15", leader: "", announcements: [], rows: [], lines }, res));

describe("service slides' font and sizes", () => {
  it("uses Cormorant Garamond, without adding it to the other pages' font lists", () => {
    expect(SERVICE_FONT).toBe("Cormorant Garamond");
    expect(deck().font).toBe("Cormorant Garamond");
    expect(FONTS).not.toContain("Cormorant Garamond");
    expect(lyricLineHeight("Cormorant Garamond")).toBeGreaterThanOrEqual(1.18);
  });

  it("uses it for songs and readings saved with another font", () => {
    for (const s of deck().slides) expect(s.font).toBeUndefined();
  });

  it("lets a reading wrap across the full width in the new font", () => {
    expect(deck().slides.find((s) => s.rows?.[0] === "The Lord is")?.wrap).toBe(true);
  });

  it("sizes each category as a share of the slide width", () => {
    expect(SERVICE_SIZES).toEqual({ item: 6.2, detail: 3.6, name: 1.6, ref: 1.6 });
    expect(deck().sizes).toEqual(SERVICE_SIZES);
    const s = deck().slides.find((x) => x.rows?.[0] === "Opening Prayer")!;
    expect(s.cats).toEqual(["item", "detail", "name"]);
    expect(s.segs![0][0].f).toEqual({ bold: true });
    expect(s.segs![2][0].f).toEqual({ bold: false, color: "#f2c14e" });
  });

  it("splits one very long detail over more slides instead of running off, keeping every word", () => {
    const long = Array.from({ length: 300 }, (_, i) => `word${i}`).join(" ");
    const out = textSlides([{ text: "Announcements", kind: "title" }, { text: long, kind: "detail" }], { font: "Cormorant Garamond", bg: "obsidian", fg: "#f5f2ea" });
    expect(out.length).toBeGreaterThan(1);
    expect(out.flatMap((s) => s.rows!.slice(1)).join(" ")).toBe(long);
  });
});
