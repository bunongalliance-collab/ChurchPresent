import { describe, expect, it } from "vitest";
import { drifted, lettersKey, readingKey, suggest, type AdaptiveEvent, type Arm } from "./rules";

const NOW = Date.parse("2026-12-28T00:00:00Z");
const ago = (days: number) => new Date(NOW - days * 86400000).toISOString();
const arm = (value: string, wins: number, losses = 0, days = 0): Arm => ({ context_key: "k", value, wins, losses, updated_at: ago(days) });
const ev = (final_value: string, suggested_value: string | null = null, undone = false): AdaptiveEvent =>
  ({ context_key: "k", final_value, suggested_value, undone, was_override: !!suggested_value && suggested_value !== final_value });
const many = (n: number, e: AdaptiveEvent) => Array.from({ length: n }, () => e);
const run = (arms: Arm[], events: AdaptiveEvent[], allowed?: (v: string) => boolean) => suggest("song.category", "k", arms, events, allowed, NOW);

describe("suggest", () => {
  it("shows nothing before 3 saves for the key", () => {
    expect(run([arm("A", 2)], many(2, ev("A")))).toBeNull();
    expect(run([arm("A", 5)], many(5, { ...ev("A"), context_key: "other" }))).toBeNull();
  });
  it("fills in a clear favourite", () => {
    expect(run([arm("A", 3)], many(3, ev("A")))).toEqual({ value: "A", mode: "autofill" });
    expect(run([arm("A", 4), arm("B", 2)], many(6, ev("A")))?.mode).toBe("autofill");
  });
  it("only offers a button when the lead is under 2 times", () => {
    expect(run([arm("A", 3), arm("B", 2)], many(5, ev("A")))).toEqual({ value: "A", mode: "chip" });
  });
  it("shows nothing without a value above half", () => {
    expect(run([arm("A", 2), arm("B", 2)], many(4, ev("A")))).toBeNull();
    expect(run([arm("A", 2), arm("B", 1), arm("C", 1)], many(4, ev("A")))).toBeNull();
  });
  it("only offers a button when the win rate is under 80%", () => {
    expect(run([arm("A", 8, 2)], many(10, ev("A")))?.mode).toBe("autofill");
    expect(run([arm("A", 7, 3)], many(10, ev("A")))?.mode).toBe("chip");
  });
  it("only offers a button when 15% or more were undone", () => {
    expect(run([arm("A", 20)], [ev("A", "A", true), ...many(6, ev("A", "A"))])?.mode).toBe("autofill");
    expect(run([arm("A", 20)], [ev("A", "A", true), ...many(5, ev("A", "A"))])?.mode).toBe("chip");
  });
  it("drops from fill to button when recent suggestions are replaced, and recovers", () => {
    const bad = [...many(4, ev("B", "A")), ...many(6, ev("A", "A"))];
    expect(run([arm("A", 40, 4), arm("B", 4)], bad)?.mode).toBe("chip");
    expect(run([arm("A", 40, 4), arm("B", 4)], [...many(7, ev("A", "A")), ...bad])?.mode).toBe("autofill");
  });
  it("lets older choices fade", () => {
    expect(run([arm("Old", 8, 0, 270), arm("New", 3)], many(8, ev("New")))).toEqual({ value: "New", mode: "autofill" });
    // Sermon series fade faster
    expect(suggest("sermon.series", "k", [arm("Old", 4, 0, 42), arm("New", 2)], many(6, ev("New")), undefined, NOW)?.value).toBe("New");
  });
  it("skips values that are no longer a choice", () => {
    const events = [...many(9, ev("Gone")), ...many(3, ev("A"))];
    expect(run([arm("Gone", 9), arm("A", 3)], events, (v) => v !== "Gone")?.value).toBe("A");
    expect(run([arm("Gone", 9), arm("A", 2)], [...many(9, ev("Gone")), ...many(2, ev("A"))], (v) => v !== "Gone")).toBeNull();
  });
});

describe("drifted", () => {
  it("needs 3 suggestions, and more than 30% replaced", () => {
    expect(drifted(many(2, ev("B", "A")))).toBe(false);
    expect(drifted([...many(3, ev("B", "A")), ...many(7, ev("A", "A"))])).toBe(false);
    expect(drifted([...many(4, ev("B", "A")), ...many(6, ev("A", "A"))])).toBe(true);
  });
});

describe("context keys", () => {
  it("sorts lyrics by their letters", () => {
    expect(lettersKey("Verse 1\nMbah ntŭk ngai vêch ngăn, gâp mra hăn")).toBe("bunong");
    expect(lettersKey("Verse 1\nChúa là ánh sáng của lòng con")).toBe("vietnamese");
    expect(lettersKey("Chúa là ánh sáng của lòng con".normalize("NFD"))).toBe("vietnamese");
    expect(lettersKey("Amazing grace, how sweet the sound")).toBe("plain");
    expect(lettersKey("Verse 1\nGâp")).toBeNull();
  });
  it("finds the Bible book in a subtitle", () => {
    expect(readingKey("x", "Psalms 23:1-6")).toBe("psalm");
    expect(readingKey("x", "1 John 3")).toBe("1 john");
    expect(readingKey("x", "Thi Thiên 23")).toBe("thi thiên");
    expect(readingKey("x", "Welcome")).toBe("any");
    expect(readingKey(" ", "Psalm 23")).toBeNull();
  });
});
