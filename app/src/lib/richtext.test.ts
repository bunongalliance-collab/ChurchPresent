import { describe, expect, it } from "vitest";
import { markVerses, parseRich, stripMarkers } from "./richtext";

describe("richtext", () => {
  it("parses bold markers into a bold segment", () => {
    const segs = parseRich("**hello** world");
    expect(segs.find((s) => s.text === "hello")?.bold).toBe(true);
  });

  it("strips formatting markers from plain text", () => {
    expect(stripMarkers("**hi** ~~there~~")).toBe("hi there");
  });
});

describe("markVerses", () => {
  const nums = (line: string, auto: boolean | "typed") => [...markVerses(line, auto).matchAll(/\u0001(\d+)/g)].map((m) => Number(m[1]));

  it("marks every number in Bible text", () => {
    expect(nums("16 For God so loved the world. 17 For God did not send", true)).toEqual([16, 17]);
  });

  it("keeps times, dates and amounts as plain text on slides people type", () => {
    for (const line of ["Youth night, Friday 7 PM", "7 PM Prayer meeting", "24 December, 6 pm", "Bring 3 friends", "10 days of prayer"]) {
      expect(nums(line, "typed"), line).toEqual([]);
      expect(markVerses(line, "typed"), line).toBe(line);
    }
  });

  it("still marks verses typed into a custom slide", () => {
    expect(nums("16 For God so loved the world, 17 for God did not send 12 men", "typed")).toEqual([16, 17]);
    expect(nums("5 Đức Chúa Trời là sự sáng", "typed")).toEqual([5]);
  });
});
