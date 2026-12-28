import { describe, expect, it } from "vitest";
import { isObsidian, OBSIDIAN_BG, OBSIDIAN_FG, OBSIDIAN_GRADIENT, OBSIDIAN_SOLID, slideBackground, solidColor, startLook } from "./background";
import { COLOR_PRESETS } from "./slides";
import { contrastText } from "./richtext";

describe("Obsidian default slide background", () => {
  it("draws the gradient for the default, and the colour for any other", () => {
    expect(slideBackground(OBSIDIAN_BG)).toBe(OBSIDIAN_GRADIENT);
    expect(slideBackground("#213648")).toBe("#213648");
  });
  it("gives export and plain-colour uses the solid fallback", () => {
    expect(solidColor(OBSIDIAN_BG)).toBe(OBSIDIAN_SOLID);
    expect(solidColor("#213648")).toBe("#213648");
  });
  it("picks light text on the dark default", () => {
    expect(contrastText(OBSIDIAN_BG)).toBe("#FFFFFF");
  });
  it("gives every Obsidian theme its own gradient and solid fallback", () => {
    const tokens = COLOR_PRESETS.map((p) => p.bg);
    expect(new Set(tokens).size).toBe(COLOR_PRESETS.length);
    const fills = tokens.map((t) => slideBackground(t));
    expect(new Set(fills).size).toBe(tokens.length);
    tokens.forEach((t) => {
      expect(isObsidian(t)).toBe(true);
      expect(solidColor(t)).toMatch(/^#[0-9a-f]{6}$/i);
    });
  });
  it("turns the old default colours into Obsidian, and keeps colours someone picked", () => {
    const obsidian = { font: "Georgia", bg: OBSIDIAN_BG, fg: OBSIDIAN_FG };
    expect(startLook({ font: "Georgia", bg: "#213648", fg: "#f5f2ea" })).toEqual(obsidian);
    expect(startLook({ font: "Georgia", bg: OBSIDIAN_BG, fg: "#f5f2ea" })).toEqual(obsidian);
    for (const picked of [{ bg: "#213648", fg: "#F5F2EA" }, { bg: "#5C1A1B", fg: "#F7F3EA" }, { bg: "obsidian-ember", fg: "#FDE7C8" }]) expect(startLook(picked)).toBe(picked);
  });
  it("starts every page on the first theme in the picker", () => {
    expect(COLOR_PRESETS[0]).toMatchObject({ bg: OBSIDIAN_BG, fg: OBSIDIAN_FG });
  });
  it("keeps the default theme's gradient exactly", () => {
    expect(OBSIDIAN_GRADIENT).toContain("radial-gradient(circle at 20% 18%, #14264a 0%, #091124 68%, #050811 100%)");
  });
});
