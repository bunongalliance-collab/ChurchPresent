import { describe, expect, it } from "vitest";
import { breakAt } from "./slideBreak";

describe("breakAt (Break+)", () => {
  it("starts a new slide at the cursor, keeping the text", () => {
    const r = breakAt("Line one\nLine two\nLine three", 8);
    expect(r).toEqual({ text: "Line one\n\nLine two\nLine three", caret: 10 });
  });
  it("keeps existing breaks", () => {
    const r = breakAt("A\n\nB\nC", 5) as { text: string };
    expect(r.text).toBe("A\n\nB\n\nC");
  });
  it("refuses at the start or end", () => {
    expect(breakAt("Only line", 0)).toHaveProperty("error");
    expect(breakAt("Only line", 9)).toHaveProperty("error");
  });
  it("refuses inside an open bold run", () => {
    expect(breakAt("**bold text here**", 6)).toHaveProperty("error");
  });
});
