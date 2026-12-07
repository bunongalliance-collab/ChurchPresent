import { describe, expect, it } from "vitest";
import { activeListAt, backspaceInList, enterInList, expandLists, listNumbers, markdownShortcut, toggleList } from "./lists";

describe("toggleList", () => {
  it("turns a paragraph into a bulleted item and back", () => {
    const on = toggleList("one\ntwo", 0, 0, "ul");
    expect(on.text).toBe("{li}one\ntwo");
    expect(on.start).toBe(4);
    const off = toggleList(on.text, on.start, on.start, "ul");
    expect(off.text).toBe("one\ntwo");
    expect(off.start).toBe(0);
  });

  it("converts a bulleted list straight to numbered (no nesting)", () => {
    const r = toggleList("{li}one\n{li}two", 0, 15, "ol");
    expect(r.text).toBe("{ol}one\n{ol}two");
  });

  it("applies to every selected line, and turns them all off when they already match", () => {
    const on = toggleList("a\nb\nc", 0, 5, "ol");
    expect(on.text).toBe("{ol}a\n{ol}b\n{ol}c");
    expect(toggleList(on.text, 0, on.text.length, "ol").text).toBe("a\nb\nc");
  });

  it("does not include the line where the selection ends at a line start", () => {
    expect(toggleList("a\nb", 0, 2, "ul").text).toBe("{li}a\nb");
  });

  it("keeps a selection over the same words after the token is added", () => {
    const r = toggleList("hello world", 6, 11, "ul");
    expect(r.text).toBe("{li}hello world");
    expect(r.start).toBe(6 + 4);
    expect(r.end).toBe(11 + 4);
  });
});

describe("enterInList", () => {
  it("starts a new item of the same kind and moves the caret there", () => {
    const r = enterInList("{ol}first", 9, 9);
    expect(r?.text).toBe("{ol}first\n{ol}");
    expect(r?.start).toBe(r!.text.length);
  });

  it("moves text after the caret onto the new item (split)", () => {
    const r = enterInList("{li}abcdef", 7, 7);
    expect(r?.text).toBe("{li}abc\n{li}def");
  });

  it("exits the list on an empty item", () => {
    expect(enterInList("{li}", 4, 4)?.text).toBe("");
    expect(enterInList("{ol}**", 6, 6)?.text).toBe("**");
  });

  it("returns null outside a list so the browser handles Enter", () => {
    expect(enterInList("plain", 2, 2)).toBeNull();
  });
});

describe("backspaceInList", () => {
  it("removes the list at the start of an item", () => {
    expect(backspaceInList("{li}item", 4, 4)).toEqual({ text: "item", start: 0, end: 0 });
  });

  it("does nothing in the middle of an item or with a selection", () => {
    expect(backspaceInList("{li}item", 6, 6)).toBeNull();
    expect(backspaceInList("{li}item", 4, 6)).toBeNull();
  });
});

describe("markdownShortcut", () => {
  it("starts a bulleted list from '- ' or '* '", () => {
    expect(markdownShortcut("- hello", 2)?.text).toBe("{li}hello");
    expect(markdownShortcut("* hello", 2)?.text).toBe("{li}hello");
  });

  it("starts a numbered list from '1. '", () => {
    expect(markdownShortcut("1. hello", 3)?.text).toBe("{ol}hello");
    // the browser may type a no-break space after the marker
    expect(markdownShortcut("-\u00a0hello", 2)?.text).toBe("{li}hello");
  });

  it("does nothing for ordinary text", () => {
    expect(markdownShortcut("-hello", 6)).toBeNull();
    expect(markdownShortcut("a - ", 4)).toBeNull();
  });
});

describe("numbering", () => {
  it("counts a run of numbered lines and restarts after another line", () => {
    expect(listNumbers(["{ol}a", "{ol}b", "text", "{ol}c"])).toEqual([1, 2, 0, 1]);
    expect(listNumbers(["{ol}a", "{li}b", "{ol}c"])).toEqual([1, 0, 1]);
  });

  it("renumbers after an item is inserted in the middle", () => {
    const after = enterInList("{ol}one\n{ol}two\n{ol}three", 7, 7)!;
    expect(expandLists(after.text)).toBe("1. one\n2. \n3. two\n4. three");
  });

  it("expands lists to visible prefixes for slides", () => {
    expect(expandLists("{li}a\nb\n{ol}c")).toBe("• a\nb\n1. c");
  });
});

describe("activeListAt", () => {
  it("reports the list kind at a caret and nothing for mixed lines", () => {
    expect(activeListAt("{ol}a\nb", 1, 1)).toBe("ol");
    expect(activeListAt("{ol}a\n{li}b", 0, 10)).toBeNull();
    expect(activeListAt("a", 0, 0)).toBeNull();
  });
});
