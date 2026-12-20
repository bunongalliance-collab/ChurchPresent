// The "2026 Final Lower third": a light pearl bar at the bottom, with a gold pill on its top edge that swaps
// between English and Bunong every 20 seconds. Drawn on the Live canvas, at the same bar as the other looks.
import { noelBarHeight } from "./lowerNoel";

type Ctx = CanvasRenderingContext2D;

export const FINAL_STYLE = "final-2026" as const;
export type FinalStyle = typeof FINAL_STYLE;
export const FINAL_LABEL = "2026 Final Lower third";
export const isFinalStyle = (s: string): s is FinalStyle => s === FINAL_STYLE;

const SERIF = '"Cormorant Garamond", Georgia, "Times New Roman", serif';
const SANS = '"Plus Jakarta Sans", Nunito, Arial, sans-serif';
const HOLD_MS = 20000; // seconds before the pill swaps language
const FADE_MS = 550; // the cross-fade between the two languages
const NAME_PT = 54, ROLE_PT = 29; // the Noel title and subtitle sizes
const PADX = 22; // the Noel bar's inset

const LANGS = {
  en: { tag: "Merry Christmas, 2026", text: "Sermon: “The Prince of Peace” • Isaiah 9:6" },
  bun: { tag: "Maak Noel, 2026", text: "Bôk Nau Nti': “Đăp Mpăn Ta Neh N'tu”" },
} as const;
type Lang = keyof typeof LANGS;

const soft = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

function setSpacing(ctx: Ctx, px: number) {
  ctx.letterSpacing = `${px}px`;
}

// The pill's width is the widest language, so it does not jump when the language swaps
function pillMetrics(ctx: Ctx, s: number) {
  const tagF = `700 ${17 * s}px ${SANS}`, textF = `600 ${22 * s}px ${SANS}`;
  ctx.font = tagF; setSpacing(ctx, 0.12 * 17 * s);
  const tagW = Math.max(ctx.measureText(LANGS.en.tag).width, ctx.measureText(LANGS.bun.tag).width);
  ctx.font = textF; setSpacing(ctx, 0.06 * 22 * s);
  const textW = Math.max(ctx.measureText(LANGS.en.text).width, ctx.measureText(LANGS.bun.text).width);
  setSpacing(ctx, 0);
  const badgeW = tagW + 20 * s, badgeH = 30 * s;
  const padL = 6 * s, padR = 18 * s, gap = 12 * s;
  return { tagF, textF, badgeW, badgeH, padL, padR, gap, textW, width: padL + badgeW + gap + textW + padR, height: 44 * s };
}

function drawSwap(ctx: Ctx, lang: Lang, alpha: number, dy: number, x: number, cy: number, m: ReturnType<typeof pillMetrics>, s: number) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(0, dy);
  // the cream tag badge
  const bx = x + m.padL, by = cy - m.badgeH / 2;
  ctx.beginPath();
  ctx.roundRect(bx, by, m.badgeW, m.badgeH, m.badgeH / 2);
  ctx.fillStyle = "#fcfaf5";
  ctx.fill();
  ctx.font = m.tagF; setSpacing(ctx, 0.12 * 17 * s);
  ctx.fillStyle = "#354d3f"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(LANGS[lang].tag, bx + m.badgeW / 2, cy + 0.5 * s);
  setSpacing(ctx, 0);
  // the sermon line, white
  ctx.font = m.textF; setSpacing(ctx, 0.06 * 22 * s);
  ctx.fillStyle = "#fff"; ctx.textAlign = "left";
  ctx.fillText(LANGS[lang].text, bx + m.badgeW + m.gap, cy + 0.5 * s);
  setSpacing(ctx, 0);
  ctx.restore();
}

// elapsed: ms since this caption came on screen
export function drawFinal(ctx: Ctx, cap: { title: string; subtitle: string }, p: number, elapsed: number, W: number, H: number) {
  const s = H / 1080;
  const bh = noelBarHeight(ctx, s);
  const top = H - bh, mid = H - bh / 2;
  const D = 74 * s; // the crest
  const e = 1 - Math.pow(1 - p, 3);

  // The bar: pearl white, with a soft shadow above it and a white inner edge on top
  ctx.save();
  ctx.globalAlpha = p;
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.16)"; ctx.shadowBlur = 26 * s; ctx.shadowOffsetY = -10 * s;
  ctx.fillStyle = "rgba(255, 255, 255, 0.96)"; ctx.fillRect(0, top, W, bh);
  ctx.restore();
  ctx.fillStyle = "rgba(255, 255, 255, 0.9)"; ctx.fillRect(0, top, W, 1.5 * s);

  // The contents slide in from the left
  ctx.translate(-28 * s * (1 - e), 0);

  // The crest: a cream disc with a gold rim and a plain cross
  const cx = PADX * s + D / 2;
  ctx.beginPath(); ctx.arc(cx, mid, D / 2, 0, Math.PI * 2);
  ctx.fillStyle = (() => { const g = ctx.createLinearGradient(cx - D / 2, mid - D / 2, cx + D / 2, mid + D / 2); g.addColorStop(0, "#f7f1e1"); g.addColorStop(1, "#e5cf9c"); return g; })();
  ctx.save(); ctx.shadowColor = "rgba(255,255,255,0.85)"; ctx.shadowBlur = 4 * s; ctx.shadowOffsetY = 2 * s; ctx.fill(); ctx.restore();
  ctx.lineWidth = 2 * s; ctx.strokeStyle = "rgba(197, 160, 89, 0.55)"; ctx.stroke();
  const f = (D * 0.48) / 24; // the 24-unit cross, scaled to the disc
  ctx.lineWidth = 1.8 * f; ctx.strokeStyle = "#7d5e24"; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(cx, mid - 9 * f); ctx.lineTo(cx, mid + 9 * f); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx - 5 * f, mid - 3 * f); ctx.lineTo(cx + 5 * f, mid - 3 * f); ctx.stroke();
  ctx.lineCap = "butt";

  // The name and role, centred on the bar's middle line
  const x = PADX * s + D + 20 * s;
  const nameBox = NAME_PT * s * 1.15, roleBox = ROLE_PT * s * 1.21, gap = 4 * s;
  const role = cap.subtitle.trim().toUpperCase();
  const blockTop = mid - (nameBox + (role ? gap + roleBox : 0)) / 2;
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  ctx.font = `700 ${NAME_PT * s}px ${SERIF}`;
  ctx.fillStyle = "#2c2825";
  ctx.fillText(cap.title.trim(), x, blockTop + nameBox * 0.8);
  if (role) {
    ctx.font = `600 ${ROLE_PT * s}px ${SANS}`; setSpacing(ctx, 0.14 * ROLE_PT * s);
    ctx.fillStyle = "#c5a059";
    ctx.fillText(role, x, blockTop + nameBox + gap + roleBox * 0.8);
    setSpacing(ctx, 0);
  }

  // The gold pill on the bar's top edge, under the crest
  const m = pillMetrics(ctx, s);
  const px = PADX * s + D / 2, py = top - m.height / 2;
  const pcy = py + m.height / 2;
  ctx.save();
  ctx.shadowColor = "rgba(197, 160, 89, 0.35)"; ctx.shadowBlur = 12 * s; ctx.shadowOffsetY = 4 * s;
  ctx.beginPath(); ctx.roundRect(px, py, m.width, m.height, m.height / 2);
  const g = ctx.createLinearGradient(px, 0, px + m.width, 0);
  g.addColorStop(0, "#b89146"); g.addColorStop(1, "#c5a059");
  ctx.fillStyle = g; ctx.fill();
  ctx.restore();

  // The language swap: every 20 s, cross-faded over 0.55 s; English first
  const k = Math.max(0, Math.floor(elapsed / HOLD_MS));
  const cur: Lang = k % 2 === 0 ? "en" : "bun";
  const prev: Lang = cur === "en" ? "bun" : "en";
  const fade = k === 0 ? 1 : soft((elapsed - k * HOLD_MS) / FADE_MS);
  if (k === 0) {
    drawSwap(ctx, "en", 1, 0, px, pcy, m, s);
  } else {
    drawSwap(ctx, prev, 1 - fade, -7 * s * fade, px, pcy, m, s);
    drawSwap(ctx, cur, fade, 7 * s * (1 - fade), px, pcy, m, s);
  }
  ctx.restore();
}
