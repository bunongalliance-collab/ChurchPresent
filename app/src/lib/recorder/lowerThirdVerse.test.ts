import { describe, it, expect } from "vitest";
import { LowerThird, DEFAULT_LOOK, type Caption } from "./lowerThird";

// Records the text drawn and the opacity it was drawn at
function recordingCtx() {
  const drawn: { text: string; alpha: number; y: number }[] = [];
  const noop = () => {};
  const grad = { addColorStop: noop };
  let alpha = 1;
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(target, key: string) {
      if (key === "globalAlpha") return alpha;
      if (key in target) return target[key];
      if (key === "measureText") return (t: string) => ({ width: t.length * 20 });
      if (key === "createLinearGradient" || key === "createRadialGradient") return () => grad;
      if (key === "fillText") return (t: string, _x: number, y: number) => drawn.push({ text: t, alpha, y });
      return noop;
    },
    set(target, key: string, value) {
      if (key === "globalAlpha") alpha = value as number; else target[key] = value;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, drawn };
}

const verse = (text: string): Caption => ({ title: "Lyric", subtitle: "", read: { text, ms: 5000 } });

describe("same title, different verse", () => {
  it("keeps the title fully visible when only the verse changes", () => {
    const lt = new LowerThird();
    const rec = recordingCtx();
    lt.set({ title: "Lyric", subtitle: "" }, 0);
    lt.draw(rec.ctx, 1920, 1080, 2000);
    lt.set(verse("First verse text"), 2000);
    rec.drawn.length = 0;
    lt.draw(rec.ctx, 1920, 1080, 2100);
    const title = rec.drawn.find((d) => d.text === "Lyric");
    expect(title).toBeDefined();
    expect(title!.alpha).toBeCloseTo(1, 5);
  });

  it("still fades the whole bar when the title changes", () => {
    const lt = new LowerThird();
    const rec = recordingCtx();
    lt.set({ title: "Lyric", subtitle: "" }, 0);
    lt.draw(rec.ctx, 1920, 1080, 2000);
    lt.set({ title: "Scripture", subtitle: "" }, 2000);
    rec.drawn.length = 0;
    lt.draw(rec.ctx, 1920, 1080, 2100);
    const title = rec.drawn.find((d) => d.text === "Scripture");
    expect(title).toBeUndefined(); // still fading out the old bar: the new title is not up yet
  });
});

describe("the bar when a verse ends", () => {
  it("keeps the title in the same place when the verse gives way to the reference line", () => {
    const lt = new LowerThird();
    const rec = recordingCtx();
    const cap: Caption = { title: "Scripture", subtitle: "John 3:16", read: { text: "For God so loved the world", ms: 4000 } };
    lt.set(cap, 0);
    lt.draw(rec.ctx, 1920, 1080, 1500);
    const before = rec.drawn.find((d) => d.text === "Scripture")!.y;
    rec.drawn.length = 0;
    lt.draw(rec.ctx, 1920, 1080, 4000 + 2000); // reading over, reference line fully back
    const after = rec.drawn.find((d) => d.text === "Scripture")!.y;
    expect(after).toBeCloseTo(before, 5);
    const ref = rec.drawn.find((d) => d.text === "John 3:16");
    expect(ref!.alpha).toBeCloseTo(1, 5);
    expect(rec.drawn.find((d) => d.text.startsWith("For God"))).toBeUndefined(); // fully faded: not drawn
  });

  it("fades the verse out and the reference line in, in the same place", () => {
    const lt = new LowerThird();
    const rec = recordingCtx();
    lt.set({ title: "Scripture", subtitle: "John 3:16", read: { text: "For God so loved the world", ms: 4000 } }, 0);
    lt.draw(rec.ctx, 1920, 1080, 1500);
    rec.drawn.length = 0;
    lt.draw(rec.ctx, 1920, 1080, 4250); // a quarter of the way through the fade
    const verse = rec.drawn.find((d) => d.text.startsWith("For God"))!;
    const ref = rec.drawn.find((d) => d.text === "John 3:16")!;
    expect(verse.alpha).toBeGreaterThan(0);
    expect(verse.alpha).toBeLessThan(1);
    expect(ref.alpha).toBeGreaterThan(0);
    expect(ref.alpha).toBeLessThan(1);
    expect(verse.y).toBeCloseTo(ref.y, 5);
  });
});

describe("the Christmas strip when a verse ends", () => {
  it("keeps the title in the same place and fades the subtitle in", () => {
    const lt = new LowerThird();
    const rec = recordingCtx();
    const look = { ...DEFAULT_LOOK, style: "christmas" as const };
    const cap: Caption = { title: "Scripture", subtitle: "John 3:16", read: { text: "For God so loved the world", ms: 4000 } };
    lt.set(cap, 0);
    lt.draw(rec.ctx, 1920, 1080, 1500, look);
    const before = rec.drawn.find((d) => d.text === "Scripture")!.y;
    rec.drawn.length = 0;
    lt.draw(rec.ctx, 1920, 1080, 4000 + 2000, look);
    expect(rec.drawn.find((d) => d.text === "Scripture")!.y).toBeCloseTo(before, 5);
    expect(rec.drawn.find((d) => d.text === "JOHN 3:16")!.alpha).toBeCloseTo(1, 5);
  });
});
