import { describe, it, expect } from "vitest";
import { captionAt, type SlideCue } from "./lowerThird";

const outline = [
  { title: "Sermon: Radical forgiveness", first: 0, count: 3, item: "Sermon", detail: "Radical forgiveness" },
  { title: "Hymn", first: 3, count: 2, item: "Hymn", detail: "" },
];

describe("captionAt with slide cues", () => {
  it("keeps the item's own subtitle when a slide has no cue", () => {
    expect(captionAt(outline, 1)).toEqual({ title: "Sermon", subtitle: "Radical forgiveness" });
    expect(captionAt(outline, 1, [{}, {}])).toEqual({ title: "Sermon", subtitle: "Radical forgiveness" });
  });

  it("shows the passage reference in place of the item detail", () => {
    const cues: SlideCue[] = [{}, { ref: "Matthew 18:21–22" }, {}];
    expect(captionAt(outline, 1, cues)).toEqual({ title: "Sermon", subtitle: "Matthew 18:21–22" });
  });

  it("shows the section label for a lyric slide", () => {
    const cues: SlideCue[] = [{}, {}, {}, { label: "Chorus" }];
    expect(captionAt(outline, 3, cues)).toEqual({ title: "Hymn", subtitle: "Chorus" });
  });

  it("prefers the reference when a slide has both", () => {
    expect(captionAt(outline, 0, [{ ref: "John 3:16", label: "V1" }])).toEqual({ title: "Sermon", subtitle: "John 3:16" });
  });

  it("ignores blank cues", () => {
    expect(captionAt(outline, 1, [{}, { ref: "   ", label: "" }])).toEqual({ title: "Sermon", subtitle: "Radical forgiveness" });
  });

  it("still returns null outside every item", () => {
    expect(captionAt(outline, 9, [{ ref: "Psalm 23" }])).toBeNull();
  });

  it("works with older decks that have only the joined title", () => {
    const old = [{ title: "Sermon: Radical forgiveness", first: 0, count: 1 }];
    expect(captionAt(old, 0, [{ ref: "Psalm 23:1" }])).toEqual({ title: "Sermon", subtitle: "Psalm 23:1" });
  });
});
