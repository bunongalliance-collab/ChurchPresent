import { describe, it, expect } from "vitest";
import { firstPassage, fitWords, slateFrame, slateDate, frameScale, readFirstPassage, nextSlate, DEFAULT_INTRO } from "./intro";

// Width of a line: 10 units per character (a fixed-width stand-in for the real font)
const measure = (s: string) => s.length * 10;

describe("firstPassage", () => {
  it("takes the first passage slide only, even when more passages follow", () => {
    const p = firstPassage([
      { kind: "point", title: "Point" },
      { kind: "passage", title: "John 3:16-17", text: "For God so loved the world\nthat he gave his only Son." },
      { kind: "passage", title: "Romans 5:8", text: "But God shows his love." },
    ]);
    expect(p).toEqual({ reference: "John 3:16-17", text: "For God so loved the world that he gave his only Son." });
  });

  it("returns null when there is no passage", () => {
    expect(firstPassage([{ kind: "custom", title: "Hello", text: "x" }])).toBeNull();
    expect(firstPassage([])).toBeNull();
    expect(firstPassage(undefined)).toBeNull();
  });

  it("returns null for an empty passage", () => {
    expect(firstPassage([{ kind: "passage", title: "", text: "  " }])).toBeNull();
  });
});

describe("readFirstPassage", () => {
  it("reads scriptureDraft from storage", () => {
    const store = { getItem: () => JSON.stringify({ slides: [{ kind: "passage", title: "John 3:16", text: "For God so loved" }] }) };
    expect(readFirstPassage(store)).toEqual({ reference: "John 3:16", text: "For God so loved" });
  });

  it("gives null when storage is empty or broken", () => {
    expect(readFirstPassage({ getItem: () => null })).toBeNull();
    expect(readFirstPassage({ getItem: () => "{not json" })).toBeNull();
  });
});

describe("fitWords", () => {
  it("keeps every word when the text fits", () => {
    const r = fitWords("For God so loved the world", 1000, 3, measure);
    expect(r.cut).toBe(false);
    expect(r.lines.join(" ")).toBe("For God so loved the world");
  });

  it("wraps at word boundaries and never splits a word", () => {
    const r = fitWords("alpha beta gamma delta", 110, 4, measure);
    expect(r.lines).toEqual(["alpha beta", "gamma delta"]);
  });

  it("ends the last line with an ellipsis at the last word that fits", () => {
    const r = fitWords("one two three four five six seven eight", 110, 2, measure);
    expect(r.cut).toBe(true);
    expect(r.lines).toHaveLength(2);
    expect(r.lines[1].endsWith("…")).toBe(true);
    // every line fits
    r.lines.forEach((l) => expect(measure(l)).toBeLessThanOrEqual(110));
    // no word is cut in the middle
    const words = r.lines.join(" ").replace(/…/g, "").split(/\s+/);
    words.forEach((w) => expect("one two three four five six seven eight".split(" ")).toContain(w));
  });

  it("handles empty text", () => {
    expect(fitWords("   ", 100, 2, measure)).toEqual({ lines: [], cut: false });
  });
});

describe("slateFrame", () => {
  it("fades in, holds, and fades out over introSec", () => {
    expect(slateFrame(0, 10, 1).alpha).toBe(0);
    expect(slateFrame(0.5, 10, 1).alpha).toBeCloseTo(0.5);
    expect(slateFrame(5, 10, 1).alpha).toBe(1);
    expect(slateFrame(9.5, 10, 1).alpha).toBeCloseTo(0.5);
  });

  it("reports progress and when it stops", () => {
    expect(slateFrame(5, 10, 1).progress).toBeCloseTo(0.5);
    expect(slateFrame(10, 10, 1)).toEqual({ alpha: 0, progress: 1, playing: false });
    expect(slateFrame(-1, 10, 1).playing).toBe(false);
  });

  it("uses safe defaults for bad numbers", () => {
    expect(slateFrame(1, 0, 0).playing).toBe(true);
  });
});

describe("slateDate", () => {
  it("writes the date in English", () => {
    expect(slateDate(new Date(2026, 11, 27))).toBe("27 December 2026");
    expect(slateDate(new Date(2026, 0, 3))).toBe("3 January 2026");
  });
});

describe("frameScale", () => {
  it("is 1 at 1920 wide and proportional", () => {
    expect(frameScale(1920)).toBe(1);
    expect(frameScale(960)).toBe(0.5);
  });
});

describe("nextSlate", () => {
  it("goes from off through every style and back to off, keeping the other settings", () => {
    let s = { ...DEFAULT_INTRO, introSec: 7, style: "glass" as const } as typeof DEFAULT_INTRO;
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) { s = nextSlate(s); seen.push(s.on ? s.style : "off"); }
    expect(seen).toEqual(["broadcast", "letterbox", "split", "glass", "off", "broadcast"]);
    expect(s.introSec).toBe(7);
  });
});
