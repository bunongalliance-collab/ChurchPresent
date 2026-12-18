// The ten rounded Christmas lower thirds, ported from the "10 Rounded Christmas Lower Thirds" file. The numbers
// (sizes, paddings, gradients, shadows, borders, spinning rings, animations) are the file's CSS, drawn on the canvas
// at 1080p and scaled to the video. Words: the card's name and subtitle are the caption's title and subtitle; the
// file's sample tags say "Maak Noel 2026".
import type { Caption } from "./lowerThird";
import { noelBarHeight } from "./lowerNoel";

export type RoundedStyle = "round-1" | "round-2" | "round-3" | "round-4" | "round-5" | "round-6" | "round-7" | "round-8" | "round-9" | "round-10";
export const ROUNDED_STYLES: { id: RoundedStyle; label: string }[] = [
  { id: "round-1", label: "Rounded 1 · Emerald Pill" },
  { id: "round-2", label: "Rounded 2 · Stacked Dual" },
  { id: "round-3", label: "Rounded 3 · Crown Badge" },
  { id: "round-4", label: "Rounded 4 · Reverse Snow" },
  { id: "round-5", label: "Rounded 5 · Orbit Bubble" },
  { id: "round-6", label: "Rounded 6 · Top Ribbon" },
  { id: "round-7", label: "Rounded 7 · Frosted Cloud" },
  { id: "round-8", label: "Rounded 8 · Split Gold" },
  { id: "round-9", label: "Rounded 9 · Dual Emblem" },
  { id: "round-10", label: "Rounded 10 · Speech Card" },
];
export const isRoundedStyle = (s: string): s is RoundedStyle => ROUNDED_STYLES.some((o) => o.id === s);

const PLAYFAIR = '"Playfair Display", Georgia, serif';
const CINZEL = 'Cinzel, Georgia, serif';
const INTER = 'Inter, Arial, sans-serif';
const TAG = "Maak Noel 2026";
const TAU = Math.PI * 2;
type Ctx = CanvasRenderingContext2D;
type R4 = [number, number, number, number]; // top-left, top-right, bottom-right, bottom-left

interface Font { w: number; it?: boolean; size: number; fam: string; ls?: number; upper?: boolean }
function setFont(ctx: Ctx, f: Font, s: number) {
  ctx.font = `${f.it ? "italic " : ""}${f.w} ${f.size * s}px ${f.fam}`;
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${(f.ls ?? 0) * s}px`;
}
const str = (f: Font, t: string) => (f.upper ? t.toUpperCase() : t);
function measure(ctx: Ctx, f: Font, t: string, s: number): number {
  setFont(ctx, f, s);
  return ctx.measureText(str(f, t)).width;
}
// Normal line box of the font, and where the baseline sits in it
// The browser's "normal" line height for each face (measured in the file's fonts): Playfair and Cinzel 1.15, Inter 1.21
function lineOf(ctx: Ctx, f: Font, s: number, lh?: number) {
  setFont(ctx, f, s);
  const m = ctx.measureText("Hg");
  const asc = m.fontBoundingBoxAscent, desc = m.fontBoundingBoxDescent;
  const normal = f.fam === INTER ? 1.21 : 1.15;
  const box = lh ? lh * f.size * s : normal * f.size * s;
  return { box, base: (box - (asc + desc)) / 2 + asc };
}
function text(ctx: Ctx, f: Font, color: string, t: string, x: number, baseline: number, s: number, align: CanvasTextAlign = "left") {
  setFont(ctx, f, s);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(str(f, t), x, baseline);
}

// CSS linear-gradient(angle, ...) over a box
function cssLinear(ctx: Ctx, deg: number, x: number, y: number, w: number, h: number, stops: [number, string][]) {
  const a = (deg * Math.PI) / 180;
  const dx = Math.sin(a), dy = -Math.cos(a);
  const L = Math.abs(w * dx) + Math.abs(h * dy);
  const cx = x + w / 2, cy = y + h / 2;
  const g = ctx.createLinearGradient(cx - (dx * L) / 2, cy - (dy * L) / 2, cx + (dx * L) / 2, cy + (dy * L) / 2);
  for (const [p, c] of stops) g.addColorStop(p, c);
  return g;
}
// CSS radial-gradient(circle at 30% 30%, c0, c1 stopAt) over a square emblem
function emblemFill(ctx: Ctx, cx: number, cy: number, D: number, c0: string, c1: string, stopAt = 0.82) {
  const x = cx - D / 2, y = cy - D / 2;
  const fx = x + 0.3 * D, fy = y + 0.3 * D;
  const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, Math.hypot(0.7 * D, 0.7 * D));
  g.addColorStop(0, c0);
  g.addColorStop(stopAt, c1);
  g.addColorStop(1, c1);
  return g;
}
function shadow(ctx: Ctx, color: string, blur: number, offY: number, s: number) {
  ctx.shadowColor = color; ctx.shadowBlur = blur * s; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = offY * s;
}
function noShadow(ctx: Ctx) { ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; }
function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: R4) {
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(0, w), Math.max(0, h), r);
}
// A CSS border inside the box; skip = a side with no border
function border(ctx: Ctx, x: number, y: number, w: number, h: number, r: R4, bw: number, color: string, skip?: "left" | "right") {
  ctx.save();
  if (skip === "left") { ctx.beginPath(); ctx.rect(x + bw, y - bw, w, h + 2 * bw); ctx.clip(); }
  if (skip === "right") { ctx.beginPath(); ctx.rect(x - bw, y - bw, w - bw + bw, h + 2 * bw); ctx.clip(); }
  ctx.beginPath();
  ctx.roundRect(x + bw / 2, y + bw / 2, w - bw, h - bw, r.map((v) => Math.max(0, v - bw / 2)) as R4);
  ctx.lineWidth = bw;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.restore();
}
function emblem(ctx: Ctx, cx: number, cy: number, D: number, bw: number, bc: string, c0: string, c1: string, glyph: string, glyphSize: number, s: number, now: number, spin: boolean, stopAt = 0.82) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, D / 2, 0, TAU);
  shadow(ctx, "rgba(0,0,0,0.48)", 28, 12, s);
  ctx.fillStyle = emblemFill(ctx, cx, cy, D, c0, c1, stopAt);
  ctx.fill();
  noShadow(ctx);
  if (bw > 0) { ctx.beginPath(); ctx.arc(cx, cy, D / 2 - bw / 2, 0, TAU); ctx.lineWidth = bw; ctx.strokeStyle = bc; ctx.stroke(); }
  ctx.font = `${glyphSize * s}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = "#fff";
  ctx.fillText(glyph, cx, cy + 1 * s);
  ctx.restore();
  if (spin) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((now / 24000) * TAU);
    ctx.beginPath(); ctx.arc(0, 0, D / 2 + 7 * s, 0, TAU);
    ctx.strokeStyle = "rgba(243, 220, 141, 0.72)"; ctx.lineWidth = 1.5 * s; ctx.setLineDash([4 * s, 3 * s]);
    ctx.stroke();
    ctx.restore();
  }
}

// Every rounded look sits in the same bottom bar as the Noel looks: full width, touching the bottom,
// Noel's height, Noel's name and subtitle sizes, and Noel's text inset.
const NAME_PT = 54, ROLE_PT = 29; // the Noel title and subtitle sizes
const PADX = 22; // the Noel bar's inset on the left and right
const GAP = 24; // space between an emblem and the text beside it
interface Bar { W: number; top: number; h: number; cy: number }
interface Txt { name: string; role: string; bar: Bar }
type Fn = (ctx: Ctx, t: Txt, s: number, now: number) => void;

export function drawRounded(ctx: Ctx, style: RoundedStyle, cap: Caption, p: number, now: number, H: number) {
  const s = H / 1080;
  const name = cap.title.trim();
  if (!name) return;
  const role = cap.subtitle.trim();
  const e = 1 - Math.pow(1 - p, 3); // the file's ease-out curve
  const W = ctx.canvas?.width || Math.round((H * 16) / 9);
  const bh = noelBarHeight(ctx, s);
  const bar: Bar = { W, top: H - bh, h: bh, cy: H - bh / 2 };
  ctx.save();
  ctx.globalAlpha = p;
  if (style === "round-3" || style === "round-7" || style === "round-10") {
    // popIn: scale from 0.88 about the bar's bottom left
    const k = 0.88 + 0.12 * e;
    ctx.translate(0, H); ctx.scale(k, k); ctx.translate(0, -H);
  } else if (style === "round-2" || style === "round-5" || style === "round-9") {
    ctx.translate(0, 30 * s * (1 - e)); // slideUp
  } else if (style === "round-4") {
    ctx.translate(45 * s * (1 - e), 0); // slideRight
  } else {
    ctx.translate(-45 * s * (1 - e), 0); // slideLeft
  }
  const fn = { "round-1": r1, "round-2": r2, "round-3": r3, "round-4": r4, "round-5": r5, "round-6": r6, "round-7": r7, "round-8": r8, "round-9": r9, "round-10": r10 }[style];
  fn(ctx, { name, role, bar }, s, now);
  ctx.restore();
}

// The bar's background, with a hairline on its top edge
function frame(ctx: Ctx, bar: Bar, s: number, stops: [number, string][], angle: number, edge?: string) {
  ctx.fillStyle = cssLinear(ctx, angle, 0, bar.top, bar.W, bar.h, stops);
  ctx.fillRect(0, bar.top, bar.W, bar.h);
  if (edge) { ctx.fillStyle = edge; ctx.fillRect(0, bar.top, bar.W, 1.5 * s); }
}

// The name and subtitle, centred on the bar's middle line
function block(ctx: Ctx, t: Txt, s: number, nameF: Font, roleF: Font, nameColor: string, roleColor: string, x: number, align: CanvasTextAlign = "left", gap = 4) {
  const nm = lineOf(ctx, nameF, s), rl = lineOf(ctx, roleF, s);
  const total = nm.box + (t.role ? gap * s + rl.box : 0);
  const top = t.bar.cy - total / 2;
  text(ctx, nameF, nameColor, t.name, x, top + nm.base, s, align);
  if (t.role) text(ctx, roleF, roleColor, t.role, x, top + nm.box + gap * s + rl.base, s, align);
}

// 1. Classic Emerald Wreath Pill
const r1: Fn = (ctx, t, s, now) => {
  const D = 98 * s;
  frame(ctx, t.bar, s, [[0, "#104533"], [1, "#072118"]], 135, "rgba(224,190,98,0.8)");
  emblem(ctx, PADX * s + D / 2, t.bar.cy, D, 3 * s, "#e0be62", "#2d6a4f", "#0d261b", "🎄", 40, s, now, true);
  block(ctx, t, s, { w: 600, size: NAME_PT, fam: PLAYFAIR }, { w: 600, size: ROLE_PT, fam: INTER, ls: 1.8, upper: true }, "#fff", "#a8e6cf", PADX * s + D + GAP * s);
};

// 2. Stacked Dual-Pill
const r2: Fn = (ctx, t, s, now) => {
  const D = 94 * s;
  const nameF: Font = { w: 700, size: NAME_PT, fam: CINZEL, ls: 1.2 }, roleF: Font = { w: 800, size: ROLE_PT, fam: INTER, ls: 1.6, upper: true };
  frame(ctx, t.bar, s, [[0, "#2a070e"], [1, "#12030a"]], 90, "rgba(240,207,123,0.75)");
  const nm = lineOf(ctx, nameF, s), rl = lineOf(ctx, roleF, s);
  const topW = measure(ctx, nameF, t.name, s) + 64 * s;
  const topH = nm.box + 20 * s;
  const botW = t.role ? measure(ctx, roleF, t.role, s) + 44 * s : 0;
  const botH = t.role ? rl.box + 10 * s : 0;
  const stackH = topH + (t.role ? 7 * s + botH : 0);
  const sx = PADX * s + D + GAP * s, sy = t.bar.cy - stackH / 2;
  rr(ctx, sx, sy, topW, topH, [999 * s, 999 * s, 999 * s, 999 * s]);
  ctx.save();
  shadow(ctx, "rgba(0,0,0,0.45)", 26, 12, s);
  ctx.fillStyle = cssLinear(ctx, 135, sx, sy, topW, topH, [[0, "#6e0f1c"], [1, "#3b060e"]]);
  ctx.fill(); noShadow(ctx);
  border(ctx, sx, sy, topW, topH, [999 * s, 999 * s, 999 * s, 999 * s], 1.5 * s, "rgba(240,207,123,0.75)");
  text(ctx, nameF, "#fff8ea", t.name, sx + 32 * s, sy + topH / 2 - nm.box / 2 + nm.base, s);
  if (t.role) {
    const bx = sx + 8 * s, by = sy + topH + 7 * s;
    rr(ctx, bx, by, botW, botH, [999 * s, 999 * s, 999 * s, 999 * s]);
    shadow(ctx, "rgba(0,0,0,0.38)", 20, 8, s);
    ctx.fillStyle = cssLinear(ctx, 90, bx, by, botW, botH, [[0, "#f0cf7b"], [1, "#d4a63a"]]);
    ctx.fill(); noShadow(ctx);
    text(ctx, roleF, "#2f060c", t.role, bx + 22 * s, by + botH / 2 - rl.box / 2 + rl.base, s);
  }
  ctx.restore();
  emblem(ctx, PADX * s + D / 2, t.bar.cy, D, 3 * s, "#f0cf7b", "#8b1e2d", "#3d0810", "🎁", 38, s, now, true);
};

// 3. Floating Crown Badge
const r3: Fn = (ctx, t, s, now) => {
  const D = 68 * s;
  frame(ctx, t.bar, s, [[0, "#0d4752"], [1, "#062127"]], 135, "rgba(231,209,146,0.65)");
  emblem(ctx, PADX * s + D / 2, t.bar.cy, D, 2.5 * s, "#e7d192", "#16697a", "#082d35", "⭐", 28, s, now, true);
  block(ctx, t, s, { w: 400, it: true, size: NAME_PT, fam: PLAYFAIR }, { w: 600, size: ROLE_PT, fam: INTER, ls: 2, upper: true }, "#f6fffe", "#84e6dc", PADX * s + D + GAP * s, "left", 6);
};

// 4. Right-Docked Reverse Capsule: the text is right-aligned beside the emblem on the right
const r4: Fn = (ctx, t, s, now) => {
  const D = 96 * s;
  frame(ctx, t.bar, s, [[0, "#ffffff"], [1, "#e7f0ec"]], 135, "#1b4d3e");
  emblem(ctx, t.bar.W - PADX * s - D / 2, t.bar.cy, D, 3 * s, "#d4af37", "#1b4d3e", "#0a221b", "❄️", 38, s, now, true);
  block(ctx, t, s, { w: 700, size: NAME_PT, fam: PLAYFAIR }, { w: 700, size: ROLE_PT, fam: INTER, ls: 1.8, upper: true }, "#103227", "#b52b37", t.bar.W - PADX * s - D - GAP * s, "right", 4);
};

// 5. Detached Orbit Bubble: a capsule for the name beside the emblem
const r5: Fn = (ctx, t, s, now) => {
  const D = 86 * s, pad = 42 * s, sepGap = 22 * s;
  const nameF: Font = { w: 700, size: NAME_PT, fam: CINZEL }, roleF: Font = { w: 500, size: ROLE_PT, fam: INTER };
  frame(ctx, t.bar, s, [[0, "#0b0e16"], [1, "#06070c"]], 90, "rgba(240,215,151,0.55)");
  emblem(ctx, PADX * s + D / 2, t.bar.cy, D, 2.5 * s, "#f0d797", "#2a2f45", "#121520", "✨", 34, s, now, true);
  const x0 = PADX * s + D + GAP * s;
  const nameW = measure(ctx, nameF, t.name, s);
  // role wraps inside 520 px, centred on the capsule's middle line
  const words = t.role ? t.role.split(" ") : [];
  const lines: string[] = [];
  let cur = "";
  setFont(ctx, roleF, s);
  for (const w of words) { const tryS = cur ? `${cur} ${w}` : w; if (ctx.measureText(tryS).width > 520 * s && cur) { lines.push(cur); cur = w; } else cur = tryS; }
  if (cur) lines.push(cur);
  const rl = lineOf(ctx, roleF, s, 1.3);
  const capW = t.bar.W - x0 - PADX * s; // the capsule runs to the right edge of the bar
  const capH = t.bar.h - 2 * PADX * s;
  const capY = t.bar.cy - capH / 2;
  rr(ctx, x0, capY, capW, capH, [capH / 2, capH / 2, capH / 2, capH / 2]);
  ctx.save();
  shadow(ctx, "rgba(0,0,0,0.52)", 38, 16, s);
  ctx.fillStyle = cssLinear(ctx, 135, x0, capY, capW, capH, [[0, "#1d2233"], [1, "#0f121d"]]);
  ctx.fill(); noShadow(ctx);
  border(ctx, x0, capY, capW, capH, [capH / 2, capH / 2, capH / 2, capH / 2], 1.5 * s, "rgba(240,215,151,0.55)");
  ctx.restore();
  const nb = lineOf(ctx, nameF, s);
  text(ctx, nameF, "#fff", t.name, x0 + pad, t.bar.cy - nb.box / 2 + nb.base, s);
  if (t.role) {
    const sepX = x0 + pad + nameW + sepGap;
    ctx.fillStyle = "rgba(240,215,151,0.55)";
    ctx.fillRect(sepX, t.bar.cy - (lines.length * rl.box) / 2, 1.5 * s, lines.length * rl.box);
    const block_ = lines.length * rl.box;
    lines.forEach((ln, i) => text(ctx, roleF, "#f0d797", ln, sepX + 1.5 * s + sepGap, t.bar.cy - block_ / 2 + i * rl.box + rl.base, s));
  }
};

// 6. Overlapping Top-Ribbon: the kicker pill sits on the bar's top edge
const r6: Fn = (ctx, t, s, now) => {
  const D = 102 * s;
  const kickerF: Font = { w: 800, size: 11, fam: INTER, ls: 2, upper: true };
  frame(ctx, t.bar, s, [[0, "#104533"], [1, "#072118"]], 135, "rgba(233,196,106,0.75)");
  emblem(ctx, PADX * s + D / 2, t.bar.cy, D, 3 * s, "#e9c46a", "#9b2226", "#4a0e12", "🔔", 42, s, now, true);
  const tx = PADX * s + D + GAP * s;
  block(ctx, t, s, { w: 600, size: NAME_PT, fam: PLAYFAIR }, { w: 500, size: ROLE_PT, fam: INTER }, "#fff", "#e9c46a", tx);
  // kicker: a pill on the top edge, level with the text
  const kw = measure(ctx, kickerF, TAG, s) + 32 * s + 3 * s, kh = lineOf(ctx, kickerF, s).box + 8 * s + 3 * s;
  const kx = tx, ky = t.bar.top - 15 * s;
  ctx.save();
  rr(ctx, kx, ky, kw, kh, [999 * s, 999 * s, 999 * s, 999 * s]);
  shadow(ctx, "rgba(0,0,0,0.4)", 16, 6, s);
  ctx.fillStyle = "#14533c"; ctx.fill(); noShadow(ctx);
  border(ctx, kx, ky, kw, kh, [999 * s, 999 * s, 999 * s, 999 * s], 1.5 * s, "#e9c46a");
  text(ctx, kickerF, "#e9c46a", TAG, kx + 16 * s + 1.5 * s, ky + 4 * s + 1.5 * s + lineOf(ctx, kickerF, s).base, s);
  ctx.restore();
};

// 7. Soft Frosted Cloud (no backdrop blur: a translucent fill and a light edge)
const r7: Fn = (ctx, t, s, now) => {
  const D = 88 * s;
  ctx.save();
  ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
  ctx.fillRect(0, t.bar.top, t.bar.W, t.bar.h);
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.fillRect(0, t.bar.top, t.bar.W, 1.5 * s);
  ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.arc(PADX * s + D / 2, t.bar.cy, D / 2, 0, TAU);
  ctx.fillStyle = "rgba(220, 244, 255, 0.25)"; ctx.fill();
  ctx.restore();
  emblem(ctx, PADX * s + D / 2, t.bar.cy, D, 2 * s, "rgba(255,255,255,0.65)", "rgba(220,244,255,0.25)", "rgba(220,244,255,0.25)", "☃️", 36, s, now, true);
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.3)"; ctx.shadowBlur = 12 * s; ctx.shadowOffsetY = 2 * s;
  block(ctx, t, s, { w: 700, size: NAME_PT, fam: INTER }, { w: 600, size: ROLE_PT, fam: INTER, ls: 1.8, upper: true }, "#fff", "#d8f4ff", PADX * s + D + GAP * s, "left", 3);
  ctx.restore();
};

// 8. Vertical-Accent Split: a gold disc, a divider, then the text
const r8: Fn = (ctx, t, s) => {
  const D = 78 * s;
  frame(ctx, t.bar, s, [[0, "#0d3a2c"], [1, "#051c15"]], 135, "rgba(224,190,98,0.65)");
  const ex = PADX * s + D / 2;
  ctx.save();
  ctx.beginPath(); ctx.arc(ex, t.bar.cy, D / 2, 0, TAU);
  shadow(ctx, "rgba(0,0,0,0.35)", 20, 8, s);
  ctx.fillStyle = cssLinear(ctx, 135, ex - D / 2, t.bar.cy - D / 2, D, D, [[0, "#f3dc8d"], [1, "#c79d32"]]);
  ctx.fill(); noShadow(ctx);
  ctx.font = `${34 * s}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#fff";
  ctx.fillText("🎄", ex, t.bar.cy + 1 * s);
  ctx.restore();
  const dx = PADX * s + D + 20 * s, dh = 96 * s;
  ctx.fillStyle = cssLinear(ctx, 180, dx, t.bar.cy - dh / 2, 2 * s, dh, [[0, "rgba(224,190,98,0)"], [0.5, "#e0be62"], [1, "rgba(224,190,98,0)"]]);
  rr(ctx, dx, t.bar.cy - dh / 2, 2 * s, dh, [s, s, s, s]); ctx.fill();
  block(ctx, t, s, { w: 600, size: NAME_PT, fam: PLAYFAIR }, { w: 600, size: ROLE_PT, fam: INTER, ls: 1.6, upper: true }, "#fdf8ee", "#9de2c4", dx + 2 * s + 20 * s);
};

// 9. Dual-Emblem Framed Bar: the emblem on the left, a small badge on the right
const r9: Fn = (ctx, t, s, now) => {
  const D = 90 * s, badge = 46 * s;
  frame(ctx, t.bar, s, [[0, "#5e0e1b"], [1, "#3d0912"]], 90, "rgba(233,201,122,0.75)");
  emblem(ctx, PADX * s + D / 2, t.bar.cy, D, 2.5 * s, "#e9c97a", "#7f1727", "#38070f", "🦌", 36, s, now, true);
  block(ctx, t, s, { w: 700, size: NAME_PT, fam: CINZEL }, { w: 400, size: ROLE_PT, fam: INTER, ls: 1 }, "#fff", "#f3d689", PADX * s + D + GAP * s, "left", 3);
  const bx = t.bar.W - PADX * s - badge / 2, by = t.bar.cy;
  ctx.beginPath(); ctx.arc(bx, by, badge / 2, 0, TAU);
  ctx.fillStyle = "#14533c"; ctx.fill();
  ctx.beginPath(); ctx.arc(bx, by, badge / 2 - 0.75 * s, 0, TAU);
  ctx.lineWidth = 1.5 * s; ctx.strokeStyle = "#e9c97a"; ctx.stroke();
  ctx.font = `${18 * s}px ${INTER}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#e9c97a";
  ctx.fillText("✦", bx, by + 1 * s);
};

// 10. Compact Medallion + Info: the medallion on the left, the tag line above the name
const r10: Fn = (ctx, t, s, now) => {
  const D = 106 * s;
  const tagF: Font = { w: 700, size: 11, fam: INTER, ls: 2, upper: true };
  const nameF: Font = { w: 700, size: NAME_PT, fam: PLAYFAIR }, roleF: Font = { w: 500, size: ROLE_PT, fam: INTER };
  frame(ctx, t.bar, s, [[0, "#1b3a2e"], [1, "#0d1f18"]], 135, "rgba(212,163,115,0.65)");
  emblem(ctx, PADX * s + D / 2, t.bar.cy, D, 3 * s, "#d4a373", "#2b5a45", "#0e241b", "🕯️", 44, s, now, true);
  const x = PADX * s + D + GAP * s;
  const nm = lineOf(ctx, nameF, s, 1.1), rl = lineOf(ctx, roleF, s), tg = lineOf(ctx, tagF, s);
  // The tag is an inline-block in a block, so its line also holds the 16 px body strut
  const tagLine = Math.max(tg.box, 16 * 1.21 * s);
  const total = tagLine + 4 * s + nm.box + (t.role ? 4 * s + rl.box : 0);
  let y = t.bar.cy - total / 2;
  text(ctx, tagF, "#e9c89f", "✦ " + TAG, x, y + (tagLine - tg.box) / 2 + tg.base, s);
  y += tagLine + 4 * s;
  text(ctx, nameF, "#fff", t.name, x, y + nm.base, s);
  y += nm.box;
  if (t.role) text(ctx, roleF, "#b8dfd0", t.role, x, y + 4 * s + rl.base, s);
};
