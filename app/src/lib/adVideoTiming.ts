// Timing for the 12-second video (1920x1080, 30 fps): six entry styles, matching out transitions,
// and a fade to black at the end. The elements are the thumbnail's own parts: church, title lines
// (t0, t1, ...), verse, reference, date, pastor, and the photo. Pure functions only, so the schedule
// can be tested without a canvas.
// Timeline: everything arrives by AD_HOLD_BY (4.2 s), holds, then leaves from AD_OUT_START (8.6 s),
// and the frame fades to black from AD_BLACK_FROM to AD_BLACK_TO (12 s).

export const AD_SECONDS = 12;
export const AD_FPS = 30;
export const AD_HOLD_BY = 4.2;
export const AD_OUT_START = 8.6;
export const AD_OUT_SPAN = 2.2;     // the last element starts leaving at AD_OUT_START + AD_OUT_SPAN
export const AD_OUT_DUR = 0.6;
export const AD_BLACK_FROM = 10.4;
export const AD_BLACK_TO = AD_SECONDS;

export const AD_STYLES = ["slide", "rise", "cascade", "wipe", "snap", "drift"] as const;
export type AdStyle = (typeof AD_STYLES)[number];
export const AD_STYLE_LABEL: Record<AdStyle, string> = {
  slide: "Slide", rise: "Rise", cascade: "Cascade", wipe: "Wipe", snap: "Snap", drift: "Drift",
};

// Element groups: church, title (one per line), verse, ref, date, pastor, photo
export function groupOf(id: string): string {
  return /^t\d+$/.test(id) ? "title" : id;
}

// One animated element. dx/dy is the start offset in px (it moves to 0 when it enters,
// and moves out to dx/dy when it leaves). wipe: revealed left to right with a mask.
// pop: scales from 0.8 with the ease. out: the element leaving.
export interface Anim {
  id: string; group: string;
  start: number; dur: number; ease: (t: number) => number;
  dx: number; dy: number; wipe: boolean; pop: boolean; out: boolean;
}

export interface Pose { alpha: number; dx: number; dy: number; scale: number; reveal: number }
export const REST: Pose = { alpha: 1, dx: 0, dy: 0, scale: 1, reveal: 1 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
export const easeInCubic = (t: number) => t * t * t;
export const smoothstep = (t: number) => t * t * (3 - 2 * t);
export const easeOutBounce = (t: number) => {
  const n1 = 7.5625, d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) { const u = t - 1.5 / d1; return n1 * u * u + 0.75; }
  if (t < 2.5 / d1) { const u = t - 2.25 / d1; return n1 * u * u + 0.9375; }
  const u = t - 2.625 / d1; return n1 * u * u + 0.984375;
};
export const easeOutBack = (t: number) => {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

// Pose of one element while it enters (seconds). Opacity runs ahead of the movement.
export function poseAt(a: Anim, t: number): Pose {
  const p = clamp((t - a.start) / a.dur, 0, 1);
  if (p >= 1) return REST;
  if (p <= 0) return { alpha: 0, dx: a.dx, dy: a.dy, scale: a.pop ? 0.8 : 1, reveal: 0 };
  const e = a.ease(p);
  if (a.wipe) return { alpha: 1, dx: 0, dy: 0, scale: 1, reveal: clamp(e, 0, 1) };
  return {
    alpha: clamp(e * 1.25, 0, 1),
    dx: a.dx * (1 - e),
    dy: a.dy * (1 - e),
    scale: a.pop ? 1 - 0.2 * (1 - e) : 1,
    reveal: 1,
  };
}

// Pose of one element while it leaves: it fades out and moves on in the direction it came from,
// or, for wipe, the reveal closes from the right. Fades finish before the movement does.
export function outPoseAt(a: Anim, t: number): Pose {
  const p = clamp((t - a.start) / a.dur, 0, 1);
  if (p <= 0) return REST;
  if (p >= 1) return { alpha: 0, dx: a.dx, dy: a.dy, scale: a.pop ? 0.8 : 1, reveal: 0 };
  const e = a.ease(p);
  if (a.wipe) return { alpha: 1, dx: 0, dy: 0, scale: 1, reveal: clamp(1 - e, 0, 1) };
  return {
    alpha: clamp(1 - e * 1.25, 0, 1),
    dx: a.dx * e,
    dy: a.dy * e,
    scale: a.pop ? 1 - 0.2 * e : 1,
    reveal: 1,
  };
}

// Entry and exit poses of one element at time t, combined
export function poseFor(entry: Anim | undefined, exit: Anim | undefined, t: number): Pose {
  let p = entry ? poseAt(entry, t) : REST;
  if (exit) {
    const o = outPoseAt(exit, t);
    p = {
      alpha: p.alpha * o.alpha,
      dx: p.dx + o.dx,
      dy: p.dy + o.dy,
      scale: p.scale * o.scale,
      reveal: Math.min(p.reveal, o.reveal),
    };
  }
  return p;
}

// Black fade at the end: 0 until AD_BLACK_FROM, then rises to 1 at AD_BLACK_TO
export function blackAt(t: number): number {
  const q = clamp((t - AD_BLACK_FROM) / (AD_BLACK_TO - AD_BLACK_FROM), 0, 1);
  return smoothstep(q);
}

// Scales every entry start time down, only if the last element would run past the hold time.
// The order and the durations stay as they are.
function fitHold(anims: Anim[]): Anim[] {
  let s = 1;
  for (const a of anims) if (a.start > 0) s = Math.min(s, (AD_HOLD_BY - a.dur) / a.start);
  if (s < 1) for (const a of anims) a.start *= s;
  return anims;
}

// Entry: each element arrives with the style's own motion.
// ids: the elements on the thumbnail, in the order they are read.
export function buildEntry(style: AdStyle, ids: string[]): Anim[] {
  const titles = ids.filter((i) => groupOf(i) === "title");
  const rest = ids.filter((i) => groupOf(i) !== "title" && i !== "church");
  const has = ids.includes("church");
  const T = titles.length;
  const out: Anim[] = [];
  const add = (id: string, start: number, dur: number, ease: (t: number) => number,
    o: { dx?: number; dy?: number; wipe?: boolean; pop?: boolean } = {}) => {
    out.push({ id, group: groupOf(id), start, dur, ease, dx: o.dx ?? 0, dy: o.dy ?? 0,
      wipe: !!o.wipe, pop: !!o.pop, out: false });
  };

  // Which side each group comes from, per style
  const side = (id: string): { dx?: number; dy?: number } => {
    const g = groupOf(id);
    if (style === "slide") {
      const m: Record<string, { dx?: number; dy?: number }> = {
        church: { dy: -120 }, title: { dy: 120 }, verse: { dx: 120 }, ref: { dx: -120 },
        date: { dy: 120 }, pastor: { dy: 120 }, photo: { dx: 120 },
      };
      return m[g] ?? {};
    }
    if (style === "rise") return { dy: 80 };
    if (style === "cascade") return g === "church" || g === "title" ? { dy: -90 } : { dx: 120 };
    if (style === "snap") {
      if (g === "title") return { dx: -80 };
      if (g === "church" || g === "photo" || g === "pastor") return {};
      return { dy: 60 };
    }
    if (style === "drift") return { dx: -70 };
    return {};
  };
  const isPop = (id: string) => style === "snap" && ["church", "photo", "pastor"].includes(groupOf(id));

  if (style === "slide") {
    // Each element comes from its own side while fading in, staggered over 0 to 3.2 s
    ids.forEach((id, i) => add(id, ids.length > 1 ? (i * 3.2) / (ids.length - 1) : 0, 0.6, easeOutCubic, side(id)));
  } else if (style === "rise") {
    // Fade in while rising 80 px, smooth ease, gentle stagger 0 to 3.3 s
    ids.forEach((id, i) => add(id, ids.length > 1 ? (i * 3.3) / (ids.length - 1) : 0, 0.9, smoothstep, side(id)));
  } else if (style === "cascade") {
    // Title drops in one line at a time (0.28 s apart) with a bounce; the rest comes from the right
    if (has) add("church", 0, 0.8, easeOutBounce, side("church"));
    titles.forEach((id, j) => add(id, 0.3 + j * 0.28, 0.8, easeOutBounce, side(id)));
    let cur = (T ? 0.3 + (T - 1) * 0.28 : 0.3) + 0.9;
    for (const id of rest) { add(id, cur, 0.8, easeOutBounce, side(id)); cur += 0.3; }
  } else if (style === "wipe") {
    // Nothing moves. Left-to-right wipes, title lines 0.18 s apart, ease-out 0.55 s each
    if (has) add("church", 0, 0.55, easeOutCubic, { wipe: true });
    titles.forEach((id, j) => add(id, 0.25 + j * 0.18, 0.55, easeOutCubic, { wipe: true }));
    let cur = (T ? 0.25 + (T - 1) * 0.18 : 0.25) + 0.3;
    for (const id of rest) { add(id, cur, 0.55, easeOutCubic, { wipe: true }); cur += 0.3; }
  } else if (style === "snap") {
    // Quick pops (0.45 s) with ease-back. Title lines from the left, 0.12 s apart. Rest from below.
    if (has) add("church", 0, 0.45, easeOutBack, { pop: true });
    titles.forEach((id, j) => add(id, 0.2 + j * 0.12, 0.45, easeOutBack, { dx: -80 }));
    let cur = (T ? 0.2 + (T - 1) * 0.12 : 0.2) + 0.2;
    for (const id of rest) { add(id, cur, 0.45, easeOutBack, { ...side(id), pop: isPop(id) }); cur += 0.2; }
  } else {
    // Drift: slow fades (1.1 s), a small move from the left (70 px), long stagger, title lines 0.35 s apart
    if (has) add("church", 0, 1.1, smoothstep, { dx: -70 });
    titles.forEach((id, j) => add(id, 0.4 + j * 0.35, 1.1, smoothstep, { dx: -70 }));
    rest.forEach((id, k) => {
      const start = rest.length > 1 ? 1.6 + (k * 1.5) / (rest.length - 1) : 1.6;
      add(id, start, 1.1, smoothstep, side(id));
    });
  }
  return fitHold(out);
}

// Out: the elements leave in reverse reading order, from AD_OUT_START, each one moving on the way
// it came in (100 px) and fading. Wipe closes from the right. Every style has the same out timing.
export function buildOut(entry: Anim[]): Anim[] {
  const order = [...entry].reverse();
  const N = order.length;
  return order.map((a, k) => ({
    id: a.id,
    group: a.group,
    start: AD_OUT_START + (N > 1 ? (k * AD_OUT_SPAN) / (N - 1) : 0),
    dur: a.wipe ? 0.55 : AD_OUT_DUR,
    ease: easeInCubic,
    dx: a.dx !== 0 ? -Math.sign(a.dx) * 100 : 0,
    dy: a.dy !== 0 ? -Math.sign(a.dy) * 100 : 0,
    wipe: a.wipe,
    pop: a.pop,
    out: true,
  }));
}

// Everything the frame needs, keyed by element id (entry) and "out:" + id (exit)
export function animsById(style: AdStyle, ids: string[]): Map<string, Anim> {
  const entry = buildEntry(style, ids);
  const exit = buildOut(entry);
  const map = new Map<string, Anim>();
  for (const a of entry) map.set(a.id, a);
  for (const a of exit) map.set(`out:${a.id}`, a);
  return map;
}

// One style per video in a batch, picked at random without repeats (at most six per batch)
export function pickBatchStyles(count: number, rand: () => number = Math.random): AdStyle[] {
  const n = clamp(Math.floor(count), 1, AD_STYLES.length);
  const bag = [...AD_STYLES];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return bag.slice(0, n);
}
