import { describe, expect, it } from "vitest";
import { fitName } from "./fitName";

// A letter is half the font size wide
const ctx = () => { const c = { font: "", measureText: (t: string) => ({ width: t.length * parseFloat(c.font) * 0.5 }) }; return c as unknown as CanvasRenderingContext2D; };
const font = (px: number) => `${px}px x`;

describe("fitName", () => {
  it("leaves a name that fits as it is", () => {
    expect(fitName(ctx(), "Hope Church", 1000, 40, font)).toEqual({ lines: ["Hope Church"], px: 40 });
  });
  it("wraps onto two even lines at the same size before it gets smaller", () => {
    expect(fitName(ctx(), "Montagnard Bunong Alliance Church", 420, 40, font)).toEqual({ lines: ["Montagnard Bunong", "Alliance Church"], px: 40 });
  });
  it("then gets smaller, keeps every word and accent, and stays inside the width", () => {
    const name = "Hội Thánh Tin Lành Bunong Đăk Nông và Các Buôn Làng Lân Cận Hiệp Nhất Trong Đức Chúa Giê-xu Christ Tại Charlotte";
    const f = fitName(ctx(), name, 600, 40, font);
    expect(f.lines).toHaveLength(2);
    expect(f.lines.join(" ")).toBe(name);
    expect(f.px).toBeLessThan(40);
    for (const l of f.lines) expect(l.length * f.px * 0.5).toBeLessThanOrEqual(600.01);
  });
  it("one very long word gets smaller, never cut", () => {
    expect(fitName(ctx(), "A".repeat(120), 600, 40, font)).toEqual({ lines: ["A".repeat(120)], px: 10 });
  });
  it("no name gives no lines", () => { expect(fitName(ctx(), "  ", 600, 40, font).lines).toEqual([]); });
});
