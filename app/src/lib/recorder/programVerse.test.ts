import { describe, it, expect } from "vitest";
import { programVerse, passageTextOf } from "./programVerse";
import type { Lines } from "../orderLines";

const line = (id: string, level: number, text: string, extra: Partial<{ studyId: string }> = {}) => ({ id, level, text, ...extra });

describe("programVerse", () => {
  it("takes the passage and the Who names of Today's Verse", () => {
    const lines: Lines = {
      0: [line("a", 0, "Prelude")],
      2: [line("v", 0, "Today's Verse"), line("v1", 1, "John 3:16", { studyId: "s1" }), line("w1", 2, "Jordan Lee"), line("w2", 2, "Mary Tan")],
    };
    expect(programVerse(lines)).toEqual({ studyId: "s1", reference: "John 3:16", pastor: "Jordan Lee, Mary Tan" });
  });

  it("gives the reference without a study id when the passage is typed", () => {
    const lines: Lines = { 2: [line("v", 0, "Today's Verse"), line("v1", 1, "Psalm 23")] };
    expect(programVerse(lines)).toEqual({ studyId: null, reference: "Psalm 23", pastor: "" });
  });

  it("is null when the program has no scripture item", () => {
    expect(programVerse({ 0: [line("a", 0, "Prelude")] })).toBeNull();
    expect(programVerse(undefined)).toBeNull();
    expect(programVerse(null)).toBeNull();
  });

  it("uses the first scripture item in stage order", () => {
    const lines: Lines = {
      1: [line("x", 0, "Scripture Reading"), line("x1", 1, "Genesis 1")],
      2: [line("v", 0, "Today's Verse"), line("v1", 1, "John 3:16")],
    };
    expect(programVerse(lines)?.reference).toBe("Genesis 1");
  });

  it("does not take Who names from the next item", () => {
    const lines: Lines = {
      2: [line("v", 0, "Today's Verse"), line("v1", 1, "John 3:16"), line("m", 0, "Message"), line("m1", 2, "Pastor Kim")],
    };
    expect(programVerse(lines)?.pastor).toBe("");
  });
});

describe("passageTextOf", () => {
  it("joins the passage slides and strips formatting markers", () => {
    const data = { slides: [{ kind: "passage", text: "**For** God" }, { kind: "custom", text: "skip" }, { kind: "passage", text: "so loved" }] };
    expect(passageTextOf(data)).toBe("For God so loved");
  });
  it("is empty without slides", () => {
    expect(passageTextOf(null)).toBe("");
  });
});
