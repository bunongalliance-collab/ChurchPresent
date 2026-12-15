import { describe, expect, it } from "vitest";
import { passageRunAt } from "./passageFocus";

const slides = [{}, { ref: "John 3" }, { ref: "John 3" }, { ref: "John 3" }, {}, { ref: "Psalm 23" }, { ref: "Psalm 23" }];

describe("passageRunAt", () => {
  it("finds the whole passage around a slide", () => {
    expect(passageRunAt(slides, 2)).toEqual({ ref: "John 3", start: 1, end: 3, count: 3, pos: 1 });
  });
  it("starts and ends at the first and last slide of a passage", () => {
    expect(passageRunAt(slides, 1)).toEqual({ ref: "John 3", start: 1, end: 3, count: 3, pos: 0 });
    expect(passageRunAt(slides, 3)).toEqual({ ref: "John 3", start: 1, end: 3, count: 3, pos: 2 });
  });
  it("returns null for slides that are not part of a passage", () => {
    expect(passageRunAt(slides, 0)).toBeNull();
    expect(passageRunAt(slides, 4)).toBeNull();
    expect(passageRunAt(slides, 99)).toBeNull();
  });
  it("keeps a passage at the end of the deck", () => {
    expect(passageRunAt(slides, 6)).toEqual({ ref: "Psalm 23", start: 5, end: 6, count: 2, pos: 1 });
  });
});
