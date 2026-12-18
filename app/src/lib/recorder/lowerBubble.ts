// The four Bubble lower thirds, from the "Holiday Overlay: Upward Matte-Glass Bubbles" file. Each one is a matte-glass
// capsule in its theme's colours (tint, border, glow, vignette, flare) with the file's glass rim light, and five glass
// bubbles rise behind it as it comes on, as the file's bursts do.
import type { Caption } from "./lowerThird";

export type BubbleStyle = "bubble-gold" | "bubble-emerald" | "bubble-crimson" | "bubble-teal" | "bubble-snow";
export const BUBBLE_STYLES: { id: BubbleStyle; label: string }[] = [
  { id: "bubble-gold", label: "Bubble · Champagne Gold" },
  { id: "bubble-emerald", label: "Bubble · Deep Emerald" },
  { id: "bubble-crimson", label: "Bubble · Matte Crimson" },
  { id: "bubble-teal", label: "Bubble · Midnight Teal" },
  { id: "bubble-snow", label: "Bubble · Snow Globe" },
];
export const isBubbleStyle = (s: string): s is BubbleStyle => BUBBLE_STYLES.some((o) => o.id === s);

// The file's theme variables
const THEME: Record<BubbleStyle, { text: string; glow: string; tint: string; border: string; flare: string; vignette: string }> = {
  "bubble-gold": { text: "#fff9ec", glow: "rgba(255, 208, 128, 0.28)", tint: "rgba(255, 232, 185, 0.08)", border: "rgba(255, 222, 155, 0.36)", flare: "rgba(255, 196, 105, 0.14)", vignette: "rgba(12, 9, 6, 0.48)" },
  "bubble-emerald": { text: "#f0fff8", glow: "rgba(45, 185, 130, 0.28)", tint: "rgba(14, 98, 72, 0.18)", border: "rgba(155, 235, 200, 0.34)", flare: "rgba(28, 145, 102, 0.15)", vignette: "rgba(4, 16, 12, 0.54)" },
  "bubble-crimson": { text: "#fff2f4", glow: "rgba(215, 58, 74, 0.30)", tint: "rgba(135, 22, 36, 0.18)", border: "rgba(255, 175, 184, 0.34)", flare: "rgba(185, 42, 58, 0.16)", vignette: "rgba(18, 5, 7, 0.54)" },
  "bubble-teal": { text: "#eefcff", glow: "rgba(75, 195, 218, 0.28)", tint: "rgba(16, 95, 114, 0.18)", border: "rgba(165, 232, 245, 0.34)", flare: "rgba(52, 165, 192, 0.15)", vignette: "rgba(4, 14, 18, 0.54)" },
  "bubble-snow": { text: "#fff9ec", glow: "rgba(245, 206, 118, 0.28)", tint: "rgba(13, 48, 32, 0.2)", border: "rgba(245, 206, 118, 0.36)", flare: "rgba(32, 132, 78, 0.16)", vignette: "rgba(9, 26, 17, 0.5)" },
};

type Ctx = CanvasRenderingContext2D;
const INTER = 'Inter, "Segoe UI", Arial, sans-serif';
const BUBBLES: { x: number; d: number; rise: number; delay: number; word?: string }[] = [ // x (fraction of the card), size (px at 1080p), rise (fraction of 500 px), delay (fraction of the entrance); word: text inside the bubble
  { x: 0.08, d: 100, rise: 0.9, delay: 0.0, word: "MAAK NOEL" },
  { x: 0.30, d: 22, rise: 1.0, delay: 0.1 },
  { x: 0.52, d: 96, rise: 0.8, delay: 0.05, word: "MAAK NOEL" },
  { x: 0.74, d: 26, rise: 1.1, delay: 0.15 },
  { x: 0.92, d: 30, rise: 0.95, delay: 0.08 },
];

// The full-screen rain from the HTML: bursts of five every 18 s, each drop rising across the screen for 7 to 10.5 s
const PALETTES: Record<BubbleStyle, { words: string[]; glyphs: string[] }> = {
  "bubble-snow": { words: ["MERRY", "CHRISTMAS", "MAAK NOEL", "2026", "BUNONG", "ALLIANCE"], glyphs: ["✦", "✧", "★", "❄"] },
  "bubble-gold": { words: ["MERRY", "CHRISTMAS", "MAAK NOEL", "2026", "JOY", "PEACE"], glyphs: ["✦", "✧", "★", "·"] },
  "bubble-emerald": { words: ["MERRY", "CHRISTMAS", "MAAK NOEL", "2026", "NOEL", "CHEER"], glyphs: ["✦", "❄", "✧", "·"] },
  "bubble-crimson": { words: ["MERRY", "CHRISTMAS", "MAAK NOEL", "2026", "WARMTH", "JOY"], glyphs: ["★", "✦", "✧", "·"] },
  "bubble-teal": { words: ["WINTER", "MAAK NOEL", "2026", "PEACE", "MERRY", "JOY"], glyphs: ["❄", "❅", "❆", "✧"] },
};
const BURST_COUNT = 5, STAGGER_MS = 380, PAUSE_MS = 18000, BUBBLE_SCALE = 5;
type Drop = { t0: number; kind: "word" | "bubble" | "glyph"; text: string; x: number; size: number; dist: number; sway: number; dur: number; op: number; spin: number; spinMid: number; far: boolean };
const rnd = (min: number, max: number) => Math.random() * (max - min) + min;

function spawnDrop(t0: number, style: BubbleStyle, W: number): Drop {
  const pal = PALETTES[style];
  const roll = Math.random();
  let kind: Drop["kind"], text = "", size: number;
  if (roll < 0.42) { kind = "word"; text = pal.words[Math.floor(Math.random() * pal.words.length)]; size = text.length > 6 ? rnd(76, 92) : rnd(52, 68); }
  else if (roll < 0.72) { kind = "bubble"; size = rnd(18, 36); }
  else { kind = "glyph"; text = pal.glyphs[Math.floor(Math.random() * pal.glyphs.length)]; size = rnd(16, 28); }
  const far = size < 28 && Math.random() < 0.65;
  const isGlyph = kind === "glyph";
  // The word and plain bubbles are five times the HTML's size, so they read from across a room; the glyphs stay small
  if (!isGlyph) size *= BUBBLE_SCALE;
  return {
    t0, kind, text, size, far,
    x: W * rnd(0.06, 0.92),
    dist: rnd(0.55, 0.88), // fraction of the screen height
    sway: rnd(-34, 34),
    dur: rnd(7000, 10500),
    op: far ? rnd(0.45, 0.62) : rnd(0.76, 0.92),
    spin: isGlyph ? rnd(-35, 35) : rnd(-8, 8),
    spinMid: isGlyph ? rnd(-18, 18) : rnd(-4, 4),
  };
}

export class BubbleRain {
  private drops: Drop[] = [];
  private nextBurst = -1;
  reset() { this.drops = []; this.nextBurst = -1; }
  draw(ctx: Ctx, style: BubbleStyle, now: number, W: number, H: number) {
    if (this.nextBurst < 0 || now > this.nextBurst + PAUSE_MS) this.nextBurst = now;
    while (this.nextBurst <= now) {
      for (let i = 0; i < BURST_COUNT; i++) this.drops.push(spawnDrop(this.nextBurst + i * STAGGER_MS, style, W));
      this.nextBurst += PAUSE_MS;
    }
    this.drops = this.drops.filter((d) => now - d.t0 < d.dur);
    const s = H / 1080;
    for (const d of this.drops) {
      const age = now - d.t0;
      if (age >= 0) drawDrop(ctx, d, age / d.dur, THEME[style], s, H);
    }
  }
}

// One drop at progress a (0 to 1), following the HTML's rise keyframes
function drawDrop(ctx: Ctx, d: Drop, a: number, th: (typeof THEME)[BubbleStyle], s: number, H: number) {
  const op = a < 0.12 ? (a / 0.12) * d.op : a < 0.85 ? d.op : ((1 - a) / 0.15) * d.op;
  let ty: number, tx: number, sc: number, rot: number;
  if (a < 0.5) { const p = a / 0.5; ty = -d.dist * 0.5 * p; tx = d.sway * p; sc = 0.92 + 0.1 * p; rot = d.spinMid * p; }
  else { const p = (a - 0.5) / 0.5; ty = -d.dist * (0.5 + 0.5 * p); tx = d.sway + (-0.6 * d.sway - d.sway) * p; sc = 1.02 + (0.96 - 1.02) * p; rot = d.spinMid + (d.spin - d.spinMid) * p; }
  const cy = H + 100 * s - d.size * s / 2 + ty * H; // starts just below the screen, as the HTML does
  const cx = d.x + tx * s;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, op)) * (d.far ? 0.9 : 1);
  ctx.translate(cx, cy); ctx.rotate((rot * Math.PI) / 180); ctx.scale(sc, sc);
  if (d.kind === "glyph") {
    ctx.font = `400 ${d.size * s}px ${INTER}`;
    ctx.fillStyle = th.text; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0,0,0,0.55)"; ctx.shadowBlur = 14 * s; ctx.shadowOffsetY = 6 * s;
    ctx.fillText(d.text, 0, 0);
  } else {
    glassBall(ctx, 0, 0, (d.size * s) / 2, th);
    if (d.kind === "word") {
      const f = d.text.length > 8 ? 0.115 : d.text.length > 6 ? 0.125 : 0.19;
      ctx.font = `600 ${Math.max(9, Math.round(d.size * f)) * s}px ${INTER}`;
      ctx.letterSpacing = `${0.08 * Math.max(9, Math.round(d.size * f)) * s}px`;
      ctx.fillStyle = th.text; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(d.text.toUpperCase(), 0, 0);
    }
  }
  ctx.restore();
}

export function drawBubble(ctx: Ctx, style: BubbleStyle, cap: Caption, p: number, _now: number, H: number) {
  const name = cap.title.trim();
  if (!name) return;
  const role = cap.subtitle.trim();
  const th = THEME[style];
  const s = H / 1080;
  const X0 = 80 * s, Y1 = 1000 * s;
  ctx.save();
  // the file's bottom shade and key light
  if (p > 0) {
    const vg = ctx.createLinearGradient(0, H - 0.34 * H, 0, H);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(0.52, "rgba(0,0,0,0.14)");
    vg.addColorStop(1, th.vignette);
    ctx.globalAlpha = Math.min(1, p) * 0.9;
    ctx.fillStyle = vg;
    ctx.fillRect(0, H - 0.34 * H, ctx.canvas.width, 0.34 * H);
    ctx.globalAlpha = 1;
  }
  // text and capsule metrics
  const nameFont = `600 ${34 * s}px ${INTER}`;
  const roleFont = `400 ${18 * s}px ${INTER}`;
  ctx.font = nameFont; ctx.letterSpacing = `${0.08 * 34 * s}px`;
  const nameW = ctx.measureText(name.toUpperCase()).width;
  ctx.letterSpacing = "0px";
  ctx.font = roleFont;
  const roleW = role ? ctx.measureText(role).width : 0;
  const padX = 44 * s, padY = 16 * s;
  const capW = Math.max(360 * s, padX * 2 + Math.max(nameW, roleW));
  const nameBox = 34 * s * 1.25, roleBox = role ? 18 * s * 1.3 : 0;
  const capH = padY * 2 + nameBox + roleBox;
  const cx = X0, cy = Y1 - capH;
  const r = capH / 2;

  // key light behind the card
  const fg = ctx.createRadialGradient(cx + capW / 2, Y1 + 40 * s, 0, cx + capW / 2, Y1 + 40 * s, 0.36 * H);
  fg.addColorStop(0, th.flare); fg.addColorStop(0.72, "rgba(0,0,0,0)");
  ctx.globalAlpha = p;
  ctx.fillStyle = fg;
  ctx.fillRect(0, 0, ctx.canvas.width, H);
  ctx.globalAlpha = 1;

  // rising bubbles (the file's burst), keyed to the entrance
  for (const b of BUBBLES) {
    const k = Math.max(0, Math.min(1, (p - b.delay) / (1 - b.delay)));
    if (k <= 0) continue;
    const bx = cx + b.x * capW;
    const by = cy + capH - k * b.rise * 500 * s * 0.55;
    const d = b.d * s;
    const alpha = Math.sin(Math.PI * k) * 0.85;
    ctx.save();
    ctx.globalAlpha = alpha;
    glassBall(ctx, bx, by, d / 2, th);
    if (b.word) { // the word bubbles, as the file's MAAK NOEL particles
      ctx.font = `600 ${15 * s}px ${INTER}`;
      ctx.letterSpacing = `${0.06 * 15 * s}px`;
      ctx.fillStyle = th.text;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(b.word, bx, by);
    }
    ctx.restore();
  }

  // the matte-glass capsule
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.46)"; ctx.shadowBlur = 28 * s; ctx.shadowOffsetY = 14 * s;
  ctx.beginPath(); ctx.roundRect(cx, cy, capW, capH, r);
  ctx.fillStyle = "rgba(20, 16, 12, 0.5)"; ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.roundRect(cx, cy, capW, capH, r); ctx.clip();
  const rim = ctx.createRadialGradient(cx + 0.28 * capW, cy + 0.24 * capH, 0, cx + 0.28 * capW, cy + 0.24 * capH, 0.9 * capW);
  rim.addColorStop(0, "rgba(255,255,255,0.40)"); rim.addColorStop(0.28, "rgba(255,255,255,0.06)"); rim.addColorStop(0.56, "rgba(255,255,255,0)");
  ctx.fillStyle = th.tint; ctx.fillRect(cx, cy, capW, capH);
  ctx.fillStyle = rim; ctx.fillRect(cx, cy, capW, capH);
  ctx.restore();
  // glow and border
  ctx.save();
  ctx.shadowColor = th.glow; ctx.shadowBlur = 16 * s;
  ctx.beginPath(); ctx.roundRect(cx + 0.5 * s, cy + 0.5 * s, capW - s, capH - s, r);
  ctx.lineWidth = 1 * s; ctx.strokeStyle = th.border; ctx.stroke();
  ctx.restore();

  // text, uppercase with the file's tracking and shadow
  ctx.save();
  ctx.fillStyle = th.text;
  ctx.textBaseline = "alphabetic";
  ctx.shadowColor = "rgba(0,0,0,0.65)"; ctx.shadowBlur = 6 * s; ctx.shadowOffsetY = 2 * s;
  ctx.font = nameFont; ctx.letterSpacing = `${0.08 * 34 * s}px`;
  const nb = (nameBox - 34 * s * 1.1) / 2;
  ctx.fillText(name.toUpperCase(), cx + padX, cy + padY + nb + 34 * s * 0.9);
  ctx.letterSpacing = "0px";
  if (role) {
    ctx.font = roleFont; ctx.globalAlpha = 0.9;
    ctx.fillText(role, cx + padX, cy + padY + nameBox + 18 * s * 0.95);
  }
  ctx.restore();
  ctx.restore();
}

// A matte glass ball: tint, a soft top-left highlight, a dark inner edge and the theme's rim
function glassBall(ctx: Ctx, x: number, y: number, r: number, th: { tint: string; border: string; glow: string }) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.46)"; ctx.shadowBlur = 28 * r / 2; ctx.shadowOffsetY = 14 * r / 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = th.tint; ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  const hi = ctx.createRadialGradient(x - 0.4 * r, y - 0.44 * r, 0, x - 0.4 * r, y - 0.44 * r, 1.4 * r);
  hi.addColorStop(0, "rgba(255,255,255,0.40)"); hi.addColorStop(0.28, "rgba(255,255,255,0.06)"); hi.addColorStop(0.56, "rgba(255,255,255,0)");
  ctx.fillStyle = hi; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  ctx.restore();
  ctx.beginPath(); ctx.arc(x, y, r - 0.5, 0, Math.PI * 2);
  ctx.lineWidth = 1; ctx.strokeStyle = th.border; ctx.stroke();
}
