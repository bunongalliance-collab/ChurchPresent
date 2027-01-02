import { describe, expect, it } from "vitest";
import { findSongs, hasAdded, insertSong, placeFor, removeSong, stillUnseen, waitingSong, withAdded } from "./addSong";
import { oneCopyEach } from "./serviceSongs";
import { stateFor, slideText } from "./remote";
import type { ProjDeck } from "../pages/Projector";

const song = (id: string, number: string, title: string, lyrics = "[V1]\nLine one\n\n[C]\nChorus line") => ({ id, number, title, lyrics });
const songs = [song("a", "24", "Gâp tâm"), song("b", "245", "Brah Yê-su rŏng"), song("c", "2", "Ơi Brah"), song("d", "1245", "Nau mhe"), song("e", "300", "No words", "")];
const deck: ProjDeck = {
  service: true, font: "Arial", size: 60, bg: "#000", fg: "#fff", showLabels: true,
  slides: ["Welcome", "Opening 1", "Opening 2", "Message"].map((t) => ({ rows: [t] })),
  outline: [{ title: "Welcome", item: "Welcome", first: 0, count: 1 }, { title: "Opening Song: 1. X", item: "Opening Song", detail: "1. X", first: 1, count: 2 }, { title: "Message", item: "Message", first: 3, count: 1 }],
};
const words = (d: ProjDeck) => d.slides.map((_, i) => slideText(d, i));

describe("finding a song", () => {
  const ids = (q: string) => findSongs(songs, q).map((s) => s.id);
  it("by number: the songs that start with it, lowest first", () => {
    expect(ids("24")).toEqual(["a", "b"]);
    expect(ids("245")).toEqual(["b"]);
    expect(ids("9999")).toEqual([]);
  });
  it("by part of the title, without accents, hyphens or order", () => {
    expect(ids("yesu")).toEqual(["b"]);
    expect(ids("brah yesu")).toEqual(["b"]);
    expect(ids("yesu brah")).toEqual(["b"]);
    expect(ids("BRAH")).toEqual(["b", "c"]);
    expect(ids("  ")).toEqual([]);
    expect(ids("!?")).toEqual([]);
  });
  it("shows the first line, and nothing for a song without words", () => {
    expect(findSongs(songs, "24")[0].first).toBe("Line one");
    expect(findSongs(songs, "300")[0].first).toBe("");
  });
  it("gives six at most", () => expect(findSongs(Array.from({ length: 20 }, (_, i) => song(`s${i}`, `5${i}`, "T")), "5")).toHaveLength(6));
});

describe("adding and undoing", () => {
  it("goes after the whole item on the screen, and everything behind it moves up", () => {
    const out = insertSong(deck, placeFor(deck.outline!, 1), songs[1], "k1")!;
    expect(words(out).slice(0, 4)).toEqual(["Welcome", "Opening 1", "Opening 2", "245. Brah Yê-su rŏng"]);
    expect(words(out).at(-1)).toBe("Message");
    const [, , added, message] = out.outline!;
    expect(added).toMatchObject({ title: "Song: 245. Brah Yê-su rŏng", item: "Song", first: 3, added: { song: "b", key: "k1" } });
    expect(message.first).toBe(3 + added.count);
    expect(hasAdded(out)).toBe(true);
    expect(hasAdded(deck)).toBe(false);
  });
  it("songs added one after another keep their order", () => {
    const one = insertSong(deck, placeFor(deck.outline!, 1), songs[1], "k1")!;
    const two = insertSong(one, placeFor(one.outline!, 1), songs[0], "k2")!;
    expect(two.outline!.map((it) => it.added?.key ?? it.item)).toEqual(["Welcome", "Opening Song", "k1", "k2", "Message"]);
    expect(waitingSong(two.outline!, ["k1", "k2"])).toMatchObject({ key: "k2", label: "24. Gâp tâm", after: "245. Brah Yê-su rŏng" });
  });
  it("undo gives back the same slides, and stays on the slide that is shown", () => {
    const one = insertSong(deck, 1, songs[1], "k1")!, last = one.slides.length - 1;
    expect(removeSong(one, "k1", 1)).toEqual({ deck, index: 1 });
    expect(removeSong(one, "k1", last)).toEqual({ deck, index: 3 });
    expect(removeSong(one, "k1", 3)).toBeNull();   // it is on the screen
    expect(removeSong(one, "other", 1)).toBeNull();
  });
  it("a song without words is not added", () => expect(insertSong(deck, 1, songs[4], "k")).toBeNull());
  it("a song waits until it has been on the screen", () => {
    const one = insertSong(deck, 1, songs[1], "k1")!;
    expect(stillUnseen(one.outline!, ["k1", "gone"], 2)).toEqual(["k1"]);
    expect(stillUnseen(one.outline!, ["k1"], 3)).toEqual([]);
  });
  it("another computer's own copy gets the same songs at the same places", () => {
    const one = insertSong(deck, 0, songs[1], "k1")!, two = insertSong(one, 2, songs[0], "k2")!;
    expect(withAdded(deck, two.outline!, songs)).toEqual(two);
    expect(withAdded(deck, two.outline!, [songs[0]])).toBeNull();
  });
});

describe("what the phone is told", () => {
  const at = { index: 1, blackout: false, waiting: false, logo: false, clear: false };
  it("songs can be added to a program's slides only", () => {
    expect(stateFor(deck, at).add).toEqual({ unseen: [] });
    expect(stateFor({ ...deck, service: undefined }, at).add).toBeUndefined();
  });
});

it("one copy of each song: with words first, then the church's own, then the newest", () => {
  const copy = (id: string, church: string, updated: string, lyrics = "x") => ({ id, number: "5", title: "Brah", lyrics, church, updated });
  expect(oneCopyEach([copy("book", "", "2027"), copy("own", "c1", "2026")]).map((s) => s.id)).toEqual(["own"]);
  expect(oneCopyEach([copy("book", "", "2026"), copy("empty", "c1", "2027", " ")]).map((s) => s.id)).toEqual(["book"]);
  expect(oneCopyEach([copy("old", "", "2025"), copy("new", "", "2026")]).map((s) => s.id)).toEqual(["new"]);
});
