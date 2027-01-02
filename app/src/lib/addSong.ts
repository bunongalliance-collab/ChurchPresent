// Adding a song to the service that is running: finding it, putting its slides in, and taking them out again. Only the
// slides on the screen change. The program, the brochure and Nau Mpro keep what was planned.
import { fold, toSections } from "../reader/lyrics";
import type { DeckItem, ProjDeck } from "../pages/Projector";
import { songLabel, songSlides, type SongData } from "./servicePresentation";
import { browserMeasure } from "./slides";

export interface SongHit { id: string; number: string; title: string; first: string }   // first: "" when it has no words
// The screen window's answer to what was typed. songs: does the church computer have the list?
export interface Found { q: string; songs: "ready" | "loading" | "none"; hits: SongHit[] }
// What the picker and the note use, on every kind of remote. unseen: the added songs that were not on the screen yet
export interface AddLink { unseen: string[]; found: Found | null; find: (q: string) => void; add: (song: string) => void; undo: (key: string) => void }

const MAX_HITS = 6;
const plain = (s: string) => fold(s).replace(/[^\p{L}\p{N} ]/gu, "");
const squash = (s: string) => plain(s).replace(/ /g, "");

// A number finds the songs that start with it, the exact one first. Anything else finds titles that hold every word,
// without accents, spaces or hyphens ("yesu" finds "Yê-su").
export function findSongs(songs: SongData[], typed: string): SongHit[] {
  const q = plain(typed).trim();
  if (!q) return [];
  const found = /^\d+$/.test(q)
    ? songs.filter((s) => s.number.trim().startsWith(q)).sort((a, b) => parseInt(a.number, 10) - parseInt(b.number, 10))
    : songs.filter((s) => { const title = squash(s.title); return q.split(" ").every((w) => title.includes(w)); })
      .sort((a, b) => Number(squash(b.title).startsWith(squash(q))) - Number(squash(a.title).startsWith(squash(q))));
  return found.slice(0, MAX_HITS).map((s) => ({ id: s.id, number: s.number, title: s.title, first: toSections(s.lyrics)[0]?.lines[0] ?? "" }));
}

export const itemName = (it: DeckItem | undefined) => (it ? (it.added ? it.detail : it.item) || it.title : "this item");

// The item a new song goes after: the one on the screen, or the last of the songs already added behind it, so songs
// added one after another keep their order
export function placeFor(items: DeckItem[], index: number): number {
  let at = Math.max(0, items.findIndex((it) => index >= it.first && index < it.first + it.count));
  while (items[at + 1]?.added) at++;
  return at;
}

// The newest added song that was not on the screen yet: the one that Show now and Undo are about
export function waitingSong(items: DeckItem[], unseen: string[]) {
  const key = unseen.at(-1), i = key ? items.findIndex((it) => it.added?.key === key) : -1;
  return i < 0 ? null : { key: key!, first: items[i].first, label: itemName(items[i]), after: itemName(items[i - 1]) };
}
// The added songs that still wait, for the slide on the screen now
export const stillUnseen = (items: DeckItem[], unseen: string[], index: number) =>
  unseen.filter((key) => items.some((it) => it.added?.key === key && !(index >= it.first && index < it.first + it.count)));

// Puts a song's slides behind item `at`. null: the song has no words.
export function insertSong(deck: ProjDeck, at: number, song: SongData, key: string): ProjDeck | null {
  const items = deck.outline ?? [], before = items[at];
  if (!before || !song.lyrics.trim()) return null;
  const first = before.first + before.count;
  const slides = songSlides(song, { font: deck.font, bg: deck.bg, fg: deck.fg, measureFor: browserMeasure });
  const detail = songLabel(song.number, song.title);
  const item: DeckItem = { title: `Song: ${detail}`, first, count: slides.length, item: "Song", detail, added: { song: song.id, key } };
  return {
    ...deck,
    slides: [...deck.slides.slice(0, first), ...slides, ...deck.slides.slice(first)],
    outline: [...items.slice(0, at + 1), item, ...items.slice(at + 1).map((it) => ({ ...it, first: it.first + slides.length }))],
  };
}

// Takes an added song out again. index: where the screen is, and where it is then, on the same slide.
export function removeSong(deck: ProjDeck, key: string, index: number): { deck: ProjDeck; index: number } | null {
  const items = deck.outline ?? [], gone = items.find((it) => it.added?.key === key);
  if (!gone || (index >= gone.first && index < gone.first + gone.count)) return null;
  const end = gone.first + gone.count;
  return {
    deck: {
      ...deck,
      slides: [...deck.slides.slice(0, gone.first), ...deck.slides.slice(end)],
      outline: items.filter((it) => it !== gone).map((it) => (it.first >= end ? { ...it, first: it.first - gone.count } : it)),
    },
    index: index >= end ? index - gone.count : index,
  };
}

export const hasAdded = (deck: ProjDeck | null) => !!deck?.outline?.some((it) => it.added);

// The same added songs in another computer's own copy of the program's slides. null: a song is missing from `songs`.
export function withAdded(deck: ProjDeck, items: DeckItem[], songs: SongData[]): ProjDeck | null {
  let out: ProjDeck | null = deck;
  for (const [i, it] of items.entries()) {
    if (!it.added || !out) continue;
    const song = songs.find((s) => s.id === it.added!.song);
    out = song ? insertSong(out, i - 1, song, it.added.key) : null;
  }
  return out;
}
