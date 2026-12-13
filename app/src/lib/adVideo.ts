// Draws and records the 10-second video (1920x1080). The frame is the thumbnail itself:
// same style, layout, colours, text and photo holder, drawn in the thumbnail's 1280x720 units
// and scaled by 1.5. The text and the photo move with the entry transitions in adVideoTiming.ts.
import { W, H, SAFE, STYLES, lin, shade, grainPattern, drawPhoto, drawCinematic, layoutBlocks, contrastText, roundRect } from "./thumbnail";
import { AD_FPS, AD_SECONDS, poseFor, blackAt, animsById, groupOf, type Anim, type AdStyle } from "./adVideoTiming";

export const VW = 1920, VH = 1080;
const SCALE = VW / W;   // 1.5: thumbnail units to video pixels
const MARGIN = 40;      // clean margin from the frame edge, in thumbnail units (60 video px)

export interface Colors { bg: string; text: string; hi: string }
interface Box { x: number; y: number; w: number; h: number }
interface Item { id: string; box: Box; paint: (c: CanvasRenderingContext2D) => void }

// Everything the frame needs, built once per change of text, style or photo
export interface Scene {
  styleKey: string; colors: Colors; mode: string; cine: boolean; photo: HTMLImageElement | null;
  items: Map<string, Item>; ids: string[];
}
export interface SceneInput {
  data: { title: string; verseText: string; verseRef: string; dateText: string; pastor: string; church: string };
  styleKey: string; colors: Colors; mode: string; cine: boolean; photo: HTMLImageElement | null;
}

// Places the text blocks the same way drawText does in thumbnail.ts, so the frame matches the PNG.
export function buildScene(c: CanvasRenderingContext2D, input: SceneInput): Scene {
  const { data, styleKey, colors, mode, cine, photo } = input;
  const s = STYLES[styleKey];
  const L = s.layout;
  // Block kinds, in the order layoutBlocks creates them
  const kinds: string[] = [];
  if (data.church) kinds.push("church");
  if (data.title) kinds.push("title");
  if (data.verseText) kinds.push("verse");
  if (data.verseRef) kinds.push("ref");
  if (data.dateText) kinds.push("date");
  if (data.pastor) kinds.push("pastor");

  const avail = H - 2 * SAFE;
  let k = 1;
  let lay = layoutBlocks(c, data, L, k);
  while (lay.total > avail && k > 0.6) { k -= 0.05; lay = layoutBlocks(c, data, L, k); }
  let y = L.anchor === "top" ? SAFE : L.anchor === "center" ? SAFE + (avail - lay.total) / 2 : H - SAFE - lay.total;

  const items = new Map<string, Item>();
  const fx = L.titleFx || {};
  lay.blocks.forEach((b: any, bi: number) => {
    const kind = kinds[bi];
    const top = y;
    c.font = b.font;
    if (b.badge) {
      const pad = 22 * k;
      const bw = c.measureText(b.text).width + 2 * pad;
      const bx = L.align === "center" ? L.x + (L.width - bw) / 2 : L.align === "right" ? L.x + L.width - bw : L.x;
      const fill = L.badgeColor || colors.hi;
      items.set(kind, {
        id: kind, box: { x: bx, y: top, w: bw, h: b.h },
        paint: (g) => {
          roundRect(g, bx, top, bw, b.h, 10 * k, fill);
          g.font = b.font;
          g.fillStyle = contrastText(fill);
          g.textBaseline = "top";
          g.fillText(b.text, bx + pad, top + (b.h - 26 * k * 1.15) / 2);
        },
      });
      y += b.h + b.gap;
      return;
    }
    const isTitle = b.role === "title";
    const color = b.role === "hi" || (b.role === "verse" && L.verseGold) ? colors.hi : colors.text;
    const lines = b.lines.map((ln: string, i: number) => {
      c.font = b.font;
      const tw = c.measureText(ln).width;
      const x = L.align === "center" ? L.x + (L.width - tw) / 2 : L.align === "right" ? L.x + L.width - tw : L.x;
      return { text: ln, x, y: top + i * b.lh, w: tw };
    });
    const paintLines = (g: CanvasRenderingContext2D, ls: typeof lines) => {
      g.font = b.font;
      g.textBaseline = "top";
      g.fillStyle = color;
      for (const ln of ls) {
        if (isTitle && fx.shadow) { g.shadowColor = "rgba(0,0,0,0.55)"; g.shadowBlur = 28; g.shadowOffsetY = 6; }
        if (isTitle && fx.stroke) { g.lineWidth = fx.stroke; g.strokeStyle = fx.strokeColor; g.lineJoin = "round"; g.strokeText(ln.text, ln.x, ln.y); }
        g.fillText(ln.text, ln.x, ln.y);
        g.shadowColor = "transparent"; g.shadowBlur = 0; g.shadowOffsetY = 0;
      }
    };
    if (isTitle) {
      // Each title line is its own element, so the title can come in one line at a time
      lines.forEach((ln: any, i: number) => items.set(`t${i}`, {
        id: `t${i}`, box: { x: ln.x, y: ln.y, w: ln.w, h: b.lh },
        paint: (g) => paintLines(g, [ln]),
      }));
    } else {
      const w = lines.reduce((m: number, ln: any) => Math.max(m, ln.w), 0);
      items.set(kind, {
        id: kind, box: { x: Math.min(...lines.map((ln: any) => ln.x)), y: top, w, h: lines.length * b.lh },
        paint: (g) => paintLines(g, lines),
      });
    }
    y += lines.length * b.lh + b.gap;
  });

  // Photo holder: the style's own box, drawn only when a photo is loaded
  if (photo) {
    items.set("photo", { id: "photo", box: s.photo, paint: (g) => drawPhoto(g, s.photo, mode, colors, photo) });
  }

  // Reading order: church, title lines, photo, then the rest
  const order = ["church", ...[...items.keys()].filter((id) => groupOf(id) === "title"), "photo", "verse", "ref", "date", "pastor"];
  const ids = order.filter((id) => items.has(id));
  return { styleKey, colors, mode, cine, photo, items, ids };
}

// Draws the frame at time t (seconds): the thumbnail background, photo, decoration, then the animated text.
export function drawVideoFrame(c: CanvasRenderingContext2D, scene: Scene, anims: Map<string, Anim>, t: number) {
  c.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  const s = STYLES[scene.styleKey];
  const colors = scene.colors;

  // Background, as renderTo does it
  if (s.bgTo) {
    c.fillStyle = lin(c, 0, 0, W, H, [[0, colors.bg], [1, s.bgTo]]);
  } else if (s.bgGradient) {
    const g = c.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, shade(colors.bg, -35));
    g.addColorStop(1, colors.bg);
    c.fillStyle = g;
  } else {
    c.fillStyle = colors.bg;
  }
  c.fillRect(0, 0, W, H);
  if (s.texture) {
    c.save();
    c.globalAlpha = 0.06;
    c.fillStyle = grainPattern(c);
    c.fillRect(0, 0, W, H);
    c.restore();
  }
  const b = s.photo;
  if (s.glow) {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, Math.max(b.w, b.h) * 0.75);
    g.addColorStop(0, `rgba(255,255,255,${s.glow})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
  }
  if (s.back) s.back(c, colors, b);

  // Each element: pose from the entry transition, applied around its box
  const show = (item: Item) => {
    const pose = poseFor(anims.get(item.id), anims.get(`out:${item.id}`), t);
    if (pose.alpha <= 0 || pose.reveal <= 0) return;
    c.save();
    c.globalAlpha = pose.alpha;
    const bx = item.box;
    const cx = bx.x + bx.w / 2, cy = bx.y + bx.h / 2;
    c.translate(cx + pose.dx, cy + pose.dy);
    c.scale(pose.scale, pose.scale);
    c.translate(-cx, -cy);
    if (pose.reveal < 1) {
      c.beginPath();
      c.rect(bx.x - 4, bx.y - 4, (bx.w + 8) * pose.reveal, bx.h + 8);
      c.clip();
    }
    item.paint(c);
    c.restore();
  };

  const photo = scene.items.get("photo");
  if (photo) show(photo);
  if (s.front) s.front(c, colors);
  if (scene.cine) drawCinematic(c);
  // Clean margin: text in motion never shows past a margin from the frame edge (text at rest sits inside it already)
  c.save();
  c.beginPath();
  c.rect(MARGIN, MARGIN, W - 2 * MARGIN, H - 2 * MARGIN);
  c.clip();
  for (const id of scene.ids) {
    const item = scene.items.get(id);
    if (item && id !== "photo") show(item);
  }
  c.restore();

  // Fade to black at the end: covers the whole frame
  const black = blackAt(t);
  if (black > 0) {
    c.save();
    c.globalAlpha = black;
    c.fillStyle = "#000";
    c.fillRect(0, 0, W, H);
    c.restore();
  }
}

let fontsReady: Promise<unknown> | null = null;
export function loadAdFonts() {
  fontsReady ??= Promise.all([
    document.fonts.load("800 40px Montserrat"),
    document.fonts.load("700 40px Montserrat"),
    document.fonts.load('italic 500 40px "Playfair Display"'),
    document.fonts.load('500 40px "Playfair Display"'),
  ]).catch(() => { /* fall back to system fonts */ });
  return fontsReady;
}

// The first MediaRecorder format this browser can write. MP4 first, so the download is an MP4 where supported.
export function adMime(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  for (const m of ["video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return null;
}

export function animsFor(style: AdStyle, ids: string[]) {
  return animsById(style, ids);
}

// Records one video in real time: 10 seconds at 30 fps, the last frame held to the end.
export async function recordVideo(input: SceneInput, entry: AdStyle, mime: string): Promise<Blob> {
  await loadAdFonts();
  const canvas = document.createElement("canvas");
  canvas.width = VW;
  canvas.height = VH;
  const c = canvas.getContext("2d")!;
  const scene = buildScene(c, input);
  const anims = animsFor(entry, scene.ids);
  const draw = (t: number) => drawVideoFrame(c, scene, anims, t);

  const stream = canvas.captureStream(AD_FPS);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const stopped = new Promise<Blob>((resolve, reject) => {
    rec.onstop = () => resolve(new Blob(chunks, { type: mime }));
    rec.onerror = () => reject(new Error("Recording failed"));
  });

  draw(0);
  rec.start(250);
  const t0 = performance.now();
  await new Promise<void>((resolve) => {
    const tick = () => {
      const t = Math.min(AD_SECONDS, (performance.now() - t0) / 1000);
      draw(t);
      if (t >= AD_SECONDS) resolve();
      else setTimeout(tick, 1000 / AD_FPS);
    };
    tick();
  });
  await new Promise((r) => setTimeout(r, 200));   // keep the last frame in the file
  rec.stop();
  return stopped;
}
