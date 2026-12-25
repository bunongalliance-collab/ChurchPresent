import { describe, it, expect } from "vitest";
import { LowerThird, type Caption } from "./lowerThird";

// A canvas stand-in that records each letter drawn, with its opacity and height
function fakeCtx() {
  const draws: { text: string; x: number; y: number; alpha: number }[] = [];
  const rects: number[][] = [];
  const ctx = {
    globalAlpha: 1, font: "", fillStyle: "", textBaseline: "", letterSpacing: "0px",
    canvas: { height: 1080 },
    save() {}, restore() {}, beginPath() {}, roundRect() {}, fill() {}, stroke() {},
    createLinearGradient() { return { addColorStop() {} }; },
    measureText(t: string) { const px = parseFloat(this.font.match(/(\d+(?:\.\d+)?)px/)?.[1] ?? "16"); return { width: t.length * px * 0.5 }; },
    fillText(t: string, x: number, y: number) { draws.push({ text: t, x, y, alpha: this.globalAlpha }); },
    fillRect(x: number, y: number, w: number, h: number) { rects.push([x, y, w, h]); },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, draws, rects };
}

// The letters drawn at one height, joined back into words
const wordAt = (draws: { text: string; y: number; alpha: number }[], y: number) =>
  draws.filter((d) => Math.abs(d.y - y) < 0.01 && d.alpha > 0).map((d) => d.text.replace(/\u00a0/g, " ")).join("");

const W = 1920, H = 1080;
const cap: Caption = { title: "Jordan Vance", subtitle: "Director of Operations" };

describe("the lower third look", () => {
  it("draws the name as typed and the role in capitals, on a strip", () => {
    const lt = new LowerThird();
    lt.set(cap, 0);
    const { ctx, draws, rects } = fakeCtx();
    lt.draw(ctx, W, H, 10_000);
    const nameY = draws[0].y;
    expect(wordAt(draws, nameY)).toBe("Jordan Vance");
    expect(wordAt(draws, draws.find((d) => d.text === "D")!.y)).toBe("DIRECTOR OF OPERATIONS");
    expect(rects.length).toBeGreaterThan(0);
  });

  it("cuts a long name with three dots and keeps it inside the strip", () => {
    const lt = new LowerThird();
    lt.set({ title: "A very long name that will not fit on one line of the strip at all", subtitle: "" }, 0);
    const { ctx, draws } = fakeCtx();
    lt.draw(ctx, W, H, 10_000);
    const line = wordAt(draws, draws[0].y);
    expect(line.endsWith("...")).toBe(true);
    expect(draws.every((d) => d.x < W)).toBe(true);
  });

  it("hides the divider and role when there is no role", () => {
    const lt = new LowerThird();
    lt.set({ title: "Silent Night", subtitle: "" }, 0);
    const { ctx, draws } = fakeCtx();
    lt.draw(ctx, W, H, 10_000);
    expect(wordAt(draws, draws[0].y)).toBe("Silent Night");
    expect(draws.every((d) => d.text !== "H" || d.y === draws[0].y)).toBe(true);
    expect(draws.length).toBe("Silent Night".length);
  });

  it("shows a verse in the role's place, in sentence case", () => {
    const lt = new LowerThird();
    lt.set({ title: "Pastor Nguyen", subtitle: "", read: { text: "The Lord is my shepherd", ms: 4000 } }, 0);
    const { ctx, draws } = fakeCtx();
    lt.draw(ctx, W, H, 1500);   // while the verse is read (4 s), before the reference line
    const roleY = draws.find((d) => d.text === "T")!.y;
    expect(wordAt(draws, roleY)).toBe("The Lord is my shepherd");
  });
});

describe("words change, the strip stays", () => {
  it("keeps the strip while only the verse changes under the same name", () => {
    const lt = new LowerThird();
    lt.set({ title: "Pastor Nguyen", subtitle: "Psalm 23" }, 0);
    lt.draw(fakeCtx().ctx, W, H, 10_000);
    lt.set({ title: "Pastor Nguyen", subtitle: "Psalm 24" }, 10_000);
    const { ctx, draws } = fakeCtx();
    lt.draw(ctx, W, H, 10_050);
    expect(wordAt(draws, draws[0].y)).toBe("Pastor Nguyen");
    expect(draws.every((d) => d.alpha > 0.99)).toBe(true);
  });

  it("lifts the old name out without a stagger, then rises the new one in letter by letter", () => {
    const lt = new LowerThird();
    lt.set({ title: "Jordan Vance", subtitle: "" }, 0);
    lt.draw(fakeCtx().ctx, W, H, 10_000);
    lt.set({ title: "Mai Tran", subtitle: "" }, 10_000);

    const out = fakeCtx();
    lt.draw(out.ctx, W, H, 10_100);
    expect(out.rects.length).toBeGreaterThan(0);               // the strip is still drawn
    expect(out.draws.every((d) => d.alpha < 1)).toBe(true);     // every letter leaves at once, fading

    const start = fakeCtx();
    lt.draw(start.ctx, W, H, 10_230);                          // the old words are gone; the new ones wait
    expect(start.draws.length).toBe(0);

    const mid = fakeCtx();
    lt.draw(mid.ctx, W, H, 10_230 + 300);                      // the first letter is partway in
    const first = mid.draws.find((d) => d.text === "M");
    expect(first).toBeDefined();
    expect(first!.alpha).toBeGreaterThan(0);

    const done = fakeCtx();
    lt.draw(done.ctx, W, H, 10_230 + 2000);
    expect(wordAt(done.draws, done.draws[0].y)).toBe("Mai Tran");
  });
});

describe("the bar", () => {
  it("slides and fades out when the caption is cleared", () => {
    const lt = new LowerThird();
    lt.set({ title: "Silent Night", subtitle: "" }, 0);
    lt.draw(fakeCtx().ctx, W, H, 10_000);
    lt.set(null, 10_000);
    const gone = fakeCtx();
    lt.draw(gone.ctx, W, H, 10_800);
    expect(gone.draws.length).toBe(0);
    expect(gone.rects.length).toBe(0);
  });
});
