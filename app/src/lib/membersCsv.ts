// Reads a church's own member list (CSV) for the Members page: guesses what each column is, reads dates, and marks
// people who are already in the list. Nothing in the file is dropped quietly: what can't be used goes to the notes.
import { MONTHS, splitGroups, toDate, type Profile } from "./members";

export type Field = "" | "name" | "first" | "last" | "phone" | "email" | "birthday" | "joined" | "address" | "status" | "groups" | "household" | "notes";
export const FIELDS: { id: Field; label: string }[] = [
  { id: "", label: "Skip this column" }, { id: "name", label: "Name" }, { id: "first", label: "First name" }, { id: "last", label: "Last name" },
  { id: "phone", label: "Phone" }, { id: "email", label: "Email" }, { id: "birthday", label: "Birthday" }, { id: "joined", label: "Join date" },
  { id: "address", label: "Address" }, { id: "status", label: "Status" }, { id: "groups", label: "Groups" }, { id: "household", label: "Household" },
  { id: "notes", label: "Notes" },
];

// Excel saves CSV as UTF-8, as UTF-16, or in the computer's old code page. For Vietnamese that page is Windows-1258.
export function decodeCsv(bytes: Uint8Array): string {
  const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe;
  let text: string;
  try { text = new TextDecoder(utf16 ? "utf-16le" : "utf-8", { fatal: true }).decode(bytes); }
  catch { text = new TextDecoder("windows-1258").decode(bytes); }
  return text.normalize("NFC");
}

// Rows of cells. Quoted cells may hold commas, line breaks and "" for a quote. Empty rows are left out.
export function parseCsv(text: string): string[][] {
  const first = text.split(/\r?\n/, 1)[0];
  const sep = [",", ";", "\t"].reduce((a, b) => (first.split(b).length > first.split(a).length ? b : a));
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const endCell = () => { row.push(cell.trim()); cell = ""; };
  const endRow = () => { endCell(); if (row.some(Boolean)) rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && !cell.trim()) { cell = ""; quoted = true; }
    else if (c === sep) endCell();
    else if (c === "\n") endRow();
    else if (c !== "\r") cell += c;
  }
  endRow();
  return rows;
}

// Checked in this order, so "Email address" is an email and "Family name" is a last name
const GUESS: [Field, RegExp][] = [
  ["email", /e-?mail/], ["phone", /phone|cell|mobile|\btel/], ["birthday", /birth|\bdob\b|\bbday/], ["joined", /join|since|membership date/],
  ["first", /first|given/], ["last", /last name|surname|family name|^last$/], ["household", /household|family/], ["groups", /group|ministry|\btags?\b|team/],
  ["address", /address|street|city|^state$|\bzip|postal/], ["status", /status|member type/], ["notes", /note|comment|remark/], ["name", /name/],
];
export const guessField = (header: string): Field => GUESS.find(([, re]) => re.test(header.toLowerCase().replace(/_/g, " ").trim()))?.[0] ?? "";

// "3/14/1990", "3/14", "1990-03-14", "March 14, 1990", "14 Mar 1990". Null when it isn't clearly a day.
export function readDate(s: string, dayFirst: boolean, thisYear = new Date().getFullYear()): string | null {
  const t = s.trim().replace(/[T ]\d{1,2}:\d{2}.*$/, "");
  const year = (y?: string) => {
    if (!y) return null;
    if (y.length > 2) return Number(y);
    const n = 2000 + Number(y);
    return n > thisYear ? n - 100 : n;   // '90 is 1990
  };
  const month = (w: string) => (w.length < 3 ? 0 : MONTHS.findIndex((m) => m.toLowerCase().startsWith(w.toLowerCase())) + 1);
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return toDate(Number(m[1]), Number(m[2]), Number(m[3]));
  m = t.match(/^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{4}|\d{2}))?$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    // Written the other way round, but only one reading is possible (25/12)
    const swap = dayFirst ? b > 12 : a > 12;
    return dayFirst !== swap ? toDate(year(m[3]), b, a) : toDate(year(m[3]), a, b);
  }
  m = t.match(/^([a-z]+)\.? (\d{1,2})(?:st|nd|rd|th)?(?:,? +(\d{4}))?$/i);
  if (m) return toDate(year(m[3]), month(m[1]), Number(m[2]));
  m = t.match(/^(\d{1,2})(?:st|nd|rd|th)?[ -]([a-z]+)\.?(?:,?[ -]+(\d{4}|\d{2}))?$/i);
  return m ? toDate(year(m[3]), month(m[2]), Number(m[1])) : null;
}

export type Person = Omit<Profile, "id" | "church_id" | "household_id" | "has_photo">;
export interface ImportRow { person: Person; household: string; notes: string[]; tick: boolean; blocked: boolean }

const digits = (s: string) => s.replace(/\D/g, "").slice(-10);
const same = (a: string, b: string) => !!a && a === b;
const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ").normalize("NFC");

// Letters without their marks, so "Duc" finds "Đức"
const plain = (s: string) => key(s).normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");
const monthDay = (d: string | null) => d?.slice(-5) ?? "";
const noYear = (d: string | null) => !!d?.startsWith("--");

// People in the list with the same name; `sure` when the phone, email or birthday is the same too. The import compares
// exactly. `loose`, for the member form, also matches a name typed without accents and a birthday where one has no year.
export function findTwins<T extends Pick<Person, "name" | "phone" | "email" | "birthday">>(p: Pick<Person, "name" | "phone" | "email" | "birthday">, known: T[], loose = false): { person: T; sure: boolean }[] {
  const name = loose ? plain : key;
  return known.filter((k) => name(k.name) === name(p.name)).map((k) => ({
    person: k,
    sure: same(digits(k.phone), digits(p.phone)) || same(key(k.email), key(p.email)) || same(k.birthday ?? "", p.birthday ?? "")
      || (loose && (noYear(k.birthday) || noYear(p.birthday)) && same(monthDay(k.birthday), monthDay(p.birthday))),
  })).sort((a, b) => Number(b.sure) - Number(a.sure));
}

// The file's people, ready to check. `map` holds one field per column.
export function readPeople(header: string[], rows: string[][], map: Field[], dayFirst: boolean, existing: Profile[]): ImportRow[] {
  const known: Person[] = [...existing];
  return rows.map((r) => {
    const cells = map.map((f, i) => ({ f, head: header[i] ?? "", v: r[i] ?? "" })).filter((c) => c.f && c.v);
    const all = (f: Field) => cells.filter((c) => c.f === f);
    const extra: string[] = [], notes: string[] = [];
    // One value per person: a second one (Home phone beside Cell) is kept in the notes
    const one = (f: Field) => { const [a, ...more] = all(f); extra.push(...more.map((c) => `${c.head}: ${c.v}`)); return a; };
    const date = (f: "birthday" | "joined", label: string) => {
      const c = one(f);
      if (!c) return null;
      const d = readDate(c.v, dayFirst);
      if (d && (f === "birthday" || !d.startsWith("--"))) return d;
      extra.push(`${c.head}: ${c.v}`);
      notes.push(`${label} “${c.v}” goes to notes`);
      return null;
    };
    const name = (one("name")?.v || [...all("first"), ...all("last")].map((c) => c.v).join(" ")).replace(/\s+/g, " ");
    const person: Person = {
      name, status: one("status")?.v || "Member", phone: one("phone")?.v ?? "", email: one("email")?.v ?? "",
      birthday: date("birthday", "Birthday"), joined: date("joined", "Join date"),
      address: all("address").map((c) => c.v).join(", "), groups: splitGroups(all("groups").map((c) => c.v).join(",")), notes: "",
    };
    const household = one("household")?.v ?? "";
    person.notes = [...all("notes").map((c) => c.v), ...extra].join("\n");

    const blocked = !name || name.length > 200;
    if (blocked) notes.unshift(name ? "The name is too long" : "No name, so this row can't be added");
    if (/\p{L}\?|\?\p{L}|\uFFFD/u.test(name)) notes.unshift("Letters were lost in this file. Save it again as “CSV UTF-8”.");
    const twins = blocked ? [] : findTwins(person, known);
    const already = twins.some((k) => k.sure);
    if (already) notes.unshift("Already in the list");
    else if (twins.length) notes.unshift("Someone in the list has the same name");
    if (!blocked) known.push(person);
    return { person, household, notes, tick: !blocked && !already, blocked };
  });
}

// The ticked rows as database rows. People with the same Household value get one household.
export function toProfiles(rows: ImportRow[], churchId: string): Omit<Profile, "id" | "has_photo">[] {
  const ids = new Map<string, string>();
  return rows.map(({ person, household }) => {
    const k = key(household);
    if (k && !ids.has(k)) ids.set(k, crypto.randomUUID());
    return { ...person, church_id: churchId, household_id: ids.get(k) ?? null };
  });
}
