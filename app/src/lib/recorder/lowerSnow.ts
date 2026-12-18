// The snow globe scene from the holiday overlay file, drawn on the Live canvas.
// The scene is simulated in 1080-pixel units and scaled to the canvas height, so it looks the same at any size.

type Ctx = CanvasRenderingContext2D;
type Kind = "hero" | "ribbon" | "orb" | "glyph";

const MOOD = {
  floor: "rgba(9, 26, 17, 0.38)",
  flare: "rgba(32, 132, 78, 0.16)",
  orbs: [
    { top: "#f3c76b", mid: "#9e242c", bot: "#3a0c12" }, // Crimson & Gold
    { top: "#74d8a0", mid: "#155e3c", bot: "#072617" }, // Forest Green
  ],
  pillBg: "rgba(13, 48, 32, 0.92)",
  pillBorder: "rgba(245, 206, 118, 0.88)",
  text: "#fff9ec",
  spark: "#ffd982",
};
const HERO_LINES = [["MERRY", "CHRISTMAS"], ["MAAK", "NOEL"], ["2026"]];
const RIBBON_LINES = [["BUNONG", "ALLIANCE"], ["MONTAGNARD BUNONG", "ALLIANCE CHURCH"]];
const GLYPHS = ["✦", "✧", "★", "❄"];
const PLAN: Kind[] = ["hero", "ribbon", "orb", "glyph", "hero"];
const FONT = 'Inter, "Segoe UI", Arial, sans-serif';
const ORB_PAD = 12; // space between the text and the orb's edge
const MAX_ORB_R = 66; // a larger orb would block the video, so longer text becomes a pill
const WAVE_MS = 18000;
const STAGGER_MS = 380;
const SIM_H = 1080;

interface Body {
  kind: Kind;
  shape: "orb" | "pill" | "glyph";
  lines: string[];
  fontSize: number;
  orbVariant: number;
  x: number; y: number; vx: number; vy: number;
  radius: number; width: number; height: number; mass: number;
  tilt: number; spin: number; wobblePhase: number; wobbleFreq: number;
  fadeStopY: number; fadeSpan: number; alpha: number;
}

const rand = (min: number, max: number) => Math.random() * (max - min) + min;
const pick = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)];
const smoothstep = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

function measure(ctx: Ctx, lines: string[], fontSize: number) {
  ctx.font = `700 ${fontSize}px ${FONT}`;
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
  return { widest, boxH: lines.length * fontSize * 1.25 };
}

function orbRadiusFor(ctx: Ctx, lines: string[], fontSize: number) {
  const { widest, boxH } = measure(ctx, lines, fontSize);
  return Math.sqrt((widest / 2) ** 2 + (boxH / 2) ** 2) + ORB_PAD;
}

function makeBody(ctx: Ctx, kind: Kind, w: number, h: number): Body {
  let lines: string[] = [];
  let shape: Body["shape"] = "orb";
  let radius = 34, width = 68, height = 68, fontSize = 12;

  if (kind === "ribbon") {
    lines = pick(RIBBON_LINES);
    shape = "pill";
    fontSize = 12.5;
    let { widest } = measure(ctx, lines, fontSize);
    while (widest + 44 > w * 0.6 && fontSize > 9) {
      fontSize -= 0.5;
      widest = measure(ctx, lines, fontSize).widest;
    }
    width = Math.max(widest + 44, 148);
    height = lines.length > 1 ? 54 : 42;
    radius = height / 2;
  } else if (kind === "hero") {
    lines = pick(HERO_LINES);
    const isYear = lines.length === 1 && lines[0] === "2026";
    fontSize = isYear ? 14 : 11.5;
    const fitted = Math.max(isYear ? 30 : 36, orbRadiusFor(ctx, lines, fontSize));
    if (fitted <= MAX_ORB_R) {
      shape = "orb";
      radius = fitted;
      width = height = radius * 2;
    } else {
      // Too much text for a round orb: it becomes an upright pill, as the long messages do
      shape = "pill";
      const m = measure(ctx, lines, fontSize);
      width = m.widest + 44;
      height = m.boxH + 22;
      radius = height / 2;
    }
  } else if (kind === "glyph") {
    lines = [pick(GLYPHS)];
    shape = "glyph";
    radius = rand(14, 20);
    width = height = radius * 2;
    fontSize = Math.round(radius * 1.35);
  } else {
    radius = rand(10, 19);
    width = height = radius * 2;
  }

  const earlyFade = Math.random() < 0.65;
  const fadeStopY = earlyFade ? h * rand(0.22, 0.62) : -height * 0.4;
  const fadeSpan = earlyFade ? rand(130, 230) : 140;
  const mass = (width * height) / 2800;
  return {
    kind, shape, lines, fontSize,
    orbVariant: Math.random() < 0.55 ? 1 : 0,
    x: rand(width * 0.65, w - width * 0.65),
    y: h + height + rand(0, 90),
    vx: rand(-12, 12),
    vy: -rand(42, 72) / Math.sqrt(Math.max(0.7, mass)),
    radius, width, height, mass,
    tilt: 0,
    spin: kind === "glyph" ? rand(-0.5, 0.5) : 0,
    wobblePhase: rand(0, Math.PI * 2),
    wobbleFreq: rand(1.0, 2.0),
    fadeStopY, fadeSpan,
    alpha: 0,
  };
}

function resolveCollisions(bodies: Body[]) {
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i], b = bodies[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const minDist = a.radius + b.radius + 10;
      const distSq = dx * dx + dy * dy;
      if (distSq > 0 && distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist, ny = dy / dist;
        const overlap = (minDist - dist) * 0.45;
        const total = a.mass + b.mass;
        a.x -= nx * overlap * (b.mass / total);
        a.y -= ny * overlap * (b.mass / total);
        b.x += nx * overlap * (a.mass / total);
        b.y += ny * overlap * (a.mass / total);
        a.vx -= nx * 16;
        b.vx += nx * 16;
      }
    }
  }
}

function drawLines(ctx: Ctx, lines: string[], fontSize: number, color: string) {
  ctx.fillStyle = color;
  ctx.font = `700 ${fontSize}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lineGap = fontSize * 1.25;
  const startY = -((lines.length - 1) * lineGap) * 0.5;
  lines.forEach((line, idx) => ctx.fillText(line, 0, startY + idx * lineGap));
}

function drawBody(ctx: Ctx, b: Body) {
  ctx.save();
  ctx.globalAlpha = b.alpha;
  ctx.translate(b.x, b.y);
  ctx.rotate(b.tilt);
  if (b.shape === "pill") {
    const x = -b.width / 2, y = -b.height / 2, r = b.height / 2;
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    ctx.beginPath();
    ctx.roundRect(x, y, b.width, b.height, r);
    ctx.fillStyle = MOOD.pillBg;
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = MOOD.pillBorder;
    ctx.stroke();
    drawLines(ctx, b.lines, b.fontSize, MOOD.text);
    ctx.restore();
  } else if (b.shape === "glyph") {
    ctx.fillStyle = MOOD.pillBorder;
    ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
    ctx.shadowBlur = 10;
    ctx.font = `600 ${b.fontSize}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(b.lines[0], 0, 0);
  } else {
    const r = b.radius;
    const palette = MOOD.orbs[b.orbVariant % MOOD.orbs.length];
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.52)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    const grad = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
    grad.addColorStop(0, palette.top);
    grad.addColorStop(0.52, palette.mid);
    grad.addColorStop(1, palette.bot);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = MOOD.pillBorder;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-r * 0.32, -r * 0.38, r * 0.24, r * 0.12, -0.55, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 255, 255, 0.48)";
    ctx.fill();
    if (b.lines.length) drawLines(ctx, b.lines, b.fontSize, MOOD.text);
    ctx.restore();
  }
  ctx.restore();
}

interface Mote { x: number; y: number; r: number; vy: number; vx: number; alpha: number; phase: number; green: boolean }

export class SnowGlobe {
  private bodies: Body[] = [];
  private pending: { at: number; kind: Kind }[] = [];
  private bokeh: Mote[] = [];
  private bokehW = 0;
  private wind = 0;
  private windTarget = 0;
  private nextGust = -1;
  private gustEnd = 0;
  private nextWave = -1;
  private last = -1;

  reset() {
    this.bodies = [];
    this.pending = [];
    this.nextWave = -1;
    this.nextGust = -1;
    this.last = -1;
    this.wind = 0;
    this.windTarget = 0;
  }

  draw(ctx: Ctx, now: number, W: number, H: number) {
    const k = H / SIM_H;
    const w = W / k;
    const h = SIM_H;
    if (this.last < 0) {
      this.last = now;
      this.nextWave = now;
      this.nextGust = now + 14000;
    }
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;

    if (this.bokehW !== w) this.seedBokeh(w, h);

    // Waves of five, every 18 s, with a short stagger
    if (now >= this.nextWave) {
      for (let i = 0; i < PLAN.length; i++) this.pending.push({ at: now + i * STAGGER_MS, kind: PLAN[i] });
      this.nextWave = now + WAVE_MS;
    }
    // Wind gusts every 16 to 26 s
    if (now >= this.nextGust) {
      this.windTarget = rand(-30, 30);
      this.nextGust = now + rand(16000, 26000);
      this.gustEnd = now + 3200;
    }
    if (now >= this.gustEnd) this.windTarget = 0;
    this.wind += (this.windTarget - this.wind) * dt * 1.4;

    ctx.save();
    ctx.scale(k, k);
    this.step(ctx, dt, now, w, h);
    this.render(ctx, w, h);
    ctx.restore();
  }

  private seedBokeh(w: number, h: number) {
    this.bokehW = w;
    this.bokeh = [];
    const count = Math.max(10, Math.floor(w / 110));
    for (let i = 0; i < count; i++) {
      this.bokeh.push({
        x: rand(0, w), y: rand(0, h), r: rand(2, 5), vy: rand(-24, -10), vx: rand(-7, 7),
        alpha: rand(0.18, 0.44), phase: rand(0, Math.PI * 2), green: i % 2 === 0,
      });
    }
  }

  private step(ctx: Ctx, dt: number, now: number, w: number, h: number) {
    // Pending drops from a wave
    if (this.pending.length) {
      const due = this.pending.filter((p) => p.at <= now);
      this.pending = this.pending.filter((p) => p.at > now);
      for (const d of due) if (this.bodies.length <= 12) this.bodies.push(makeBody(ctx, d.kind, w, h));
    }

    for (const m of this.bokeh) {
      m.phase += dt * 1.6;
      m.x += (m.vx + this.wind * 0.35 + Math.sin(m.phase) * 8) * dt;
      m.y += m.vy * dt;
      if (m.y < -16) { m.y = h + 16; m.x = rand(0, w); }
      if (m.x < -16) m.x = w + 16;
      if (m.x > w + 16) m.x = -16;
    }

    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      b.wobblePhase += dt * b.wobbleFreq;
      const buoyancy = -32 / Math.sqrt(Math.max(0.7, b.mass));
      b.vy += (buoyancy - b.vy * 0.45) * dt;
      const pullX = this.wind + Math.sin(b.wobblePhase) * 16;
      b.vx += (pullX - b.vx * 1.5) * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const margin = b.width * 0.5 + 14;
      if (b.x < margin) { b.x = margin; b.vx = Math.abs(b.vx) * 0.5; }
      if (b.x > w - margin) { b.x = w - margin; b.vx = -Math.abs(b.vx) * 0.5; }
      if (b.kind === "glyph") {
        b.tilt += b.spin * dt;
      } else {
        const target = Math.max(-0.05, Math.min(0.05, b.vx * 0.001));
        b.tilt += (target - b.tilt) * dt * 4;
      }
      const inFade = smoothstep((h - b.y) / 90);
      const outFade = smoothstep((b.y - b.fadeStopY) / b.fadeSpan);
      b.alpha = Math.min(0.96, inFade * outFade);
      if (b.y < b.fadeStopY - 20 || b.y < -b.height - 60) this.bodies.splice(i, 1);
    }
    resolveCollisions(this.bodies);
  }

  private render(ctx: Ctx, w: number, h: number) {
    // Floor glow and radial flare, kept low so they frame the bottom
    const grad = ctx.createLinearGradient(0, h, 0, h - 220);
    grad.addColorStop(0, MOOD.floor);
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, h - 220, w, 220);
    const flare = ctx.createRadialGradient(w * 0.5, h + 30, 10, w * 0.5, h + 30, w * 0.48);
    flare.addColorStop(0, MOOD.flare);
    flare.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = flare;
    ctx.fillRect(0, h - 240, w, 240);

    for (const m of this.bokeh) {
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fillStyle = m.green ? "#5fd194" : MOOD.pillBorder;
      ctx.globalAlpha = m.alpha;
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (const b of this.bodies) drawBody(ctx, b);
  }
}
