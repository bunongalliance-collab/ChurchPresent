import { cleanLines, HARD, isHard } from "./hardLines";

// Shared slide engine: turns lyrics text into slides. Pure functions, no DOM access.
// Ported from lyrics.html so the Lyrics page, the scripture page and the builder can share one engine.

// Widescreen 16:9 slide (13.33 × 7.5 in = 960 × 540 pt)
export const SLIDE_W_IN = 13.333;
export const SLIDE_H_IN = 7.5;
export const MARGIN_IN = 0.6; // safe area on all sides
export const USABLE_W = SLIDE_W_IN - 2 * MARGIN_IN; // inches
export const USABLE_H = SLIDE_H_IN - 2 * MARGIN_IN;
export const SLIDE_W_PT = 960;
// Text inset on every slide (Lyric, Scripture, Readings): 3% of the slide width on every side, one value for all pages
export const SLIDE_PAD_PCT = 3;
export const SLIDE_PAD_PT = (SLIDE_W_PT * SLIDE_PAD_PCT) / 100; // 28.8 pt
export const MAX_PT = 84;
export const MIN_PT = 28;
export const LINE_H = 1.3;
export const MIN_LH = 1.1; // tightest line spacing for a singing slide before its verse is split
// Singing slides use smaller margins, so the text can be bigger
export const SING_MARGIN_IN = 0.2;
export const SING_W_PT = (SLIDE_W_IN - 2 * SING_MARGIN_IN) * 72;
export const SING_H_PT = (SLIDE_H_IN - 2 * SING_MARGIN_IN) * 72;
// The recommended size for projection (readable from the back of the room). Automatic size never goes above it.
export const RECOMMENDED_PT = 58;
// Automatic size for singing slides: the recommended size, or smaller if the longest line would not fit the width
export const SING_MAX_PT = RECOMMENDED_PT;

// Average character width as a fraction of font size, per font (bold adds about 5%)
export const CHAR_W: Record<string, number> = { Arial: 0.487, Verdana: 0.58, Calibri: 0.44, Georgia: 0.52, "Times New Roman": 0.45, "Cormorant Garamond": 0.43 }; // average bold character width, measured (x1.05 safety factor applied in the engine)
// Cormorant Garamond is for the service slides only, so the other pages' font lists leave it out
export const FONTS = Object.keys(CHAR_W).filter((f) => f !== "Cormorant Garamond");

// Visible length of text: formatting markers (bold, colour, highlight, verse-number marks) take no space
const MARKER_RE = /\*\*|~~|__|\{#[0-9a-fA-F]{6}\}|\{\/\}|\{h#[0-9a-fA-F]{6}\}|\{\/h\}|\{\/?[vn]\}|[\u0001-\u0003\uFEFF]/g;
export const visLen = (t: string) => t.replace(MARKER_RE, "").length;


export interface Slide extends Array<string> {
  label?: string;
  size?: number;  // a font size for this slide only (singing slides use one size for all, so this is unused there)
  lineH?: number; // line spacing for this slide (singing slides tighten it to fit the height)
  left?: boolean; // a lyric slide: left-aligned inside the padded area
  vcenter?: boolean; // no longer used: lyric slides always start at the top (kept false for saved decks)
  rows?: number;     // a lyric slide: how many wrapped rows of text it holds
  titleOnly?: boolean; // a title, number or heading on its own: centred both ways on every page
  read?: boolean;    // a "@read" line sits above this verse: it is read on the lower third (not shown on the slide)
  start?: number;    // the line of the lyric text where this verse starts (used to set the read marker)
}

// A line that marks the verse under it as read on the lower third. It is not shown on the slide.
export const READ_MARKER = "@read";
export const isReadMarker = (line: string) => line.trim().toLowerCase() === READ_MARKER;

// Turn the read marker on or off for the verse that starts at line `start` of the lyric text.
// The marker sits directly above the verse (below any section label); other lines are left as they are.
export function setSectionRead(text: string, start: number, on: boolean): string {
  const lines = text.split("\n");
  const drop = new Set<number>();
  for (let i = start - 1; i >= 0; i--) {
    if (isReadMarker(lines[i])) drop.add(i);
    else if (!labelOf(lines[i])) break; // a blank line, or a lyric line of the verse above, ends the scan
  }
  const out = lines.filter((_, k) => !drop.has(k));
  if (on) out.splice(start - drop.size, 0, READ_MARKER);
  return out.join("\n");
}

export interface Notes {
  repeats: number;
  removeRepeats: boolean;
  title?: string;
  number?: string;
}

export interface Meta {
  title?: string;
  number?: string;
}

// "Title, ...", "Title: ...", "Number, 90", "#90", "Number #90"
export function metaOf(line: string): Meta | null {
  let m = line.match(/^\s*title\s*[:,\-]\s*(.+?)\s*$/i);
  if (m) return { title: m[1] };
  m =
    line.match(/^\s*(?:song\s*)?(?:number|no\.?)?\s*[:,]?\s*#\s*(\d+)\s*$/i) ||
    line.match(/^\s*(?:song\s*)?number\s*[:,]?\s*(?:as\s*)?#?\s*[:,]?\s*(\d+)\s*$/i);
  if (m) return { number: m[1] };
  return null;
}

// Section labels: [Verse 1], Verse 2, Chorus, v1, c2, bridge 1, and so on.
const LABEL_WORDS: Record<string, string> = {
  v: "V", verse: "V", c: "C", chorus: "C", b: "B", bridge: "B",
  "pre-chorus": "PC", prechorus: "PC", intro: "I", outro: "O", tag: "T", ending: "E", refrain: "C",
};
// "Plõ mpro" is only a verse marker in these songs: it is not shown on slides (see buildSections)
// Matches "Plõ mpro", "Plõ mprõ", "Plo mpro" and so on: accents are ignored when comparing
export const isIgnoredMarker = (line: string) =>
  line.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ") === "plo mpro";
export function labelOf(line: string): string {
  const m = line.match(/^\s*(\[)?\s*([\p{L}-]+(?: [\p{L}-]+)?)\s*(\d*)\s*:?\s*(\])?\s*$/iu);
  if (!m) return "";
  const word = m[2].toLowerCase();
  const short = LABEL_WORDS[word];
  if (!short) return "";
  // A lone "v", "c" or "b" counts only with a number or brackets
  if (!m[3] && !m[1] && word.length === 1) return "";
  if (short === "C") return "Chorus";
  return short + m[3];
}

// A line that only names or marks a section, and is not shown as lyrics
export const isLyricLabel = (line: string) => !!labelOf(line) || isIgnoredMarker(line) || isReadMarker(line);

// Break a pasted line into short phrases (about 8 words each, at most).
const TARGET_WORDS = 8;
const MIN_WORDS = 6;
// keepWhole: the line is one phrase, kept on one row (used for singing slides that follow the lyric's own lines)
export function splitLine(line: string, keepWhole = false): string[] {
  if (keepWhole) {
    // Break only at a colon or at the end of a sentence (. ! ? with an optional closing quote). Words are never changed.
    return line.trim().split(/(?<=:)\s+|(?<=[?!.]["”']?)\s+(?=\S)/u).map((p) => p.trim()).filter(Boolean);
  }
  const phrases: string[][] = [];
  for (const piece of line.replace(/(\p{Ll})(\p{Lu})/gu, "$1\n$2").split("\n")) {
    for (const clause of piece.match(/[^,.;:]+[,.;:]*/g) || []) {
      const words = clause.replace(/[,.;:]+$/, "").trim().split(/\s+/).filter(Boolean);
      if (!words.length) continue;
      const count = Math.ceil(words.length / TARGET_WORDS);
      const per = Math.ceil(words.length / count);
      for (let i = 0; i < words.length; i += per) phrases.push(words.slice(i, i + per));
    }
  }
  const merged: string[][] = [];
  for (const p of phrases) {
    const last = merged[merged.length - 1];
    if (last && (last.length < MIN_WORDS || p.length < MIN_WORDS) && last.length + p.length <= TARGET_WORDS) {
      merged[merged.length - 1] = last.concat(p);
    } else {
      merged.push(p);
    }
  }
  return merged.map((w) => w.join(" "));
}

// Remove repeated runs (6+ identical words in a row keep only the first copy).
export function cleanRepeats(text: string, notes: Notes): string {
  const spaced = text.replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2");
  const tokens: { w: string; k: string; brk: number; hard: boolean }[] = [];
  const re = /(\s*)(\S+)/gu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(spaced))) {
    const breaks = (m[1].match(/\n/g) || []).length;
    const k = m[2].toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
    tokens.push({ w: m[2], k, brk: tokens.length ? Math.min(breaks, 2) : 0, hard: m[1].includes(HARD) });
  }
  const n = tokens.length;
  const same = (a: number, b: number, len: number) => {
    for (let k = 0; k < len; k++) if (tokens[a + k].k !== tokens[b + k].k) return false;
    return true;
  };
  const out: typeof tokens = [];
  let i = 0;
  while (i < n) {
    let best = 0;
    for (let L = 6; L <= Math.floor((n - i) / 2); L++) {
      if (same(i, i + L, L)) { best = L; break; }
    }
    if (!best) { out.push(tokens[i]); i++; continue; }
    let reps = 1;
    while (i + (reps + 1) * best <= n && same(i, i + reps * best, best)) reps++;
    out.push(...tokens.slice(i, i + best));
    notes.repeats += reps - 1;
    i += reps * best;
  }
  return out.map((t, k) => (k === 0 ? "" : t.brk ? "\n".repeat(t.brk) + (t.hard ? HARD : "") : " ") + t.w).join("");
}

// Split lyrics into sections: blank lines and labels end a section.
export function buildSections(text: string, notes: Notes, keepWhole = false): Slide[] {
  // Singing slides keep the lyric exactly: no repeat removal, so every chorus is shown
  const removeReps = notes.removeRepeats && !keepWhole;
  const cleaned = removeReps ? cleanRepeats(text.normalize("NFC"), notes) : text.normalize("NFC");
  const sections: Slide[] = [];
  const seen = new Set<string>();
  let cur: string[] = [];
  let curLabel = "";
  // A read marker applies to the verse that follows it (until the verse ends)
  let curRead = false;
  let curStart = 0;
  const flush = () => {
    if (cur.length) {
      const sec = Object.assign([...cur], { label: curLabel, read: curRead, start: curStart }) as Slide;
      const key = cur.join("|").toLowerCase();
      if (cur.length >= 2 && seen.has(key) && removeReps) notes.repeats++;
      else { seen.add(key); sections.push(sec); }
      curRead = false;
    }
    cur = [];
  };
  const rawLines = cleaned.split("\n");
  for (let idx = 0; idx < rawLines.length; idx++) {
    const raw = rawLines[idx];
    const line = raw.trim();
    const meta = metaOf(line);
    if (meta) {
      flush();
      if (meta.title) notes.title = meta.title;
      if (meta.number) notes.number = meta.number;
      continue;
    }
    // The marker ends the section above it and is not shown; the lines under it are a plain verse
    if (isIgnoredMarker(line)) { flush(); curLabel = ""; continue; }
    if (isReadMarker(line)) { flush(); curRead = true; continue; }
    const lab = labelOf(line);
    if (lab) { flush(); curLabel = lab; continue; }
    if (!line) {
      if (cur.length) { flush(); curLabel = ""; }
      curRead = false;
      continue;
    }
    if (!cur.length) curStart = idx;
    const phrases = splitLine(line, keepWhole);
    // A typed Return: the line's first phrase carries the mark (see hardLines.ts), so the layout starts a new line there
    if (cur.length && isHard(raw) && phrases.length) phrases[0] = HARD + phrases[0];
    cur.push(...phrases);
  }
  flush();
  return sections;
}

// One size for the whole deck, so every slide looks the same on the projector.
export function deckSize(slides: string[][], font: string, perSlide: number): number {
  let maxChars = 0;
  for (const s of slides) {
    for (const line of s) {
      for (const w of line.split(/\s+/)) maxChars = Math.max(maxChars, visLen(w));
    }
  }
  if (!maxChars) maxChars = 10;
  const widthPt = (USABLE_W * 72) / (CHAR_W[font] * 1.05 * maxChars);
  const heightPt = (USABLE_H * 72) / (perSlide * LINE_H);
  return Math.max(MIN_PT, Math.min(MAX_PT, Math.floor(Math.min(widthPt, heightPt))));
}

// One font size for every singing slide: the largest size at which the longest lyric line fits the width.
// Verses and choruses are never shrunk to fit; their line spacing and height are handled per slide.
export function singingSize(sections: Slide[], font: string): number {
  let longest = 0;
  for (const sec of sections) for (const line of sec) longest = Math.max(longest, visLen(line));
  if (!longest) return SING_MAX_PT;
  // The biggest size at which the longest line fits the slide width, inside the tighter singing margins
  const fit = Math.floor((SING_W_PT * 0.98) / (CHAR_W[font] * longest));
  return Math.max(MIN_PT, Math.min(SING_MAX_PT, fit));
}

// How many rows fit on one slide at a font size (at least 1)
export function rowsThatFit(size: number): number {
  return Math.max(1, Math.floor((USABLE_H * 72) / (size * LINE_H)));
}

// Wrap lines to the slide width and split them across slides so nothing overflows.
// Line breaks the user typed are kept; long lines wrap onto extra rows.
export function flowLines(lines: string[], font: string, size: number, maxRows = Infinity): string[][] {
  const maxW = USABLE_W * 72;
  const widthOf = (t: string) => visLen(t) * CHAR_W[font] * 1.05 * size;
  const rows: string[] = [];
  for (const line of lines) {
    let cur = "";
    for (const word of line.split(/\s+/).filter(Boolean)) {
      const next = cur ? `${cur} ${word}` : word;
      if (cur && widthOf(next) > maxW) { rows.push(cur); cur = word; } else cur = next;
    }
    if (cur) rows.push(cur);
  }
  const per = Math.min(maxRows, rowsThatFit(size));
  const out: string[][] = [];
  for (let i = 0; i < rows.length; i += per) out.push(rows.slice(i, i + per));
  return out;
}

// Lay out one section as slides of up to perSlide rows. A section that fits stays on one slide.
export function packSection(sec: Slide, font: string, size: number, perSlide: number, paragraphBreaks = false, keepWhole = false): Slide[] {
  const maxW = USABLE_W * 72;
  const widthOf = (t: string) => visLen(t) * CHAR_W[font] * 1.05 * size;
  if (keepWhole) {
    // Singing slides: every slide uses the same font size (the deck size, set so the longest line fits the width).
    // A verse or chorus stays on one slide. Its line spacing tightens only as far as MIN_LH; if it is still too
    // tall, it is split across slides at a phrase boundary, with the same font size.
    const maxRows = Math.max(1, Math.floor(SING_H_PT / (size * MIN_LH)));
    const groups = Math.max(1, Math.ceil(sec.length / maxRows));
    const per = Math.ceil(sec.length / groups);
    const out: Slide[] = [];
    for (let i = 0; i < sec.length; i += per) {
      const rows = sec.slice(i, i + per).map(cleanLines);
      const lh = Math.min(LINE_H, SING_H_PT / (rows.length * size));
      const slide = Object.assign([...rows], { label: sec.label, lineH: Math.round(lh * 100) / 100 }) as Slide;
      out.push(slide);
    }
    return out;
  }
  const rows: string[] = [];
  let cur = "";
  for (const phrase of sec) {
    if (cur && isHard(phrase)) { rows.push(cur); cur = ""; }
    for (const word of phrase.split(/\s+/).filter(Boolean)) {
      const next = cur ? `${cur} ${word}` : word;
      // With paragraph breaks on, every verse (a word marked as a verse number) starts a new row
      if (cur && paragraphBreaks && word.startsWith("\u0001")) { rows.push(cur); cur = word; continue; }
      if (cur && widthOf(next) > maxW) {
        rows.push(cur);
        cur = word;
      } else {
        cur = next;
      }
    }
  }
  if (cur) rows.push(cur);
  // Never put more rows on a slide than fit its height at this size; extra rows flow to the next slide
  perSlide = Math.min(perSlide, rowsThatFit(size));
  const count = Math.ceil(rows.length / perSlide);
  const target = Math.ceil(rows.length / count) || 1;
  const slides: string[][] = [];
  for (let i = 0; i < rows.length; i += target) slides.push(rows.slice(i, i + target));
  const countWords = (sl: string[]) => sl.join(" ").split(/\s+/).filter(Boolean).length;
  // The last slide of a section needs at least 4 words; take the missing words from the slide before it
  if (slides.length > 1 && countWords(slides[slides.length - 1]) < 4) {
    const prev = slides[slides.length - 2];
    const last = slides[slides.length - 1];
    let need = 4 - countWords(last);
    const moved: string[] = [];
    for (let r = prev.length - 1; r >= 0 && need > 0; r--) {
      const ws = prev[r].split(" ");
      const take = Math.min(need, ws.length - 1);
      if (take > 0) {
        moved.unshift(ws.splice(ws.length - take, take).join(" "));
        prev[r] = ws.join(" ");
        need -= take;
      }
    }
    if (moved.length) {
      const mv = moved.join(" ");
      if (last.length < perSlide) last.unshift(mv);
      else last[0] = mv + " " + last[0];
    }
  }
  return slides.map((sl) => Object.assign(sl, { label: sec.label }) as Slide);
}

// Lyric slides: a fixed font size (70 pt), left-aligned inside a padded area: 10 px (8 pt) on every side, like the
// Scripture slides, plus a band at the bottom for the section label. The lyric lines of a verse flow together as one
// paragraph: words wrap naturally across the full width and a line break is never added when the next word fits.
// Breaks are kept only between verses and sections (each has its own slides). The text always starts at the top.
// When the next row would pass the bottom of the padded area it continues on a new slide, at the same size and
// padding, preferably at the end of a lyric line, otherwise at a word boundary. Words are never split or dropped.
export const LYRIC_PT = 70;
export const LYRIC_LH = 1.15; // tight enough to fill the slide; fits every Vietnamese mark in Arial and Times New Roman
// Fonts whose tallest accent plus deepest descender is taller than 1.15 em get more room (measured with the real fonts)
export const LYRIC_LH_BY_FONT: Record<string, number> = { Verdana: 1.22, Georgia: 1.3, Calibri: 1.3, "Cormorant Garamond": 1.22 };
export const lyricLineHeight = (font: string) => LYRIC_LH_BY_FONT[font] ?? LYRIC_LH;
export const LYRIC_LABEL_PT = 16;                    // section label (V1, C): small, in the band below the text
export const SLIDE_H_PT = SLIDE_W_PT * (SLIDE_H_IN / SLIDE_W_IN);
export const LYRIC_PAD_PT = SLIDE_PAD_PT;            // the same inset as every other page (SLIDE_PAD_PCT)
export const LYRIC_LABEL_BAND_PT = 24;               // room for the 16 pt label under the text
export const LYRIC_BOX_W = SLIDE_W_PT - 2 * LYRIC_PAD_PT;
export const LYRIC_BOX_H = SLIDE_H_PT - 2 * LYRIC_PAD_PT - LYRIC_LABEL_BAND_PT;
// The same space as shares of the slide, for PowerPoint (x of the width, y of the height)
export const LYRIC_PAD_X = LYRIC_PAD_PT / SLIDE_W_PT;
export const LYRIC_PAD_TOP = LYRIC_PAD_PT / SLIDE_H_PT;
export const LYRIC_PAD_BOTTOM = (LYRIC_PAD_PT + LYRIC_LABEL_BAND_PT) / SLIDE_H_PT;
// CSS padding is a share of the width on every side
export const LYRIC_PAD_CSS = `${(LYRIC_PAD_PT / SLIDE_W_PT) * 100}% ${(LYRIC_PAD_PT / SLIDE_W_PT) * 100}% ${((LYRIC_PAD_PT + LYRIC_LABEL_BAND_PT) / SLIDE_W_PT) * 100}%`;
// Where the label sits: inside the band, 10 px from the right and bottom edges (in cqw of the slide)
export const LYRIC_LABEL_INSET = `${(LYRIC_PAD_PT / SLIDE_W_PT) * 100}cqw`;
// Natural line height of each font in PowerPoint, so one line spacing looks the same everywhere
export const NATURAL_LH: Record<string, number> = { Arial: 1.149, Verdana: 1.215, Calibri: 1.22, Georgia: 1.136, "Times New Roman": 1.149 };

// Where a slide's text sits. "auto" is the default: body text starts at the left margin and sits in the middle of the
// slide; a title (titleOnly) is centred both ways. A chosen setting applies to every slide of the deck.
export type HAlign = "auto" | "left" | "center" | "right" | "justify";
export type VAlign = "auto" | "top" | "middle" | "bottom";
export const DEFAULT_H: HAlign = "auto";
export const DEFAULT_V: VAlign = "auto";
// The text-align and the vertical flex position for a slide's text block
export function placeText(titleOnly: boolean, h: HAlign = DEFAULT_H, v: VAlign = DEFAULT_V): { textAlign: "left" | "center" | "right" | "justify"; vertical: "flex-start" | "center" | "flex-end" } {
  const textAlign = h === "auto" ? (titleOnly ? "center" : "left") : h;
  const vAuto = "center";
  const vChoice = v === "auto" ? vAuto : v === "top" ? "flex-start" : v === "bottom" ? "flex-end" : "center";
  return { textAlign, vertical: vChoice as "flex-start" | "center" | "flex-end" };
}

// Split rows into slides so that the slides hold the same number of rows, as even as the room allows. A slide never
// holds more than cap rows, and never a single row when a slide could hold two. A break moves to the end of a lyric
// line when one is close to the even point. Returns [from, to) row ranges, in order.
export function splitRows(rows: { endsPhrase: boolean }[], cap: number): [number, number][] {
  const n = rows.length;
  if (!n) return [];
  const count = Math.ceil(n / cap);
  if (count <= 1) return [[0, n]];
  const minRows = n >= 2 * count ? 2 : 1;
  const even = Array.from({ length: count + 1 }, (_, k) => Math.round((k * n) / count));
  const win = Math.max(1, Math.floor(cap / 4));
  const nearPhraseEnd = (ideal: number) => {
    for (let d = 0; d <= win; d++) {
      for (const j of d ? [ideal + d, ideal - d] : [ideal]) if (j > 0 && j < n && rows[j - 1].endsPhrase) return j;
    }
    return ideal;
  };
  const cuts = even.map((c, k) => (k === 0 || k === count ? c : nearPhraseEnd(c)));
  const fits = cuts.every((_, k) => k === 0 || (cuts[k] - cuts[k - 1] >= minRows && cuts[k] - cuts[k - 1] <= cap));
  const use = fits ? cuts : even;
  return use.slice(1).map((to, k) => [use[k], to] as [number, number]);
}

// The paragraphs of a verse: its lines flow together, and a typed Return starts a new paragraph on the same slide
export function parasOf(sec: string[]): string[][] {
  const out: string[][] = [];
  for (const phrase of sec) {
    if (!out.length || isHard(phrase)) out.push([]);
    out[out.length - 1].push(cleanLines(phrase));
  }
  return out;
}

// paras: each paragraph is a list of lyric lines that flow together (a verse), or one line on its own (a title)
export function lyricSlides(paras: string[][], font: string, size: number, measure?: Measure): { slides: Slide[]; tooWide: boolean } {
  const W = LYRIC_BOX_W;
  const H = LYRIC_BOX_H;
  const limit = W * 0.99; // the browser draws text a little wider than the measure
  const widthOf = (t: string) => (measure ? measure(plainText(t), size) : visLen(t) * CHAR_W[font] * 1.05 * size);
  let tooWide = false;
  interface Row { text: string; para: number; endsPhrase: boolean }
  const rows: Row[] = [];
  paras.forEach((phrases, pi) => {
    let cur = "";
    let lastEnds = false; // the last word on the current row ends a lyric line
    phrases.forEach((phrase) => {
      const ws = phrase.split(/\s+/).filter(Boolean);
      ws.forEach((w, wi) => {
        if (widthOf(w) > limit) tooWide = true;
        const next = cur ? `${cur} ${w}` : w;
        if (cur && widthOf(next) > limit) { rows.push({ text: cur, para: pi, endsPhrase: lastEnds }); cur = w; } else cur = next;
        lastEnds = wi === ws.length - 1;
      });
    });
    if (cur) rows.push({ text: cur, para: pi, endsPhrase: true });
  });
  const lh = lyricLineHeight(font);
  const cap = Math.max(1, Math.floor((H + 0.01) / (size * lh)));
  const out: Slide[] = [];
  for (const [from, to] of splitRows(rows, cap)) {
    const slice = rows.slice(from, to);
    const byPara: string[][] = [];
    let lastPara = -1;
    for (const r of slice) {
      if (r.para !== lastPara) { byPara.push([]); lastPara = r.para; }
      byPara[byPara.length - 1].push(r.text);
    }
    const content = byPara.map((a) => a.join(" "));
    out.push(Object.assign(content, { size, lineH: lh, left: true, vcenter: false, rows: slice.length }) as Slide);
  }
  return { slides: out, tooWide };
}

// The largest size (down to 36 pt) at which every verse of the song fits on one slide. 70 pt when they already do.
export function fitLyricSize(opts: { lyrics: string; removeRepeats: boolean; font: string; measure?: Measure }): number {
  const sections = buildSections(opts.lyrics, { repeats: 0, removeRepeats: opts.removeRepeats }, true);
  for (let size = LYRIC_PT; size >= 36; size--) {
    if (sections.every((sec) => lyricSlides(parasOf(sec), opts.font, size, opts.measure).slides.length <= 1)) return size;
  }
  return 36;
}

export interface Deck {
  font: string;
  size: number;
  slides: Slide[];   // all slides, title slide first
  titleSlide: Slide[];
  title: string;
  number: string;
  notes: Notes;
  tooWide?: boolean; // a word is wider than the slide at this size
}

// Build the whole deck from the form values. Custom size overrides the automatic one when > 0.
export function buildDeck(opts: {
  lyrics: string;
  font: string;
  perSlide: number;
  removeRepeats: boolean;
  showTitle: boolean;
  songTitle: string;
  songNumber: string;
  customSize: number;
  paragraphBreaks?: boolean; // justified text: each verse starts its own row
  keepLines?: boolean;       // singing slides: each lyric line is one phrase and is never split
  fill?: boolean;            // lyric slides: fixed size (70 pt unless a size is chosen), left-aligned, padded, flowing onto new slides
  measure?: Measure;         // measures real text width (the browser); an estimate is used without it
}): Deck {
  const notes: Notes = { repeats: 0, removeRepeats: opts.removeRepeats };
  const sections = buildSections(opts.lyrics, notes, !!opts.keepLines);
  const title = opts.songTitle.trim() || notes.title || "";
  const number = (opts.songNumber.trim() || notes.number || "").replace(/^#/, "");
  const titleLines = [title, number ? `#${number}` : ""].filter(Boolean);
  const titleSlide: Slide[] = titleLines.length && opts.showTitle ? [Object.assign(titleLines, { titleOnly: true }) as Slide] : [];
  if (opts.fill && opts.keepLines) {
    const size = opts.customSize > 0 ? opts.customSize : LYRIC_PT;
    let tooWide = false;
    const run = (ps: string[][], sec?: Slide) => {
      const r = lyricSlides(ps, opts.font, size, opts.measure);
      if (r.tooWide) tooWide = true;
      if (!sec) return r.slides;
      // Every slide of a verse carries the verse's label, read flag and start line
      return r.slides.map((sl) => Object.assign(sl, {
        ...(sec.label ? { label: sec.label } : {}),
        ...(sec.read ? { read: true } : {}),
        start: sec.start,
      }) as Slide);
    };
    const titleFill: Slide[] = titleSlide.length ? run(titleLines.map((t) => [t])).map((sl) => Object.assign(sl, { titleOnly: true }) as Slide) : [];
    const filled = sections.flatMap((sec) => run(parasOf(sec), sec));
    return { font: opts.font, size, slides: [...titleFill, ...filled], titleSlide: titleFill, title, number, notes, tooWide };
  }
  const all = [...titleSlide, ...sections];
  let size: number;
  if (opts.customSize > 0) size = opts.customSize;
  else if (opts.keepLines) size = singingSize(sections, opts.font);
  else size = all.length ? deckSize(all, opts.font, opts.perSlide) : MAX_PT;
  const packed = sections.flatMap((sec) => packSection(sec, opts.font, size, opts.perSlide, !!opts.paragraphBreaks, !!opts.keepLines));
  // With a manual size, a long title wraps and flows onto extra slides instead of running past the edge
  const titleOut: Slide[] = opts.customSize > 0 && !opts.keepLines && titleSlide.length
    ? flowLines(titleLines, opts.font, size).map((rows) => Object.assign(rows, { titleOnly: true }) as Slide)
    : titleSlide;
  return {
    font: opts.font,
    size,
    slides: [...titleOut, ...packed],
    titleSlide: titleOut,
    title,
    number,
    notes,
  };
}

// Warnings for a size that is too big for the slide (estimate ignores extra wrapped rows)
export function sizeWarning(slides: Slide[], font: string, size: number): string {
  const tooWide = slides.some((s) => s.some((l) => l.length * CHAR_W[font] * 1.05 * size > USABLE_W * 72));
  const tooTall = slides.some((s) => s.length * size * LINE_H > USABLE_H * 72);
  return slides.length && (tooWide || tooTall)
    ? "Warning: at this size some lines may wrap or run past the edge of the slide. Try a smaller size."
    : "";
}

// Turn a typed shortcut line into the full word: "v1" → "Verse 1", "c2" → "Chorus 2", "b1" → "Bridge 1".
const FULL_WORD: Record<string, string> = { v: "Verse", c: "Chorus", b: "Bridge" };
export function expandShortcuts(text: string, caret: number): { text: string; caret: number } {
  const lines = text.split("\n");
  const caretLine = text.slice(0, caret).split("\n").length - 1;
  let changed = false;
  const out = lines.map((l) => {
    const m = l.match(/^(\s*)(v|c|b)\s*(\d+)\s*:?\s*$/i);
    if (!m) return l;
    changed = true;
    return `${m[1]}${FULL_WORD[m[2].toLowerCase()]} ${m[3]}`;
  });
  if (!changed) return { text, caret };
  const before = out.slice(0, caretLine).reduce((s, l) => s + l.length + 1, 0);
  return { text: out.join("\n"), caret: before + out[caretLine].length };
}

// Move finished "Title: ..." and "Number: ..." lines out of the lyrics (above the caret line only).
export function takeMetaLines(text: string, caret: number): { text: string; caret: number; title?: string; number?: string } {
  const caretLine = text.slice(0, caret).split("\n").length - 1;
  const kept: string[] = [];
  let removedBeforeCaret = 0;
  let changed = false;
  let title: string | undefined;
  let number: string | undefined;
  text.split("\n").forEach((l, i) => {
    const m = i < caretLine ? metaOf(l) : null;
    if (m && (m.title || m.number)) {
      changed = true;
      if (m.title) title = m.title;
      if (m.number) number = m.number;
      removedBeforeCaret += l.length + 1;
      return;
    }
    kept.push(l);
  });
  if (!changed) return { text, caret };
  return { text: kept.join("\n"), caret: Math.max(0, caret - removedBeforeCaret), title, number };
}

// Bulk add: each song starts with a "Title, ..." line, optionally followed by "Number, ...".
export interface ParsedSong { title: string; number: string; lyrics: string }
export function parseBulk(text: string): ParsedSong[] {
  const out: { title: string; number: string; lines: string[] }[] = [];
  let cur: { title: string; number: string; lines: string[] } | null = null;
  for (const line of text.replace(/\r/g, "").split("\n")) {
    const t = line.match(/^\s*title\s*[,:]\s*(.+?)\s*$/i);
    const n = line.match(/^\s*number\s*[,:#]?\s*#?\s*(.+?)\s*$/i);
    if (t) { cur = { title: t[1], number: "", lines: [] }; out.push(cur); }
    else if (cur && n && !cur.number && !cur.lines.some((l) => l.trim())) cur.number = n[1];
    else if (cur) cur.lines.push(line);
  }
  return out
    .map((s) => ({ title: s.title, number: s.number, lyrics: s.lines.join("\n").trim() }))
    .filter((s) => s.lyrics);
}

// Slide themes: Obsidian only. Each theme has its own background (gradient shape and colour) and its own text colour.
// Saved slides keep their own colours, so changing this list only changes what the picker offers.
export const COLOR_PRESETS: { name: string; bg: string; fg: string; num: string }[] = [
  { name: "Obsidian", bg: "obsidian", fg: "#F1F5F9", num: "#F59E0B" },
  { name: "Obsidian slate", bg: "obsidian-slate", fg: "#E2E8F0", num: "#93C5FD" },
  { name: "Obsidian ember", bg: "obsidian-ember", fg: "#FDE7C8", num: "#FB923C" },
  { name: "Obsidian emerald", bg: "obsidian-emerald", fg: "#D1FAE5", num: "#5EEAD4" },
  { name: "Obsidian violet", bg: "obsidian-violet", fg: "#EDE9FE", num: "#C4B5FD" },
];

// The themes shown in the picker: all the Obsidian options above.
export const PICKER_PRESETS = COLOR_PRESETS;

// Scripture slides: one text block that wraps at word boundaries, with 10 px padding (about 8 pt on the
// 960 pt slide) and a band at the bottom for the reference.
export const SCRIPTURE_PAD_PT = SLIDE_PAD_PT;
export const SCRIPTURE_REF_BAND_PT = 60;
export const SCRIPTURE_BOX_W = SLIDE_W_PT - 2 * SCRIPTURE_PAD_PT;
export const SCRIPTURE_BOX_H = SLIDE_W_PT * (SLIDE_H_IN / SLIDE_W_IN) - 2 * SCRIPTURE_PAD_PT - SCRIPTURE_REF_BAND_PT;
// Readings slides have no reference band: the text fills from 10 px below the top to 10 px above the bottom
export const READING_BOX_H = SLIDE_W_PT * (SLIDE_H_IN / SLIDE_W_IN) - 2 * SCRIPTURE_PAD_PT;

// How many lines the text takes when whole words wrap at the box width (Infinity if a word is too wide)
export function wrappedLineCount(text: string, font: string, size: number, boxW: number): number {
  const widthOf = (t: string) => visLen(t) * CHAR_W[font] * 1.02 * size;
  let lines = 0;
  let cur = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (widthOf(word) > boxW) return Infinity;
    const next = cur ? `${cur} ${word}` : word;
    if (cur && widthOf(next) > boxW) { lines++; cur = word; } else cur = next;
  }
  return cur ? lines + 1 : 0;
}

// The largest font size (up to maxPt) at which the wrapped text fits the block height
export function fitScripture(text: string, font: string, maxPt: number): number {
  for (let s = Math.floor(maxPt); s >= MIN_PT; s--) {
    if (wrappedLineCount(text, font, s, SCRIPTURE_BOX_W) * s * LINE_H <= SCRIPTURE_BOX_H) return s;
  }
  return MIN_PT;
}

// The largest font size (up to maxPt) at which the text wraps to at most maxLines visible lines and fits the
// block height. 0 when no size works. Used to split a passage so each slide shows the chosen number of lines.
export function fitForLines(text: string, font: string, maxLines: number, maxPt: number, manualPt = 0): number {
  const sizes = manualPt > 0 ? [manualPt] : Array.from({ length: Math.floor(maxPt) - MIN_PT + 1 }, (_, k) => Math.floor(maxPt) - k);
  for (const s of sizes) {
    const n = wrappedLineCount(text, font, s, SCRIPTURE_BOX_W);
    if (n <= maxLines && n * s * LINE_H <= SCRIPTURE_BOX_H) return s;
  }
  return 0;
}

// Width of text in pt at a font size (the browser measures it)
export type Measure = (text: string, size: number) => number;
export const plainText = (t: string) => t.replace(MARKER_RE, "");

// Automatic size for a passage: the largest size (up to cap) at which every word fits the width.
// The size is the same for the whole passage; it is never reduced for a single slide.
export function passageAutoSize(words: string[], font: string, cap: number, measure?: Measure): number {
  const widthOf = (w: string, s: number) => (measure ? measure(plainText(w), s) : visLen(w) * CHAR_W[font] * 1.02 * s);
  for (let s = Math.floor(cap); s >= MIN_PT; s--) {
    if (words.every((w) => widthOf(w, s) <= SCRIPTURE_BOX_W)) return s;
  }
  return MIN_PT;
}

// Lay out words in order at one font size: whole words per line, as many lines per slide as the height allows.
// A word with a typed-Return mark (flowWords in hardLines.ts) starts a new line, and its row keeps the mark.
// Returns the lines of each slide. Words wider than the box are placed alone and listed in tooWide (a warning).
export function layoutPassage(words: string[], font: string, size: number, boxW: number, boxH: number, measure?: Measure): { slides: string[][]; tooWide: string[] } {
  // The browser measures the real text when it can; the estimate is the fallback
  const widthOf = (t: string) => (measure ? measure(plainText(t), size) : visLen(t) * CHAR_W[font] * 1.02 * size);
  // A little extra room per line for the superscript verse numbers, so the last line never runs off the slide
  // Keep a 3% margin: the browser draws text a little wider than the measure, so a line that is exactly full would wrap early
  const limit = boxW * 0.97;
  // As many whole lines as the height holds. Verse numbers do not make a line taller (their line-height is 0),
  // so the slide fills from 10 px below the top edge down to the reference band.
  const capacity = Math.max(1, Math.floor((boxH + 0.01) / (size * LINE_H)));
  const lines: string[] = [];
  const tooWide: string[] = [];
  let cur = "";
  for (const w of words) {
    if (cur && isHard(w)) { lines.push(cur); cur = ""; }
    if (widthOf(w) > limit) {
      tooWide.push(cleanLines(w));
      if (cur) { lines.push(cur); cur = ""; }
      lines.push(w);
      continue;
    }
    const next = cur ? `${cur} ${w}` : w;
    if (cur && widthOf(next) > limit) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  const slides: string[][] = [];
  for (let i = 0; i < lines.length; i += capacity) slides.push(lines.slice(i, i + capacity));
  return { slides, tooWide };
}

// Padding inside every slide's text area: 10 px on the 1219 px wide projector, written as a share of the
// width so the projector and the previews show the same space around the text.
export const SLIDE_PAD = `${SLIDE_PAD_PCT}%`; // 3% of the slide width on every side (SLIDE_PAD_PCT)
// Scripture passage slides: the text starts SLIDE_PAD below the top and ends SLIDE_PAD above the reference band.
// The same bottom padding everywhere (preview, cards, projector), as a share of the slide width like SLIDE_PAD.
export const SCRIPTURE_PAD_BOTTOM = `calc(${SLIDE_PAD} + ${(SCRIPTURE_REF_BAND_PT / SLIDE_W_PT) * 100}%)`;

// The browser measures text with the same font the slide uses, so line breaks match what is shown
export function browserMeasure(font: string): Measure | undefined {
  if (typeof document === "undefined") return undefined;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return undefined;
  return (text, size) => {
    ctx.font = `700 100px "${font}", sans-serif`;
    return (ctx.measureText(text).width * size) / 100;
  };
}
