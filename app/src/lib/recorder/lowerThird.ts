// The Recorder's lower third: the one look. The Program Order item (name and detail) is drawn onto the video as a dark
// strip with a bold name, a thin divider and a spaced role line. A verse read in the role's place shows there too.
// When the name changes, the strip stays and only the words change: the old words lift out, then the new ones rise in.
// Pure lookup plus canvas drawing; no React.
import type { DeckItem, ProjSlide } from "../../pages/Projector";
import { stripMarkers } from "../richtext";

// Smooth start and end (no fast jump at either end), so the bar changes stay subtle
const soft = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };
// The word motion's curve, cubic-bezier(0.22, 1, 0.36, 1), close to an ease-out quint
const easeOut = (t: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 5);

// read: a verse shown in the role's place while it is read (ms = reading time)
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

// Sizes are for a 1080 px high picture and scale with the canvas
const STRIP_H = 140;     // the strip's height
const PAD_X = 64;        // left and right padding inside the strip
const NAME_PX = 60;      // the name
const ROLE_PX = 22;      // the role, verse or reference
const ROLE_SPACE = 0.2;  // letter spacing of the role, in em (uppercase reference only)
const DIVIDER_GAP = 28;  // from the name to the divider, and from the divider to the role
const NAME_SHARE = 0.6;  // the name may use this share of the width when a role is shown
const SLIDE_OUT = 0.35;  // the strip slides in from this share of its width
const BAR_IN_MS = 900;   // the strip eases in
const BAR_OUT_MS = 700;  // and out
const SUB_FADE_MS = 500; // a verse fades out and the reference line fades in over this time
const WORD_EXIT_MS = 220;      // the old words lift out, quickly, with no stagger
const NAME_DELAY_MS = 240;     // the name's first letter starts at 240 ms, 22 ms per letter
const NAME_STEP_MS = 22;
const ROLE_DELAY_MS = 480;     // the role's first letter starts at 480 ms, 14 ms per letter
const ROLE_STEP_MS = 14;
const WORD_RISE_MS = 480;      // a letter moves for 0.48 s, and fades in over 0.35 s
const WORD_FADE_MS = 350;
const WORD_RISE_PX = 28;
const WORD_EXIT_PX = 18;

const SANS = "Nunito, Arial, sans-serif";
const STRIP_FILL = "rgba(15, 20, 28, 0.92)";
const DIVIDER = "#5a6270";
const NAME_COLOR = "#ffffff";
const ROLE_COLOR = "#c9d1dc";
const VERSE_COLOR = "#f3ead2";

// Shorten with "..." when the text is wider than the space allows
function fitDots(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}...`).width > max) t = t.slice(0, -1);
  return `${t.trimEnd()}...`;
}

type BarPhase = "off" | "in" | "on" | "out";
type WordPhase = "idle" | "in" | "out";

// Keeps what is on screen and animates between captions
export class LowerThird {
  private shown: Caption | null = null;     // the caption drawn now
  private target: Caption | null = null;    // the caption that should be on screen
  private pending: Caption | null = null;   // the caption that comes in after the old words or bar leave
  private bar: BarPhase = "off";
  private barT0 = 0;
  private words: WordPhase = "idle";
  private wordsT0 = 0;
  private shownAt = 0;                      // when the current caption's words came in (the verse fade counts from here)

  set(next: Caption | null, now: number) {
    if (sameCaption(next, this.target)) return;
    this.target = next;
    if (!next) {
      // The whole strip leaves; nothing waits to come in after it
      if (this.shown && this.bar !== "out") { this.bar = "out"; this.barT0 = now; }
      this.words = "idle";
      this.pending = null;
      return;
    }
    if (!this.shown || this.bar === "off") { this.start(next, now); return; }
    if (this.bar === "out") { this.pending = next; return; }
    if (next.title !== this.shown.title) {
      // A new name: the strip stays, the old words lift out, then the new ones rise in
      this.pending = next;
      this.words = "out";
      this.wordsT0 = now;
      return;
    }
    // The same name with another verse or reference: the name stays where it is
    this.shown = next;
    this.shownAt = now;
  }

  private start(c: Caption, now: number) {
    this.shown = c;
    this.bar = "in";
    this.barT0 = now;
    this.startWords(now);
  }

  private startWords(now: number) {
    this.words = "in";
    this.wordsT0 = now;
    this.shownAt = now;
  }

  // 0 = hidden, 1 = fully on screen
  private barAt(now: number): number {
    const t = now - this.barT0;
    if (this.bar === "in") { if (t >= BAR_IN_MS) { this.bar = "on"; return 1; } return soft(t / BAR_IN_MS); }
    if (this.bar === "out") {
      if (t >= BAR_OUT_MS) { this.finishOut(now); return 0; }
      return 1 - soft(t / BAR_OUT_MS);
    }
    return this.bar === "on" ? 1 : 0;
  }

  private finishOut(now: number) {
    this.shown = null;
    this.bar = "off";
    this.words = "idle";
    const next = this.pending;
    this.pending = null;
    if (next) this.start(next, now);
  }

  draw(ctx: CanvasRenderingContext2D, W: number, H: number, now: number) {
    const s = H / 1080;
    if (this.words === "out" && now - this.wordsT0 >= WORD_EXIT_MS) {
      const next = this.pending;
      this.pending = null;
      if (next) { this.shown = next; this.startWords(now); } else this.words = "idle";
    }
    const p = this.barAt(now);
    const cap = this.shown;
    if (!cap || p <= 0) return;

    const stripH = STRIP_H * s;
    const x = -(1 - p) * W * SLIDE_OUT;
    const top = H - stripH;
    const centre = top + stripH / 2;
    const padX = PAD_X * s;
    const tx = x + padX;
    const hasRole = !!cap.read || !!cap.subtitle;
    const namePx = NAME_PX * s;
    const rolePx = ROLE_PX * s;
    const cap1 = namePx * 0.72;   // height of the name's capitals
    const cap2 = rolePx * 0.72;   // height of the role's capitals

    ctx.save();
    ctx.globalAlpha = p;
    ctx.fillStyle = STRIP_FILL;
    ctx.fillRect(x, top, W, stripH);

    // The name, and its line height: centred with the role when there is one
    ctx.textBaseline = "alphabetic";
    ctx.font = `800 ${namePx}px ${SANS}`;
    const nameMax = (W - 2 * padX) * (hasRole ? NAME_SHARE : 1);
    const name = fitDots(ctx, cap.title, nameMax);
    const nameW = ctx.measureText(name).width;
    // One row: the name, the divider and the role share the strip's centre line, so the name never moves
    const nameBase = centre + cap1 / 2;
    this.drawWords(ctx, name, tx, nameBase, `800 ${namePx}px ${SANS}`, NAME_COLOR, NAME_DELAY_MS, NAME_STEP_MS, now, 1, 0);

    if (hasRole) {
      const divX = tx + nameW + DIVIDER_GAP * s;
      const roleX = divX + DIVIDER_GAP * s;
      const roleMax = x + W - padX - roleX;
      const roleBase = centre + cap2 / 2;
      const verse = cap.read && cap.read.text ? cap.read.text : "";
      // While a verse is read it sits in the role's place; then the reference line fades in
      const fade = cap.read ? soft((now - (this.shownAt + cap.read.ms)) / SUB_FADE_MS) : 1;
      ctx.fillStyle = DIVIDER;
      ctx.fillRect(divX, centre - cap1 / 2, Math.max(1, 1.5 * s), cap1);
      if (verse && fade < 1) {
        ctx.font = `400 ${rolePx}px ${SANS}`;
        const line = fitDots(ctx, verse, roleMax);
        this.drawWords(ctx, line, roleX, roleBase, `400 ${rolePx}px ${SANS}`, VERSE_COLOR, ROLE_DELAY_MS, ROLE_STEP_MS, now, 1 - fade, 0);
      }
      if (cap.subtitle && fade > 0) {
        const font = `700 ${rolePx}px ${SANS}`;
        ctx.font = font;
        if ("letterSpacing" in ctx) ctx.letterSpacing = `${ROLE_SPACE * rolePx}px`;
        const line = fitDots(ctx, cap.subtitle.toUpperCase(), roleMax);
        this.drawWords(ctx, line, roleX, roleBase, font, ROLE_COLOR, ROLE_DELAY_MS, ROLE_STEP_MS, now, fade, ROLE_SPACE * rolePx);
        if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
      }
    }
    ctx.restore();
  }

  // Draws text one letter at a time. Letters rise and fade in, staggered; the old words lift out together.
  private drawWords(ctx: CanvasRenderingContext2D, text: string, x0: number, base: number, font: string, color: string,
    delay: number, step: number, now: number, alpha: number, spacing: number) {
    if (alpha <= 0) return;
    const base0 = ctx.globalAlpha;
    ctx.font = font;
    if ("letterSpacing" in ctx) ctx.letterSpacing = `${spacing}px`;
    ctx.fillStyle = color;
    const s = (ctx.canvas.height || 1080) / 1080;
    const chars = [...text];
    for (let k = 0; k < chars.length; k++) {
      const c = chars[k] === " " ? "\u00a0" : chars[k];
      const px = ctx.measureText(chars.slice(0, k).join("")).width;
      let a = 1;
      let dy = 0;
      if (this.words === "in") {
        const tt = now - this.wordsT0 - delay - step * k;
        if (tt <= 0) { a = 0; dy = WORD_RISE_PX * s; } else {
          a = Math.min(1, tt / WORD_FADE_MS);
          dy = WORD_RISE_PX * s * (1 - easeOut(tt / WORD_RISE_MS));
        }
      } else if (this.words === "out") {
        const q = Math.min(1, (now - this.wordsT0) / WORD_EXIT_MS);
        a = 1 - q;
        dy = -WORD_EXIT_PX * s * q;
      }
      if (a <= 0) continue;
      ctx.globalAlpha = base0 * alpha * a;
      ctx.fillText(c, x0 + px, base + dy);
    }
    ctx.globalAlpha = base0;
    if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
  }
}
