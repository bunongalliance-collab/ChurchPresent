import { describe, expect, it } from "vitest";
import { mergeSent, type Submission } from "./memberForm";
import { findTwins } from "./membersCsv";
import { makeCode } from "./remote";
import type { Profile } from "./members";

const anna: Profile = { id: "1", church_id: "c", name: "Đức Sample", status: "Elder", phone: "(555) 010-0101", email: "d@example.com", birthday: "--03-14", joined: null, address: "", groups: ["Choir"], household_id: null, has_photo: false, notes: "x" };
const sent = (more: Partial<Submission> = {}): Submission => ({ id: "s", church_id: "c", name: "Duc sample", phone: "", email: "", birthday: null, address: "", status: "Member", family: null, relative_id: null, created_at: "", ...more });

describe("finding someone already in the list", () => {
  it("matches a name typed without accents, only for the form", () => {
    expect(findTwins(sent(), [anna])).toEqual([]);
    expect(findTwins(sent(), [anna], true)).toEqual([{ person: anna, sure: false }]);
  });
  it("is sure with the same phone, email or birthday, also when one birthday has no year", () => {
    for (const more of [{ phone: "5550100101" }, { email: "D@example.com" }, { birthday: "1990-03-14" }]) expect(findTwins(sent(more), [anna], true)[0].sure).toBe(true);
    expect(findTwins(sent({ birthday: "1990-03-14" }), [{ ...anna, birthday: "1960-03-14" }], true)[0].sure).toBe(false);
  });
  it("puts the sure one first and never matches on a shared phone alone", () => {
    const son = { ...anna, id: "2", phone: "", birthday: "2010-01-01" };
    expect(findTwins(sent({ birthday: "--03-14" }), [son, anna], true).map((t) => t.person.id)).toEqual(["1", "2"]);
    expect(findTwins(sent({ name: "Ben Sample", phone: "5550100101" }), [anna], true)).toEqual([]);
  });
});

describe("putting what was sent into the form", () => {
  it("never erases, and keeps the name, status and the list's way of writing", () => {
    const r = mergeSent(sent({ phone: "+1 555 010 0101", birthday: "--03-14" }), anna);
    expect(r).toEqual({ values: { name: "Đức Sample", status: "Elder", phone: "(555) 010-0101", email: "d@example.com", birthday: "--03-14", address: "" }, was: {} });
  });
  it("shows the old value of each change", () => {
    const r = mergeSent(sent({ phone: "5550100177", birthday: "1990-03-14", address: "12 Example St" }), anna);
    expect(r.was).toEqual({ phone: "(555) 010-0101", birthday: "--03-14", address: "" });
    expect(r.values).toMatchObject({ phone: "5550100177", birthday: "1990-03-14", address: "12 Example St" });
  });
  it("keeps the birth year when only the day was sent", () => {
    expect(mergeSent(sent({ birthday: "--03-14" }), { ...anna, birthday: "1990-03-14" }).values.birthday).toBe("1990-03-14");
  });
  it("takes everything for a new person", () => {
    expect(mergeSent(sent({ status: "Visitor", phone: "1" }), null)).toEqual({ values: { name: "Duc sample", status: "Visitor", phone: "1", email: "", birthday: null, address: "" }, was: {} });
  });
});

it("makes codes the database and the form accept", () => {
  for (let i = 0; i < 50; i++) expect(makeCode()).toMatch(/^[A-Z2-9]{8}$/);
});
