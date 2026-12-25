// The Recorder's lower third: the current Program Order item (title and sub-items), drawn onto the video
// like a news broadcast name bar. Pure lookup plus canvas drawing; no React.
import type { DeckItem, ProjSlide } from "../../pages/Projector";
import { stripMarkers } from "../richtext";
import { fit, wrapLines } from "./lowerText";

// Smooth start and end (no fast jump at either end), so the changes stay subtle
const soft = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };
import { drawNoel, isNoelStyle, NOEL_STYLES, type NoelStyle } from "./lowerNoel";
import { drawRounded, isRoundedStyle, ROUNDED_STYLES, type RoundedStyle } from "./lowerRounded";
import { BUBBLE_STYLES, BubbleRain, drawBubble, isBubbleStyle, type BubbleStyle } from "./lowerBubble";
import { SnowGlobe } from "./lowerSnow";
import { drawFinal, FINAL_LABEL, FINAL_STYLE, isFinalStyle, type FinalStyle } from "./lowerFinal";

// read: a verse shown in place of the subtitle while it is read (ms = reading time)
export interface Caption { title: string; subtitle: string; read?: { text: string; ms: number } }

// What one slide says about itself: a scripture reference, or a lyric section label
export interface SlideCue { ref?: string; label?: string; read?: boolean; text?: string }

// The cue a slide sends to the lower third: its reference or label, and its verse text when it is marked to be read
export function slideCue(sl: ProjSlide): SlideCue {
  const text = (sl.rows ?? []).map((r) => stripMarkers(r)).join(" ").replace(/[\u0001-\u0003]/g, "").replace(/\s+/g, " ").trim();
  return { ref: sl.ref || undefined, label: sl.label || undefined, read: !!sl.fmt?.read, text: text || undefined };
}

// Reading time for a verse: 150 words a minute, between 4 and 20 seconds
export function readMs(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.min(20000, Math.max(4000, (words / 150) * 60000));
}

// The Program Order item that holds slide `index`. Older decks have only the joined title ("Item: detail").
// The subtitle is the slide's passage reference or section label when it has one, otherwise the item's detail.
export function captionAt(outline: DeckItem[] | undefined, index: number, cues?: SlideCue[]): Caption | null {
  const it = outline?.find((o) => index >= o.first && index < o.first + o.count);
  if (!it) return null;
  const cue = cues?.[index];
  const own = cue?.ref?.trim() || cue?.label?.trim() || "";
  const base = it.item !== undefined
    ? { title: it.label ?? it.item, subtitle: it.detail ?? "" }
    : (() => {
      const cut = it.title.indexOf(": ");
      return cut > 0 ? { title: it.title.slice(0, cut), subtitle: it.title.slice(cut + 2) } : { title: it.title, subtitle: "" };
    })();
  const read = cue?.read && cue.text?.trim() ? { text: cue.text.trim(), ms: readMs(cue.text) } : undefined;
  return { title: base.title, subtitle: own || base.subtitle, ...(read ? { read } : {}) };
}

export const sameCaption = (a: Caption | null, b: Caption | null) =>
  a === b || (!!a && !!b && a.title === b.title && a.subtitle === b.subtitle && a.read?.text === b.read?.text);

// The bar's look. These are video graphics burned into the recording, so they are fixed colours, not theme tokens.
// classic uses the colours in the look; the other styles have fixed colours of their own.
export type LowerStyle = "classic" | "glass" | "serif" | "cream" | "bare" | "caps" | "christmas" | NoelStyle | RoundedStyle | BubbleStyle | FinalStyle;
// The Look list: the Noel group, the Rounded group and the Bubble group. The plain styles above are no longer offered.
export const LOWER_STYLES: { id: LowerStyle; label: string }[] = [
  ...NOEL_STYLES,
  ...ROUNDED_STYLES,
  ...BUBBLE_STYLES,
  { id: FINAL_STYLE, label: FINAL_LABEL },
];
const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = "Nunito, Arial, sans-serif";

export interface LowerThirdLook { panel: string; accent: string; title: string; subtitle: string; font: string; style?: LowerStyle; showRain?: boolean }
export const DEFAULT_LOOK: LowerThirdLook = {
  panel: "rgba(18, 46, 37, 0.88)", accent: "#F2C14E", title: "#FFFFFF", subtitle: "#D3E7DB", font: "Nunito, Arial, sans-serif",
};

const IN_MS = 900; // subtle: the bar eases in and out over about a second
const OUT_MS = 700;
// The Christmas style is slower and softer
const SLOW_IN_MS = 1100;
const SLOW_OUT_MS = 800;
const SUB_FADE_MS = 500; // a verse fades out and the reference line fades in over this time

// Keeps what is on screen and animates between captions: the old bar slides out, then the new one slides in.
export class LowerThird {
  private shown: Caption | null = null;
  private target: Caption | null = null;
  private phase: "idle" | "in" | "out" = "idle";
  private t0 = 0;
  private shownAt = 0; // when the current caption came on screen
  private layoutLines = 0; // the tallest verse under the current title, so the bar and title keep their place
  private rain = new BubbleRain();
  private snow = new SnowGlobe();
  private slow = false; // the Christmas style moves more slowly, so its changes are soft

  set(next: Caption | null, now: number) {
    if (sameCaption(next, this.target)) return;
    this.target = next;
    // The same title with a different verse: the title stays where it is; only the verse changes
    if (next && this.shown && this.phase !== "out" && next.title === this.shown.title) {
      this.shown = next;
      this.shownAt = now;
      return;
    }
    if (this.shown && this.phase !== "out") { this.phase = "out"; this.t0 = now; }
    else if (!this.shown) this.startIn(now);
  }

  private startIn(now: number) {
    if (this.target?.title !== this.shown?.title) this.layoutLines = 0;
    this.shown = this.target;
    this.phase = this.shown ? "in" : "idle";
    this.t0 = now;
    this.shownAt = now;
  }

  // 0 = hidden, 1 = fully on screen
  private progress(now: number): number {
    const t = now - this.t0;
    const inMs = this.slow ? SLOW_IN_MS : IN_MS;
    const outMs = this.slow ? SLOW_OUT_MS : OUT_MS;
    if (this.phase === "in") { if (t >= inMs) { this.phase = "idle"; return 1; } return soft(t / inMs); }
    if (this.phase === "out") {
      if (t >= outMs) { this.startIn(now); return 0; }
      return 1 - soft(t / outMs);
    }
    return this.shown ? 1 : 0;
  }

  draw(ctx: CanvasRenderingContext2D, W: number, H: number, now: number, look: LowerThirdLook = DEFAULT_LOOK) {
    const style = look.style ?? "classic";
    this.slow = style === "christmas" || isNoelStyle(style) || isRoundedStyle(style) || isBubbleStyle(style) || isFinalStyle(style);
    const p = this.progress(now);
    const cap = this.shown;
    // The Christmas badge stays still while one caption changes to the next; only the strip moves
    if (style === "christmas") { if (cap) this.drawChristmas(ctx, cap, p, now, W, H, H / 1080, !!this.target); return; }
    if (isRoundedStyle(style)) { if (cap) drawRounded(ctx, style, cap, p, now, H); return; }
    if (isFinalStyle(style)) { if (cap) drawFinal(ctx, cap, p, now - this.shownAt, W, H); return; }
    if (isBubbleStyle(style)) {
      // The rain of words runs on its own, with or without a caption, while the lower third is on
      if (style === "bubble-snow") {
        if (look.showRain) this.snow.draw(ctx, now, W, H); else this.snow.reset();
      } else if (look.showRain) this.rain.draw(ctx, style, now, W, H); else this.rain.reset();
      if (cap) drawBubble(ctx, style, cap, p, now, H);
      return;
    }
    if (isNoelStyle(style)) { if (cap) drawNoel(ctx, style, cap, p, now, H, cap.read ? soft((now - (this.shownAt + cap.read.ms)) / SUB_FADE_MS) : 1, !!this.target); return; }
    if (!cap || p <= 0) return;
    const s = H / 1080; // sizes are set for 1080p and scale with the canvas
    // Every style sits on the video's left and bottom edges (no inset)
    const margin = 0;
    const bottom = 0;
    const serif = style === "serif" || style === "cream" || style === "bare";
    const fam = serif ? SERIF : style === "classic" ? look.font : SANS;
    // The same text sizes and height as the Noel bars, and the bar spans the full width of the video
    const titlePx = 54 * s;
    const subPx = 29 * s;
    const padX = (style === "classic" ? 34 : style === "glass" ? 44 : style === "bare" ? 8 : style === "caps" ? 48 : 48) * s;
    const accentW = style === "classic" ? 14 * s : 0;
    const maxText = W - 2 * margin - accentW - 2 * padX;
    ctx.save();
    ctx.textBaseline = "alphabetic";
    ctx.font = `700 ${titlePx}px ${fam}`;
    const title = fit(ctx, cap.title, maxText);
    const spaced = style === "caps" && "letterSpacing" in ctx;
    if (spaced) ctx.letterSpacing = `${3 * s}px`;
    ctx.font = `400 ${subPx}px ${fam}`;
    // While a verse is read it replaces the subtitle, wrapped over several lines; otherwise the subtitle is shortened as before
    // The line under the title: a verse while it is read, then the reference line. Both sit in the same place.
    const hasSlot = !!cap.read || !!cap.subtitle;
    const verseLines = cap.read ? wrapLines(ctx, style === "caps" ? cap.read.text.toUpperCase() : cap.read.text, maxText) : [];
    // Keep the tallest verse seen under this title: the bar keeps its height, so the title does not move
    this.layoutLines = Math.max(this.layoutLines, verseLines.length);
    const refLine = cap.subtitle ? fit(ctx, style === "caps" ? cap.subtitle.toUpperCase() : cap.subtitle, maxText) : "";
    // 0 while the verse shows, rising to 1 after its reading time: the verse fades out and the reference fades in
    const fade = cap.read ? soft((now - (this.shownAt + cap.read.ms)) / SUB_FADE_MS) : 1;
    const sub = hasSlot;
    const lh = subPx * 1.3;
    if (spaced) ctx.letterSpacing = "0px";
    const boxW = W; // full width of the video
    const boxH0 = 164 * s; // the Noel bars' height (its card with two subtitle lines)
    // A wrapped verse makes the bar taller: it grows upward, and its bottom edge stays where it is
    const reserved = hasSlot ? Math.max(1, this.layoutLines) : 0;
    const boxH = boxH0 + Math.max(0, reserved - 1) * lh;
    const x = margin - (1 - p) * (boxW * 0.35);
    const y = H - bottom - boxH;
    ctx.globalAlpha = p;
    const tx = x + accentW + padX;
    const titleY = y + (style === "classic" ? (sub ? 70 : 72)
      : style === "bare" ? 64
      : style === "caps" ? 74
      : style === "cream" ? (sub ? 84 : 88)
      : (sub ? 84 : 88)) * s;
    const subY = y + 150 * s;

    if (style === "classic") {
      ctx.fillStyle = look.panel;
      ctx.fillRect(x, y, boxW, boxH);
      ctx.fillStyle = look.accent;
      ctx.fillRect(x, y, accentW, boxH);
    } else if (style === "glass") {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.45)"; ctx.shadowBlur = 36 * s; ctx.shadowOffsetY = 10 * s;
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      ctx.beginPath(); ctx.roundRect(x, y, boxW, boxH, 12 * s); ctx.fill();
      ctx.restore();
      ctx.strokeStyle = "rgba(255,255,255,0.28)"; ctx.lineWidth = 2 * s;
      ctx.beginPath(); ctx.roundRect(x, y, boxW, boxH, 12 * s); ctx.stroke();
      if (sub) { ctx.fillStyle = "#F2C14E"; ctx.fillRect(tx, y + 106 * s, 56 * s, 3 * s); }
    } else if (style === "serif") {
      // soft dark fade at the bottom of the frame, then the panel and a thin gold frame inside it
      fadeBottom(ctx, W, H, s);
      const pg = ctx.createLinearGradient(x, y, x, y + boxH);
      pg.addColorStop(0, "rgba(20, 50, 41, 0.95)"); pg.addColorStop(1, "rgba(8, 26, 21, 0.92)");
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = 30 * s; ctx.shadowOffsetY = 8 * s;
      ctx.fillStyle = pg; ctx.fillRect(x, y, boxW, boxH);
      ctx.restore();
      ctx.strokeStyle = "rgba(226, 194, 122, 0.7)"; ctx.lineWidth = 1.5 * s;
      ctx.strokeRect(x + 10 * s, y + 10 * s, boxW - 20 * s, boxH - 20 * s);
    } else if (style === "cream") {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.4)"; ctx.shadowBlur = 30 * s; ctx.shadowOffsetY = 8 * s;
      ctx.fillStyle = "#F7EFD9"; ctx.fillRect(x, y, boxW, boxH);
      ctx.restore();
      ctx.fillStyle = "#C9A24E"; ctx.fillRect(x, y + boxH - 6 * s, boxW, 6 * s);
    } else if (style === "bare") {
      // no panel: the text sits on the picture, with a soft shadow for legibility
      fadeBottom(ctx, W, H, s);
      ctx.shadowColor = "rgba(0,0,0,0.7)"; ctx.shadowBlur = 18 * s; ctx.shadowOffsetY = 3 * s;
      ctx.fillStyle = "#F2C14E"; ctx.fillRect(tx, y + 88 * s, 180 * s, 4 * s);
    } else {
      // spaced capitals on a deep green bar, with a gold line fading along its base
      const pg = ctx.createLinearGradient(x, y, x + boxW, y);
      pg.addColorStop(0, "rgba(16, 42, 34, 0.94)"); pg.addColorStop(1, "rgba(16, 42, 34, 0.78)");
      ctx.fillStyle = pg; ctx.fillRect(x, y, boxW, boxH);
      const gl = ctx.createLinearGradient(x, 0, x + boxW, 0);
      gl.addColorStop(0, "rgba(242, 193, 78, 1)"); gl.addColorStop(1, "rgba(242, 193, 78, 0)");
      ctx.fillStyle = gl; ctx.fillRect(x, y + boxH - 4 * s, boxW, 4 * s);
    }

    const titleColor = style === "classic" ? look.title
      : style === "glass" ? "#FFFFFF" : style === "cream" ? "#1D503A"
      : style === "caps" ? "#FFFFFF" : "#FFFFFF";
    const subColor = style === "classic" ? look.subtitle
      : style === "glass" ? "rgba(235,244,238,0.92)" : style === "serif" ? "#E2C27A"
      : style === "cream" ? "#6B5A2E" : style === "bare" ? "#EDE6D3" : "#F2C14E";
    ctx.fillStyle = titleColor;
    ctx.font = `700 ${titlePx}px ${fam}`;
    ctx.fillText(title, tx, titleY);
    if (hasSlot) {
      ctx.fillStyle = subColor;
      ctx.font = `400 ${subPx}px ${fam}`;
      if (spaced && "letterSpacing" in ctx) ctx.letterSpacing = `${3 * s}px`;
      // The last line keeps the single-line position from the bottom; earlier verse lines stack above it
      const lastBase = y + boxH - (boxH0 - (subY - y));
      const baseAlpha = ctx.globalAlpha;
      if (verseLines.length && fade < 1) {
        ctx.globalAlpha = baseAlpha * (1 - fade);
        verseLines.forEach((line, k) => ctx.fillText(line, tx, lastBase - (verseLines.length - 1 - k) * lh));
      }
      if (refLine && fade > 0) {
        ctx.globalAlpha = baseAlpha * fade;
        ctx.fillText(refLine, tx, lastBase);
      }
      ctx.globalAlpha = baseAlpha;
    }
    ctx.restore();
  }

  // The Christmas bar: a crimson event badge joined to a dark info strip with the title and subtitle.
  // Sizes are the 1920 x 1080 sizes of the design, scaled by s. The badge rises and fades in; the strip is
  // revealed from its left edge. A verse marked to be read replaces the subtitle, wrapped over several lines.
  // live: a caption is still wanted (the bar is changing or staying). Then the badge stays fully shown; only when the
  // whole bar is leaving does the badge fade with the strip.
  private drawChristmas(ctx: CanvasRenderingContext2D, cap: Caption, p: number, now: number, W: number, H: number, s: number, live: boolean) {
    const left = 0;
    const bottom = H;
    const padY = 16 * s;
    const NAME = 36 * s;
    const ROLE = 20 * s;
    const READ = 25 * s;
    const stripPadL = 28 * s;
    const stripPadR = 36 * s;
    const overlap = 10 * s;
    const setSpacing = (px: number) => { if ("letterSpacing" in ctx) ctx.letterSpacing = `${px}px`; };

    // Badge: three lines, centred
    const BADGE = [
      { text: "Maak Noel", weight: 900, px: 23 * s, color: "#ffffff", space: 0.06 * 23 * s, upper: true },
      { text: "2026", weight: 800, px: 15 * s, color: "#f5d382", space: 0.2 * 15 * s, upper: false },
    ];
    const badgeFont = (b: { weight: number; px: number }) => `${b.weight} ${b.px}px ${SANS}`;
    ctx.save();
    let badgeTextW = 0;
    for (const b of BADGE) {
      ctx.font = badgeFont(b);
      setSpacing(b.space);
      badgeTextW = Math.max(badgeTextW, ctx.measureText(b.upper ? b.text.toUpperCase() : b.text).width);
      setSpacing(0);
    }
    const badgeW = Math.max(210 * s, badgeTextW + 2 * 26 * s);

    // Strip: the title, then the subtitle (or the verse being read). The verse and the subtitle share one line.
    const textMax = W - 2 * left - badgeW + overlap - stripPadL - stripPadR;
    ctx.font = `700 ${NAME}px ${SANS}`;
    const name = fit(ctx, cap.title, textMax);
    // 0 while the verse shows, rising to 1 after its reading time: the verse fades out and the subtitle fades in
    const fade = cap.read ? soft((now - (this.shownAt + cap.read.ms)) / SUB_FADE_MS) : 1;
    const GAP = 12 * s; // from the title's baseline to the top of the subtitle's capitals
    ctx.font = `400 ${READ}px ${SANS}`;
    const verseLines = cap.read ? wrapLines(ctx, cap.read.text, textMax) : [];
    // Keep the tallest verse seen under this title, so the strip keeps its height and the title does not move
    this.layoutLines = Math.max(this.layoutLines, verseLines.length);
    ctx.font = `700 ${ROLE}px ${SANS}`; setSpacing(0.05 * ROLE);
    const refLines = cap.subtitle ? [fit(ctx, cap.subtitle.toUpperCase(), textMax)] : [];
    setSpacing(0);
    const hasSlot = !!cap.read || !!cap.subtitle;
    const slotLines = hasSlot ? Math.max(1, this.layoutLines) : 0;
    const roleLh = READ * 1.3;
    const nameBaseRel = padY + NAME * 0.95;
    const bottomRel = slotLines
      ? nameBaseRel + GAP + READ * 0.72 + (slotLines - 1) * roleLh + READ * 0.3
      : nameBaseRel + NAME * 0.25;
    const stripH = bottomRel + padY;
    const stripX = left + badgeW - overlap;
    const stripW = W - stripX; // the strip runs to the right edge of the video
    const top = bottom - stripH;

    // Strip, revealed from its left edge
    // Soft start and end: the strip eases in and out, and fades with its reveal
    const reveal = p * p * (3 - 2 * p);
    ctx.save();
    ctx.globalAlpha = Math.min(1, reveal * 1.25);
    ctx.beginPath(); ctx.rect(stripX, top - 2 * s, stripW * reveal, stripH + 4 * s); ctx.clip();
    ctx.fillStyle = "rgba(15, 18, 23, 0.9)";
    ctx.beginPath(); ctx.roundRect(stripX, top, stripW, stripH, [0, 12 * s, 12 * s, 0]); ctx.fill();
    ctx.strokeStyle = "rgba(212, 164, 67, 0.7)"; ctx.lineWidth = 1.5 * s;
    ctx.beginPath(); ctx.moveTo(stripX, top); ctx.lineTo(stripX + stripW, top); ctx.moveTo(stripX, bottom); ctx.lineTo(stripX + stripW, bottom); ctx.stroke();
    ctx.strokeStyle = "rgba(212, 164, 67, 0.35)";
    ctx.beginPath(); ctx.moveTo(stripX + stripW, top); ctx.lineTo(stripX + stripW, bottom); ctx.stroke();
    const sweep = ctx.createLinearGradient(stripX, 0, stripX + stripW, 0);
    sweep.addColorStop(0, "#f5d382"); sweep.addColorStop(0.5, "#d4a443"); sweep.addColorStop(1, "rgba(212, 164, 67, 0)");
    ctx.fillStyle = sweep; ctx.fillRect(stripX, bottom - 3 * s, stripW, 3 * s);
    const tx = stripX + stripPadL;
    const nameBase = top + nameBaseRel;
    ctx.fillStyle = "#ffffff"; ctx.font = `700 ${NAME}px ${SANS}`; ctx.fillText(name, tx, nameBase);
    // The verse fades out and the subtitle fades in, on the same baseline
    const base = ctx.globalAlpha;
    const lineY = nameBase + GAP + READ * 0.72;
    if (verseLines.length && fade < 1) {
      ctx.globalAlpha = base * (1 - fade);
      ctx.fillStyle = "#f3ead2"; ctx.font = `400 ${READ}px ${SANS}`;
      verseLines.forEach((line, k) => ctx.fillText(line, tx, lineY + k * roleLh));
    }
    if (refLines.length && fade > 0) {
      ctx.globalAlpha = base * fade;
      ctx.fillStyle = "#e6c373"; ctx.font = `700 ${ROLE}px ${SANS}`; setSpacing(0.05 * ROLE);
      ctx.fillText(refLines[0], tx, lineY);
      setSpacing(0);
    }
    ctx.globalAlpha = base;
    setSpacing(0);
    ctx.restore();

    // Badge: rises 28 px into place and fades in, in front of the strip's left end
    const by = top;
    ctx.save();
    ctx.globalAlpha = live ? 1 : p;
    const bg = ctx.createLinearGradient(left, by, left + badgeW, by + stripH);
    bg.addColorStop(0, "#941923"); bg.addColorStop(1, "#3d060b");
    ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = 28 * s; ctx.shadowOffsetY = 14 * s;
    ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(left, by, badgeW, stripH, 12 * s); ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "#d4a443"; ctx.lineWidth = 1.5 * s;
    ctx.beginPath(); ctx.roundRect(left, by, badgeW, stripH, 12 * s); ctx.stroke();
    ctx.strokeStyle = "rgba(245, 211, 130, 0.28)"; ctx.lineWidth = 1 * s;
    ctx.beginPath(); ctx.roundRect(left + 4 * s, by + 4 * s, badgeW - 8 * s, stripH - 8 * s, 8 * s); ctx.stroke();
    // Three centred lines, spread evenly over the badge height
    // The lines are centred as one block: equal space above and below, and between the lines
    const capH = (b: { px: number }) => b.px * 0.72; // height of capital letters
    const LINE_GAP = 8 * s;
    const blockH = BADGE.reduce((h, b) => h + capH(b), 0) + LINE_GAP * (BADGE.length - 1);
    let yy = by + (stripH - blockH) / 2;
    for (const b of BADGE) {
      ctx.font = badgeFont(b);
      ctx.fillStyle = b.color;
      setSpacing(b.space);
      const text = b.upper ? b.text.toUpperCase() : b.text;
      const w = ctx.measureText(text).width - b.space; // the trailing spacing is not centred
      yy += capH(b);
      ctx.fillText(text, left + (badgeW - w) / 2, yy);
      yy += LINE_GAP;
      setSpacing(0);
    }
    ctx.restore();
    ctx.restore();
  }
}

// A soft dark fade across the bottom of the frame, for the styles that sit on the picture
function fadeBottom(ctx: CanvasRenderingContext2D, W: number, H: number, s: number) {
  const f = ctx.createLinearGradient(0, H - 300 * s, 0, H);
  f.addColorStop(0, "rgba(0,0,0,0)"); f.addColorStop(1, "rgba(0,0,0,0.38)");
  ctx.fillStyle = f; ctx.fillRect(0, H - 300 * s, W, 300 * s);
}
