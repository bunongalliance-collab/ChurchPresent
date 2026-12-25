import { describe, expect, it } from "vitest";
import { isObsidian, OBSIDIAN_BG, OBSIDIAN_GRADIENT, OBSIDIAN_SOLID, slideBackground, solidColor } from "./background";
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
  it("keeps the default theme's gradient exactly", () => {
    expect(OBSIDIAN_GRADIENT).toContain("radial-gradient(circle at 20% 18%, #14264a 0%, #091124 68%, #050811 100%)");
  });
});
