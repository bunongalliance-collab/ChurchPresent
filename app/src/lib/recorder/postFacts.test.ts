import { describe, expect, it } from "vitest";
import { clockAt, deckService, joinService, postFacts, programService, shownNow, timedItems, videoList, type ShownAt } from "./postFacts";

const outline = [
  { title: "Welcome: Sunday", item: "Welcome", detail: "Sunday, December 27, 2026", first: 0, count: 1 },
  { title: "Hymn: 45. Amazing Grace", item: "Hymn", detail: "45. Amazing Grace", first: 1, count: 2 },
  { title: "Today's Verse: John 3:16", item: "Today's Verse", detail: "John 3:16", first: 3, count: 1 },
  { title: "Announcements: Hospital visit", item: "Announcements", detail: "Hospital visit", label: "Nau", first: 4, count: 1 },
  { title: "Sermon: Faith in the Storm", item: "Sermon", detail: "Faith in the Storm", first: 5, count: 1 },
];
const cues = [
  {}, { label: "V1", text: "Amazing grace! How sweet the sound" }, { label: "C", text: "My chains are gone, I've been set free" },
  { ref: "John 3:16", read: true, text: "For God so loved the world, that he gave his only Son." }, { text: "Hospital visit" },
  { text: "Sermon Faith in the Storm Pastor Jordan Lee" },
];
const at = (index: number | null, typed: { title: string; subtitle: string } | null = null) => shownNow({ outline, cues, index, typed });

describe("what is showing", () => {
  it("a chorus gives the song's title, a verse being read its reference", () => {
    expect(at(2)).toEqual({ item: "Hymn", detail: "45. Amazing Grace", name: "" });
    expect(at(3)).toEqual({ item: "Today's Verse", detail: "John 3:16", name: "" });
  });
  it("lyrics or a verse typed by hand are matched to their slide", () => {
    expect(at(5, { title: "How sweet the sound", subtitle: "" }).detail).toBe("45. Amazing Grace");
    expect(at(null, { title: "For God so loved the world, that he gave", subtitle: "" }).detail).toBe("John 3:16");
    expect(at(null, { title: "my chains are gone; I’ve been set free", subtitle: "" }).detail).toBe("45. Amazing Grace");
  });
  it("a typed name stays a name, even when it is on the sermon's slide; long unknown text is left out", () => {
    expect(at(5, { title: "Pastor Jordan Lee", subtitle: "" })).toEqual({ item: "Sermon", detail: "Faith in the Storm", name: "Pastor Jordan Lee" });
    expect(at(null, { title: "Mary Tan", subtitle: "Guest speaker" }).name).toBe("Mary Tan, Guest speaker");
    expect(at(null, { title: "one two three four five six seven eight nine", subtitle: "" })).toEqual({ item: "", detail: "", name: "" });
  });
  it("announcements, birthdays and prayers are never kept, in any language of the order", () => {
    const none = { item: "", detail: "", name: "" };
    expect(at(4)).toEqual(none);
    expect(at(5, { title: "Pray for Mary", subtitle: "" })).toEqual(none);
    expect(shownNow({ outline: [{ title: "Prayer: Mary", first: 0, count: 1 }], index: 0, typed: null })).toEqual(none);
  });
  it("older decks have only a joined title; no presentation gives nothing", () => {
    expect(shownNow({ outline: [{ title: "Song: Holy", first: 0, count: 1 }], index: 0, typed: null })).toEqual({ item: "Song", detail: "Holy", name: "" });
    expect(shownNow({ index: null, typed: null }).item).toBe("");
    expect(at(0).detail).toBe("");
  });
});

describe("the list with times", () => {
  const s = (sec: number, item: string, detail = "", name = ""): ShownAt => ({ sec, item, detail, name });
  it("joins repeats, drops slips, and adds the names shown during an item", () => {
    const items = timedItems([s(0, ""), s(130, "Hymn", "Holy"), s(300, "Sermon", "Faith"), s(310, "Hymn", "Holy"), s(320, "Sermon", "Faith", "Jordan Lee"), s(360, "Sermon", "Faith"), s(3700, "Closing"), s(3705, "")], 3800);
    expect(videoList(items)).toBe("In this video:\n2:10 Hymn: Holy\n5:00 Sermon: Faith, Jordan Lee");
  });
  it("counts the last item to the end, and gives no list when nothing was shown", () => {
    expect(timedItems([s(0, "Sermon")], 20)).toHaveLength(1);
    expect(timedItems([s(0, "Sermon")], 10)).toHaveLength(0);
    expect(videoList([])).toBe("");
  });
  it("slides changed after Stop are not in the video", () => {
    expect(videoList(timedItems([s(0, "Sermon"), s(130, "Hymn", "Holy"), s(170, "Closing")], 100))).toBe("In this video:\n0:00 Sermon");
  });
  it("writes hours the way Facebook does", () => {
    expect([clockAt(0), clockAt(65.9), clockAt(3725)]).toEqual(["0:00", "1:05", "1:02:05"]);
  });
});

describe("the facts for the AI", () => {
  const o = { church: "Test", date: "27 December 2026", day: "2026-12-27", sermon: "Faith", items: [{ text: "Hymn: Holy" }], named: false, program: { date: "2026-12-27", reference: "John 3:16", text: "For God so\nloved the world", pastor: "Jordan Lee" } };
  it("the Program gives Today's Verse, and the pastor when the video showed no name", () => {
    expect(postFacts(o)).toMatchObject({ passage: "John 3:16", verse: "For God so loved the world", pastor: "Jordan Lee" });
    expect(postFacts({ ...o, named: true, items: [{ text: "Today's Verse: Mark 4:39" }] })).toMatchObject({ passage: "John 3:16", pastor: "" });
  });
  it("another week's Program is never used", () => {
    expect(postFacts({ ...o, program: { ...o.program, date: "2026-12-20" } })).toMatchObject({ passage: "", verse: "", pastor: "" });
    expect(postFacts({ ...o, program: undefined }).pastor).toBe("");
  });
});

describe("the whole service", () => {
  const line = (level: number, text: string) => ({ id: text, level, text });
  const lines = { 0: [line(0, "Opening Prayer"), line(1, "Mary Tan")], 1: [line(0, "Program Leader"), line(1, "Sam Lee"), line(0, "Opening Song"), line(1, "45. Amazing Grace"), line(2, "Ann Ray"), line(1, "12. Holy, Holy"), line(0, "Reading"), line(0, "Message"), line(1, "Faith in the Storm"), line(2, "Jordan Lee")] };
  it("every song, reading and the sermon title, with the words on the slides; no notices", () => {
    expect(deckService(outline, cues)).toEqual([
      { item: "Hymn", detail: "45. Amazing Grace", words: "Amazing grace! How sweet the sound My chains are gone, I've been set free" },
      { item: "Today's Verse", detail: "John 3:16", words: "For God so loved the world, that he gave his only Son." },
      { item: "Sermon", detail: "Faith in the Storm", words: "" },
    ]);
  });
  it("a repeated chorus counts once; a song on its own needs no order; plain slides are left out", () => {
    const c = [{ label: "V1", text: "One" }, { label: "C", text: "Two" }, { label: "C", text: "Two" }, { text: "Call Mary" }];
    expect(deckService(undefined, c)).toEqual([{ item: "", detail: "", words: "One Two" }]);
    expect(deckService([{ title: "Holy", first: 0, count: 3 }, { title: "News", first: 3, count: 1 }], c)).toEqual([{ item: "Holy", detail: "", words: "One Two" }]);
    expect(deckService(undefined, undefined)).toEqual([]);
  });
  it("the Program gives names of songs and the sermon, never people, prayers or empty items", () => {
    expect(programService(lines)).toEqual([{ item: "Opening Song", detail: "45. Amazing Grace · 12. Holy, Holy", words: "" }, { item: "Message", detail: "Faith in the Storm", words: "" }]);
    expect(programService(undefined)).toEqual([]);
  });
  it("two presentations and the Program are joined, each song once", () => {
    const a = { item: "Amazing Grace", detail: "", words: "Amazing grace" }, b = { item: "Hymn", detail: "45. Amazing Grace", words: "" }, c = { item: "", detail: "", words: "Holy" };
    expect(joinService([a], [b, c, c])).toEqual([a, c]);
  });
  it("the sermon title is used when none is typed, and a long service keeps a part of every song", () => {
    const o = { church: "T", date: "d", day: "2026-12-27", items: [], named: false, program: null };
    const service = [...Array.from({ length: 20 }, (_, i) => ({ item: "Song", detail: `S${i}`, words: "lời ".repeat(500) })), { item: "Message", detail: "Faith · Part 2", words: "" }];
    expect(postFacts({ ...o, sermon: "", service }).sermon).toBe("Faith");
    const f = postFacts({ ...o, sermon: "Typed", service });
    expect(f.sermon).toBe("Typed");
    expect(f.service).toHaveLength(21);
    expect(f.service.reduce((n, s) => n + s.words.length, 0)).toBeLessThanOrEqual(6000);
    expect(Math.min(...f.service.slice(0, 20).map((s) => s.words.length))).toBeGreaterThan(250);
    expect(JSON.stringify(f).length).toBeLessThan(20_000);
  });
});
