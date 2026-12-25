import { describe, expect, it } from "vitest";
import { toProjDeck } from "./serviceDeck";

describe("toProjDeck", () => {
  it("keeps only the order items that have slides, with their titles and details", () => {
    const deck = toProjDeck({
      slides: [{ rows: ["a"] }, { rows: ["b"] }] as never,
      outline: [
        { item: "Prayer", detail: "Pastor Tom", first: 0, count: 1, stage: 0, warnings: [] },
        { item: "Empty", first: 1, count: 0, stage: 0, warnings: [] },
        { item: "Song", first: 1, count: 1, stage: 0, warnings: [] },
      ] as never,
      warnings: [],
    });
    expect(deck.slides).toHaveLength(2);
    expect(deck.outline).toEqual([
      { title: "Prayer: Pastor Tom", first: 0, count: 1, item: "Prayer", detail: "Pastor Tom" },
      { title: "Song", first: 1, count: 1, item: "Song", detail: undefined },
    ]);
    expect(deck.bg).toBe("obsidian");
    expect(deck.size).toBe(60);
  });
});
