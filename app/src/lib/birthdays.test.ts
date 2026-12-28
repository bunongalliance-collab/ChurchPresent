import { describe, expect, it } from "vitest";
import { birthdayBlock, rangeWords, weekBirthdays, type BirthdayPerson } from "./birthdays";
import { resultFor, toProjDeck } from "./serviceDeck";
import { captionAt, slideCue } from "./recorder/lowerThird";

const who = (name: string, birthday: string | null, status = "Member"): BirthdayPerson => ({ id: name, name, status, birthday });
const words = (people: BirthdayPerson[], date: string) => weekBirthdays(people, date).map((b) => `${b.name}: ${b.words}`);

describe("weekBirthdays", () => {
  it("takes the service day and the 6 days before it, by day and then name", () => {
    expect(words([who("Late", "2000-12-28"), who("Zoe", "2020-12-27"), who("Ben", "1990-12-27"), who("First", "2017-12-21"), who("Early", "2000-12-20"), who("None", null)], "2026-12-27"))
      .toEqual(["First: December 21 · turned 9", "Ben: December 27 · turns 36", "Zoe: December 27 · turns 6"]);
  });
  it("counts the age in the right year across New Year", () => {
    expect(rangeWords("2027-01-03")).toBe("December 28–January 3");
    expect(words([who("A", "2000-12-31"), who("B", "2000-01-02")], "2027-01-03")).toEqual(["A: December 31 · turned 26", "B: January 2 · turned 27"]);
  });
  it("keeps February 29 on the 28th in a year without one, and shows it once", () => {
    const p = [who("Leap", "2004-02-29")];
    expect(words(p, "2027-02-28")).toEqual(["Leap: February 29 · turns 23"]);
    expect(words(p, "2027-03-07")).toEqual([]);
    expect(words(p, "2028-02-28")).toEqual([]);
    expect(words(p, "2028-03-01")).toEqual(["Leap: February 29 · turned 24"]);
  });
  it("shows no age without a year, in the year of birth or for a year to come, and leaves out Inactive", () => {
    expect(words([who("A", "--12-24"), who("B", "2026-12-24"), who("C", "2030-12-24"), who("D", "1950-12-24", "Inactive"), who("E", "--12-24", "Visitor")], "2026-12-27"))
      .toEqual(["A: December 24", "B: December 24", "C: December 24", "E: December 24"]);
  });
  it("gives nothing for a date that isn't one", () => {
    expect(weekBirthdays([who("A", "--12-24")], "")).toEqual([]);
    expect(rangeWords("")).toBe("");
  });
});

describe("the birthday slide", () => {
  const people = [who("Anna", "2017-12-23"), who("Ben", "--12-24")];
  const res = { songs: {}, songIdForLabel: () => undefined, readings: {}, studies: {} };
  const source = (items: string[], more = {}) => ({ church: "Church", coverKind: "SUNDAY SERVICE", date: "2026-12-27", leader: "", announcements: [], rows: [], lines: { 0: items.map((text, i) => ({ id: `i${i}`, level: 0, text })) }, ...more });
  const order = (items: string[], more: object = { birthdays: true }) => resultFor(source(items, more), res, people).outline.map((o) => o.item);

  it("goes after Announcements, else before the first Closing item, else last", () => {
    expect(order(["Offering & Announcements", "Closing Song"])).toEqual(["Welcome", "Offering & Announcements", "Birthdays", "Closing Song"]);
    expect(order(["Reading", "Closing Song", "Closing Prayer"])).toEqual(["Welcome", "Reading", "Birthdays", "Closing Song", "Closing Prayer"]);
    expect(order(["Reading"])).toEqual(["Welcome", "Reading", "Birthdays"]);
    expect(order([])).toEqual(["Welcome", "Birthdays"]);
  });
  it("changes nothing while it is off, or with no birthdays", () => {
    const before = resultFor(source(["Announcements"]), res);
    expect(resultFor(source(["Announcements"]), res, people)).toEqual(before);
    expect(resultFor(source(["Announcements"], { birthdays: true }), res, [])).toEqual(before);
  });
  it("leaves out unticked people, for that date only", () => {
    const names = (date: string) => birthdayBlock({ date: "2026-12-27", birthdays: true, birthdaysSkip: { date, ids: ["Anna"] } }, people)!.people.map((b) => b.name);
    expect(names("2026-12-27")).toEqual(["Ben"]);
    expect(names("2026-12-20")).toEqual(["Anna", "Ben"]);
  });
  it("puts names on the slide but only the dates in the lower third", () => {
    const deck = toProjDeck(resultFor(source(["Announcements"], { birthdays: true }), res, people));
    const at = deck.outline!.find((o) => o.item === "Birthdays")!.first;
    expect(deck.slides[at].rows).toEqual(["Happy Birthday", "Anna \u00a0December 23 · turned 9", "Ben \u00a0December 24"]);
    expect(captionAt(deck.outline, at, deck.slides.map(slideCue))).toEqual({ title: "Birthdays", subtitle: "December 21–27" });
  });
  it("continues on another slide when there are many, with nobody lost", () => {
    const many = Array.from({ length: 12 }, (_, i) => who(`Person ${String(i).padStart(2, "0")}`, "1990-12-25"));
    const r = resultFor(source(["Announcements"], { birthdays: true }), res, many);
    const e = r.outline.find((o) => o.item === "Birthdays")!;
    expect(e.count).toBe(2);
    const rows = r.slides.slice(e.first, e.first + e.count).flatMap((s) => s.rows ?? []);
    expect(rows.filter((x) => x.startsWith("Person"))).toHaveLength(12);
    expect(rows).toContain("Happy Birthday (continued)");
  });
});
