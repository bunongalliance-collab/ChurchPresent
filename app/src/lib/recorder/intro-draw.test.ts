import { describe, it, expect, beforeAll } from "vitest";
import type { SlateDraw } from "./intro-draw";

// A stand-in canvas context that records the text drawn and the font sizes used
type Rec = { text: string; size: number; colour: string };
function recorder() {
  const texts: Rec[] = [];
  let font = "";
  const noop = () => undefined;
  const grad = { addColorStop: noop };
  const ctx: Record<string, unknown> = {
    measureText: (t: string) => ({ width: t.length * 10 }),
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    fillText: (t: string) => { texts.push({ text: t, size: Number(/(\d+)px/.exec(font)?.[1] ?? 0), colour: fill }); },
  };
  // save and restore keep the fill colour, as a canvas does
  const stack: string[] = [];
  let fill = "";
  ctx.save = () => { stack.push(fill); };
  ctx.restore = () => { fill = stack.pop() ?? fill; };
  Object.defineProperty(ctx, "fillStyle", { get: () => fill, set: (v: string) => { fill = v; }, enumerable: true });
  for (const k of ["beginPath", "closePath", "moveTo", "lineTo", "arc", "fill", "stroke", "fillRect", "translate", "rotate", "scale", "roundRect", "clip"]) ctx[k] = noop;
  Object.defineProperty(ctx, "font", { get: () => font, set: (v: string) => { font = v; }, enumerable: true });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts };
}

let drawSlate: typeof import("./intro-draw").drawSlate;
let quoted: typeof import("./intro-draw").quoted;
beforeAll(async () => {
  (globalThis as { Path2D?: unknown }).Path2D ??= class { constructor(_d?: string) { /* no drawing in tests */ } };
  ({ drawSlate, quoted } = await import("./intro-draw"));
});

const base: SlateDraw = {
  style: "broadcast", type: "full",
  passage: { reference: "John 3:16", text: "For God so loved the world, that he gave his only Son." },
  pastor: "Jordan Lee", date: "24 December 2026", church: "Montagnard Bunong Alliance Church", alpha: 1, progress: 0, t: 0,
};

function draw(d: Partial<SlateDraw>) {
  const r = recorder();
  drawSlate(r.ctx, 1920, 1080, { ...base, ...d });
  return r.texts;
}

describe("quoted", () => {
  it("wraps the verse in curly quotes", () => {
    expect(quoted("For God")).toBe("\u201CFor God\u201D");
  });
  it("does not add a second pair", () => {
    expect(quoted("\u201CFor God\u201D")).toBe("\u201CFor God\u201D");
    expect(quoted('"For God"')).toBe('"For God"');
  });
});

describe("drawSlate", () => {
  it("never uses straight quotes around the verse", () => {
    for (const style of ["broadcast", "letterbox", "split", "glass"] as const) {
      const verse = draw({ style }).find((t) => t.text.includes("For God") || t.text.includes("FOR GOD"));
      expect(verse?.text.startsWith('"')).toBe(false);
    }
  });

  it("the Kinetic Split slate shows the church name", () => {
    const texts = draw({ style: "split" }).map((t) => t.text);
    expect(texts).toContain("MONTAGNARD BUNONG ALLIANCE CHURCH");
    expect(texts).not.toContain("LIVE PROGRAM");
  });

  it("the pastor and date line and the reference are at least 32px and 40px on a 1080p frame", () => {
    const texts = draw({});
    const line = texts.find((t) => t.text.startsWith("Jordan Lee"));
    const ref = texts.find((t) => t.text === "JOHN 3:16");
    expect(line && line.size).toBeGreaterThanOrEqual(32);
    expect(ref && ref.size).toBeGreaterThanOrEqual(40);
  });

  it("the Standard slate still shows the church name and date only", () => {
    const texts = draw({ type: "simple" }).map((t) => t.text);
    expect(texts).toContain("Montagnard Bunong Alliance Church");
    expect(texts).toContain("24 DECEMBER 2026");
  });
});

describe("the verse colour", () => {
  it("is not changed by the gold accent rule above it", () => {
    const texts = draw({ style: "broadcast" });
    const verse = texts.find((t) => t.text.startsWith("\u201CFor"));
    expect(verse?.colour).toBe("#f4eee6");
  });
});
