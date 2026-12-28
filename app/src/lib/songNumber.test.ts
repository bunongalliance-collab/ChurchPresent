import { describe, expect, it } from "vitest";
import { HYMN_BOOK_NOTE, nextNumber, numberProblem, songNo, type NumberedSong } from "./songNumber";

const scope = { church: "c1", user: "u1" };
const hymn: NumberedSong = { id: "h100", title: "BAR ĐAH TI GÂP JỄ KĐÔI LĔ", number: "100", owner: null, church: null };
const copy: NumberedSong = { id: "k100", title: "Bar Đah Ti Gâp", number: "100", owner: "u1", church: "c1" };
const silent: NumberedSong = { id: "s", title: "Silent Night", number: "1001", owner: "u1", church: "c1" };
const other: NumberedSong = { id: "o", title: "Theirs", number: "1002", owner: "u9", church: "c2" };
const songs = [copy, hymn, silent, other];
const p = (number: string, more = {}) => numberProblem({ number, songs, scope, ...more });

describe("song numbers", () => {
  it("reads 100, #100 and 0100 as 100, and leaves other text alone", () => {
    expect(["100", " #100", "0100", "A12", "", "12b"].map(songNo)).toEqual([100, 100, 100, null, null, null]);
  });
  it("refuses a hymn's number and names the hymn", () => {
    expect(p("100")).toBe("100 is “Bar Đah Ti Gâp Jễ Kđôi Lĕ” in the hymn book.");
    expect(p("#0100")).toContain("in the hymn book");
  });
  it("keeps 0 to 999 for the hymn book, even with no song list", () => {
    expect(p("700")).toBe(HYMN_BOOK_NOTE);
    expect(p("0")).toBe(HYMN_BOOK_NOTE);
    expect(p("999", { songs: [] })).toBe(HYMN_BOOK_NOTE);
    expect(p("1000", { songs: [] })).toBeNull();
    expect(nextNumber([], scope)).toBe(1000);
  });
  it("refuses a number the church already uses, but not another church's", () => {
    expect(p("1001")).toBe("1001 is already “Silent Night” in your church’s songs.");
    expect(p("1002")).toBeNull();
    expect(nextNumber([...songs, { ...silent, id: "z", number: "1000" }], scope)).toBe(1002);
  });
  it("allows no number and text numbers", () => { expect(p("")).toBeNull(); expect(p("A12")).toBeNull(); });
  it("never checks a song that is already saved", () => {
    expect(p("100", { open: copy, savesOver: true })).toBeNull();
    expect(p("1001", { open: copy, savesOver: true })).toBeNull();
    expect(p("521", { open: hymn, savesOver: true })).toBeNull();
  });
  it("lets a copy keep its number, and checks a number changed on the way", () => {
    expect(p("100", { open: hymn })).toBeNull();
    expect(p("1001", { open: silent })).toBeNull();
    expect(p("1001", { open: hymn })).toContain("Silent Night");
  });
  it("uses the person's own songs without a church, and the whole list without a database", () => {
    const mine = { id: "m", title: "Mine", number: "1001", owner: "u1", church: null };
    expect(numberProblem({ number: "1001", songs: [mine], scope: { church: null, user: "u1" } })).toBe("1001 is already “Mine” in your songs.");
    expect(nextNumber([{ id: "l", title: "L", number: "1000" }], { church: null, user: null, local: true })).toBe(1001);
  });
});
