import { describe, expect, it } from "vitest";
import { resultFor, toProjDeck } from "./serviceDeck";
import { captionAt } from "./recorder/lowerThird";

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

describe("resultFor", () => {
  const res = { songs: {}, songIdForLabel: () => undefined, readings: {}, studies: {} };
  const source = { church: "Church", coverKind: "SUNDAY SERVICE", date: "2026-11-15", leader: "", announcements: [], rows: [], lines: { 0: [{ id: "g", level: 0, text: "Reading" }] } };
  const headline = (lang?: "en" | "bn") => {
    const deck = toProjDeck(resultFor({ ...source, lang }, res));
    return { slide: deck.slides[1].rows, lowerThird: captionAt(deck.outline, 1)?.title };
  };
  it("shows the Bunong item name when lang is bn", () => {
    expect(headline("bn")).toEqual({ slide: ["Trong Răk"], lowerThird: "Trong Răk" });
  });
  it("keeps English when lang is missing", () => {
    expect(headline()).toEqual({ slide: ["Reading"], lowerThird: "Reading" });
  });
  it("carries the program's slide-in switch, on when missing", () => {
    const flag = (slideBetween?: boolean) => toProjDeck(resultFor({ ...source, slideBetween }, res)).slideBetweenItems;
    expect(flag()).toBe(true);
    expect(flag(false)).toBe(false);
  });
});
