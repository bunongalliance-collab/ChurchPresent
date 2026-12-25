// The Order of Worship as typed lines (item, sub-item, nested item), and how they become PDF rows.
// Used by the Program page (OrderTable), the PDF, publishing and Service Slides.
import { STAGES } from "./programPdf";
import type { Row } from "../pages/Program";

// A sub-item chosen from a Recent list is linked to what it came from: songId (a saved song), readingId (a recent reading)
// or studyId (a saved scripture study)
export interface Line { id: string; level: number; text: string; songId?: string; readingId?: string; studyId?: string }
export type LinkKind = "song" | "reading" | "scripture";
export const linkOf = (ln: Line): { kind: LinkKind; id: string } | null =>
  ln.songId ? { kind: "song", id: ln.songId } : ln.readingId ? { kind: "reading", id: ln.readingId } : ln.studyId ? { kind: "scripture", id: ln.studyId } : null;
export type Lines = Record<number, Line[]>;

// The item names in the order the bulletin runs them. The app reads some of these names (Today's Verse, Sok Nh'hor),
// so those keep their names.
export const ITEMS = [
  "Prayer Requests", "Opening Prayer", "Program Leader", "Welcome", "Opening Song", "Songs of Praise", "Today's Verse",
  "Children Choir", "Youth Choir", "Offering", "Sok Nh'hor", "Prayer for the Offering", "Reading",
  "Pray based on Today's Lesson", "Closing Song", "Closing Prayer", "Response & Prayer", "Announcements",
];
// Saved orders from the five-stage version: Mid-service becomes Program; Sharing the Word and Closing join Message;
// Fellowship becomes Announcements. Used when a saved order is opened.
export const STAGE_MIGRATE = [0, 1, 2, 2, 3];
export function normalizeLines(lines: Lines | undefined): Lines | undefined {
  // Orders saved before this change always have a stage "4" (Fellowship); the four-section orders never do
  if (!lines || !("4" in (lines as object))) return lines;
  const old = lines as unknown as Record<string, Line[]>;
  return { 0: old["0"] ?? [], 1: old["1"] ?? [], 2: [...(old["2"] ?? []), ...(old["3"] ?? [])], 3: old["4"] ?? [] };
}
// The Bunong term for each item and stage, as the church's bulletin uses it. Shown beside the English in the builder only:
// it is not saved in the order and not printed.
export const ITEM_BUNONG: Record<string, string> = {
  "Prayer Requests": "Kơl Mbơh Sơm",
  "Program Leader": "Leo Prôgram",
  "Welcome": "Kuh Mbah Le R'ngôch",
  "Opening Song": "Mprơ Lăp Rbun",
  "Opening Prayer": "Mbơh Sơm Lăp R'bun",
  "Songs of Praise": "Mprơ Yơk Mbah",
  "Children Choir": "Phung Kon Se Mprơ",
  "Youth Choir": "Phung Kâp Mprơ",
  "Prayer for the Offering": "Mbơh Sơm Nh'hơr",
  "Offering": "Sŏk Nh'hơr",
  "Announcements": "Nau Mbơh",
  "Today's Verse": "N'kô Trong",
  "Reading": "Trong Răk",
  "Pray based on Today's Lesson": "Mbơh Sơm Ting Trong Tơm",
  "Prayer Message": "Mbơh Sơm Tỉng Nau Nti",
  "Closing Song": "Mprơ Lôch Rbun",
  "Closing Prayer": "Mbơh Sơm Lôch Rbun",
};
// A custom item, or one with no Bunong name yet, stays in English
export const hasBunong = (item: string): boolean => typeof ITEM_BUNONG[item] === "string" && ITEM_BUNONG[item] !== "";
export const itemLabel = (item: string, lang: "en" | "bn"): string => (lang === "bn" && hasBunong(item) ? ITEM_BUNONG[item] : item);
export const STAGE_BUNONG = [
  " ",
  " ",
  " ",
  " ",
];
export const emptyLines = (): Lines => Object.fromEntries(STAGES.map((_, s) => [s, [] as Line[]]));

// The default order of worship for a new Sunday: the four sections and their items, with no names, songs or passages yet
export const DEFAULT_ORDER: [number, string[]][] = [
  [0, ["Prayer Requests", "Opening Prayer"]],
  [1, ["Program Leader", "Welcome", "Opening Song", "Reading", "Children Choir", "Youth Choir", "Offering", "Prayer for the Offering"]],
  [2, ["Today's Verse", "Pray based on Today's Lesson", "Closing Song", "Closing Prayer"]],
  [3, ["Announcements"]],
];
// The items of the earlier default order. A saved order that still has only these, with nothing typed under them,
// is moved to the current default when it is opened.
const OLD_DEFAULT_NAMES = new Set([
  "Prelude", "Welcome & Call to Worship", "Opening Song", "Opening Prayer", "Songs of Praise", "Children Choir", "Youth Choir",
  "Scripture Reading", "Reading", "Message", "Response & Prayer", "Prayer for the Offering", "Offering & Announcements",
  "Sok Nh'hor", "Closing Song", "Closing Prayer",
]);
export function isUntouchedOldDefault(lines: Lines): boolean {
  const all = Object.values(lines).flat();
  return all.length > 0 && all.every((l) => l.level === 0 && OLD_DEFAULT_NAMES.has(l.text));
}
export function defaultLines(): Lines {
  const out = emptyLines();
  for (const [s, items] of DEFAULT_ORDER) out[s] = items.map((text) => ({ id: Math.random().toString(36).slice(2, 9), level: 0, text }));
  return out;
}

// Drag helpers. An item moves with its sub-items and their people; a sub-item moves with its people.
// The line that owns line i: its item for a sub-item, its sub-item for a person (itself for an item).
export function ownerOf(list: Line[], i: number): number {
  const target = list[i].level - 1;
  let k = i;
  while (k > 0 && list[k].level > target && target >= 0) k--;
  return k;
}
// The first line after a group: the next line at the same or a higher level
export function groupEnd(list: Line[], start: number): number {
  let j = start + 1;
  while (j < list.length && list[j].level > list[start].level) j++;
  return j;
}
// The block a line moves with: an item and its sub-items, a sub-item and its people, or a person alone
export function blockOf(list: Line[], i: number): [number, number] {
  return [i, groupEnd(list, i)];
}

// What kind of sub-item an item takes: songs, passages, or free text
export function subKind(item: string): "song" | "scripture" | "reading" | "text" {
  if (/scripture|today'?s verse/i.test(item)) return "scripture";  // "Scripture Reading" kept for saved orders; "Today's Verse" is the current name
  if (/^reading$/i.test(item.trim())) return "reading";
  if (/song|praise|choir/i.test(item)) return "song";
  return "text";
}

// Lines → rows for the PDF builder: item line, then its sub-items and nested sub-items beneath it
export function toRows(lines: Lines, passages: Record<string, string>): Row[] {
  const rows: Row[] = [];
  STAGES.forEach((_, s) => {
    let cur: Row | null = null;
    (lines[s] ?? []).forEach((ln) => {
      const text = ln.text.trim();
      if (!text) return;
      if (ln.level === 0 || !cur) {
        cur = { id: ln.id, item: text, kind: "custom", detail: "", led: "", text: "", names: [], stage: s, lines: [] };
        rows.push(cur);
        return;
      }
      cur.lines = [...(cur.lines ?? []), { text, level: ln.level }];
    });
  });
  rows.forEach((r) => {
    if (subKind(r.item) === "scripture" && r.lines?.length) {
      r.kind = "scripture";
      r.ref = r.lines[0].text;
      r.text = passages[r.ref] ?? "";
    }
  });
  return rows;
}

// Program rows (the older editor's format) → lines, so existing services keep their order when they open here
export function rowsToLines(rows: Row[]): Lines {
  const out: Lines = emptyLines();
  const id = () => Math.random().toString(36).slice(2, 9);
  for (const r of rows) {
    if (!r.item.trim()) continue;
    const s = Math.min(Math.max(r.stage ?? 0, 0), STAGES.length - 1);
    out[s].push({ id: id(), level: 0, text: r.item });
    if (r.kind === "scripture" && r.detail.trim()) out[s].push({ id: id(), level: 1, text: r.detail.trim() });
    else if (r.detail.trim()) out[s].push({ id: id(), level: 1, text: r.detail.trim() });
    if (r.led.trim()) out[s].push({ id: id(), level: 2, text: r.led.trim() });
    for (const n of r.names.filter((x) => x.trim())) out[s].push({ id: id(), level: 2, text: n.trim() });
  }
  return out;
}

// The Program's saved draft (the Program page stores it here)
export const PROGRAM_DRAFT_KEY = "serviceProgramDraft5";

// Everything chosen from the Recent lists in the Program, in service order: songs, readings and scriptures, once each
export function linksFromLines(lines: Lines | undefined): { kind: LinkKind; id: string }[] {
  const out: { kind: LinkKind; id: string }[] = [];
  STAGES.forEach((_, s) => {
    for (const ln of lines?.[s] ?? []) {
      const link = ln.level === 1 ? linkOf(ln) : null;
      if (link && !out.some((x) => x.kind === link.kind && x.id === link.id)) out.push(link);
    }
  });
  return out;
}
export const songIdsFromLines = (lines: Lines | undefined): string[] => linksFromLines(lines).filter((x) => x.kind === "song").map((x) => x.id);
export function programLinks(): { kind: LinkKind; id: string }[] {
  try {
    const d = JSON.parse(localStorage.getItem(PROGRAM_DRAFT_KEY) || "null") as { lines?: Lines } | null;
    return linksFromLines(d?.lines);
  } catch { return []; }
}
