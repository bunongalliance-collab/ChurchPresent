import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { fitVerse } from "./programPdf";

// Measured with a standard font: the same widths the PDF uses for its verse text
async function font() {
  const pdf = await PDFDocument.create();
  return pdf.embedFont(StandardFonts.TimesRomanItalic);
}

const VERSE = "The Lord is my shepherd; I shall not want. He maketh me to lie down in green pastures: he leadeth me beside the still waters. He restoreth my soul: he leadeth me in the paths of righteousness for his name's sake.";

describe("fitVerse", () => {
  it("keeps the size and the whole text when the verse already fits", async () => {
    const f = await font();
    const r = fitVerse("For God so loved the world.", f, 300, 200, 12);
    expect(r).toEqual({ size: 12, text: "For God so loved the world." });
  });

  it("sets a long verse smaller so all of it stays on the cover", async () => {
    const f = await font();
    const r = fitVerse(VERSE, f, 300, 50, 12);
    expect(r.size).toBeLessThan(12);
    expect(r.size).toBeGreaterThanOrEqual(8);
    expect(r.text).toBe(VERSE);
  });

  it("cuts with an ellipsis only when even the smallest size does not fit", async () => {
    const f = await font();
    const r = fitVerse(VERSE + " " + VERSE + " " + VERSE, f, 300, 20, 12);
    expect(r.size).toBe(8);
    expect(r.text.endsWith("…")).toBe(true);
  });
});
