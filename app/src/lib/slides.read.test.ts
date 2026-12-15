import { describe, expect, it } from "vitest";
import { buildDeck, setSectionRead } from "./slides";

const base = { font: "Arial", perSlide: 4, removeRepeats: false, showTitle: false, songTitle: "", songNumber: "", customSize: 0, keepLines: true, fill: true };
const deckOf = (lyrics: string) => buildDeck({ ...base, lyrics });

describe("read marker on lyric verses", () => {
  it("marks the verse under @read and hides the marker", () => {
    const d = deckOf("Verse 1\nFirst line\n\n@read\nSecond line\nthird line\n\nFourth line");
    const flags = d.slides.map((s) => [s.join(" "), !!s.read]);
    expect(flags).toEqual([["First line", false], ["Second line third line", true], ["Fourth line", false]]);
    expect(d.slides.flat().join(" ")).not.toContain("@read");
  });

  it("keeps the verse start line for each slide", () => {
    const d = deckOf("@read\nA\nB\n\nC");
    expect(d.slides[0].start).toBe(1);
    expect(d.slides[1].start).toBe(4);
  });

  it("adds the marker directly above the verse, below its label", () => {
    const text = "V1\nFirst\nSecond\n\nC\nChorus";
    const on = setSectionRead(text, 1, true);
    expect(on.split("\n")).toEqual(["V1", "@read", "First", "Second", "", "C", "Chorus"]);
    expect(deckOf(on).slides[0].read).toBe(true);
  });

  it("removes the marker when turned off", () => {
    const text = "@read\nFirst\nSecond\n\nC";
    const off = setSectionRead(text, 1, false);
    expect(off).toBe("First\nSecond\n\nC");
    expect(deckOf(off).slides.every((s) => !s.read)).toBe(true);
  });

  it("does not touch the marker of the verse above", () => {
    const text = "@read\nFirst\nSecond\nThird\n\nFourth";
    // Turning on the verse below (which has no marker) keeps the first verse marked
    const on = setSectionRead(text, 5, true);
    const flags = deckOf(on).slides.map((s) => [s.join(" "), !!s.read]);
    expect(flags).toEqual([["First Second Third", true], ["Fourth", true]]);
  });

  it("a blank line ends the read mark", () => {
    const d = deckOf("@read\nFirst\n\nSecond");
    expect(d.slides.map((s) => !!s.read)).toEqual([true, false]);
  });
});
