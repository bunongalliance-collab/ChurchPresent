import { describe, expect, it } from "vitest";
import { isOldNews, deckName, sameOrder, screenAlive, screenTime, sectionsFor, stateFor, stateKey, TAP_RESEND_LAN_MS, TAP_RESEND_MS, TapBook, tapDue } from "./remote";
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

describe("taps", () => {
  const tap = { id: 5, key: "next", pressedAt: 1000, sentAt: 0 };

  it("are used once, however often and by whichever way they come", () => {
    const b = new TapBook();
    expect(b.judge("a", 100, 0, 10)).toBe("new");
    expect(b.judge("a", 100, 0, 10)).toBe("done");
    expect(b.judge("a", 101, 0, 10)).toBe("new");
    expect(b.judge("a", 100, 0, 10)).toBe("done");   // a copy of an earlier one
  });

  it("never count as done when they were not used", () => {
    const b = new TapBook();
    expect(b.judge("a", 101, 0, 10)).toBe("new");
    expect(b.judge("a", 100, 0, 10)).toBe("late");   // the lost first tap arrives after the second
    expect(b.judge("b", 100, 0, 10)).toBe("new");    // another phone, another clock
    expect(b.judge("a", 102, 5000, 8001)).toBe("late");   // pressed more than 3 seconds ago
    expect(b.judge("a", 103, 5000, 8000)).toBe("new");
    expect(b.judge("a", 104, undefined, 99999)).toBe("new");   // an older page sends no time
  });

  it("are sent at once, again when there is no answer, and given up after 3 seconds", () => {
    expect(tapDue(tap, 1000, TAP_RESEND_MS)).toBe("send");
    const sent = { ...tap, sentAt: 1000 };
    expect(tapDue(sent, 1299, TAP_RESEND_LAN_MS)).toBe("wait");
    expect(tapDue(sent, 1300, TAP_RESEND_LAN_MS)).toBe("send");
    expect(tapDue(sent, 1300, TAP_RESEND_MS)).toBe("wait");
    expect(tapDue(sent, 2000, TAP_RESEND_MS)).toBe("send");
    expect(tapDue({ ...tap, sentAt: 3900 }, 4000, TAP_RESEND_MS)).toBe("fail");
    expect(tapDue(tap, 4000, TAP_RESEND_MS)).toBe("fail");   // it waited in line too long
  });

  it("carry the moment of the press in the screen's own time", () => {
    expect(screenTime({ screen: 50_000, here: 900 }, 1000)).toBe(50_100);   // the phone's clock is far behind
  });
});

describe("deckName", () => {
  it("changes when a word changes, and only then", () => {
    const a = { slides: [{ rows: ["a"] }] } as never, b = { slides: [{ rows: ["b"] }] } as never;
    expect(deckName(a)).toBe(deckName(structuredClone(a)));
    expect(deckName(a)).not.toBe(deckName(b));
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

describe("the same news by two ways", () => {
  it("leaves out an older slide that comes by the slower way, and not the news after the clock was set back", () => {
    expect(isOldNews(0, 5000)).toBe(false);
    expect(isOldNews(5000, 4900)).toBe(true);
    expect(isOldNews(5000, 5000)).toBe(false);
    expect(isOldNews(3_600_000, 5000)).toBe(false);
    expect(isOldNews(5000, undefined)).toBe(false);
  });
});
