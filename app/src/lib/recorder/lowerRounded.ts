// The ten rounded Christmas lower thirds, ported from the "10 Rounded Christmas Lower Thirds" file. The numbers
// (sizes, paddings, gradients, shadows, borders, spinning rings, animations) are the file's CSS, drawn on the canvas
// at 1080p and scaled to the video. Words: the card's name and subtitle are the caption's title and subtitle; the
// file's sample tags say "Maak Noel 2026".
import type { Caption } from "./lowerThird";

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

export function drawRounded(ctx: Ctx, style: RoundedStyle, cap: Caption, p: number, now: number, H: number) {
  const s = H / 1080;
  const name = cap.title.trim();
  if (!name) return;
  const role = cap.subtitle.trim();
  const e = 1 - Math.pow(1 - p, 3); // the file's ease-out curve
  const X0 = 80 * s, Y1 = 1000 * s; // the file's stage: left 80, bottom 80
  ctx.save();
  ctx.globalAlpha = p;
  if (style === "round-3" || style === "round-7" || style === "round-10") {
    // popIn: scale from 0.88 about the stage's bottom left
    const k = 0.88 + 0.12 * e;
    ctx.translate(X0, Y1); ctx.scale(k, k); ctx.translate(-X0, -Y1);
  } else if (style === "round-2" || style === "round-5" || style === "round-9") {
    ctx.translate(0, 30 * s * (1 - e)); // slideUp
  } else if (style === "round-4") {
    ctx.translate(45 * s * (1 - e), 0); // slideRight
  } else {
    ctx.translate(-45 * s * (1 - e), 0); // slideLeft
  }
  const fn = { "round-1": r1, "round-2": r2, "round-3": r3, "round-4": r4, "round-5": r5, "round-6": r6, "round-7": r7, "round-8": r8, "round-9": r9, "round-10": r10 }[style];
  fn(ctx, { name, role }, s, now, X0, Y1);
  ctx.restore();
}

interface Txt { name: string; role: string }
type Fn = (ctx: Ctx, t: Txt, s: number, now: number, X0: number, Y1: number) => void;

// 1. Classic Emerald Wreath Pill
const r1: Fn = (ctx, t, s, now, X0, Y1) => {
  const D = 98 * s, nameF: Font = { w: 600, size: 35, fam: PLAYFAIR }, roleF: Font = { w: 600, size: 15, fam: INTER, ls: 1.8, upper: true };
  const padL = 54 * s, padR = 48 * s, padY = 18 * s;
  const nm = lineOf(ctx, nameF, s), rl = lineOf(ctx, roleF, s);
  const textW = Math.max(measure(ctx, nameF, t.name, s), t.role ? measure(ctx, roleF, t.role, s) : 0);
  const cardW = Math.max(470 * s, padL + textW + padR);
  const cardH = padY * 2 + nm.box + (t.role ? 4 * s + rl.box : 0);
  const H2 = Math.max(D, cardH), cy = Y1 - H2 / 2;
  const cardX = X0 + D - 30 * s, cardY = cy - cardH / 2;
  ctx.save();
  shadow(ctx, "rgba(0,0,0,0.45)", 34, 14, s);
  rr(ctx, cardX, cardY, cardW, cardH, [0, 50 * s, 50 * s, 0]);
  ctx.fillStyle = cssLinear(ctx, 135, cardX, cardY, cardW, cardH, [[0, "#104533"], [1, "#072118"]]);
  ctx.fill();
  noShadow(ctx);
  border(ctx, cardX, cardY, cardW, cardH, [0, 50 * s, 50 * s, 0], 1.5 * s, "rgba(224,190,98,0.8)", "left");
  text(ctx, nameF, "#fff", t.name, cardX + padL, cardY + padY + nm.base, s);
  if (t.role) text(ctx, roleF, "#a8e6cf", t.role, cardX + padL, cardY + padY + nm.box + 4 * s + rl.base, s);
  emblem(ctx, X0 + D / 2, cy, D, 3 * s, "#e0be62", "#2d6a4f", "#0d261b", "🎄", 40, s, now, true);
  ctx.restore();
};

// 2. Stacked Dual-Pill
const r2: Fn = (ctx, t, s, now, X0, Y1) => {
  const D = 94 * s, gap = 14 * s;
  const nameF: Font = { w: 700, size: 30, fam: CINZEL, ls: 1.2 }, roleF: Font = { w: 800, size: 13, fam: INTER, ls: 1.6, upper: true };
  const nm = lineOf(ctx, nameF, s), rl = lineOf(ctx, roleF, s);
  const topW = measure(ctx, nameF, t.name, s) + 64 * s;
  const topH = 20 * s + nm.box + 6 * s; // border 1.5 each side is inside the padding box
  const botW = (t.role ? measure(ctx, roleF, t.role, s) + 44 * s : 0) + 8 * s;
  const botH = t.role ? 10 * s + rl.box : 0;
  const stackH = topH + (t.role ? 7 * s + botH : 0);
  const stackW = Math.max(topW, t.role ? botW : 0);
  const rowH = Math.max(D, stackH), cy = Y1 - rowH / 2;
  const sx = X0 + D + gap, sy = cy - stackH / 2;
  ctx.save();
  rr(ctx, sx, sy, topW, topH, [999 * s, 999 * s, 999 * s, 999 * s]);
  shadow(ctx, "rgba(0,0,0,0.45)", 26, 12, s);
  ctx.fillStyle = cssLinear(ctx, 135, sx, sy, topW, topH, [[0, "#6e0f1c"], [1, "#3b060e"]]);
  ctx.fill(); noShadow(ctx);
  border(ctx, sx, sy, topW, topH, [999 * s, 999 * s, 999 * s, 999 * s], 1.5 * s, "rgba(240,207,123,0.75)");
  text(ctx, nameF, "#fff8ea", t.name, sx + 32 * s, sy + 10 * s + nm.base, s);
  if (t.role) {
    const bx = sx + 8 * s, by = sy + topH + 7 * s;
    rr(ctx, bx, by, botW - 8 * s, botH, [999 * s, 999 * s, 999 * s, 999 * s]);
    shadow(ctx, "rgba(0,0,0,0.38)", 20, 8, s);
    ctx.fillStyle = cssLinear(ctx, 90, bx, by, botW - 8 * s, botH, [[0, "#f0cf7b"], [1, "#d4a63a"]]);
    ctx.fill(); noShadow(ctx);
    text(ctx, roleF, "#2f060c", t.role, bx + 22 * s, by + 5 * s + rl.base, s);
  }
  emblem(ctx, X0 + D / 2, cy, D, 3 * s, "#f0cf7b", "#8b1e2d", "#3d0810", "🎁", 38, s, now, true);
  ctx.restore();
  void stackW;
};

// 3. Floating Crown Badge
const r3: Fn = (ctx, t, s, now, X0, Y1) => {
  const D = 68 * s;
  const nameF: Font = { w: 400, it: true, size: 36, fam: PLAYFAIR }, roleF: Font = { w: 600, size: 14, fam: INTER, ls: 2, upper: true };
  const nm = lineOf(ctx, nameF, s, 1.1), rl = lineOf(ctx, roleF, s);
  const padT = 30 * s, padR = 42 * s, padB = 20 * s, padL = 34 * s;
  const textW = Math.max(measure(ctx, nameF, t.name, s), t.role ? measure(ctx, roleF, t.role, s) : 0);
  const cardW = Math.max(440 * s, padL + textW + padR);
  const cardH = padT + nm.box + (t.role ? 6 * s + rl.box : 0) + padB;
  const colH = D - 24 * s + cardH;
  const top = Y1 - colH;
  const cardX = X0, cardY = top + D - 24 * s;
  ctx.save();
  rr(ctx, cardX, cardY, cardW, cardH, [36 * s, 36 * s, 36 * s, 36 * s]);
  shadow(ctx, "rgba(0,0,0,0.48)", 38, 16, s);
  ctx.fillStyle = cssLinear(ctx, 135, cardX, cardY, cardW, cardH, [[0, "#0d4752"], [1, "#062127"]]);
  ctx.fill(); noShadow(ctx);
  border(ctx, cardX, cardY, cardW, cardH, [36 * s, 36 * s, 36 * s, 36 * s], 1.5 * s, "rgba(231,209,146,0.65)");
  text(ctx, nameF, "#f6fffe", t.name, cardX + padL, cardY + padT + nm.base, s);
  if (t.role) text(ctx, roleF, "#84e6dc", t.role, cardX + padL, cardY + padT + nm.box + 6 * s + rl.base, s);
  emblem(ctx, X0 + 26 * s + D / 2, top + D / 2, D, 2.5 * s, "#e7d192", "#16697a", "#082d35", "⭐", 28, s, now, true);
  ctx.restore();
};

// 4. Right-Docked Reverse Capsule
const r4: Fn = (ctx, t, s, now, X0, Y1) => {
  const D = 96 * s;
  const nameF: Font = { w: 700, size: 34, fam: PLAYFAIR }, roleF: Font = { w: 700, size: 14, fam: INTER, ls: 1.8, upper: true };
  const padT = 16 * s, padR = 52 * s, padL = 40 * s;
  const nm = lineOf(ctx, nameF, s), rl = lineOf(ctx, roleF, s);
  const textW = Math.max(measure(ctx, nameF, t.name, s), t.role ? measure(ctx, roleF, t.role, s) : 0);
  const cardW = Math.max(450 * s, padL + textW + padR);
  const cardH = padT * 2 + nm.box + (t.role ? 4 * s + rl.box : 0);
  const H2 = Math.max(D, cardH), cy = Y1 - H2 / 2;
  const cX = X0, cardY = cy - cardH / 2;
  const cardRight = cX + cardW;
  ctx.save();
  rr(ctx, cX, cardY, cardW, cardH, [50 * s, 0, 0, 50 * s]);
  shadow(ctx, "rgba(0,0,0,0.38)", 36, 16, s);
  ctx.fillStyle = cssLinear(ctx, 135, cX, cardY, cardW, cardH, [[0, "#ffffff"], [1, "#e7f0ec"]]);
  ctx.fill(); noShadow(ctx);
  border(ctx, cX, cardY, cardW, cardH, [50 * s, 0, 0, 50 * s], 2 * s, "#1b4d3e", "right");
  // right-aligned text inside the padding
  const tr = cardRight - padR;
  text(ctx, nameF, "#103227", t.name, tr, cardY + padT + nm.base, s, "right");
  if (t.role) text(ctx, roleF, "#b52b37", t.role, tr, cardY + padT + nm.box + 4 * s + rl.base, s, "right");
  emblem(ctx, cardRight - 30 * s + D / 2, cy, D, 3 * s, "#d4af37", "#1b4d3e", "#0a221b", "❄️", 38, s, now, true);
  ctx.restore();
};

// 5. Detached Orbit Bubble
const r5: Fn = (ctx, t, s, now, X0, Y1) => {
  const D = 86 * s, gap = 18 * s;
  const nameF: Font = { w: 700, size: 28, fam: CINZEL }, roleF: Font = { w: 500, size: 14, fam: INTER };
  const rl = lineOf(ctx, roleF, s, 1.3);
  const nameW = measure(ctx, nameF, t.name, s);
  const roleW = t.role ? Math.min(170 * s, measure(ctx, roleF, t.role, s)) : 0;
  const cardW = Math.max(440 * s, 42 * s + nameW + (t.role ? 22 * s + 1.5 * s + 22 * s + roleW : 0) + 42 * s);
  const cardH = Math.max(rl.box * (t.role ? Math.max(1, Math.ceil(measure(ctx, roleF, t.role, s) / (170 * s))) : 1), 34 * s) + 32 * s;
  const H2 = Math.max(D, cardH), cy = Y1 - H2 / 2;
  const cx0 = X0 + D + gap, cardY = cy - cardH / 2;
  ctx.save();
  rr(ctx, cx0, cardY, cardW, cardH, [cardH / 2, cardH / 2, cardH / 2, cardH / 2]);
  shadow(ctx, "rgba(0,0,0,0.52)", 38, 16, s);
  ctx.fillStyle = cssLinear(ctx, 135, cx0, cardY, cardW, cardH, [[0, "#1d2233"], [1, "#0f121d"]]);
  ctx.fill(); noShadow(ctx);
  border(ctx, cx0, cardY, cardW, cardH, [cardH / 2, cardH / 2, cardH / 2, cardH / 2], 1.5 * s, "rgba(240,215,151,0.55)");
  const midY = cardY + cardH / 2;
  const nb = lineOf(ctx, nameF, s);
  text(ctx, nameF, "#fff", t.name, cx0 + 42 * s, midY - nb.box / 2 + nb.base, s);
  if (t.role) {
    const sepX = cx0 + 42 * s + nameW + 22 * s;
    ctx.fillStyle = "rgba(240,215,151,0.55)";
    ctx.fillRect(sepX, midY - 17 * s, 1.5 * s, 34 * s);
    // role wraps inside 170 px, centred on the card's middle line
    const words = t.role.split(" "); const lines: string[] = [];
    let cur = "";
    setFont(ctx, roleF, s);
    for (const w of words) { const tryS = cur ? `${cur} ${w}` : w; if (ctx.measureText(tryS).width > 170 * s && cur) { lines.push(cur); cur = w; } else cur = tryS; }
    if (cur) lines.push(cur);
    const block = lines.length * rl.box;
    lines.forEach((ln, i) => text(ctx, roleF, "#f0d797", ln, sepX + 1.5 * s + 22 * s, midY - block / 2 + i * rl.box + rl.base, s));
  }
  emblem(ctx, X0 + D / 2, cy, D, 2.5 * s, "#f0d797", "#2a2f45", "#121520", "✨", 34, s, now, true);
  ctx.restore();
};

// 6. Overlapping Top-Ribbon Capsule
const r6: Fn = (ctx, t, s, now, X0, Y1) => {
  const D = 102 * s;
  const nameF: Font = { w: 600, size: 34, fam: PLAYFAIR }, roleF: Font = { w: 500, size: 15, fam: INTER };
  const padT = 22 * s, padR = 44 * s, padB = 16 * s, padL = 54 * s;
  const nm = lineOf(ctx, nameF, s), rl = lineOf(ctx, roleF, s);
  const textW = Math.max(measure(ctx, nameF, t.name, s), t.role ? measure(ctx, roleF, t.role, s) : 0);
  const cardW = Math.max(470 * s, padL + textW + padR);
  const cardH = padT + nm.box + (t.role ? 3 * s + rl.box : 0) + padB;
  const H2 = Math.max(D, cardH), cy = Y1 - H2 / 2;
  const cardX = X0 + D - 34 * s, cardY = cy - cardH / 2;
  // kicker: a pill on the card's top edge, 52 px in from its left
  const kickerF: Font = { w: 800, size: 11, fam: INTER, ls: 2, upper: true };
  const kw = measure(ctx, kickerF, TAG, s) + 32 * s + 3 * s, kh = lineOf(ctx, kickerF, s).box + 8 * s + 3 * s;
  ctx.save();
  rr(ctx, cardX, cardY, cardW, cardH, [0, 42 * s, 42 * s, 0]);
  shadow(ctx, "rgba(0,0,0,0.48)", 36, 14, s);
  ctx.fillStyle = cssLinear(ctx, 135, cardX, cardY, cardW, cardH, [[0, "#104533"], [1, "#072118"]]);
  ctx.fill(); noShadow(ctx);
  border(ctx, cardX, cardY, cardW, cardH, [0, 42 * s, 42 * s, 0], 1.5 * s, "rgba(233,196,106,0.75)", "left");
  text(ctx, nameF, "#fff", t.name, cardX + padL, cardY + padT + nm.base, s);
  if (t.role) text(ctx, roleF, "#e9c46a", t.role, cardX + padL, cardY + padT + nm.box + 3 * s + rl.base, s);
  const kx = cardX + 52 * s, ky = cardY - 15 * s;
  rr(ctx, kx, ky, kw, kh, [999 * s, 999 * s, 999 * s, 999 * s]);
  shadow(ctx, "rgba(0,0,0,0.4)", 16, 6, s);
  ctx.fillStyle = "#14533c"; ctx.fill(); noShadow(ctx);
  border(ctx, kx, ky, kw, kh, [999 * s, 999 * s, 999 * s, 999 * s], 1.5 * s, "#e9c46a");
  text(ctx, kickerF, "#e9c46a", TAG, kx + 16 * s + 1.5 * s, ky + 4 * s + 1.5 * s + lineOf(ctx, kickerF, s).base, s);
  emblem(ctx, X0 + D / 2, cy, D, 3 * s, "#e9c46a", "#9b2226", "#4a0e12", "🔔", 42, s, now, true);
  ctx.restore();
};

// 7. Soft Frosted Cloud Pill (no backdrop blur: a translucent fill and a light edge)
const r7: Fn = (ctx, t, s, now, X0, Y1) => {
  const D = 88 * s;
  const nameF: Font = { w: 700, size: 32, fam: INTER }, roleF: Font = { w: 600, size: 14, fam: INTER, ls: 1.8, upper: true };
  const padT = 16 * s, padR = 46 * s, padB = 16 * s, padL = 50 * s;
  const nm = lineOf(ctx, nameF, s), rl = lineOf(ctx, roleF, s);
  const textW = Math.max(measure(ctx, nameF, t.name, s), t.role ? measure(ctx, roleF, t.role, s) : 0);
  const cardW = Math.max(450 * s, padL + textW + padR);
  const cardH = padT + nm.box + (t.role ? 3 * s + rl.box : 0) + padB;
  const H2 = Math.max(D, cardH), cy = Y1 - H2 / 2;
  const cardX = X0 + D - 28 * s, cardY = cy - cardH / 2;
  ctx.save();
  rr(ctx, cardX, cardY, cardW, cardH, [999 * s, 999 * s, 999 * s, 999 * s]);
  shadow(ctx, "rgba(0,18,38,0.35)", 42, 18, s);
  ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
  ctx.fill(); noShadow(ctx);
  border(ctx, cardX, cardY, cardW, cardH, [999 * s, 999 * s, 999 * s, 999 * s], 1.5 * s, "rgba(255,255,255,0.45)");
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.3)"; ctx.shadowBlur = 12 * s; ctx.shadowOffsetY = 2 * s;
  text(ctx, nameF, "#fff", t.name, cardX + padL, cardY + padT + nm.base, s);
  ctx.restore();
  if (t.role) text(ctx, roleF, "#d8f4ff", t.role, cardX + padL, cardY + padT + nm.box + 3 * s + rl.base, s);
  ctx.save();
  ctx.beginPath(); ctx.arc(X0 + D / 2, cy, D / 2, 0, TAU);
  ctx.fillStyle = "rgba(220, 244, 255, 0.25)"; ctx.fill();
  ctx.restore();
  emblem(ctx, X0 + D / 2, cy, D, 2 * s, "rgba(255,255,255,0.65)", "rgba(220,244,255,0.25)", "rgba(220,244,255,0.25)", "☃️", 36, s, now, true);
  ctx.restore();
};

// 8. Vertical-Accent Split Capsule
const r8: Fn = (ctx, t, s, _now, X0, Y1) => {
  const D = 78 * s, pad = 10 * s, padR = 42 * s;
  const nameF: Font = { w: 600, size: 32, fam: PLAYFAIR }, roleF: Font = { w: 600, size: 14, fam: INTER, ls: 1.6, upper: true };
  const nm = lineOf(ctx, nameF, s, 1.1), rl = lineOf(ctx, roleF, s);
  const textW = Math.max(measure(ctx, nameF, t.name, s), t.role ? measure(ctx, roleF, t.role, s) : 0);
  const textH = nm.box + (t.role ? 4 * s + rl.box : 0);
  const capH = Math.max(D + 2 * pad, textH + 2 * pad);
  const capW = pad + D + 20 * s + 2 * s + 20 * s + textW + padR;
  const cy = Y1 - capH / 2;
  const x = X0, y = cy - capH / 2;
  ctx.save();
  rr(ctx, x, y, capW, capH, [999 * s, 999 * s, 999 * s, 999 * s]);
  shadow(ctx, "rgba(0,0,0,0.48)", 38, 16, s);
  ctx.fillStyle = cssLinear(ctx, 135, x, y, capW, capH, [[0, "#0d3a2c"], [1, "#051c15"]]);
  ctx.fill(); noShadow(ctx);
  border(ctx, x, y, capW, capH, [999 * s, 999 * s, 999 * s, 999 * s], 1.5 * s, "rgba(224,190,98,0.65)");
  // emblem: gold disc
  const ex = x + pad + D / 2;
  ctx.save();
  ctx.beginPath(); ctx.arc(ex, cy, D / 2, 0, TAU);
  shadow(ctx, "rgba(0,0,0,0.35)", 20, 8, s);
  ctx.fillStyle = cssLinear(ctx, 135, ex - D / 2, cy - D / 2, D, D, [[0, "#f3dc8d"], [1, "#c79d32"]]);
  ctx.fill(); noShadow(ctx);
  ctx.font = `${34 * s}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#fff";
  ctx.fillText("🎄", ex, cy + 1 * s);
  ctx.restore();
  // divider
  const dx = x + pad + D + 20 * s, dh = 44 * s;
  ctx.fillStyle = cssLinear(ctx, 180, dx, cy - dh / 2, 2 * s, dh, [[0, "rgba(224,190,98,0)"], [0.5, "#e0be62"], [1, "rgba(224,190,98,0)"]]);
  rr(ctx, dx, cy - dh / 2, 2 * s, dh, [s, s, s, s]); ctx.fill();
  // text
  const tx = dx + 2 * s + 20 * s;
  const blockTop = cy - textH / 2;
  text(ctx, nameF, "#fdf8ee", t.name, tx, blockTop + nm.base, s);
  if (t.role) text(ctx, roleF, "#9de2c4", t.role, tx, blockTop + nm.box + 4 * s + rl.base, s);
  ctx.restore();
};

// 9. Dual-Emblem Framed Pill
const r9: Fn = (ctx, t, s, now, X0, Y1) => {
  const D = 90 * s;
  const nameF: Font = { w: 700, size: 30, fam: CINZEL }, roleF: Font = { w: 400, size: 14, fam: INTER, ls: 1 };
  const padT = 16 * s, padR = 26 * s, padB = 16 * s, padL = 48 * s, gap = 24 * s, badge = 46 * s;
  const nm = lineOf(ctx, nameF, s), rl = lineOf(ctx, roleF, s);
  const textW = Math.max(measure(ctx, nameF, t.name, s), t.role ? measure(ctx, roleF, t.role, s) : 0);
  const cardW = Math.max(470 * s, padL + textW + gap + badge + padR);
  const textH = nm.box + (t.role ? 3 * s + rl.box : 0);
  const cardH = Math.max(textH, badge) + padT + padB;
  const H2 = Math.max(D, cardH), cy = Y1 - H2 / 2;
  const cardX = X0 + D - 28 * s, cardY = cy - cardH / 2;
  ctx.save();
  rr(ctx, cardX, cardY, cardW, cardH, [999 * s, 999 * s, 999 * s, 999 * s]);
  shadow(ctx, "rgba(0,0,0,0.48)", 36, 16, s);
  ctx.fillStyle = cssLinear(ctx, 90, cardX, cardY, cardW, cardH, [[0, "#5e0e1b"], [1, "#3d0912"]]);
  ctx.fill(); noShadow(ctx);
  border(ctx, cardX, cardY, cardW, cardH, [999 * s, 999 * s, 999 * s, 999 * s], 1.5 * s, "rgba(233,201,122,0.75)");
  const midY = cardY + cardH / 2;
  text(ctx, nameF, "#fff", t.name, cardX + padL, midY - textH / 2 + nm.base, s);
  if (t.role) text(ctx, roleF, "#f3d689", t.role, cardX + padL, midY - textH / 2 + nm.box + 3 * s + rl.base, s);
  // mini badge at the right, centred
  const bx = cardX + cardW - padR - badge / 2, by = midY;
  ctx.beginPath(); ctx.arc(bx, by, badge / 2, 0, TAU);
  ctx.fillStyle = "#14533c"; ctx.fill();
  ctx.beginPath(); ctx.arc(bx, by, badge / 2 - 0.75 * s, 0, TAU);
  ctx.lineWidth = 1.5 * s; ctx.strokeStyle = "#e9c97a"; ctx.stroke();
  ctx.font = `${18 * s}px ${INTER}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#e9c97a";
  ctx.fillText("✦", bx, by + 1 * s);
  emblem(ctx, X0 + D / 2, cy, D, 2.5 * s, "#e9c97a", "#7f1727", "#38070f", "🦌", 36, s, now, true);
  ctx.restore();
};

// 10. Compact Corner Medallion + Sub-Bar
const r10: Fn = (ctx, t, s, now, X0, Y1) => {
  const D = 106 * s, gap = 12 * s;
  const tagF: Font = { w: 700, size: 11, fam: INTER, ls: 2, upper: true };
  const nameF: Font = { w: 700, size: 33, fam: PLAYFAIR }, roleF: Font = { w: 500, size: 15, fam: INTER };
  const nm = lineOf(ctx, nameF, s, 1.1), rl = lineOf(ctx, roleF, s), tg = lineOf(ctx, tagF, s);
  // The tag is an inline-block in a block, so its line also holds the 16 px body strut
  const tagLine = Math.max(tg.box, 16 * 1.21 * s);
  const padV = 16 * s, padH = 34 * s;
  const textW = Math.max(measure(ctx, nameF, t.name, s), t.role ? measure(ctx, roleF, t.role, s) : 0, measure(ctx, tagF, "✦ " + TAG, s));
  const infoW = Math.max(390 * s, padH + textW + padH);
  const infoH = padV + tagLine + 4 * s + nm.box + (t.role ? 4 * s + rl.box : 0) + padV;
  const infoX = X0 + D + gap, infoY = Y1 - infoH; // align-items: flex-end
  ctx.save();
  rr(ctx, infoX, infoY, infoW, infoH, [28 * s, 28 * s, 28 * s, 8 * s]);
  shadow(ctx, "rgba(0,0,0,0.46)", 32, 14, s);
  ctx.fillStyle = cssLinear(ctx, 135, infoX, infoY, infoW, infoH, [[0, "#1b3a2e"], [1, "#0d1f18"]]);
  ctx.fill(); noShadow(ctx);
  border(ctx, infoX, infoY, infoW, infoH, [28 * s, 28 * s, 28 * s, 8 * s], 1.5 * s, "rgba(212,163,115,0.65)");
  let y = infoY + padV;
  text(ctx, tagF, "#e9c89f", "✦ " + TAG, infoX + padH, y + (tagLine - tg.box) / 2 + tg.base, s);
  y += tagLine + 4 * s;
  text(ctx, nameF, "#fff", t.name, infoX + padH, y + nm.base, s);
  y += nm.box;
  if (t.role) text(ctx, roleF, "#b8dfd0", t.role, infoX + padH, y + 4 * s + rl.base, s);
  emblem(ctx, X0 + D / 2, Y1 - D / 2, D, 3 * s, "#d4a373", "#2b5a45", "#0e241b", "🕯️", 44, s, now, true);
  ctx.restore();
};
