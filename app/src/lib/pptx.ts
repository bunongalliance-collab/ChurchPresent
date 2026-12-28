import { VERSE_SPLIT } from "./richtext";
// Shared PowerPoint export: turns projector slides into a 16:9 .pptx file.
// Verse numbers (marked with \u0001) take the verse-number colour, and each slide keeps its formatting.
import PptxGenJS from "pptxgenjs";
import { MARGIN_IN, SCRIPTURE_REF_BAND_PT, SLIDE_H_IN, SLIDE_PAD_PCT, SLIDE_W_IN, SLIDE_W_PT } from "./slides";
import { paragraphEnds } from "./richtext";
import { cleanLines } from "./hardLines";

// Ends a row of text: a line break, or (for justified text) a space so the words run on as one paragraph
export function breakRow(runs: { text: string; options: Record<string, unknown> }[], end: boolean) {
  if (!runs.length) return;
  if (end) runs[runs.length - 1].options.breakLine = true;
  else runs[runs.length - 1].text += " ";
}
import type { ProjDeck } from "../pages/Projector";
import { clampScrim, coverPhoto, safePhotoUrl, solidColor } from "./background";

const hex = (c: string) => solidColor(c).replace("#", "");

// The photo for a PowerPoint background, cropped to 16:9 first (PowerPoint would stretch the original).
// If the crop fails, the original address is used. Returns null when there is no photo.
export async function preparePhoto(photo: string | null | undefined, w = 1920, h = 1080): Promise<string | null> {
  const url = safePhotoUrl(photo);
  if (!url) return null;
  try { return await coverPhoto(url, w, h); } catch { return url; }
}

// Sets a slide's background to the photo, with a black layer at the given strength (0 to 0.7 opacity).
// A cropped JPEG arrives as a data address (its bytes go in `data`); otherwise the library fetches the address.
export function applyPhotoBackground(pptx: PptxGenJS, sl: ReturnType<PptxGenJS["addSlide"]>, path: string, scrim: number, w = SLIDE_W_IN, h = SLIDE_H_IN) {
  sl.background = path.startsWith("data:")
    ? { path: "lyric-background.jpg", data: path }
    : { path };
  sl.addShape(pptx.ShapeType.rect, {
    x: 0, y: 0, w, h,
    fill: { color: "000000", transparency: Math.round((1 - clampScrim(scrim)) * 100) },
    line: { type: "none" },
  });
}

export async function downloadDeckPptx(deck: ProjDeck, title: string) {
  if (!deck.slides.length) return;
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = title || "Presentation";
  const deckFg = hex(deck.fg);
  const numColor = hex(deck.numColor || "#f2c14e");
  const labelColor = hex(deck.labelColor || deck.fg);
  // A photo replaces each slide's own colour; each slide may have its own photo (Builder items), else the deck's.
  // Each photo is prepared once, however many slides use it.
  const photos = new Map<string, Promise<string | null>>();
  for (const s of deck.slides) {
    const sl = pptx.addSlide();
    const url = s.photo ?? deck.photo;
    let photoPath: string | null = null;
    if (url) {
      if (!photos.has(url)) photos.set(url, preparePhoto(url));
      photoPath = await photos.get(url)!;
    }
    if (photoPath) applyPhotoBackground(pptx, sl, photoPath, (s.photo ? s.scrim : deck.scrim) ?? 0.45);
    else sl.background = { color: hex(s.bg ?? deck.bg) };
    if (s.label && deck.showLabels) {
      sl.addText(s.label, {
        x: SLIDE_W_IN - MARGIN_IN - 3, y: SLIDE_H_IN - MARGIN_IN - 0.5, w: 3, h: 0.5,
        fontFace: deck.font, fontSize: 24, bold: true, color: labelColor, align: "right", valign: "bottom", margin: 0,
      });
    }
    // Text runs: verse numbers in their colour and smaller, the rest in the slide's formatting
    const base = {
      fontFace: s.font ?? deck.font,
      fontSize: s.size || deck.size,
      bold: s.fmt?.bold ?? true,
      italic: !!s.fmt?.italic,
      underline: s.fmt?.underline ? { style: "sng" } : undefined,
      color: hex(s.fmt?.color || s.fg || deckFg),
    };
    const runs: { text: string; options: Record<string, unknown> }[] = [];
    const ends = s.align === "justify" ? paragraphEnds(s.rows ?? []) : null;
    (s.rows ?? []).forEach((row, ri) => {
      cleanLines(row).split(VERSE_SPLIT).forEach((part, k) => {
        if (!part) return;
        const isNum = !!s.verse && k % 2 === 1;
        runs.push({
          text: isNum ? `${part} ` : k ? part.replace(/^ /, "") : part,
          options: isNum ? { ...base, color: hex(s.numColor || numColor), fontSize: Math.round((s.size || deck.size) * 0.5) } : { ...base },
        });
      });
      if (ri < (s.rows ?? []).length - 1) breakRow(runs, ends?.[ri] ?? true);
    });
    // The passage reference, bottom-right, on every slide of the passage (kept clear of the text)
    if (s.ref) sl.addText(s.ref, { x: SLIDE_W_IN - MARGIN_IN - 4.5, y: SLIDE_H_IN - MARGIN_IN - 0.4, w: 4.5, h: 0.4, fontFace: deck.font, fontSize: 14, color: hex(s.fg || deck.fg), transparency: 35, align: "right", valign: "bottom", margin: 0 });
    // The same inset as the preview (3% of the width), above the reference band. Body text is a block centred in that
    // area (its width is the widest line, measured); a title is centred; justified text fills the width.
    const padIn = (SLIDE_W_IN * SLIDE_PAD_PCT) / 100;
    const bandIn = s.ref ? (SLIDE_W_IN * SCRIPTURE_REF_BAND_PT) / SLIDE_W_PT : 0;
    const areaW = SLIDE_W_IN - 2 * padIn, areaH = SLIDE_H_IN - 2 * padIn - bandIn;
    sl.addText(runs as never, {
      x: padIn, y: padIn, w: areaW, h: areaH,
      align: s.titleOnly ? "center" : s.align ?? "left", valign: s.vertical === "flex-start" ? "top" : s.vertical === "flex-end" ? "bottom" : "middle", margin: 0, lineSpacingMultiple: 1.1, fit: "none",
    });
  }
  const safe = (title || "presentation").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "presentation";
  pptx.writeFile({ fileName: `${safe}.pptx` });
}
