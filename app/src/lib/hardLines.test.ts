import { describe, expect, it } from "vitest";
import { cleanLines, HARD as H, keepAll, keepLines, keptState, LineKeeper } from "./hardLines";
import { buildDeck, isLyricLabel, layoutPassage } from "./slides";
import { flowWords } from "./hardLines";
import { carryFormatting, groupParagraphs, paragraphEnds } from "./richtext";

const lyric = (lyrics: string, over = {}) => buildDeck({ lyrics, font: "Arial", perSlide: 4, removeRepeats: false, showTitle: false, songTitle: "", songNumber: "", customSize: 0, keepLines: true, fill: true, ...over });
// Types text one key at a time, as the box does
const type = (start: string, keys: string) => [...keys].reduce((t, ch) => keepLines(t, cleanLines(t) + ch), start);

describe("keepLines", () => {
  it("marks a typed Return, not a pasted one", () => {
    expect(type("", "one\ntwo")).toBe(`one\n${H}two`);
    expect(keepLines("", "one\ntwo")).toBe("one\ntwo");
    expect(keepLines("a\nb", "a\nb\nc\nd")).toBe("a\nb\nc\nd");
  });
  it("leaves older line breaks alone when a line is typed among them", () => {
    expect(keepLines("a\nb c\nd", "a\nb\nc\nd")).toBe(`a\nb\n${H}c\nd`.replace("\nc", "\nc"));
    expect(keepLines(`a\n${H}b\nc`, "a\nbx\nc")).toBe(`a\n${H}bx\nc`);
  });
  it("Backspace joins the lines, and Return marks an older line break", () => {
    expect(keepLines(`a\n${H}b`, "ab")).toBe("ab");
    expect(keepLines(keepLines("a\nb", "ab"), "a\nb")).toBe(`a\n${H}b`);
  });
  it("taking out the empty line between two lines keeps them on two lines", () => {
    expect(keepLines("a\n\nb", "a\nb")).toBe(`a\n${H}b`);
    expect(keepLines(type("a", "\n\nb"), "a\nb")).toBe(`a\n${H}b`);
    expect(keepLines("a\n\n\nb", "a\n\nb")).toBe("a\n\nb");
  });
  it("keeps marks when a line above is removed or added", () => {
    expect(keepLines(`x\na\n${H}b`, "a\nb")).toBe(`a\n${H}b`);
    expect(keepLines(`a\n${H}b`, "x\na\nb")).toBe(`x\na\n${H}b`);
  });
  it("formatting never marks or unmarks a line", () => {
    expect(keepLines("a\nb", "**a**\n**b**")).toBe("**a**\n**b**");
    expect(keepLines(`a\n${H}b`, "{#ff0000}a{/}\n{#ff0000}b{/}")).toBe(`a\n${H}b`.replace("a", "{#ff0000}a{/}").replace(`${H}b`, `${H}{#ff0000}b{/}`));
  });
  it("does not mark list items", () => { expect(keepLines("{li}a", "{li}a\n{li}b")).toBe("{li}a\n{li}b"); });
  it("undo brings the marks back", () => {
    const k = new LineKeeper();
    const t = `a\n${H}b\nc`;
    const cut = k.edit(t, "");
    expect(k.edit(cut, "a\nb\nc", true)).toBe(t);
    expect(new LineKeeper().edit("", "a\nb\nc", true)).toBe("a\nb\nc");
  });
});

describe("typed lines on slides", () => {
  const rows = (t: string) => lyric(t).slides.map((s) => [...s]);
  it("Return is a new line on the same slide, an empty line a new slide, other breaks flow", () => {
    expect(rows(`one\n${H}two`)).toEqual([["one", "two"]]);
    expect(rows("one\ntwo")).toEqual([["one two"]]);
    expect(rows(`one\n${H}\n${H}two`)).toEqual([["one"], ["two"]]);
  });
  it("ignores a Return under a label, and still reads the label", () => {
    const d = lyric(`Verse 1\n${H}one\n${H}Chorus\n${H}two`);
    expect(d.slides.map((s) => [s.label, ...s])).toEqual([["V1", "one"], ["Chorus", "two"]]);
  });
  it("continues on the next slide at the same size, with every word kept", () => {
    const lines = Array.from({ length: 11 }, (_, i) => `Đăng kĭ ${i}`);
    const d = lyric(lines.join(`\n${H}`));
    expect(d.slides.length).toBeGreaterThan(1);
    expect(d.slides.flatMap((s) => [...s])).toEqual(lines);
    expect(new Set(d.slides.map((s) => s.size))).toEqual(new Set([70]));
    expect(Math.min(...d.slides.map((s) => s.rows as number))).toBeGreaterThan(1);
  });
  it("Builder songs break there too, with no mark left in the rows", () => {
    for (const removeRepeats of [false, true]) {
      const d = lyric(`one\n${H}two`, { fill: false, keepLines: false, removeRepeats });
      expect(d.slides.map((s) => [...s])).toEqual([["one", "two"]]);
    }
  });
  it("passages start a new row, which ends the justified paragraph above it", () => {
    const words = flowWords(["1 one two", `${H}three`, "four"]);
    const [slide] = layoutPassage(words, "Arial", 58, 900, 400).slides;
    expect(slide.map(cleanLines)).toEqual(["1 one two", "three four"]);
    expect(groupParagraphs(paragraphEnds(carryFormatting(["**a", `${H}b**`])))).toEqual([[0], [1]]);
  });
});

describe("Keep lines button", () => {
  const rows = (t: string) => lyric(t).slides.map((sl) => sl.map((l) => cleanLines(l)));
  it("puts every line of an older song on its own line, and keeps every word", () => {
    const old = "Verse 1\nOne\nTwo\n\nChorus\nThree\nFour";
    expect(rows(old)).toEqual([["One Two"], ["Three Four"]]);
    const kept = keepAll(old, isLyricLabel);
    expect(rows(kept)).toEqual([["One", "Two"], ["Three", "Four"]]);
    expect(cleanLines(kept)).toBe(old);
  });
  it("knows when it is on, off, or has nothing to do", () => {
    expect(keptState("One")).toBe("none");
    expect(keptState("One\n\nTwo")).toBe("none");
    expect(keptState("Verse 1\nOne", isLyricLabel)).toBe("none");
    expect(keptState("{li}One\n{li}Two")).toBe("none");
    expect(keptState("One\nTwo")).toBe("off");
    expect(keptState(`One\n${H}Two\nThree`)).toBe("off");
    expect(keptState(type("", "One\nTwo"))).toBe("on");
  });
  it("pressed twice, it puts the lines back; after an edit, all of them flow", () => {
    const k = new LineKeeper(), mixed = `One\n${H}Two\nThree`;
    const on = k.toggle(mixed);
    expect(on).toBe(`One\n${H}Two\n${H}Three`);
    expect(k.toggle(on)).toBe(mixed);
    const edited = k.edit(k.toggle(mixed), "One\nTwo\nThree more");
    expect(edited).toBe(`One\n${H}Two\n${H}Three more`);
    expect(k.toggle(edited)).toBe("One\nTwo\nThree more");
  });
  it("undoing a later edit keeps the choice", () => {
    const k = new LineKeeper(), on = k.toggle("One\nTwo");
    expect(k.edit(k.edit(on, "One\nTwo!"), "One\nTwo", true)).toBe(on);
  });
});
