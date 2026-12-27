// The full-screen Welcome card (Christmas 2026, Peace on Earth) and the Logo card. Drawn on a canvas, so the video
// (Recorder) and the projector show the same picture. The Welcome card follows the approved sample
// (sample/welcome-christmas-2026.html), with sizes in percent of the width (u). Motion is slow: words rise in once,
// the star turns and breathes, flakes drift in two depths, the title shimmers, a gold line sweeps under the divider,
// the warm light breathes behind the centre, and a light band sweeps across the frame.
import { wrapLines } from "./lowerText";
import type { WelcomeLines } from "./welcomeText";
import { fitName } from "./fitName";

export type HoldKind = "welcome" | "logo";
// The projector's Welcome screen still shows this fixed name; the Live page passes the church's own
export const CHURCH_NAME = "Montagnard Bunong Alliance Church";
const PEACE_VI = "Bình An Trên Đất";
const PEACE_BU = "Đăp Mpăn Ta Neh Ntu";

const SERIF = '"Cormorant Garamond", Georgia, "Times New Roman", serif';
const SANS = '"Plus Jakarta Sans", Nunito, Arial, sans-serif';
const GOLD = "#e8c97e";
const CREAM = "#fffaf0";
const SOFT = "rgba(255, 250, 240, 0.9)";
const TAU = Math.PI * 2;

export interface HoldOptions {
  age: number;          // ms since this card came on: drives the words' rise-in
  now: number;          // ms on the shared clock: drives the slow loops (star, shimmer, flakes, sweep, glow)
  church?: string;                // the church's name; empty shows none
  logo?: HTMLImageElement | null; // the Logo card's picture; without one the church name shows
  backdropAlpha?: number;         // 0-1: how solid the dark background is; below 1, what is behind the card shows through
  text?: WelcomeLines;             // the Program's words for the Welcome card (Recorder); without them the fixed wording shows
}

// The operator's Welcome card over the camera: how solid its background is (1 = solid, as the projector shows it)
export const WELCOME_CAMERA_BACKDROP = 0.55;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const ease = (p: number) => 1 - Math.pow(1 - clamp01(p), 3);
// A line's rise-in: fades up and settles over 1.1 s, after its delay (the sample's timings)
function riseOf(age: number, delayMs: number, u: number) {
  const e = ease((age - delayMs) / 1100);
  return { a: e, dy: (1 - e) * 1.2 * u };
}
const wave01 = (t: number, period: number) => 0.5 - 0.5 * Math.cos((TAU * t) / period); // 0..1..0 over one period
const smooth = (p: number) => p * p * (3 - 2 * p);

function setSpacing(ctx: CanvasRenderingContext2D, px: number) {
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${px}px`;
}

// A four-point star (the sample's ✦), turned by `rot`
function star(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, rot = 0) {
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

// The Welcome card's flakes, as the sample: five flakes in two depths. Far ones are small and slow; near ones are
// larger, softly blurred and quicker. Each falls 15.75% of the width (the sample's drift) and fades in and out.
const WELCOME_FLAKES = [
  { x: 12, y: -4, near: false, dur: 30, delay: 0 },
  { x: 84, y: -6, near: true, dur: 12, delay: -6 },
  { x: 22, y: -10, near: false, dur: 30, delay: -9 },
  { x: 78, y: -2, near: true, dur: 12, delay: -3 },
  { x: 50, y: -8, near: false, dur: 30, delay: -17 },
];
// The Logo card keeps its own flakes
const LOGO_FLAKES = [
  { x: 12, y: -4, r: 0.28, dur: 16, delay: 0 },
  { x: 84, y: -6, r: 0.18, dur: 21, delay: -6 },
  { x: 22, y: -10, r: 0.2, dur: 18, delay: -9 },
  { x: 78, y: -2, r: 0.28, dur: 24, delay: -3 },
  { x: 50, y: -8, r: 0.15, dur: 19, delay: -12 },
];

// The gold frame, as the sample: a 1 px outer line (inset 3.2%, radius 1.4%) and a fainter inner line inset
// 0.9% of the frame's own size, radius 1.2%. A 1 px line at 1280 wide is W / 1280 here.
function frame(ctx: CanvasRenderingContext2D, W: number, H: number, u: number) {
  const px = W / 1280;
  const fx = W * 0.032, fy = H * 0.032, r = 1.4 * u;
  ctx.lineWidth = px;
  ctx.strokeStyle = "rgba(232, 201, 126, 0.55)";
  ctx.beginPath(); ctx.roundRect(fx, fy, W - 2 * fx, H - 2 * fy, r); ctx.stroke();
  const fw = W - 2 * fx, fh = H - 2 * fy;
  const ix = fx + fw * 0.009, iy = fy + fh * 0.009;
  ctx.strokeStyle = "rgba(232, 201, 126, 0.18)";
  ctx.beginPath(); ctx.roundRect(ix, iy, fw - 2 * (fw * 0.009), fh - 2 * (fh * 0.009), 1.2 * u); ctx.stroke();
}

// The warm light behind the centre: 70% by 46% of the width, breathing every 9 s (0.7 to 1 in opacity, 0.97 to 1.03 in size)
function glow(ctx: CanvasRenderingContext2D, W: number, H: number, u: number, t: number) {
  const k = wave01(t, 9);
  const rx = 35 * u, ry = 23 * u;
  ctx.save();
  ctx.translate(W / 2, H * 0.42);
  ctx.globalAlpha = 0.7 + 0.3 * k;
  const sc = 0.97 + 0.06 * k;
  ctx.scale(sc, sc * (ry / rx));
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, "rgba(232, 201, 126, 0.16)"); g.addColorStop(1, "rgba(232, 201, 126, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(-rx, -rx, 2 * rx, 2 * rx);
  ctx.restore();
}

// The edge darkening: clear to 55% of the way out, then 45% black at the edges (the sample's vignette)
function vignette(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const rx = 0.9 * W, ry = 0.8 * H;
  ctx.save();
  ctx.translate(W / 2, H * 0.45);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0.55, "rgba(0, 0, 0, 0)"); g.addColorStop(1, "rgba(0, 0, 0, 0.45)");
  ctx.fillStyle = g;
  ctx.fillRect(-rx, -rx, 2 * rx, 2 * rx);
  ctx.restore();
}

// The light band: 28% of the width, skewed, sweeping across every 14 s after a 3 s start (the sample's lightSweep)
function lightSweep(ctx: CanvasRenderingContext2D, W: number, H: number, t: number) {
  const t2 = t - 3;
  if (t2 < 0) return;
  const p = (t2 % 14) / 14;
  if (p >= 0.46) return;
  const e = smooth(clamp01(p / 0.45));
  const op = p < 0.1 ? p / 0.1 : 1;
  const xc = (-0.4 + 1.6 * e) * W + 0.14 * W;
  ctx.save();
  ctx.globalAlpha = op;
  ctx.translate(xc, H / 2);
  ctx.transform(1, 0, Math.tan((-12 * Math.PI) / 180), 1, 0, 0);
  const g = ctx.createLinearGradient(-0.14 * W, 0, 0.14 * W, 0);
  g.addColorStop(0, "rgba(255, 244, 214, 0)"); g.addColorStop(0.5, "rgba(255, 244, 214, 0.07)"); g.addColorStop(1, "rgba(255, 244, 214, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(-0.14 * W, -0.7 * H, 0.28 * W, 1.4 * H);
  ctx.restore();
}

// The background, the frame and the flakes (shared by both cards). The Welcome card adds its glow and depth flakes.
function backdrop(ctx: CanvasRenderingContext2D, W: number, H: number, u: number, t: number, welcome: boolean, alpha = 1) {
  const g = ctx.createRadialGradient(W * 0.5, H * 0.35, 0, W * 0.5, H * 0.35, W * 0.75);
  g.addColorStop(0, "#1b4a3c"); g.addColorStop(0.55, "#10302a"); g.addColorStop(1, "#0a211b");
  ctx.fillStyle = g;
  ctx.globalAlpha = alpha;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;
  if (welcome) glow(ctx, W, H, u, t);
  frame(ctx, W, H, u);

  if (welcome) {
    // Flakes: near ones blurred as the sample's depth blur (0.12% of the width)
    for (const f of WELCOME_FLAKES) {
      const ph = (((t - f.delay) % f.dur) + f.dur) % f.dur / f.dur;
      const a = ph < 0.15 ? ph / 0.15 : ph < 0.85 ? 1 : (1 - ph) / 0.15;
      const r = (f.near ? 0.45 : 0.15) * u;
      ctx.save();
      ctx.globalAlpha = 0.8 * a;
      ctx.fillStyle = CREAM;
      if (f.near) ctx.filter = `blur(${0.12 * u}px)`;
      ctx.beginPath();
      ctx.arc((f.x + 1.2 * ph) * u, (f.y * H) / 100 + 15.75 * u * ph, r, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    return;
  }

  // Logo card flakes
  for (const f of LOGO_FLAKES) {
    const ph = (((t - f.delay) % f.dur) + f.dur) % f.dur / f.dur;
    const a = ph < 0.15 ? ph / 0.15 : ph < 0.85 ? 1 : (1 - ph) / 0.15;
    ctx.globalAlpha = 0.8 * a;
    ctx.fillStyle = CREAM;
    ctx.beginPath();
    ctx.arc((f.x + 1.2 * ph) * u, (f.y + 28 * ph) * (H / 100), f.r * u, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// Welcome card: the sample's stack, centred top to bottom
function drawWelcome(ctx: CanvasRenderingContext2D, W: number, H: number, u: number, s: number, o: HoldOptions, t: number) {
  if (o.text) return drawWelcomeText(ctx, W, H, u, s, o, t, o.text);
  const cx = W / 2;
  const titlePx = 6.8 * u, titleLh = titlePx * 1.05;
  ctx.font = `700 ${titlePx}px ${SERIF}`;
  const lines = wrapLines(ctx, CHURCH_NAME, 80 * u);

  const hKicker = 1.9 * u * 1.3, hStar = 2.4 * u, hWelcomeTo = 4.2 * u * 1.25, hTitle = lines.length * titleLh;
  const hDiv = Math.max(1, s), hPeace = 4 * u * 1.25, hLocal = 2.8 * u * 1.3;
  const total = hKicker + 2.2 * u + hStar + 1.2 * u + hWelcomeTo + 1 * u + hTitle + 2.4 * u + hDiv + 2.4 * u + hPeace + 0.6 * u + 2 * hLocal;
  let y = (H - total) / 2;

  // Each line: fades up after its delay (the sample's timings), then sits at its place in the stack
  const put = (delayMs: number, draw: (dy: number) => void) => {
    const r = riseOf(o.age, delayMs, u);
    if (r.a <= 0) return;
    ctx.save();
    ctx.globalAlpha = r.a;
    draw(r.dy);
    ctx.restore();
  };
  const line = (str: string, font: string, px: number, color: string, top: number, lh: number, delayMs: number, spacingEm = 0) => {
    put(delayMs, (dy) => {
      ctx.font = font; ctx.fillStyle = color; ctx.textAlign = "center";
      setSpacing(ctx, spacingEm * px);
      ctx.fillText(str, cx + (spacingEm * px) / 2, top + lh / 2 + px * 0.36 + dy);
      setSpacing(ctx, 0);
    });
  };

  // Kicker, then the star (turns and breathes), then "Welcome to"
  line("WELCOME", `700 ${1.9 * u}px ${SANS}`, 1.9 * u, GOLD, y, hKicker, 100, 0.28);
  y += hKicker + 2.2 * u;
  const k = wave01(t, 5);
  put(350, (dy) => {
    ctx.fillStyle = GOLD;
    ctx.globalAlpha *= 0.55 + 0.45 * k;
    star(ctx, cx, y + hStar / 2 + dy, 1.1 * u * (0.94 + 0.14 * k), (k * Math.PI) / 4);
  });
  y += hStar + 1.2 * u;
  line("Welcome to", `italic 500 ${4.2 * u}px ${SERIF}`, 4.2 * u, GOLD, y, hWelcomeTo, 200);
  y += hWelcomeTo + 1 * u;

  // The church name, with a slow gold glow
  const shimmer = wave01(t, 7);
  put(550, (dy) => {
    ctx.font = `700 ${titlePx}px ${SERIF}`;
    ctx.fillStyle = CREAM; ctx.textAlign = "center";
    ctx.shadowColor = `rgba(232, 201, 126, ${0.35 * shimmer})`; ctx.shadowBlur = 1.6 * u * shimmer;
    lines.forEach((ln, i) => ctx.fillText(ln, cx, y + i * titleLh + titleLh / 2 + titlePx * 0.36 + dy));
    ctx.shadowColor = "transparent"; ctx.shadowBlur = 0;
  });
  y += hTitle + 2.4 * u;

  // Divider: a thin gold line with a highlight that sweeps across every 6 s
  put(1000, (dy) => {
    const half = 7 * u, x0 = cx - half, sw = 14 * u;
    ctx.globalAlpha *= 0.55;
    const base = ctx.createLinearGradient(x0, 0, x0 + sw, 0);
    base.addColorStop(0, "rgba(232, 201, 126, 0)"); base.addColorStop(0.5, GOLD); base.addColorStop(1, "rgba(232, 201, 126, 0)");
    ctx.fillStyle = base; ctx.fillRect(x0, y + dy, sw, hDiv);
    ctx.globalAlpha = ctx.globalAlpha / 0.55;
    const kk = (t % 6) / 6, hx = x0 - 6 * u + kk * (sw + 12 * u);
    const hi = ctx.createLinearGradient(hx, 0, hx + 6 * u, 0);
    hi.addColorStop(0, "rgba(232, 201, 126, 0)"); hi.addColorStop(0.5, "rgba(255, 236, 180, 0.95)"); hi.addColorStop(1, "rgba(232, 201, 126, 0)");
    ctx.fillStyle = hi; ctx.fillRect(hx, y + dy - 0.5 * hDiv, 6 * u, hDiv * 2);
  });
  y += hDiv + 2.4 * u;

  // Peace on Earth, then the same peace in Vietnamese and Bunong
  line("Peace on Earth", `italic 500 ${4 * u}px ${SERIF}`, 4 * u, GOLD, y, hPeace, 1200);
  y += hPeace + 0.6 * u;
  line(PEACE_VI, `400 ${2.8 * u}px ${SERIF}`, 2.8 * u, SOFT, y, hLocal, 1500, 0.04);
  y += hLocal;
  line(PEACE_BU, `400 ${2.8 * u}px ${SERIF}`, 2.8 * u, SOFT, y, hLocal, 1500, 0.04);
}

// The Welcome card with the Program's words, as the approved sample: kicker, star, the title, the date, the church name
function drawWelcomeText(ctx: CanvasRenderingContext2D, W: number, H: number, u: number, s: number, o: HoldOptions, t: number, w: WelcomeLines) {
  const cx = W / 2;
  let titlePx = 6.8 * u;
  ctx.font = `700 ${titlePx}px ${SERIF}`;
  let lines = wrapLines(ctx, w.heading, 80 * u);
  while (lines.length > 2 && titlePx > 3.6 * u) {   // at most two lines: shrink the title to fit
    titlePx -= 0.2 * u; ctx.font = `700 ${titlePx}px ${SERIF}`; lines = wrapLines(ctx, w.heading, 80 * u);
  }
  const titleLh = titlePx * 1.05;
  const hKicker = 1.9 * u * 1.3, hStar = 2.4 * u, hTitle = lines.length * titleLh, hDate = 2.8 * u * 1.3, hDiv = Math.max(1, s);
  const churchFont = (px: number) => `400 ${px}px ${SERIF}`;
  const church = fitName(ctx, o.church ?? "", 84 * u, 2.8 * u, churchFont, 2, 0.04);
  const churchLh = church.px * 1.3, hChurch = church.lines.length * churchLh;
  const total = hKicker + 2.2 * u + hStar + 2.4 * u + hTitle + 2.4 * u + hDiv + 2.4 * u + hDate + 0.6 * u + hChurch;
  let y = (H - total) / 2;
  const put = (delayMs: number, draw: (dy: number) => void) => {
    const r = riseOf(o.age, delayMs, u);
    if (r.a <= 0) return;
    ctx.save(); ctx.globalAlpha = r.a; draw(r.dy); ctx.restore();
  };
  const line = (str: string, font: string, px: number, color: string, top: number, lh: number, delayMs: number, spacingEm = 0) => {
    put(delayMs, (dy) => {
      ctx.font = font; ctx.fillStyle = color; ctx.textAlign = "center";
      setSpacing(ctx, spacingEm * px);
      ctx.fillText(str, cx + (spacingEm * px) / 2, top + lh / 2 + px * 0.36 + dy);
      setSpacing(ctx, 0);
    });
  };
  line(w.kicker, `700 ${1.9 * u}px ${SANS}`, 1.9 * u, GOLD, y, hKicker, 100, 0.28);
  y += hKicker + 2.2 * u;
  const k = wave01(t, 5);
  put(350, (dy) => {
    ctx.fillStyle = GOLD; ctx.globalAlpha *= 0.55 + 0.45 * k;
    star(ctx, cx, y + hStar / 2 + dy, 1.1 * u * (0.94 + 0.14 * k), (k * Math.PI) / 4);
  });
  y += hStar + 2.4 * u;
  const shimmer = wave01(t, 7);
  put(550, (dy) => {
    ctx.font = `700 ${titlePx}px ${SERIF}`; ctx.fillStyle = CREAM; ctx.textAlign = "center";
    ctx.shadowColor = `rgba(232, 201, 126, ${0.35 * shimmer})`; ctx.shadowBlur = 1.6 * u * shimmer;
    lines.forEach((ln, i) => ctx.fillText(ln, cx, y + i * titleLh + titleLh / 2 + titlePx * 0.36 + dy));
    ctx.shadowColor = "transparent"; ctx.shadowBlur = 0;
  });
  y += hTitle + 2.4 * u;
  put(1000, (dy) => {
    const half = 7 * u, x0 = cx - half, sw = 14 * u;
    ctx.globalAlpha *= 0.55;
    const base = ctx.createLinearGradient(x0, 0, x0 + sw, 0);
    base.addColorStop(0, "rgba(232, 201, 126, 0)"); base.addColorStop(0.5, GOLD); base.addColorStop(1, "rgba(232, 201, 126, 0)");
    ctx.fillStyle = base; ctx.fillRect(x0, y + dy, sw, hDiv);
  });
  y += hDiv + 2.4 * u;
  line(w.date, `italic 500 ${2.8 * u}px ${SERIF}`, 2.8 * u, GOLD, y, hDate, 1200);
  y += hDate + 0.6 * u;
  church.lines.forEach((ln, i) => line(ln, churchFont(church.px), church.px, SOFT, y + i * churchLh, churchLh, 1500, 0.04));
}

// Logo card: the church logo, or the church name when no logo image is loaded, with the name under the logo
function drawLogo(ctx: CanvasRenderingContext2D, W: number, H: number, u: number, o: HoldOptions) {
  const cx = W / 2;
  const r = riseOf(o.age, 0, u);
  ctx.save();
  ctx.globalAlpha = r.a;
  const img = o.logo && o.logo.naturalWidth ? o.logo : null;
  if (img) {
    const maxW = 46 * u, maxH = H * 0.4;
    const k = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
    const iw = img.naturalWidth * k, ih = img.naturalHeight * k;
    ctx.textAlign = "center";
    const name = fitName(ctx, o.church ?? "", 84 * u, 4.6 * u, (px) => `700 ${px}px ${SERIF}`);
    const lh = name.px * 1.3, nameH = name.lines.length * lh, gap = nameH ? 3 * u : 0;
    const top = (H - (ih + gap + nameH)) / 2 + r.dy;
    ctx.drawImage(img, cx - iw / 2, top, iw, ih);
    ctx.fillStyle = CREAM;
    name.lines.forEach((ln, i) => ctx.fillText(ln, cx, top + ih + gap + i * lh + lh / 2 + name.px * 0.36));
  } else {
    ctx.fillStyle = CREAM; ctx.textAlign = "center";
    const { lines, px } = fitName(ctx, o.church ?? "", 80 * u, 6.8 * u, (p) => `700 ${p}px ${SERIF}`);
    const lh = px * 1.05, top = (H - lines.length * lh) / 2 + r.dy;
    lines.forEach((ln, i) => ctx.fillText(ln, cx, top + i * lh + lh / 2 + px * 0.36));
  }
  ctx.restore();
}

// Draws one full-screen card over the whole W x H canvas. Call it every frame.
export function drawHoldCard(ctx: CanvasRenderingContext2D, W: number, H: number, kind: HoldKind, o: HoldOptions): void {
  const u = W / 100, s = H / 1080;
  const t = o.now / 1000;
  ctx.save();
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "center";
  const welcome = kind === "welcome";
  backdrop(ctx, W, H, u, t, welcome, o.backdropAlpha ?? 1);
  if (welcome) {
    vignette(ctx, W, H);
    drawWelcome(ctx, W, H, u, s, o, t);
    lightSweep(ctx, W, H, t); // the light band goes over the words, as the sample's layer on top
  } else {
    drawLogo(ctx, W, H, u, o);
  }
  ctx.restore();
}
