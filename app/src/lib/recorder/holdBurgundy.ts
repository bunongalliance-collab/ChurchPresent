// The "2026 Welcome" card (burgundy): the velvet guest-welcome slide from the reference HTML, drawn on the canvas so the
// video and the recording show the same picture. Sizes are in percent of the width (u = W / 100), as the reference's cqi.
// The stars keep their own state and move by the frame time (dt), so their speed does not depend on the frame rate.

const CINZEL = 'Cinzel, Georgia, "Times New Roman", serif';
const CORMORANT = '"Cormorant Garamond", Georgia, "Times New Roman", serif';
const SANS = '"Plus Jakarta Sans", Nunito, Arial, sans-serif';
const CHAMPAGNE = "#e8c78a";
const BUNONG = "#e4cfa9";
const CREAM = "#f7efe4";
const MUTED = "#d5c5ad";
const REF_W = 1280; // the reference slide's width in CSS px: pixel values in the reference scale with W / REF_W
const TAU = Math.PI * 2;

interface Star { x: number; y: number; r: number; vx: number; vy: number; phase: number; tw: number; alpha: number }
interface Streak { x: number; y: number; vx: number; vy: number; len: number; life: number; maxLife: number; head: number }

// 0 to 1 and back over one period (the reference's keyframe loops)
const wave01 = (t: number, period: number) => 0.5 - 0.5 * Math.cos((TAU * t) / period);
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
const FADE_S = 1; // the card fades in and out over one second
const fadeEase = (p: number) => p * p * (3 - 2 * p);

function setSpacing(ctx: CanvasRenderingContext2D, px: number) {
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${px}px`;
}

// A four-point glint with a soft champagne halo, as the reference's drawStarSparkle
function glint(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, alpha: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = alpha;
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 5.2);
  glow.addColorStop(0, "rgba(255, 244, 214, 0.95)");
  glow.addColorStop(0.35, "rgba(232, 199, 138, 0.45)");
  glow.addColorStop(1, "rgba(232, 199, 138, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, radius * 5.2, 0, TAU); ctx.fill();
  ctx.fillStyle = "#fff7e2";
  ctx.beginPath();
  const outer = radius * 3.1, inner = radius * 0.68;
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i * Math.PI) / 4;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

export class BurgundyWelcome {
  private stars: Star[] = [];
  private streaks: Streak[] = [];
  private nextStreak = 2.8;
  private lastNow = -1;
  private sized = { w: 0, h: 0 };
  private grain: CanvasPattern | null = null;
  private grainFor: CanvasRenderingContext2D | null = null;
  private presence = 0; // 0 = gone, 1 = fully shown; moves over FADE_S

  // True while the card is on screen or still fading out
  get visible() { return this.presence > 0; }

  // Draws one frame of the card over the whole W x H canvas. now: ms on the shared clock.
  // on: true while the card should show, false while it fades out. Draws nothing once it is gone.
  draw(ctx: CanvasRenderingContext2D, W: number, H: number, now: number, on = true) {
    const u = W / 100, k = W / REF_W;
    const t = now / 1000;
    const dt = this.lastNow < 0 ? 0 : Math.min(0.05, (now - this.lastNow) / 1000);
    this.lastNow = now;
    this.presence = on ? Math.min(1, this.presence + dt / FADE_S) : Math.max(0, this.presence - dt / FADE_S);
    if (this.presence <= 0) return;
    const fa = fadeEase(this.presence);
    if (this.sized.w !== W || this.sized.h !== H || this.stars.length === 0) this.resize(W, H, k);
    this.advance(dt, W, H, k);

    ctx.save();
    ctx.globalAlpha = fa;
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "center";

    // 1. The velvet background: 140 degrees, #32141a to #17090c
    const dirX = Math.sin((140 * Math.PI) / 180), dirY = -Math.cos((140 * Math.PI) / 180);
    const half = (Math.abs(dirX) * W + Math.abs(dirY) * H) / 2;
    const bg = ctx.createLinearGradient(W / 2 - dirX * half, H / 2 - dirY * half, W / 2 + dirX * half, H / 2 + dirY * half);
    bg.addColorStop(0, "#32141a"); bg.addColorStop(1, "#17090c");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 2. The drifting champagne glow (24 s loop, as orbFloat)
    const p = wave01(t, 24);
    const gx = W * 0.38 + lerp(-0.08, 0.09, p) * W, gy = H * 0.34 + lerp(-0.06, 0.07, p) * H;
    const scale = lerp(0.95, 1.12, p);
    const R0 = Math.hypot(0.62 * W, 0.66 * H);
    ctx.save();
    ctx.globalAlpha = lerp(0.65, 1, p) * fa;
    ctx.translate(W / 2 + (gx - W / 2), H / 2 + (gy - H / 2));
    ctx.scale(scale, scale);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, R0);
    glow.addColorStop(0, "rgba(235, 195, 134, 0.24)");
    glow.addColorStop(0.62, "rgba(235, 195, 134, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(-W * 1.5, -H * 1.5, W * 3, H * 3);
    ctx.restore();

    // 3. Stars: streaks (behind the words, as the reference's canvas layer) and the ambient field
    for (const s of this.stars) {
      const tw = 0.55 + 0.45 * Math.sin(s.phase);
      ctx.beginPath();
      ctx.fillStyle = `rgba(247, 234, 202, ${(s.alpha * tw).toFixed(3)})`;
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
    }
    for (const st of this.streaks) this.drawStreak(ctx, st, k, fa);

    // 4. The content, centred
    this.drawContent(ctx, W, H, u, t, fa);

    // 5. Film grain, then the edge vignette
    if (!this.grain || this.grainFor !== ctx) {
      this.grainFor = ctx;
      this.grain = null;
      if (typeof OffscreenCanvas !== "undefined") {
        const tile = new OffscreenCanvas(3, 3);
        const tc = tile.getContext("2d");
        if (tc) {
          tc.fillStyle = "rgba(255, 255, 255, 0.7)";
          tc.fillRect(1, 1, 1, 1);
          this.grain = ctx.createPattern(tile as unknown as CanvasImageSource, "repeat");
        }
      }
    }
    if (this.grain) {
      ctx.save();
      ctx.globalAlpha = 0.045 * fa;
      ctx.fillStyle = this.grain;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    const R = Math.hypot(W / 2, H / 2);
    const vig = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, R);
    vig.addColorStop(0.52, "rgba(0, 0, 0, 0)");
    vig.addColorStop(1, "rgba(0, 0, 0, 0.42)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    ctx.restore();
  }

  private resize(W: number, H: number, k: number) {
    this.sized = { w: W, h: H };
    this.stars = [];
    for (let i = 0; i < 85; i++) {
      const depth = 0.25 + Math.random() * 0.85;
      this.stars.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: (0.7 + Math.random() * 1.9) * depth * k,
        vx: (3.2 + Math.random() * 6.5) * depth * k,
        vy: -(1.0 + Math.random() * 2.8) * depth * k,
        phase: Math.random() * TAU,
        tw: 0.00045 + Math.random() * 0.0008,
        alpha: 0.22 + Math.random() * 0.52,
      });
    }
  }

  private spawnStreak(W: number, H: number, k: number) {
    const fromLeft = Math.random() < 0.85;
    const x = fromLeft ? -W * 0.08 : W * (0.35 + Math.random() * 0.5);
    const y = H * (0.06 + Math.random() * 0.42);
    const angle = (14 + Math.random() * 12) * (Math.PI / 180);
    const speed = Math.max(240 * k, W * (0.2 + Math.random() * 0.11));
    this.streaks.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      len: Math.max(95 * k, W * (0.13 + Math.random() * 0.08)),
      life: 0,
      maxLife: 1.55 + Math.random() * 0.65,
      head: (2.6 + Math.random() * 1.8) * k,
    });
  }

  private advance(dt: number, W: number, H: number, k: number) {
    this.nextStreak -= dt;
    if (this.nextStreak <= 0) {
      this.spawnStreak(W, H, k);
      this.nextStreak = 4.2 + Math.random() * 4.5;
    }
    for (const s of this.stars) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.phase += s.tw * dt * 1000;
      if (s.x > W + 16 * k) s.x = -16 * k;
      if (s.y < -16 * k) s.y = H + 16 * k;
    }
    for (let i = this.streaks.length - 1; i >= 0; i--) {
      const st = this.streaks[i];
      st.x += st.vx * dt;
      st.y += st.vy * dt;
      st.life += dt;
      if (st.life >= st.maxLife) this.streaks.splice(i, 1);
    }
  }

  private drawStreak(ctx: CanvasRenderingContext2D, st: Streak, k: number, fa: number) {
    const progress = st.life / st.maxLife;
    const fade = progress < 0.18 ? progress / 0.18 : Math.max(0, 1 - (progress - 0.18) / 0.82);
    const mag = Math.hypot(st.vx, st.vy) || 1;
    const tx = st.x - (st.vx / mag) * st.len, ty = st.y - (st.vy / mag) * st.len;
    const grad = ctx.createLinearGradient(tx, ty, st.x, st.y);
    grad.addColorStop(0, "rgba(232, 199, 138, 0)");
    grad.addColorStop(0.65, `rgba(232, 199, 138, ${(0.34 * fade).toFixed(3)})`);
    grad.addColorStop(1, `rgba(255, 246, 224, ${(0.92 * fade).toFixed(3)})`);
    ctx.save();
    ctx.strokeStyle = grad;
    ctx.lineWidth = Math.max(1.4 * k, st.head * 0.72);
    ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(st.x, st.y); ctx.stroke();
    ctx.restore();
    glint(ctx, st.x, st.y, st.head, fade * fa);
  }

  // The stack from the reference: kicker, Bunong greeting, WELCOME, the breathing rule, the church name
  private drawContent(ctx: CanvasRenderingContext2D, W: number, H: number, u: number, t: number, fa: number) {
    const cx = W / 2;
    const ruleH = Math.max(1, W / REF_W);
    const kickPx = 1.75 * u, bunPx = 3.15 * u, titlePx = 6.7 * u, churchPx = 1.95 * u;
    const kickLH = kickPx * 1.3, bunLH = bunPx * 1.3, titleLH = titlePx * 1.02, churchLH = churchPx * 1.4;
    const gapLg = 1.85 * u, ruleMargin = 0.45 * u;
    const total = kickLH + 0.4 * u + bunLH
      + gapLg + 0.35 * u + titleLH
      + gapLg + ruleMargin + ruleH + ruleMargin
      + gapLg + churchLH;
    let y = (H - total) / 2;

    // Kicker (Cinzel, champagne, spaced) and the Bunong greeting (italic)
    ctx.fillStyle = CHAMPAGNE;
    ctx.font = `600 ${kickPx}px ${CINZEL}`;
    setSpacing(ctx, 0.32 * kickPx);
    ctx.fillText("MERRY CHRISTMAS 2026", cx + (0.32 * kickPx) / 2, y + kickLH * 0.72);
    setSpacing(ctx, 0);
    y += kickLH + 0.4 * u;
    ctx.font = `italic 500 ${bunPx}px ${CORMORANT}`;
    setSpacing(ctx, 0.04 * bunPx);
    ctx.shadowColor = "rgba(0, 0, 0, 0.35)"; ctx.shadowBlur = 0.8 * u; ctx.shadowOffsetY = 0.2 * u;
    ctx.fillStyle = BUNONG;
    ctx.fillText("Maak Noel Ma Lě R'ngôch", cx, y + bunLH * 0.72);
    setSpacing(ctx, 0);
    ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    y += bunLH + gapLg + 0.35 * u;

    // WELCOME (Cinzel, cream, spaced, with a deep shadow)
    ctx.font = `600 ${titlePx}px ${CINZEL}`;
    setSpacing(ctx, 0.17 * titlePx);
    ctx.shadowColor = "rgba(0, 0, 0, 0.45)"; ctx.shadowBlur = 2.2 * u; ctx.shadowOffsetY = 0.5 * u;
    ctx.fillStyle = CREAM;
    ctx.fillText("WELCOME", cx + (0.17 * titlePx) / 2, y + titleLH * 0.74);
    setSpacing(ctx, 0);
    ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    y += titleLH + gapLg + ruleMargin;

    // The breathing champagne rule: 17 to 32 units wide, 0.52 to 1 in opacity, every 15 s
    const e = wave01(t, 15);
    const rw = lerp(17 * u, 32 * u, e);
    ctx.save();
    ctx.globalAlpha = lerp(0.52, 1, e) * fa;
    const rg = ctx.createLinearGradient(cx - rw / 2, 0, cx + rw / 2, 0);
    rg.addColorStop(0, "rgba(232, 199, 138, 0)");
    rg.addColorStop(0.5, CHAMPAGNE);
    rg.addColorStop(1, "rgba(232, 199, 138, 0)");
    ctx.fillStyle = rg;
    ctx.fillRect(cx - rw / 2, y, rw, ruleH);
    ctx.restore();
    y += ruleH + ruleMargin + gapLg;

    // The church name (Cinzel, muted, spaced)
    ctx.font = `600 ${churchPx}px ${CINZEL}`;
    setSpacing(ctx, 0.22 * churchPx);
    ctx.fillStyle = MUTED;
    ctx.fillText("MONTAGNARD BUNONG ALLIANCE CHURCH", cx + (0.22 * churchPx) / 2, y + churchLH * 0.72);
    setSpacing(ctx, 0);
  }
}

export const BURGUNDY_FONTS = `${CINZEL} ${CORMORANT} ${SANS}`;
