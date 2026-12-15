// The six "Maak Noel 2026" lower thirds. Each keeps its design's panel, border, date block and right-hand mark, and
// its animations (sweep, breathing star, drifting snow, aurora, candle halo) run on the canvas clock `now`, so a
// recording moves the same way the preview does. Adapted from the Noel collection: the caption title sits in the
// serif, the subtitle is the gold italic descriptor, and the date block is the recording day (not a fixed date).
import type { Caption } from "./lowerThird";
import { fit, wrapLines } from "./lowerText";

export type NoelStyle = "noel-evergreen" | "noel-aurora" | "noel-snowfall" | "noel-candle" | "noel-sanctuary" | "noel-dawn";
export const NOEL_STYLES: { id: NoelStyle; label: string }[] = [
  { id: "noel-evergreen", label: "Noel 1 · Midnight Evergreen & Starlight" },
  { id: "noel-aurora", label: "Noel 2 · Pine Glass & Aurora Drift" },
  { id: "noel-snowfall", label: "Noel 3 · Balsam & Drifting Snowflakes" },
  { id: "noel-candle", label: "Noel 4 · Botanical Emerald & Candlelight" },
  { id: "noel-sanctuary", label: "Noel 5 · Quiet Sanctuary Snowfall" },
  { id: "noel-dawn", label: "Noel 6 · Evergreen Dawn & Drift" },
];
export const isNoelStyle = (s: string): s is NoelStyle => NOEL_STYLES.some((o) => o.id === s);

const SERIF = '"Cormorant Garamond", Georgia, "Times New Roman", serif';
const SANS = '"Plus Jakarta Sans", Nunito, Arial, sans-serif';
const GOLD = "#e8c97e";
const TITLE_COLOR = "#fffaf0";
const SUB_COLOR = "rgba(232, 243, 238, 0.78)";
const READ_COLOR = "#f3ead2";

type Mark = "star" | "star-dim" | "spark" | "dot" | "wave" | "dawn";
type Effect = "sweep" | "aurora" | "snow" | "halo";
interface Spec {
  bg: [number, string][]; border: string; shadow: number; date: "chip" | "block"; mark: Mark; markColor: string;
  effects: Effect[]; leftBar?: string; topLine?: string; ring?: string; flakes?: "A" | "B"; yr?: string;
}
const SPECS: Record<NoelStyle, Spec> = {
  "noel-evergreen": {
    bg: [[0, "rgba(13, 38, 31, 0.92)"], [0.58, "rgba(19, 54, 44, 0.88)"], [1, "rgba(12, 31, 26, 0.94)"]],
    border: "rgba(226, 193, 118, 0.34)", shadow: 0.45, date: "chip", mark: "star", markColor: "#e7c87e",
    effects: ["sweep"], topLine: "rgba(255, 244, 214, 0.14)",
  },
  "noel-aurora": {
    bg: [[0, "rgba(11, 34, 28, 0.9)"], [1, "rgba(11, 34, 28, 0.9)"]],
    border: "rgba(134, 219, 184, 0.28)", shadow: 0.48, date: "block", mark: "wave", markColor: "#8ee0be",
    effects: ["aurora"], yr: "NOEL ’26",
  },
  "noel-snowfall": {
    bg: [[0, "rgba(16, 46, 35, 0.94)"], [1, "rgba(24, 66, 50, 0.88)"]],
    border: "rgba(226, 193, 118, 0.3)", shadow: 0.48, date: "chip", mark: "spark", markColor: "#e6c67a",
    effects: ["snow"], flakes: "A",
  },
  "noel-candle": {
    bg: [[0, "rgba(10, 31, 27, 0.94)"], [1, "rgba(20, 56, 48, 0.9)"]],
    border: "rgba(242, 196, 125, 0.28)", shadow: 0.48, date: "block", mark: "dot", markColor: "#f3cf87",
    effects: ["halo"], leftBar: "#e6b86a",
  },
  "noel-sanctuary": {
    bg: [[0, "rgba(13, 39, 30, 0.94)"], [1, "rgba(20, 56, 43, 0.88)"]],
    border: "rgba(232, 201, 126, 0.28)", shadow: 0.5, date: "chip", mark: "star-dim", markColor: GOLD,
    effects: ["snow"], flakes: "A",
  },
  "noel-dawn": {
    bg: [[0, "rgba(18, 52, 41, 0.94)"], [1, "rgba(30, 74, 59, 0.88)"]],
    border: "rgba(236, 208, 138, 0.34)", shadow: 0.48, date: "block", mark: "dawn", markColor: "rgba(236, 208, 138, 0.85)",
    effects: ["snow"], flakes: "B", ring: "rgba(255, 250, 240, 0.06)",
  },
};

// Snowflakes: each sits at its % of the panel width, with the timing of the design's flake classes
const FLAKE_X = [14, 34, 56, 76, 91];
const FLAKE_SIZE = [10, 7, 11, 8, 10];
const FLAKE_DUR = [8, 9.5, 8.5, 10.5, 9];
const FLAKE_DELAY = [0, 3, 5, 2, 6.5];
const FLAKE_KIND: Record<"A" | "B", ("flake" | "dot" | "star")[]> = {
  A: ["flake", "dot", "flake", "star", "flake"],
  B: ["dot", "flake", "dot", "flake", "dot"],
};

// The date as the design shows it: the recording day
const MON_UP = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const MON_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MON_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function noelDate(d: Date) {
  const m = d.getMonth(), day = d.getDate(), y = d.getFullYear();
  return {
    mon: `${MON_UP[m]} ${y}`, day: String(day), year: String(y),
    short: `${MON_SHORT[m]} ${day}, ${y}`, long: `${MON_LONG[m]} ${day}, ${y}`,
  };
}

let fontsRequested = false;
// The Cormorant and Plus Jakarta faces come from the Google Fonts link in index.html; ask for them once so the canvas uses them
function requestFonts() {
  if (fontsRequested || typeof document === "undefined" || !document.fonts) return;
  fontsRequested = true;
  for (const f of ['700 40px "Cormorant Garamond"', 'italic 500 40px "Cormorant Garamond"', '400 20px "Plus Jakarta Sans"', '700 20px "Plus Jakarta Sans"']) {
    document.fonts.load(f).catch(() => {});
  }
}

const TAU = Math.PI * 2;
const wave01 = (t: number, period: number) => 0.5 - 0.5 * Math.cos((TAU * t) / period); // 0..1..0 over one period

function setSpacing(ctx: CanvasRenderingContext2D, px: number) {
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${px}px`;
}

// A four-point star, concave between the points (the design's ✦), at angle `rot`
function spark(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, rot = 0) {
  ctx.beginPath();
  for (let i = 0; i <= 4; i++) {
    const a = rot + (i * Math.PI) / 2;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.quadraticCurveTo(cx + Math.cos(a - Math.PI / 4) * r * 0.18, cy + Math.sin(a - Math.PI / 4) * r * 0.18, x, y);
  }
  ctx.closePath();
  ctx.fill();
}

// A six-arm snowflake (the design's ❄), drawn as lines so it does not depend on a font glyph
function flake(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.lineWidth = Math.max(0.9, r * 0.14);
  ctx.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    const ex = cx + Math.cos(a) * r, ey = cy + Math.sin(a) * r;
    ctx.moveTo(cx, cy); ctx.lineTo(ex, ey);
    for (const sgn of [-1, 1]) {
      const b = a + sgn * (Math.PI / 4), bx = cx + Math.cos(a) * r * 0.6, by = cy + Math.sin(a) * r * 0.6;
      ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(b) * r * 0.3, by + Math.sin(b) * r * 0.3);
    }
  }
  ctx.stroke();
}

// The bar is one fixed size. The panel, the date slot and the mark slot never change size: they are sized from the widest
// text they can hold, so a longer title, verse or date only changes the words inside the same frame. Sizes are 1080p units.
const CARD_W = 1040;
const PAD_X = 28, PAD_Y = 16, GAP = 20, RADIUS = 12;
const KICKER = 14, KICKER_GAP = 6, TITLE = 50, SUB = 27, EM = 32;
const SUB_LINES = 2; // a verse to be read wraps to at most two lines
const TEXT_H = KICKER * 1.2 + KICKER_GAP + TITLE * 1.1 + 4 + SUB_LINES * SUB * 1.35;
const KICKER_TEXT = "MAAK NOEL 2026";

interface Slot { w: number; h: number }

// The date slot, sized from the widest date the design shows (so the slot is the same for every day)
function measureDate(ctx: CanvasRenderingContext2D, spec: Spec, s: number): Slot {
  if (spec.date === "chip") {
    ctx.font = `700 ${14 * s}px ${SANS}`; setSpacing(ctx, 0.18 * 14 * s);
    const monW = ctx.measureText("DEC 2026").width;
    setSpacing(ctx, 0);
    ctx.font = `700 ${30 * s}px ${SERIF}`;
    const dayW = ctx.measureText("31").width;
    return { w: Math.max(monW, dayW) + 28 * s, h: 70 * s };
  }
  ctx.font = `700 ${14 * s}px ${SANS}`; setSpacing(ctx, 0.18 * 14 * s);
  const kickW = ctx.measureText("DEC 31, 2026").width;
  setSpacing(ctx, 0);
  ctx.font = `700 ${26 * s}px ${SERIF}`;
  const yrW = Math.max(ctx.measureText("NOEL \u201926").width, ctx.measureText("2026").width);
  return { w: Math.max(kickW, yrW) + 21 * s, h: 40 * s };
}

// The mark slot, sized from its widest text
function markWidth(ctx: CanvasRenderingContext2D, mark: Mark, s: number): number {
  switch (mark) {
    case "star": case "star-dim": case "spark": return 20 * s;
    case "dot": return 9 * s;
    case "wave": return 36 * s;
    case "dawn": {
      ctx.font = `italic 500 ${16 * s}px ${SERIF}`; setSpacing(ctx, 0.08 * 16 * s);
      const w = ctx.measureText("Dec 31, 2026").width;
      setSpacing(ctx, 0);
      return w;
    }
  }
}

// At most two lines: a longer verse keeps its first line and ends the second with an ellipsis
function twoLines(ctx: CanvasRenderingContext2D, lines: string[], max: number): string[] {
  return lines.length <= SUB_LINES ? lines : [lines[0], fit(ctx, lines.slice(1).join(" "), max)];
}

// Draws one Noel lower third. p is the reveal (0 hidden, 1 shown). live: a caption is still wanted (the bar is changing,
// not leaving). Then the panel, date and mark stay fully shown and only the text reveals from its left edge, as the
// Christmas strip does.
export function drawNoel(ctx: CanvasRenderingContext2D, style: NoelStyle, cap: Caption, p: number, now: number, H: number, reading: boolean, live: boolean, when: Date = new Date()) {
  requestFonts();
  const spec = SPECS[style];
  const s = H / 1080;
  const t = now / 1000;
  const d = noelDate(when);
  const left = 96 * s, bottom = H - 56 * s;
  const padX = PAD_X * s, padY = PAD_Y * s, gap = GAP * s, R = RADIUS * s;
  const cardW = CARD_W * s;

  ctx.save();
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  const dateEl = measureDate(ctx, spec, s);
  const markW = markWidth(ctx, spec.mark, s);
  const cardH = Math.max(TEXT_H * s, dateEl.h) + 2 * padY;
  const top = bottom - cardH;
  const cy = top + cardH / 2;
  const textMax = cardW - 2 * padX - dateEl.w - markW - 2 * gap;

  // Measure the words that go in the fixed slots
  ctx.font = `700 ${KICKER * s}px ${SANS}`; setSpacing(ctx, 0.18 * KICKER * s);
  const kickerW = ctx.measureText(KICKER_TEXT).width;
  setSpacing(ctx, 0);
  ctx.font = `700 ${TITLE * s}px ${SERIF}`;
  const title = fit(ctx, cap.title, textMax);
  let textW = Math.max(ctx.measureText(title).width, kickerW);
  let readLines: string[] = [];
  let em = "";
  let twoLine = false; // the date and the subtitle take one line each
  let dateW = 0, sepW = 0;
  if (reading && cap.read) {
    ctx.font = `400 ${SUB * s}px ${SANS}`;
    readLines = twoLines(ctx, wrapLines(ctx, cap.read.text, textMax), textMax);
    textW = Math.max(textW, ...readLines.map((l) => ctx.measureText(l).width));
  } else {
    ctx.font = `400 ${SUB * s}px ${SANS}`;
    dateW = ctx.measureText(d.long).width;
    sepW = ctx.measureText(" · ").width;
    const sub = cap.subtitle.trim();
    ctx.font = `italic 500 ${EM * s}px ${SERIF}`;
    if (sub) {
      if (dateW + sepW + ctx.measureText(sub).width <= textMax) em = sub;
      else { twoLine = true; em = fit(ctx, sub, textMax); }
    }
    const emW = em ? ctx.measureText(em).width : 0;
    textW = Math.max(textW, twoLine ? Math.max(dateW, emW) : dateW + (em ? sepW + emW : 0));
  }

  const chrome = live ? 1 : p; // the frame's opacity: fully on while a caption changes
  const reveal = p * p * (3 - 2 * p); // the text's reveal, from its left edge
  const rise = live ? 0 : (1 - p) * 18 * s;
  const cx0 = left;

  // Panel: fills, shadow, border
  ctx.save();
  ctx.globalAlpha = chrome;
  ctx.translate(0, rise);
  const grad = ctx.createLinearGradient(cx0, top, cx0 + cardW, top + cardH);
  for (const [pos, c] of spec.bg) grad.addColorStop(pos, c);
  ctx.shadowColor = `rgba(0, 0, 0, ${spec.shadow})`; ctx.shadowBlur = 40 * s; ctx.shadowOffsetY = 18 * s;
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.roundRect(cx0, top, cardW, cardH, R); ctx.fill();
  ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;

  // Effects, clipped to the panel
  ctx.save();
  ctx.beginPath(); ctx.roundRect(cx0, top, cardW, cardH, R); ctx.clip();
  if (spec.leftBar) { ctx.fillStyle = spec.leftBar; ctx.fillRect(cx0, top, 4 * s, cardH); }
  for (const fx of spec.effects) {
    if (fx === "aurora") drawAurora(ctx, cx0, top, cardW, cardH, t);
    if (fx === "halo") drawHalo(ctx, cx0 + cardW, cy, t, s);
    if (fx === "snow") drawSnow(ctx, cx0, top, cardW, t, s, spec.flakes ?? "A");
    if (fx === "sweep") drawSweep(ctx, cx0, top, cardW, t, s);
  }
  if (spec.topLine) { ctx.fillStyle = spec.topLine; ctx.fillRect(cx0, top, cardW, 1 * s); }
  ctx.restore();

  ctx.strokeStyle = spec.border; ctx.lineWidth = 1 * s;
  ctx.beginPath(); ctx.roundRect(cx0, top, cardW, cardH, R); ctx.stroke();
  if (spec.ring) {
    ctx.strokeStyle = spec.ring;
    ctx.beginPath(); ctx.roundRect(cx0 + 1 * s, top + 1 * s, cardW - 2 * s, cardH - 2 * s, R - 1 * s); ctx.stroke();
  }

  // Date slot
  const dx = cx0 + padX;
  const dy0 = cy - dateEl.h / 2;
  if (spec.date === "chip") {
    ctx.fillStyle = "rgba(255, 250, 240, 0.06)";
    ctx.beginPath(); ctx.roundRect(dx, dy0, dateEl.w, dateEl.h, 8 * s); ctx.fill();
    ctx.strokeStyle = "rgba(232, 201, 126, 0.34)";
    ctx.beginPath(); ctx.roundRect(dx, dy0, dateEl.w, dateEl.h, 8 * s); ctx.stroke();
    ctx.textAlign = "center";
    const mid = dx + dateEl.w / 2;
    ctx.font = `700 ${14 * s}px ${SANS}`; setSpacing(ctx, 0.18 * 14 * s);
    ctx.fillStyle = GOLD; ctx.fillText(d.mon, mid + (0.18 * 14 * s) / 2, dy0 + 9 * s + 14 * s * 0.92);
    setSpacing(ctx, 0);
    ctx.font = `700 ${30 * s}px ${SERIF}`; ctx.fillStyle = "#ffffff";
    ctx.fillText(d.day, mid, dy0 + 9 * s + 14 * s * 1.2 + 2 * s + 30 * s * 0.9);
    ctx.textAlign = "left";
  } else {
    const bw = dateEl.w - 21 * s; // slot width before the padding and the rule
    const yr = spec.yr ?? d.year;
    ctx.font = `700 ${14 * s}px ${SANS}`; setSpacing(ctx, 0.18 * 14 * s);
    const kick = d.short.toUpperCase();
    ctx.fillStyle = GOLD; ctx.fillText(kick, dx + bw - ctx.measureText(kick).width + 0.18 * 14 * s, dy0 + 14 * s * 0.92);
    setSpacing(ctx, 0);
    ctx.font = `700 ${26 * s}px ${SERIF}`; ctx.fillStyle = "#ffffff";
    ctx.fillText(yr, dx + bw - ctx.measureText(yr).width, dy0 + 14 * s * 1.2 + 2 * s + 26 * s * 0.9);
    ctx.strokeStyle = "rgba(232, 201, 126, 0.26)"; ctx.lineWidth = 1 * s;
    ctx.beginPath(); ctx.moveTo(dx + bw + 20 * s, dy0); ctx.lineTo(dx + bw + 20 * s, dy0 + dateEl.h); ctx.stroke();
  }

  // Text: anchored to the top of the panel, so the lines stay put when the words change.
  // It reveals from its left edge, like the Christmas strip.
  const tx = dx + dateEl.w + gap;
  const textY0 = top + padY;
  ctx.save();
  ctx.beginPath(); ctx.rect(tx - 2 * s, top - 2 * s, (textW + 4 * s) * reveal, cardH + 4 * s); ctx.clip();
  ctx.globalAlpha = Math.min(1, reveal * 1.25);
  ctx.font = `700 ${KICKER * s}px ${SANS}`; setSpacing(ctx, 0.18 * KICKER * s);
  ctx.fillStyle = GOLD; ctx.fillText(KICKER_TEXT, tx, textY0 + KICKER * s * 0.92);
  setSpacing(ctx, 0);
  const titleBase = textY0 + (KICKER * 1.2 + KICKER_GAP) * s + TITLE * s * 0.85;
  ctx.font = `700 ${TITLE * s}px ${SERIF}`; ctx.fillStyle = TITLE_COLOR;
  ctx.fillText(title, tx, titleBase);
  const subTop = textY0 + (KICKER * 1.2 + KICKER_GAP) * s + TITLE * 1.1 * s + 4 * s;
  if (reading && readLines.length) {
    ctx.font = `400 ${SUB * s}px ${SANS}`; ctx.fillStyle = READ_COLOR;
    readLines.forEach((line, k) => ctx.fillText(line, tx, subTop + SUB * s * 0.85 + k * SUB * s * 1.35));
  } else {
    ctx.font = `400 ${SUB * s}px ${SANS}`; ctx.fillStyle = SUB_COLOR;
    ctx.fillText(d.long, tx, subTop + EM * s * 0.8);
    if (em) {
      ctx.font = `italic 500 ${EM * s}px ${SERIF}`; ctx.fillStyle = GOLD;
      if (twoLine) ctx.fillText(em, tx, subTop + EM * s * 1.95);
      else {
        ctx.font = `400 ${SUB * s}px ${SANS}`; ctx.fillStyle = SUB_COLOR;
        ctx.fillText(" · ", tx + dateW, subTop + EM * s * 0.8);
        ctx.font = `italic 500 ${EM * s}px ${SERIF}`; ctx.fillStyle = GOLD;
        ctx.fillText(em, tx + dateW + sepW, subTop + EM * s * 0.8);
      }
    }
  }
  ctx.restore();

  // Right-hand mark
  const mx = cx0 + cardW - padX - markW;
  drawMark(ctx, spec, d, mx, cy, markW, t, s);

  ctx.restore(); // panel
  ctx.restore(); // everything
}

// Sweep: a thin gold line that crosses the top edge every 7 s (the design's 7 s sweep keyframes)
function drawSweep(ctx: CanvasRenderingContext2D, left: number, top: number, w: number, t: number, s: number) {
  const k = (t % 7) / 7;
  const x = left + (-0.4 + 1.5 * k) * w;
  const op = k < 0.2 ? k / 0.2 : k < 0.8 ? 1 : (1 - k) / 0.2;
  const sw = 0.4 * w;
  const g = ctx.createLinearGradient(x, 0, x + sw, 0);
  g.addColorStop(0, "rgba(242, 211, 138, 0)"); g.addColorStop(0.5, "rgba(242, 211, 138, 0.9)"); g.addColorStop(1, "rgba(242, 211, 138, 0)");
  ctx.save();
  ctx.globalAlpha = ctx.globalAlpha * Math.max(0, op);
  ctx.fillStyle = g; ctx.fillRect(x, top, sw, 1.5 * s);
  ctx.restore();
}

// Aurora: two soft green and gold glows that drift over 18 s (the design's 9 s alternate)
function drawAurora(ctx: CanvasRenderingContext2D, left: number, top: number, w: number, h: number, t: number) {
  const k = wave01(t, 18);
  const dx = (-0.04 + 0.08 * k) * w, dy = (-0.04 + 0.08 * k) * h;
  const blobs: [number, number, string][] = [[0.25, 0.5, "rgba(64, 196, 148, 0.24)"], [0.75, 0.45, "rgba(232, 196, 112, 0.16)"]];
  for (const [fx, fy, c] of blobs) {
    const x = left + fx * w + dx, y = top + fy * h + dy, r = 0.55 * w * 1.1;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, c); g.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = g; ctx.fillRect(left, top, w, h);
  }
}

// Candle halo: a warm glow at the right that pulses every 4.5 s
function drawHalo(ctx: CanvasRenderingContext2D, right: number, cy: number, t: number, s: number) {
  const k = wave01(t, 4.5);
  const r = (75 * s) * (0.88 + 0.24 * k);
  const x = right - 36 * s - 75 * s, y = cy;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, "rgba(244, 195, 112, 0.26)"); g.addColorStop(0.7, "rgba(244, 195, 112, 0)"); g.addColorStop(1, "rgba(244, 195, 112, 0)");
  ctx.save();
  ctx.globalAlpha = ctx.globalAlpha * (0.65 + 0.35 * k);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.restore();
}

// Snow: each flake falls the height of the panel over its own time, fading in and out
function drawSnow(ctx: CanvasRenderingContext2D, left: number, top: number, w: number, t: number, s: number, kind: "A" | "B") {
  const base = ctx.globalAlpha;
  FLAKE_X.forEach((pct, i) => {
    const dur = FLAKE_DUR[i], delay = FLAKE_DELAY[i];
    const ph = ((t + delay) % dur) / dur; // a negative CSS delay means the flake starts part way down
    const a = ph < 0.15 ? ph / 0.15 : ph < 0.85 ? 1 : (1 - ph) / 0.15; // 0..1, the design's 0.65 peak
    const x = left + (pct / 100) * w + 12 * s * ph;
    const y = top + (-12 + 120 * ph) * s;
    const k = FLAKE_KIND[kind][i];
    const size = FLAKE_SIZE[i] * s;
    ctx.globalAlpha = base * a * 0.8;
    ctx.fillStyle = "rgba(255, 250, 240, 1)"; ctx.strokeStyle = "rgba(255, 250, 240, 1)";
    if (k === "flake") flake(ctx, x, y, size * 0.45);
    else if (k === "star") spark(ctx, x, y, size * 0.5);
    else { ctx.beginPath(); ctx.arc(x, y, 1.8 * s, 0, TAU); ctx.fill(); }
  });
  ctx.globalAlpha = base;
}

function drawMark(ctx: CanvasRenderingContext2D, spec: Spec, d: ReturnType<typeof noelDate>, x: number, cy: number, w: number, t: number, s: number) {
  const base = ctx.globalAlpha;
  ctx.fillStyle = spec.markColor; ctx.strokeStyle = spec.markColor;
  switch (spec.mark) {
    case "star": { // breathes: scale 0.95 to 1.12, opacity 0.45 to 1, every 4 s
      const k = wave01(t, 4);
      ctx.globalAlpha = base * (0.45 + 0.55 * k);
      spark(ctx, x + w / 2, cy, 9 * s * (0.95 + 0.17 * k));
      break;
    }
    case "star-dim": { // the sanctuary star: a softer breath, every 4.5 s
      const k = wave01(t, 4.5);
      ctx.globalAlpha = base * 0.85 * (0.45 + 0.55 * k);
      spark(ctx, x + w / 2, cy, 8 * s * (0.95 + 0.13 * k));
      break;
    }
    case "spark": { // the snowflake turns once every 12 s
      ctx.globalAlpha = base;
      spark(ctx, x + w / 2, cy, 9 * s, (TAU * (t % 12)) / 12);
      break;
    }
    case "dot": { // the candle dot glows: scale 0.9 to 1.25, every 3.2 s
      const k = wave01(t, 3.2);
      ctx.globalAlpha = base * (0.6 + 0.4 * k);
      ctx.shadowColor = "#f3cf87"; ctx.shadowBlur = 12 * s;
      ctx.beginPath(); ctx.arc(x + w / 2, cy, 4.5 * s * (0.9 + 0.35 * k), 0, TAU); ctx.fill();
      ctx.shadowColor = "transparent"; ctx.shadowBlur = 0;
      break;
    }
    case "wave": { // the two waves of the design's "〰 〰", in aurora green
      ctx.globalAlpha = base * 0.8;
      ctx.lineWidth = 2 * s;
      ctx.beginPath();
      for (const off of [0, 18 * s]) {
        const x0 = x + off;
        ctx.moveTo(x0, cy); ctx.quadraticCurveTo(x0 + 4.5 * s, cy - 4 * s, x0 + 9 * s, cy); ctx.quadraticCurveTo(x0 + 13.5 * s, cy + 4 * s, x0 + 18 * s, cy);
      }
      ctx.stroke();
      break;
    }
    case "dawn": { // the italic date at the right edge
      ctx.globalAlpha = base;
      ctx.font = `italic 500 ${16 * s}px ${SERIF}`; setSpacing(ctx, 0.08 * 16 * s);
      ctx.fillText(d.short, x, cy + 16 * s * 0.35);
      setSpacing(ctx, 0);
      break;
    }
  }
  ctx.globalAlpha = base;
}
