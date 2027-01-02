// The service presentation: slides built from the Program's order of worship, in the Program's order.
// It reads the Program, songs, readings and scriptures; it stores nothing of its own, so the Program stays the one source.
// Pure functions (no storage or network), so they are easy to test. The page loads the data and passes it in.
import { buildDeck, CHAR_W, LYRIC_BOX_H, LYRIC_BOX_W, LYRIC_PAD_CSS, SLIDE_PAD, SLIDE_W_PT, plainText, visLen, type Measure } from "./slides";
import { STAGES } from "./programPdf";
import { itemLabel, subKind, type Line, type Lines } from "./orderLines";
import type { ProjSlide } from "../pages/Projector";

export interface SongData { id: string; title: string; number: string; lyrics: string; look?: { bg?: string; fg?: string; font?: string; customSize?: number } }
// The week's birthdays (lib/birthdays.ts): the dates for the order and the lower third, the people for the slide only
export interface BirthdayBlock { range: string; people: { name: string; words: string }[] }
export interface ProgramInput { church: string; service: string; date: string; leader: string; announcements: string[]; lines: Lines; lang?: "en" | "bn"; birthdays?: BirthdayBlock }
export interface Resources {
  songs: Record<string, SongData>;                       // saved songs by id
  songIdForLabel: (label: string) => string | undefined; // a song typed by hand, matched to a saved song by "number. title"
  readings: Record<string, ProjSlide[]>;                 // the slides of a recent reading, by its id
  studies: Record<string, ProjSlide[]>;                  // the slides of a saved scripture study, by its id
}
export interface BuildOptions { font: string; bg: string; fg: string; measureFor?: (font: string) => Measure | undefined }
// label: the item name in the program's language, only when it differs from the English name
export interface OutlineEntry { stage: number; item: string; label?: string; detail: string; first: number; count: number; warnings: string[] }
export interface ServiceDeck { slides: ProjSlide[]; outline: OutlineEntry[]; warnings: string[] }

// ---------- Reading the Program's lines ----------
interface Sub { text: string; line: Line; persons: string[] }
interface ProgItem { stage: number; name: string; subs: Sub[]; persons: string[] }

// Item → sub-items (a song, passage or detail) → people. People under no sub-item belong to the item.
export function parseItems(lines: Lines): ProgItem[] {
  const out: ProgItem[] = [];
  STAGES.forEach((_, s) => {
    let item: ProgItem | null = null;
    let sub: Sub | null = null;
    for (const ln of lines[s] ?? []) {
      const text = ln.text.trim();
      if (ln.level === 0) {
        sub = null;
        item = text ? { stage: s, name: text, subs: [], persons: [] } : null;
        if (item) out.push(item);
      } else if (!item) {
        continue;
      } else if (ln.level === 1) {
        sub = text ? { text, line: ln, persons: [] } : null;
        if (sub) item.subs.push(sub);
      } else if (text) {
        (sub ? sub.persons : item.persons).push(text);
      }
    }
  });
  return out;
}

// ---------- Plain slides (title, details, names) ----------
type RowKind = "title" | "detail" | "name";
interface Row { text: string; kind: RowKind; extra?: string }   // extra: more words on the same line, in gold
const fullText = (r: Row) => (r.extra ? `${r.text} \u00a0${r.extra}` : r.text);
const LH = 1.2;
// Each kind of line has its own size, as a share of the slide width. ref is the passage reference, bottom-right.
export const SERVICE_SIZES = { item: 6.2, detail: 3.6, name: 1.6, ref: 1.6 };
const CAT = { title: "item", detail: "detail", name: "name" } as const;
const NAME_COLOR = "#f2c14e"; // the slides' gold

// Slides for a block of rows, centred, each kind of line at its own size. Rows that do not fit on one slide
// continue on more slides, and each keeps the title.
export function textSlides(rows: Row[], o: BuildOptions): ProjSlide[] {
  const measure = o.measureFor?.(o.font);
  const W = LYRIC_BOX_W * 0.985;
  const H = LYRIC_BOX_H;
  const widthOf = (t: string, s: number) => (measure ? measure(plainText(t), s) : visLen(t) * (CHAR_W[o.font] ?? 0.5) * 1.05 * s);
  const ptOf = (r: Row) => (SERVICE_SIZES[CAT[r.kind]] / 100) * SLIDE_W_PT;
  const rowsAt = (t: string, s: number) => {
    let n = 0;
    let cur = "";
    for (const w of t.split(/\s+/).filter(Boolean)) {
      const next = cur ? `${cur} ${w}` : w;
      if (cur && widthOf(next, s) > W) { n++; cur = w; } else cur = next;
    }
    return n + (cur ? 1 : 0) || 1;
  };
  const fits = (rs: Row[]) => rs.reduce((h, r) => h + rowsAt(fullText(r), ptOf(r)) * ptOf(r) * LH, 0) <= H;
  const make = (rs: Row[]): ProjSlide => ({
    label: "",
    rows: rs.map(fullText),
    cats: rs.map((r) => CAT[r.kind]),
    segs: rs.map((r) => [{
      text: r.text,
      f: r.kind === "title" ? { bold: true } : r.kind === "name" ? { bold: false, color: NAME_COLOR } : { bold: false },
    }, ...(r.extra ? [{ text: ` \u00a0${r.extra}`, f: { bold: false, color: NAME_COLOR } }] : [])]),
    lineH: LH, pad: LYRIC_PAD_CSS, align: "center",
  });
  if (fits(rows)) return [make(rows)];
  // Too much for one slide: chunk the body rows, repeating the title
  const head = rows.filter((r) => r.kind === "title");
  const cont = head.map((h) => ({ ...h, text: `${h.text} (continued)` }));
  // A row too tall to sit under the title on its own is cut between words
  const body = rows.filter((r) => r.kind !== "title").flatMap((r) => {
    if (fits([...cont, r])) return [r];
    const parts: Row[] = [];
    let cur = "";
    for (const w of fullText(r).split(/\s+/).filter(Boolean)) {
      const next = cur ? `${cur} ${w}` : w;
      if (cur && !fits([...cont, { text: next, kind: r.kind }])) { parts.push({ text: cur, kind: r.kind }); cur = w; } else cur = next;
    }
    return [...parts, { text: cur, kind: r.kind }];
  });
  const out: ProjSlide[] = [];
  let chunk: Row[] = [];
  const flush = () => {
    if (!chunk.length) return;
    out.push(make([...(out.length ? cont : head), ...chunk]));
    chunk = [];
  };
  for (const r of body) {
    if (chunk.length && !fits([...cont, ...chunk, r])) flush();
    chunk.push(r);
  }
  flush();
  return out.length ? out : [make(rows)];
}

// ---------- Songs ----------
export const songLabel = (number: string, title: string) => `${number ? `${number}. ` : ""}${title}`;

// A song's lyrics as slides, with the Lyric page's rules (70 pt, left-aligned, padded, split at verse boundaries)
function lyricSlides(song: SongData, o: BuildOptions): ProjSlide[] {
  const look = song.look ?? {};
  const deck = buildDeck({
    lyrics: song.lyrics, font: o.font, perSlide: 4, removeRepeats: false, showTitle: false, songTitle: song.title, songNumber: song.number,
    customSize: look.customSize ?? 0, keepLines: true, fill: true, measure: o.measureFor?.(o.font),
  });
  return deck.slides.map((s) => ({
    label: s.label ?? "", rows: [...s], size: s.size, lineH: s.lineH,
    pad: s.left ? LYRIC_PAD_CSS : SLIDE_PAD,
    ...(s.left ? { align: "left" as const, top: true, lyric: true } : {}),
    ...(look.bg ? { bg: look.bg } : {}), ...(look.fg ? { fg: look.fg } : {}),
  }));
}

// A song on its own: its title, then its lyrics (a song added during the service)
export const songSlides = (song: SongData, o: BuildOptions): ProjSlide[] =>
  [...textSlides([{ text: songLabel(song.number, song.title), kind: "title" }], o), ...lyricSlides(song, o)];

function songItemSlides(it: ProgItem, r: Resources, o: BuildOptions, warn: string[], name: string): ProjSlide[] {
  if (!it.subs.length) {
    warn.push("No song chosen yet.");
    return textSlides([{ text: name, kind: "title" }, ...it.persons.map((n): Row => ({ text: n, kind: "name" }))], o);
  }
  const choir = /choir/i.test(it.name) ? name : "";
  const out: ProjSlide[] = [];
  for (const sub of it.subs) {
    const id = sub.line.songId ?? r.songIdForLabel(sub.text);
    const song = id ? r.songs[id] : undefined;
    const names = sub.persons.length ? sub.persons : it.persons;
    const singer = choir && names.length ? `${choir}: ${names.join(" · ")}` : choir || names.join(" · ");
    const title = song ? songLabel(song.number, song.title) : sub.text;
    out.push(...textSlides([{ text: title, kind: "title" }, ...(singer ? [{ text: singer, kind: "name" as const }] : [])], o));
    if (!song) {
      warn.push(sub.line.songId
        ? `"${sub.text}" was chosen, but that saved song is no longer available, so its lyrics are missing. Choose it again in the Program.`
        : `"${sub.text}" does not match a saved song, so its lyrics are missing. Pick it from the list in the Program.`);
    } else if (!song.lyrics.trim()) warn.push(`"${title}" has no lyrics saved.`);
    else out.push(...lyricSlides(song, o));
  }
  return out;
}

// ---------- Scriptures and readings ----------
function passageItemSlides(it: ProgItem, store: Record<string, ProjSlide[]>, idOf: (l: Line) => string | undefined, what: string, o: BuildOptions, warn: string[], name: string): ProjSlide[] {
  if (!it.subs.length) {
    warn.push(`No ${what} chosen yet.`);
    return textSlides([{ text: name, kind: "title" }, ...it.persons.map((n): Row => ({ text: n, kind: "name" }))], o);
  }
  const out: ProjSlide[] = [];
  for (const sub of it.subs) {
    const readers = sub.persons.length ? sub.persons : it.persons;
    out.push(...textSlides([
      { text: name, kind: "title" }, { text: sub.text, kind: "detail" },
      ...readers.map((n): Row => ({ text: `Read by ${n}`, kind: "name" })),
    ], o));
    const id = idOf(sub.line);
    const slides = id ? store[id] : undefined;
    if (slides?.length) out.push(...(what === "reading" ? slides.map((x) => ({ ...x, font: undefined, wrap: true })) : slides));
    else if (id) warn.push(`"${sub.text}" could not be loaded${what === "scripture" ? " (saved scriptures need the owner to be signed in)" : " (it is no longer in the recent readings)"}, so only its title is shown.`);
    else warn.push(`"${sub.text}" was typed, not chosen from the Recent ${what}s list, so only its title is shown.`);
  }
  return out;
}

// ---------- The whole service ----------
export function buildServiceDeck(p: ProgramInput, r: Resources, o: BuildOptions): ServiceDeck {
  const slides: ProjSlide[] = [];
  const outline: OutlineEntry[] = [];
  const warnings: string[] = [];
  const add = (stage: number, item: string, detail: string, made: ProjSlide[], warn: string[]) => {
    const label = itemLabel(item, p.lang ?? "en");
    outline.push({ stage, item, ...(label !== item ? { label } : {}), detail, first: slides.length, count: made.length, warnings: warn });
    slides.push(...made);
    for (const w of warn) warnings.push(`${item}: ${w}`);
  };

  // Opening slide: the church, the service and the date
  let when = p.date;
  try { when = new Date(`${p.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" }).replace(/(\d{1,2},) (\d{4})/, "$1\u00a0$2"); } catch { /* keep the typed date */ }
  const opening: Row[] = [
    { text: p.church || "Order of Worship", kind: "title" },
    ...(p.service ? [{ text: p.service, kind: "detail" as const }] : []),
    ...(when ? [{ text: when, kind: "detail" as const }] : []),
    ...(p.leader.trim() ? [{ text: `Led by ${p.leader.trim()}`, kind: "name" as const }] : []),
  ];
  add(0, "Welcome", when, textSlides(opening, o), []);

  // The week's birthdays: after the first Announcements item, else before the first Closing item, else last
  const items = parseItems(p.lines);
  const bdays = p.birthdays?.people.length ? p.birthdays : null;
  const addBirthdays = (stage: number) => bdays && add(stage, "Birthdays", bdays.range,
    textSlides([{ text: "Happy Birthday", kind: "title" }, ...bdays.people.map((b): Row => ({ text: b.name, extra: b.words, kind: "detail" }))], o), []);
  const after = items.findIndex((it) => /announcement/i.test(it.name));
  const before = after < 0 ? items.findIndex((it) => /^closing\b/i.test(it.name)) : -1;

  for (const [at, it] of items.entries()) {
    if (at === before) addBirthdays(it.stage);
    const warn: string[] = [];
    const kind = subKind(it.name);
    const name = itemLabel(it.name, p.lang ?? "en");
    let made: ProjSlide[];
    if (kind === "song") made = songItemSlides(it, r, o, warn, name);
    else if (kind === "scripture") made = passageItemSlides(it, r.studies, (l) => l.studyId, "scripture", o, warn, name);
    else if (kind === "reading") made = passageItemSlides(it, r.readings, (l) => l.readingId, "reading", o, warn, name);
    else {
      const rows: Row[] = [{ text: name, kind: "title" }];
      for (const sub of it.subs) {
        rows.push({ text: sub.text, kind: "detail" });
        for (const n of sub.persons) rows.push({ text: n, kind: "name" });
      }
      for (const n of it.persons) rows.push({ text: n, kind: "name" });
      made = textSlides(rows, o);
      // The Program's announcements follow the Announcements item
      const notes = p.announcements.map((a) => a.trim()).filter(Boolean);
      if (/announcement/i.test(it.name) && notes.length) made.push(...textSlides([{ text: itemLabel("Announcements", p.lang ?? "en"), kind: "title" }, ...notes.map((n): Row => ({ text: n, kind: "detail" }))], o));
    }
    const detail = it.subs.map((s) => s.text).join(" · ");
    add(it.stage, it.name, detail, made, warn);
    if (at === after) addBirthdays(it.stage);
  }
  if (after < 0 && before < 0) addBirthdays(items.at(-1)?.stage ?? 0);
  return { slides, outline, warnings };
}

// Whether moving from one slide to another crosses into a different order-of-worship item, and which way.
// null inside one item (the change stays instant).
export function isItemBoundary(outline: { first: number; count: number }[], from: number, to: number): "forward" | "back" | null {
  const at = (i: number) => outline.findIndex((e) => i >= e.first && i < e.first + e.count);
  return at(from) === at(to) ? null : to > from ? "forward" : "back";
}
