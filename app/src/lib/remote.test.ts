import { describe, expect, it } from "vitest";
import { isNewerCommand, sameOrder, screenAlive, sectionsFor, stateFor, stateKey, tapDue } from "./remote";
import type { ProjDeck, ProjSlide } from "../pages/Projector";

const slide = (label?: string, text = "word"): ProjSlide => ({ rows: [text], label } as ProjSlide);

// Item 1 (a song): V1, V1, C, V2, C ; item 2 (a reading): no labels
function deck(): ProjDeck {
  const slides = [
    slide("V1"), slide("V1"), slide("C"), slide("V2"), slide("C"),
    slide(undefined), slide(undefined),
  ];
  return {
    slides,
    outline: [
      { title: "Song", first: 0, count: 5 },
      { title: "Reading", first: 5, count: 2 },
    ],
  } as unknown as ProjDeck;
}

describe("sectionsFor", () => {
  it("lists each label once, in song order, at its first slide", () => {
    const d = deck();
    const items = d.outline as { title: string; first: number; count: number }[];
    expect(sectionsFor(d, 0, items)).toEqual([
      { label: "V1", first: 0 },
      { label: "C", first: 2 },
      { label: "V2", first: 3 },
    ]);
  });

  it("gives the same list from any slide of the same item", () => {
    const d = deck();
    const items = d.outline as { title: string; first: number; count: number }[];
    expect(sectionsFor(d, 4, items)).toEqual(sectionsFor(d, 0, items));
  });

  it("gives nothing for an item with no labels", () => {
    const d = deck();
    const items = d.outline as { title: string; first: number; count: number }[];
    expect(sectionsFor(d, 5, items)).toEqual([]);
  });

  it("gives nothing when the slide is outside every item", () => {
    const d = deck();
    expect(sectionsFor(d, 99, d.outline as never)).toEqual([]);
  });

  it("is included in the state sent to the phone", () => {
    const d = deck();
    const s = stateFor(d, { index: 3, blackout: false, waiting: false, logo: false, clear: false });
    expect(s.sections.map((x) => x.label)).toEqual(["V1", "C", "V2"]);
    expect(s.items).toHaveLength(2);
  });

  it("sends the lock flag to the phone", () => {
    const d = deck();
    const s = stateFor(d, { index: 0, blackout: false, waiting: false, logo: false, clear: false, locked: true });
    expect(s.locked).toBe(true);
    expect(stateFor(d, { index: 0, blackout: false, waiting: false, logo: false, clear: false }).locked).toBe(false);
  });

  it("falls back to the whole deck when there is no outline", () => {
    const d = { ...deck(), outline: undefined } as unknown as ProjDeck;
    const s = stateFor(d, { index: 0, blackout: false, waiting: false, logo: false, clear: false });
    expect(s.sections.map((x) => x.label)).toEqual(["V1", "C", "V2"]);
  });
});

describe("stateKey", () => {
  const at = { index: 3, blackout: false, waiting: false, logo: false, clear: false, locked: false };
  it("is the same for the same place, and changes with the slide and with every switch", () => {
    expect(stateKey({ ...at })).toBe(stateKey(at));
    const others = [{ index: 4 }, { blackout: true }, { waiting: true }, { logo: true }, { clear: true }, { locked: true }];
    expect(new Set([at, ...others.map((o) => ({ ...at, ...o }))].map(stateKey)).size).toBe(7);
  });
});

describe("command order", () => {
  it("acts only on a number newer than the last one", () => {
    expect(isNewerCommand(101, 100)).toBe(true);
    expect(isNewerCommand(100, 100)).toBe(false);
    expect(isNewerCommand(99, 100)).toBe(false);
  });
});

describe("tap resend", () => {
  const tap = { id: 1, key: "next", sentAt: 1000, resent: false };
  it("waits, then resends once after 1 second, then fails after 3 seconds", () => {
    expect(tapDue(tap, 1500)).toBe("wait");
    expect(tapDue(tap, 2000)).toBe("resend");
    expect(tapDue({ ...tap, resent: true }, 2000)).toBe("wait");
    expect(tapDue({ ...tap, resent: true }, 4000)).toBe("fail");
    expect(tapDue(tap, 4000)).toBe("fail");
  });
});

describe("presenter on another computer", () => {
  it("counts the screen as alive for 6 seconds after its last beat", () => {
    expect(screenAlive(10_000, 5_000)).toBe(true);
    expect(screenAlive(11_000, 5_000)).toBe(false);
    expect(screenAlive(10_000, 0)).toBe(false);   // never heard
  });

  it("matches two orders by title, ignoring spacing and capitals", () => {
    expect(sameOrder([{ title: "Opening Prayer" }, { title: "Hymn 12" }], [{ title: " opening  prayer" }, { title: "HYMN 12" }])).toBe(true);
  });

  it("flags a different order, a different length or a changed item", () => {
    expect(sameOrder([{ title: "A" }, { title: "B" }], [{ title: "B" }, { title: "A" }])).toBe(false);
    expect(sameOrder([{ title: "A" }], [{ title: "A" }, { title: "B" }])).toBe(false);
    expect(sameOrder([{ title: "A" }], [{ title: "C" }])).toBe(false);
  });
});
