import { describe, it, expect } from "vitest";
import { LowerThird, LOWER_STYLES, type Caption } from "./lowerThird";

// A canvas stand-in that records what is drawn
function fakeCtx() {
  const calls: string[] = [];
  const noop = () => {};
  const grad = { addColorStop: noop };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(target, key: string) {
      if (key in target) return target[key];
      if (key === "measureText") return (t: string) => ({ width: t.length * 20 });
      if (key === "createLinearGradient" || key === "createRadialGradient") return () => grad;
      if (key === "fillText") return (t: string) => calls.push(`text:${t}`);
      if (key === "roundRect") return () => calls.push("roundRect");
      return (...args: unknown[]) => { if (key === "fillRect") calls.push("rect"); void args; };
    },
    set(target, key: string, value) { target[key] = value; return true; },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

const cap: Caption = { title: "Opening Prayer", subtitle: "Pastor Nguyen" };

describe("lower third styles", () => {
  it("offers the original styles and the six Noel designs", () => {
    expect(LOWER_STYLES.map((s) => s.id)).toEqual([
      "classic", "glass", "serif", "cream", "bare", "caps", "christmas",
      "noel-evergreen", "noel-aurora", "noel-snowfall", "noel-candle", "noel-sanctuary", "noel-dawn",
    ]);
  });

  for (const { id } of LOWER_STYLES) {
    it(`draws the ${id} style with the title and subtitle`, () => {
      const lt = new LowerThird();
      lt.set(cap, 0);
      const { ctx, calls } = fakeCtx();
      lt.draw(ctx, 1920, 1080, 10_000, { panel: "", accent: "", title: "", subtitle: "", font: "Arial", style: id });
      expect(calls).toContain("text:Opening Prayer");
      expect(calls).toContain(id === "caps" || id === "christmas" ? "text:PASTOR NGUYEN" : "text:Pastor Nguyen");
    });
  }

  it("uses rounded corners only for frosted glass", () => {
    const lt = new LowerThird();
    lt.set(cap, 0);
    const glass = fakeCtx();
    lt.draw(glass.ctx, 1920, 1080, 10_000, { panel: "", accent: "", title: "", subtitle: "", font: "Arial", style: "glass" });
    const classic = fakeCtx();
    lt.draw(classic.ctx, 1920, 1080, 10_000, { panel: "", accent: "", title: "", subtitle: "", font: "Arial", style: "classic" });
    expect(glass.calls).toContain("roundRect");
    expect(classic.calls).not.toContain("roundRect");
  });
});
