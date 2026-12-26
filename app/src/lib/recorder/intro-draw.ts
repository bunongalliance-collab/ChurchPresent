// Draws the intro slate on the Recorder canvas: the four emerald designs from the approved sample.
// Coordinates are for a 1920 x 1080 frame and are scaled to the canvas size. Text is fitted, never shrunk.
import { fitName } from "./fitName";
import { fitWords, frameScale, type SlatePassage, type SlateStyle, type SlateType } from "./intro";

const GOLD = "#e2b44f";
const MINT = "#d7e6dc";
const WHITE = "#f4eee6";
const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = "system-ui, -apple-system, sans-serif";

// Corner ornament: the leaf path from the sample, as an SVG path (drawn with Path2D)
const LEAF = new Path2D("M4 36 L18 18 M18 18 L10 6 L24 12 Z M18 18 L36 4 L30 22 Z M18 18 L22 36 L14 30 Z");

export interface SlateContent {
  style: SlateStyle;
  type: SlateType;
  passage: SlatePassage | null; // the first passage of the Scripture list (full slate)
  pastor: string;               // typed pastor name (full slate)
  date: string;                 // e.g. "27 December 2026"
  church?: string;
}

export interface SlateDraw extends SlateContent {
  alpha: number;    // 0..1 (fade in, fade out)
  progress: number; // 0..1 through the intro (the bottom bar)
  t: number;        // seconds, for the floating light
}

// Light dust: fixed positions (0..1 of the frame), so it looks the same every time.
const DUST: [number, number, number, number][] = [
  [0.07, 0.12, 4, 0.3], [0.14, 0.8, 5, 0.45], [0.22, 0.34, 3, 0.25], [0.31, 0.66, 4, 0.35],
  [0.44, 0.1, 3, 0.3], [0.58, 0.86, 5, 0.4], [0.68, 0.2, 4, 0.35], [0.76, 0.58, 3, 0.28],
  [0.86, 0.14, 5, 0.45], [0.92, 0.7, 4, 0.3], [0.5, 0.45, 3, 0.2], [0.1, 0.55, 3, 0.25],
];

function drawDust(ctx: CanvasRenderingContext2D, W: number, H: number, t: number, alpha: number) {
  DUST.forEach(([x, y, r, o], i) => {
    const dx = Math.sin(t * 0.3 + i) * 24;
    const dy = Math.cos(t * 0.2 + i * 1.7) * 30;
    ctx.globalAlpha = alpha * o;
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(x * W + dx, y * H + dy, r, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = alpha;
}

function background(ctx: CanvasRenderingContext2D, W: number, H: number, style: SlateStyle) {
  if (style === "letterbox") {
    const g = ctx.createRadialGradient(W * 0.5, H * 0.45, 0, W * 0.5, H * 0.45, W * 0.6);
    g.addColorStop(0, "#1a6a47"); g.addColorStop(0.5, "#0a3424"); g.addColorStop(1, "#04180f");
    ctx.fillStyle = g;
  } else if (style === "split") {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, "#145a3c"); g.addColorStop(0.5, "#0c3d28"); g.addColorStop(1, "#062818");
    ctx.fillStyle = g;
  } else if (style === "glass") {
    const g = ctx.createRadialGradient(W * 0.5, H * 0.5, 0, W * 0.5, H * 0.5, W * 0.6);
    g.addColorStop(0, "#1d6b52"); g.addColorStop(1, "#071b14");
    ctx.fillStyle = g;
  } else {
    const g = ctx.createRadialGradient(W * 0.5, H * 0.5, 0, W * 0.5, H * 0.5, W * 0.6);
    g.addColorStop(0, "#145a3c"); g.addColorStop(0.45, "#0c3d28"); g.addColorStop(1, "#062818");
    ctx.fillStyle = g;
  }
  ctx.fillRect(0, 0, W, H);
}

function goldRules(ctx: CanvasRenderingContext2D, W: number, H: number) {
  ctx.fillStyle = GOLD;
  ctx.fillRect(W * 0.26, H * 0.06, W * 0.48, H * 0.0025);
  ctx.fillRect(W * 0.26, H * 0.94 - H * 0.0025, W * 0.48, H * 0.0025);
  ctx.fillStyle = "rgba(226,180,79,0.7)";
  ctx.fillRect(W * 0.44, H * 0.095, W * 0.12, H * 0.001);
  ctx.fillRect(W * 0.44, H * 0.905, W * 0.12, H * 0.001);
}

function corners(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const s = W * 0.042 / 40;
  const spots: [number, number, number, number][] = [
    [W * 0.02, H * 0.04, 1, 1], [W * 0.98, H * 0.04, -1, 1],
    [W * 0.02, H * 0.96, 1, -1], [W * 0.98, H * 0.96, -1, -1],
  ];
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.6 * s;
  spots.forEach(([x, y, sx, sy]) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sx * s, sy * s);
    ctx.stroke(LEAF);
    ctx.restore();
  });
}

// Text helpers
// Curly quotes around the verse; no second pair when the text already starts with a quote mark
export const quoted = (t: string) => (/^[\u201C\u201D"]/.test(t.trim()) ? t : `\u201C${t}\u201D`);
// A short gold rule above the verse (centred), the accent that makes the verse stand out
function accentRule(ctx: CanvasRenderingContext2D, W: number, y: number, s: number) {
  ctx.save();   // restores the text colour the verse is drawn with
  ctx.fillStyle = GOLD;
  ctx.fillRect(W / 2 - 60 * s, y, 120 * s, 3 * s);
  ctx.restore();
}
function centredLines(ctx: CanvasRenderingContext2D, lines: string[], cx: number, y: number, lh: number) {
  lines.forEach((l, i) => ctx.fillText(l, cx, y + i * lh));
  return y + lines.length * lh;
}

export function drawSlate(ctx: CanvasRenderingContext2D, W: number, H: number, d: SlateDraw) {
  const s = frameScale(W);
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, d.alpha));
  ctx.textBaseline = "alphabetic";
  background(ctx, W, H, d.style);
  drawDust(ctx, W, H, d.t, Math.max(0, Math.min(1, d.alpha)));
  const church = d.church ?? "";
  // The church name, centred on the line it has always stood on, whatever number of lines it takes
  const nameAt = (text: string, x: number, y: number, max: number, px: number, font: (px: number) => string) => {
    const n = fitName(ctx, text, max, px, font);
    const lh = n.px * 1.2;
    n.lines.forEach((l, i) => ctx.fillText(l, x, y + (i - (n.lines.length - 1) / 2) * lh));
  };
  const full = d.type === "full" && d.passage !== null;

  if (d.style === "broadcast") {
    goldRules(ctx, W, H);
    corners(ctx, W, H);
    ctx.textAlign = "center";
    if (full) {
      ctx.fillStyle = GOLD;
      nameAt(church.toUpperCase(), W / 2, H * 0.18, W * 0.8, Math.round(28 * s), (px) => `700 ${px}px ${SANS}`);
      ctx.fillStyle = WHITE; ctx.font = `600 ${Math.round(68 * s)}px ${SERIF}`;
      const lines = fitWords(quoted(d.passage!.text), W * 0.72, 4, (x) => ctx.measureText(x).width).lines;
      accentRule(ctx, W, H * 0.36 - 74 * s, s);
      const end = centredLines(ctx, lines, W / 2, H * 0.36, 80 * s);
      ctx.fillStyle = GOLD; ctx.font = `700 ${Math.round(40 * s)}px ${SANS}`;
      ctx.fillText(d.passage!.reference.toUpperCase(), W / 2, end + 36 * s);
      ctx.fillStyle = MINT; ctx.font = `400 ${Math.round(32 * s)}px ${SANS}`;
      ctx.fillText(`${d.pastor || ""}${d.pastor ? " · " : ""}${d.date}`, W / 2, end + 92 * s);
    } else {
      ctx.fillStyle = WHITE;
      nameAt(church, W / 2, H * 0.47, W * 0.8, Math.round(74 * s), (px) => `600 ${px}px ${SERIF}`);
      ctx.fillStyle = GOLD; ctx.font = `700 ${Math.round(40 * s)}px ${SANS}`;
      ctx.fillText(d.date.toUpperCase(), W / 2, H * 0.6);
    }
  } else if (d.style === "letterbox") {
    ctx.fillStyle = "#031108";
    ctx.fillRect(0, 0, W, H * 0.12);
    ctx.fillRect(0, H * 0.88, W, H * 0.12);
    ctx.textAlign = "center";
    if (full) {
      ctx.fillStyle = GOLD;
      nameAt(church.toUpperCase(), W / 2, H * 0.2, W * 0.8, Math.round(28 * s), (px) => `700 ${px}px ${SANS}`);
      ctx.fillStyle = WHITE; ctx.font = `italic 400 ${Math.round(64 * s)}px ${SERIF}`;
      const lines = fitWords(quoted(d.passage!.text), W * 0.76, 4, (x) => ctx.measureText(x).width).lines;
      accentRule(ctx, W, H * 0.4 - 74 * s, s);
      const end = centredLines(ctx, lines, W / 2, H * 0.4, 78 * s);
      ctx.fillStyle = GOLD; ctx.font = `700 ${Math.round(40 * s)}px ${SANS}`;
      ctx.fillText(d.passage!.reference.toUpperCase(), W / 2, end + 36 * s);
      ctx.fillStyle = MINT; ctx.font = `400 ${Math.round(32 * s)}px ${SANS}`;
      ctx.fillText(`${d.pastor || ""}${d.pastor ? " · " : ""}${d.date}`, W / 2, end + 92 * s);
    } else {
      ctx.fillStyle = WHITE;
      nameAt(church, W / 2, H * 0.5, W * 0.8, Math.round(72 * s), (px) => `italic 400 ${px}px ${SERIF}`);
      ctx.fillStyle = GOLD; ctx.font = `700 ${Math.round(40 * s)}px ${SANS}`;
      ctx.fillText(d.date.toUpperCase(), W / 2, H * 0.62);
    }
  } else if (d.style === "split") {
    ctx.fillStyle = "rgba(9,58,38,0.9)";
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W * 0.52, 0); ctx.lineTo(W * 0.4, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
    ctx.fillStyle = GOLD;
    ctx.save(); ctx.translate(W * 0.53, H * 0.5); ctx.rotate(-8 * Math.PI / 180); ctx.fillRect(-0.9 * s, -H * 0.6, 1.8 * s, H * 1.2); ctx.restore();
    const left = W * 0.08;
    const width = W * 0.46;
    ctx.textAlign = "left";
    if (full) {
      ctx.fillStyle = GOLD;
      nameAt(church.toUpperCase(), left, H * 0.2, width, Math.round(28 * s), (px) => `800 ${px}px ${SANS}`);
      ctx.fillStyle = WHITE; ctx.font = `800 ${Math.round(64 * s)}px ${SANS}`;
      const lines = fitWords(d.passage!.text.toUpperCase(), width, 5, (x) => ctx.measureText(x).width).lines;
      const end = centredLines(ctx, lines, left, H * 0.3, 74 * s);
      ctx.fillStyle = GOLD; ctx.font = `800 ${Math.round(40 * s)}px ${SANS}`;
      ctx.fillText(d.passage!.reference.toUpperCase(), left, end + 40 * s);
      ctx.fillStyle = MINT; ctx.font = `400 ${Math.round(32 * s)}px ${SANS}`;
      ctx.fillText(`${d.pastor || ""}${d.pastor ? " · " : ""}${d.date}`, left, end + 88 * s);
    } else {
      ctx.fillStyle = WHITE;
      const name = fitName(ctx, church.toUpperCase(), width, Math.round(60 * s), (px) => `800 ${px}px ${SANS}`, 3);
      const end = centredLines(ctx, name.lines, left, H * 0.36, name.px * 1.1);
      ctx.fillStyle = GOLD; ctx.font = `800 ${Math.round(40 * s)}px ${SANS}`;
      ctx.fillText(d.date.toUpperCase(), left, end + 40 * s);
    }
  } else {
    // glass
    const gx = W * 0.12, gy = H * 0.4, gw = W * 0.76, gh = H * 0.48;
    ctx.fillStyle = "rgba(8,36,24,0.55)";
    ctx.strokeStyle = "rgba(226,180,79,0.35)";
    ctx.lineWidth = 2 * s;
    ctx.beginPath(); ctx.roundRect(gx, gy, gw, gh, 22 * s); ctx.fill(); ctx.stroke();
    ctx.textAlign = "center";
    if (full) {
      ctx.fillStyle = GOLD;
      nameAt(church.toUpperCase(), W / 2, H * 0.12, W * 0.8, Math.round(28 * s), (px) => `700 ${px}px ${SANS}`);
      ctx.fillStyle = WHITE; ctx.font = `600 ${Math.round(56 * s)}px ${SERIF}`;
      const lines = fitWords(quoted(d.passage!.text), gw * 0.84, 3, (x) => ctx.measureText(x).width).lines;
      accentRule(ctx, W, gy + gh * 0.36 - 70 * s, s);
      const end = centredLines(ctx, lines, W / 2, gy + gh * 0.36, 70 * s);
      ctx.fillStyle = GOLD; ctx.font = `700 ${Math.round(34 * s)}px ${SANS}`;
      ctx.fillText(`${d.passage!.reference.toUpperCase()} · ${d.date.toUpperCase()}`, W / 2, end + 30 * s);
      ctx.fillStyle = MINT; ctx.font = `400 ${Math.round(30 * s)}px ${SANS}`;
      ctx.fillText(d.pastor || "", W / 2, end + 76 * s);
    } else {
      ctx.fillStyle = WHITE;
      nameAt(church, W / 2, gy + gh * 0.45, gw * 0.9, Math.round(64 * s), (px) => `600 ${px}px ${SERIF}`);
      ctx.fillStyle = GOLD; ctx.font = `700 ${Math.round(36 * s)}px ${SANS}`;
      ctx.fillText(d.date.toUpperCase(), W / 2, gy + gh * 0.7);
    }
  }

  // Bottom progress bar (the slate's timeline)
  ctx.fillStyle = "rgba(110,231,183,0.9)";
  ctx.fillRect(0, H - 6 * s, W * Math.max(0, Math.min(1, d.progress)), 6 * s);
  ctx.restore();
}
