import { describe, expect, it } from "vitest";
import { decodeCsv, guessField, parseCsv, readDate, readPeople, toProfiles, type Field } from "./membersCsv";
import { dateWords, initials, toDate, type Profile } from "./members";

const utf8 = (s: string) => new TextEncoder().encode(s);
const anna: Profile = { id: "1", church_id: "c", name: "Anna Sample", status: "Member", phone: "(555) 010-0101", email: "", birthday: null, joined: null, address: "", groups: [], household_id: null, has_photo: false, notes: "" };
const read = (csv: string, existing: Profile[] = [], dayFirst = false) => {
  const [head, ...rows] = parseCsv(csv);
  return readPeople(head, rows, head.map(guessField), dayFirst, existing);
};

describe("reading the file", () => {
  it("keeps quoted commas, quotes and line breaks, and leaves out empty rows", () => {
    expect(parseCsv('Name,Address\r\n"Lee, Ann","1 A St\nCharlotte"\r\n,\r\n"She said ""hi""",x\n'))
      .toEqual([["Name", "Address"], ["Lee, Ann", "1 A St\nCharlotte"], ['She said "hi"', "x"]]);
  });
  it("reads files split by semicolons or tabs", () => {
    expect(parseCsv("Name;Phone\nA;1")[1]).toEqual(["A", "1"]);
    expect(parseCsv("Name\tPhone\nA\t1")[1]).toEqual(["A", "1"]);
  });
  it("keeps Vietnamese and Bunong marks from UTF-8, UTF-16 and old Excel files", () => {
    expect(decodeCsv(utf8("\uFEFFĐức Ngơi, Mpôl"))).toBe("Đức Ngơi, Mpôl");
    const u16 = new Uint8Array([0xff, 0xfe, ...[..."Hạnh"].flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])]);
    expect(decodeCsv(u16)).toBe("Hạnh");
    expect(decodeCsv(new Uint8Array([0xd0, 0xfd, 0xec, 0x63]))).toBe("Đức"); // Đ, ư, combining acute, c
  });
});

describe("guessing columns", () => {
  it.each<[string, Field]>([["Full Name", "name"], ["First Name", "first"], ["Family Name", "last"], ["Family", "household"], ["Cell", "phone"], ["Email Address", "email"],
    ["DOB", "birthday"], ["Member Since", "joined"], ["Street", "address"], ["zip_code", "address"], ["Ministry", "groups"], ["T-shirt", ""]])("%s", (h, f) => expect(guessField(h)).toBe(f));
});

describe("dates", () => {
  it.each([["3/14/1990", "1990-03-14"], ["3/14", "--03-14"], ["3/14/90", "1990-03-14"], ["3/14/05", "2005-03-14"], ["25/12/1980", "1980-12-25"], ["1990-3-4", "1990-03-04"],
    ["1990-03-14 00:00:00", "1990-03-14"], ["March 14, 1990", "1990-03-14"], ["14 Mar 1990", "1990-03-14"], ["14-Mar-90", "1990-03-14"], ["Dec 3", "--12-03"], ["2/29", "--02-29"],
    ["2/30/1990", null], ["2/29/1990", null], ["spring 1960", null], ["1960", null], ["13/13/1990", null], ["", null]])("%s", (s, want) => expect(readDate(s, false, 2026)).toBe(want));
  it("reads day first when asked", () => {
    expect(readDate("3/4/1990", true)).toBe("1990-04-03");
    expect(readDate("12/25/1990", true)).toBe("1990-12-25");
  });
  it("shows dates in words", () => {
    expect(dateWords("1990-03-14")).toBe("March 14, 1990");
    expect(dateWords("--03-04")).toBe("March 4");
    expect(toDate(null, 4, 31)).toBeNull();
  });
});

describe("the people in the file", () => {
  it("joins first and last names and address parts, and splits groups", () => {
    const [r] = read("First,Last,Street,City,Groups\nĐức,Example,1 A St,Charlotte,\"Choir, Youth\"");
    expect(r.person).toMatchObject({ name: "Đức Example", address: "1 A St, Charlotte", groups: ["Choir", "Youth"], status: "Member" });
    expect(r.tick).toBe(true);
  });
  it("keeps a second phone and unreadable dates in the notes", () => {
    const [r] = read("Name,Cell,Home phone,Birthday,Joined\nBen,111,222,spring 1960,3/14");
    expect(r.person).toMatchObject({ phone: "111", birthday: null, joined: null });
    expect(r.person.notes.split("\n").sort()).toEqual(["Birthday: spring 1960", "Home phone: 222", "Joined: 3/14"]);
    expect(r.notes).toHaveLength(2);
  });
  it("unticks someone already in the list or twice in the file, but not a namesake", () => {
    const rows = read("Name,Phone\nanna  sample,555-010-0101\nAnna Sample,555-010-0199\nBen,7\nBen,7\n,5", [anna]);
    expect(rows.map((r) => r.tick)).toEqual([false, true, true, false, false]);
    expect(rows[1].notes).toEqual(["Someone in the list has the same name"]);
    expect(rows[4].blocked).toBe(true);
  });
  it("warns when the file lost its accents", () => {
    expect(read("Name\nNguy?n")[0].notes[0]).toMatch(/CSV UTF-8/);
  });
  it("gives people with the same household one id, and others none", () => {
    const p = toProfiles(read("Name,Household\nA,Lee\nB, lee\nC,\nD,Tan"), "c");
    expect(p[0].household_id).toBe(p[1].household_id);
    expect(p[0].household_id).toBeTruthy();
    expect(p[2].household_id).toBeNull();
    expect(p[3].household_id).not.toBe(p[0].household_id);
  });
  it("makes initials", () => expect([initials("Đức an Example"), initials("")]).toEqual(["ĐA", "?"]));
});
