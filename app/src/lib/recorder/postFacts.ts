// What a recording showed, for the draft of its Facebook post: the service items with their times, and the facts the AI
// may use. The items come from the Program Order, not from the words on screen, because those can be a line of a song
// ("Hymn", "Chorus") or a verse's own words. Lyrics and verse words are never used: a song gives its title and a verse
// its reference. All of it is matched here, so the AI never has to guess which song or verse it was.
import type { DeckItem } from "../../pages/Projector";
import type { Caption, SlideCue } from "./lowerThird";

export interface Shown { item: string; detail: string; name: string }   // name: short words typed by hand (a person, a title)
export interface ShownAt extends Shown { sec: number }                  // an empty item and name: nothing to use from here on
export interface PostFacts { church: string; date: string; sermon: string; passage: string; verse: string; pastor: string; items: string[] }

const MIN_SEC = 15;      // shorter than this is a test or a slip
const MAX_ITEMS = 25;
const MAX_WORDS = 8;     // longer typed text is a verse, a lyric or a notice, not a name or title
// Notices, birthdays and prayers can name people: they stay out of the post
const PRIVATE = /announce|birthday|pray|notice|thông báo|sinh nhật|cầu nguyện/i;
const SUNG_OR_READ = /song|hymn|praise|choir|verse|scripture|reading/i;
const NOTHING: Shown = { item: "", detail: "", name: "" };

const tidy = (s: string | undefined) => (s ?? "").replace(/\ufeff/g, "").replace(/\s+/g, " ").trim();
const words = (s: string) => tidy(s.toLowerCase().normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]+/gu, " "));

// The Program Order item of a slide. Older decks and the Builder have only the joined title ("Item: detail").
function itemAt(outline: DeckItem[] | undefined, index: number, cues: SlideCue[] | undefined): Shown {
  const it = outline?.find((o) => index >= o.first && index < o.first + o.count);
  if (!it) return NOTHING;
  const cut = it.title.indexOf(": ");
  const item = it.item !== undefined ? tidy(it.item) : tidy(cut > 0 ? it.title.slice(0, cut) : it.title);
  const detail = it.item !== undefined ? tidy(it.detail) : cut > 0 ? tidy(it.title.slice(cut + 2)) : "";
  if (PRIVATE.test(`${item} ${it.label ?? ""} ${it.item === undefined ? detail : ""}`)) return NOTHING;
  // The opening slide's detail is only the date
  return { item: tidy(it.label) || item, detail: item === "Welcome" ? "" : detail || tidy(cues?.[index]?.ref), name: "" };
}

// What is showing now. typed: the custom lower third, when it is on screen.
export function shownNow(o: { outline?: DeckItem[]; cues?: SlideCue[]; index: number | null; typed: Caption | null }): Shown {
  const base = o.index === null ? NOTHING : itemAt(o.outline, o.index, o.cues);
  if (!o.typed) return base;
  const text = tidy(`${o.typed.title} ${o.typed.subtitle}`);
  if (PRIVATE.test(text)) return NOTHING;
  // Words on a song, verse or reading slide of this presentation: that item. Words on another slide (a person, a
  // sermon title) are a name.
  for (const part of [text, o.typed.title, o.typed.subtitle]) {
    const w = words(part);
    if (w.split(" ").length < 3) continue;
    const at = o.cues?.findIndex((c, i) => c.text && (c.label || c.ref || SUNG_OR_READ.test(itemAt(o.outline, i, undefined).item)) && ` ${words(c.text)} `.includes(` ${w} `)) ?? -1;
    if (at >= 0) return itemAt(o.outline, at, o.cues);
  }
  if (text.split(" ").length > MAX_WORDS) return base;
  return { ...base, name: [tidy(o.typed.title), tidy(o.typed.subtitle)].filter(Boolean).join(", ") };
}

export const sameShown = (a: Shown, b: Shown) => a.item === b.item && a.detail === b.detail && a.name === b.name;

const line = (s: Shown) => {
  const head = [s.item, s.detail].filter(Boolean).join(": ");
  return [head, s.name && !words(head).includes(words(s.name)) ? s.name : ""].filter(Boolean).join(", ");
};

export function clockAt(sec: number): string {
  const s = Math.max(0, Math.floor(sec)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s % 60).padStart(2, "0")}`;
}

// Each item once, at the time it first came on, with the names shown during it
export function timedItems(shown: ShownAt[], end: number): { sec: number; text: string }[] {
  const found = new Map<string, { sec: number; long: number; names: Map<string, number>; item: Shown }>();
  shown.forEach((s, i) => {
    if (s.sec >= end) return;   // slides changed after Stop, while the file was being finished
    const long = Math.min(end, shown[i + 1]?.sec ?? end) - s.sec;
    const key = s.item ? `${s.item}\n${s.detail}` : s.name && `\n\n${s.name}`;
    if (!key) return;
    const f = found.get(key) ?? { sec: s.sec, long: 0, names: new Map<string, number>(), item: s };
    f.long += long;
    if (s.item && s.name) f.names.set(s.name, (f.names.get(s.name) ?? 0) + long);
    found.set(key, f);
  });
  return [...found.values()].filter((f) => f.long >= MIN_SEC).slice(0, MAX_ITEMS).map((f) => ({
    sec: f.sec,
    text: line({ ...f.item, name: f.item.item ? [...f.names].filter(([, long]) => long >= MIN_SEC).map(([n]) => n).join(", ") : f.item.name }),
  }));
}

export const LIST_HEAD = "In this video:";
export const videoList = (items: { sec: number; text: string }[]) => (items.length ? `${LIST_HEAD}\n${items.map((i) => `${clockAt(i.sec)} ${i.text}`).join("\n")}` : "");

// The Program gives Today's Verse, with its words as background for the AI (the helper refuses a draft that repeats
// them), and the pastor when the video did not show a name. Only when it is for the day of the recording: another
// week's names must never reach a post.
export function postFacts(o: { church: string; date: string; day: string; sermon: string; items: { text: string }[]; named: boolean; program: { date: string; reference: string; text: string; pastor: string } | null | undefined }): PostFacts {
  const items = o.items.map((i) => i.text);
  const p = o.program?.date === o.day ? o.program : null;
  return {
    church: o.church, date: o.date, sermon: tidy(o.sermon),
    passage: tidy(p?.reference), verse: tidy(p?.text).slice(0, 800), pastor: o.named ? "" : tidy(p?.pastor), items,
  };
}
