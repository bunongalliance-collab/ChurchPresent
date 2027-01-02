import { supabase } from "./supabase";
import { subKind, type Lines, rowsToLines } from "./orderLines";
import { findSongOptions, loadSongOptions, matchSong } from "./recentSongs";
import { buildServiceDeck, parseItems, SERVICE_SIZES, type Resources, type ServiceDeck, type SongData } from "./servicePresentation";
import { birthdayBlock, type BirthdayPerson, type BirthdaysSkip } from "./birthdays";
import { browserMeasure } from "./slides";
import { flatten, type Item, type Settings } from "../pages/Builder";
import { buildOutput } from "../pages/Scripture";
import type { ProjDeck, ProjSlide } from "../pages/Projector";
import type { Row } from "../pages/Program";

// The service's slides, built from the Program's order of worship. Shared by the Service Slides page and the
// Program page (Start service, Print slides), so both build exactly the same deck.

export const SERVICE_BG = "obsidian";
export const SERVICE_FG = "#f5f2ea";
export const SERVICE_FONT = "Cormorant Garamond";

// Text is measured to lay the slides out, so the font has to be there first
export function serviceFontLoaded(): Promise<unknown> {
  if (typeof document === "undefined" || !document.fonts) return Promise.resolve();
  return Promise.all(["400", "700"].map((w) => document.fonts.load(`${w} 40px "${SERVICE_FONT}"`))).catch(() => undefined);
}
const BG = SERVICE_BG;
const FG = SERVICE_FG;
const FONT = SERVICE_FONT;
const SETTINGS: Settings = { font: FONT, perSlide: 4, bg: BG, fg: FG, showLabels: true, removeRepeats: false };

// The parts of a Program that the slides are built from
export interface ProgramSource { church: string; coverKind: string; date: string; leader: string; announcements: string[]; lines?: Lines; rows: Row[]; lang?: "en" | "bn"; slideBetween?: boolean; birthdays?: boolean; birthdaysSkip?: BirthdaysSkip }

export function linesOf(p: ProgramSource): Lines {
  return p.lines ?? rowsToLines(p.rows);
}

// Load what the Program's lines point at: songs (public), recent readings (this browser) and scripture studies (the owner's)
export async function loadServiceResources(lines: Lines): Promise<Resources> {
  // Wait for the font, but never hold the slides back for more than 3 s (the page rebuilds if it arrives later)
  await Promise.race([serviceFontLoaded(), new Promise((done) => setTimeout(done, 3000))]);
  const items = parseItems(lines);
  // Songs typed by hand (or kept from the Program's older format) are matched to a saved song: by "number. title", by number,
  // by title, and, when the song list does not hold it, by asking the database. The whole list is only loaded when needed.
  const typedLabels = [...new Set(items.filter((it) => subKind(it.name) === "song").flatMap((it) => it.subs.filter((s) => !s.line.songId).map((s) => s.text.trim())))];
  const options = typedLabels.length ? await loadSongOptions() : [];
  const resolved = new Map<string, string>();
  for (const label of typedLabels) {
    const id = matchSong(label, options) ?? matchSong(label, await findSongOptions(label));
    if (id) resolved.set(label.toLowerCase(), id);
  }
  const idForLabel = (label: string) => resolved.get(label.trim().toLowerCase());

  const songIds = new Set<string>();
  const readingIds = new Set<string>();
  const studyIds = new Set<string>();
  for (const it of items) {
    for (const sub of it.subs) {
      if (sub.line.readingId) readingIds.add(sub.line.readingId);
      if (sub.line.studyId) studyIds.add(sub.line.studyId);
      if (subKind(it.name) === "song") {
        const id = sub.line.songId ?? idForLabel(sub.text);
        if (id) songIds.add(id);
      }
    }
  }

  // Songs: the saved library (anyone can read it); offline, the copy kept in this browser
  const songs: Record<string, SongData> = {};
  if (songIds.size && supabase) {
    const { data } = await supabase.from("lyric_songs").select("id, title, song_number, lyrics, look").in("id", [...songIds]);
    for (const r of data ?? []) songs[r.id] = { id: r.id, title: r.title ?? "", number: r.song_number ?? "", lyrics: r.lyrics ?? "", look: (r.look ?? {}) as SongData["look"] };
  } else if (songIds.size) {
    try {
      for (const r of JSON.parse(localStorage.getItem("lyricsSongs") || "[]") as { id: string; title?: string; number?: string; lyrics?: string; look?: SongData["look"] }[]) {
        if (songIds.has(r.id)) songs[r.id] = { id: r.id, title: r.title ?? "", number: r.number ?? "", lyrics: r.lyrics ?? "", look: r.look };
      }
    } catch { /* storage blocked */ }
  }

  // Recent readings: the copies the Readings page saved in this browser
  const readings: Record<string, ProjSlide[]> = {};
  try {
    for (const item of JSON.parse(localStorage.getItem("addedReadingsLog") || "[]") as Item[]) {
      if (item.kind === "reading" && readingIds.has(item.id)) readings[item.id] = flatten([item], SETTINGS, 60).slides;
    }
  } catch { /* storage blocked */ }

  // Scripture studies: only the signed-in owner can read them. Built the same way the Builder adds a study.
  const studies: Record<string, ProjSlide[]> = {};
  if (studyIds.size && supabase) {
    const { data } = await supabase.from("scripture_studies").select("id, study_title, data").in("id", [...studyIds]);
    for (const row of data ?? []) {
      const d = row.data as { slides?: unknown[] } & Record<string, unknown>;
      const look = { perSlide: 4, aspect: "16:9", bg: BG, fg: FG, verseNumbers: true, showLabels: false, numColor: "#f2c14e", labelColor: "#f2c14e", ...d, font: FONT };
      const out = buildOutput((d.slides ?? []) as never, look as never);
      if (!out.slides.length) continue;
      const item: Item = {
        kind: "scripture", id: row.id, studyId: row.id, title: row.study_title ?? "",
        slides: out.slides.map((x) => ({ rows: [...x.rows], label: x.label, ref: x.ref, verse: x.verse, fmt: x.fmt, bg: x.bg, fg: x.fg, font: x.font, size: x.size, numColor: x.numColor })),
        numColor: String(look.numColor), labelColor: String(look.labelColor), size: out.size,
      };
      studies[row.id] = flatten([item], SETTINGS, 60).slides;
    }
  }
  return { songs, songIdForLabel: idForLabel, readings, studies };
}



// The whole service's slides and outline for the Program, with the resources already loaded.
// people: the church's birthdays, for a program with the birthday slide on (empty when they can't be read)
export function resultFor(p: ProgramSource, res: Resources, people: BirthdayPerson[] = []): ServiceDeck & { slideBetween: boolean } {
  const built = buildServiceDeck(
    { church: p.church, service: p.coverKind, date: p.date, leader: p.leader, announcements: p.announcements, lines: linesOf(p), lang: p.lang, birthdays: birthdayBlock(p, people) },
    res, { font: FONT, bg: BG, fg: FG, measureFor: browserMeasure },
  );
  return { ...built, slideBetween: p.slideBetween !== false };
}

// The deck the Presenter view, the screen window, the Recorder and Print use
export function toProjDeck(result: ServiceDeck & { slideBetween?: boolean }): ProjDeck {
  return { service: true, font: FONT, size: 60, bg: BG, fg: FG, showLabels: true, sizes: SERVICE_SIZES, slideBetweenItems: result.slideBetween !== false, slides: result.slides,
    outline: result.outline.filter((o) => o.count > 0).map((o) => ({ title: o.detail ? `${o.item}: ${o.detail}` : o.item, first: o.first, count: o.count, item: o.item, detail: o.detail, ...(o.label ? { label: o.label } : {}) })) };
}

// Builds the deck from a Program: loads its songs, readings and studies, then lays out the slides.
// If the resources cannot be loaded, the slides are built without them (the same as the Service Slides page does).
export async function buildProgramDeck(p: ProgramSource, people: BirthdayPerson[] = []): Promise<{ deck: ProjDeck | null; result: ServiceDeck }> {
  const lines = linesOf(p);
  let res: Resources;
  try {
    res = await loadServiceResources(lines);
  } catch {
    res = { songs: {}, songIdForLabel: () => undefined, readings: {}, studies: {} };
  }
  const result = resultFor(p, res, people);
  return { deck: result.slides.length ? toProjDeck(result) : null, result };
}
