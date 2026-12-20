import { describe, it, expect } from "vitest";
import { DEFAULT_LOOK, LowerThird, LOWER_STYLES, type Caption } from "./lowerThird";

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
  it("offers the six Noel designs, the ten rounded designs, the five Bubble designs and the 2026 Final design", () => {
    expect(LOWER_STYLES.map((s) => s.id)).toEqual([
      "noel-evergreen", "noel-aurora", "noel-snowfall", "noel-candle", "noel-sanctuary", "noel-dawn",
      "round-1", "round-2", "round-3", "round-4", "round-5", "round-6", "round-7", "round-8", "round-9", "round-10",
      "bubble-gold", "bubble-emerald", "bubble-crimson", "bubble-teal", "bubble-snow",
      "final-2026",
    ]);
  });

  for (const { id } of LOWER_STYLES) {
    it(`draws the ${id} style with the title and subtitle`, () => {
      const lt = new LowerThird();
      lt.set(cap, 0);
      const { ctx, calls } = fakeCtx();
      lt.draw(ctx, 1920, 1080, 10_000, { panel: "", accent: "", title: "", subtitle: "", font: "Arial", style: id });
      // The Bubble cards set their name in capitals, as the file's bubbles do
      if (id.startsWith("bubble-")) expect(calls).toContain("text:OPENING PRAYER");
      else expect(calls).toContain("text:Opening Prayer");
      // The file's rounded cards set their small lines in capitals (text-transform: uppercase)
      const capitals = ["caps", "christmas", "round-1", "round-2", "round-3", "round-4", "round-7", "round-8", "final-2026"];
      // Round 5's subtitle wraps inside its 170 px column, so its words are drawn line by line
      if (id === "round-5") expect(calls).toContain("text:Pastor Nguyen");
      else expect(calls).toContain(capitals.includes(id) ? "text:PASTOR NGUYEN" : "text:Pastor Nguyen");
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

describe("Bubble rain", () => {
  it("runs with no caption while the look is on, and stops when it is off", () => {
    const lt = new LowerThird();
    const { ctx, calls } = fakeCtx();
    const look = { ...DEFAULT_LOOK, style: "bubble-gold" as const, showRain: true };
    lt.draw(ctx, 1920, 1080, 0, look);
    lt.draw(ctx, 1920, 1080, 3000, look);
    expect(calls.length).toBeGreaterThan(0);
    calls.length = 0;
    lt.draw(ctx, 1920, 1080, 3000, { ...look, showRain: false });
    expect(calls.length).toBe(0);
  });
});
