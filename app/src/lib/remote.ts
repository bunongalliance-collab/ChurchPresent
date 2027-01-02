import qrcode from "qrcode-generator";
import { slideCue } from "./recorder/lowerThird";
import { stillUnseen } from "./addSong";
import type { DeckItem, ProjDeck } from "../pages/Projector";

// Phone remote: a phone controls the screen window over two ways. By internet: a Supabase Realtime broadcast channel,
// named after a pairing code that only this computer shows (in the presenter's Phone remote panel); nothing is stored in
// the database. On the church's own network, with no internet: the helper on the church computer (lib/remoteLan.ts).

const CODE_KEY = "remoteCode";
// No 0/O or 1/I/L, so the code is easy to read off the screen and type
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function makeCode(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join("");
}

// This computer's pairing code, kept until "New code" is pressed (so a paired phone keeps working between services)
export function getRemoteCode(): string {
  try {
    const have = localStorage.getItem(CODE_KEY);
    if (have && /^[A-Z2-9]{8}$/.test(have)) return have;
    const code = makeCode();
    localStorage.setItem(CODE_KEY, code);
    return code;
  } catch {
    return makeCode();
  }
}

// A new code disconnects every phone paired with the old one
export function newRemoteCode(): string {
  const code = makeCode();
  try { localStorage.setItem(CODE_KEY, code); } catch { /* storage blocked */ }
  return code;
}
export const REMOTE_CODE_KEY = CODE_KEY;

export const remoteChannel = (code: string) => `church-remote-${code}`;
export const remoteUrl = (code: string) => `${window.location.origin}${import.meta.env.BASE_URL}#remote:${code}`;

// The QR code as an SVG string (dark modules on a light square), for the presenter's pairing panel
export function qrSvg(text: string): string {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
}

// What the screen window tells the phone: where it is, and the words on the current and next slide
// A labelled section of the item on screen (V1, C …): the phone jumps to its first slide
export interface RemoteSection { label: string; first: number }

export interface RemoteState {
  index: number; total: number;
  blackout: boolean; waiting: boolean; logo: boolean; clear: boolean;
  locked: boolean;
  now: string; next: string;
  items: DeckItem[];
  sections: RemoteSection[];
  // Each slide's passage reference and section label, for the recorder's lower third (optional: older screens send none)
  cues?: { ref?: string; label?: string; read?: boolean; text?: string }[];
  // Which slides these are, so a presenter that shows its own copy can tell when they were changed
  deck?: string;
  // Songs can be added to these slides; the added ones that were not on the screen yet (lib/addSong.ts)
  add?: { unseen: string[] };
  // The screen's own time when it sent this (see screenTime)
  clock?: number;
}

// A short name for a set of slides: the same slides give the same name
export function deckName(deck: ProjDeck): string {
  let h = 5381;
  const s = JSON.stringify(deck);
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return `${s.length}-${h.toString(36)}`;
}

// One short text for where the screen is. The screen's beat carries it, so a listener that missed a message can tell
// that its copy is out of date and ask for the full state again.
export const stateKey = (s: Pick<RemoteState, "index" | "blackout" | "waiting" | "logo" | "clear" | "locked">): string =>
  [s.index, ...[s.blackout, s.waiting, s.logo, s.clear, s.locked].map(Number)].join("-");

// Each tap carries a number taken from the phone's clock. The screen uses a number once, and only if it is newer than the
// last one from that same phone (two phones' clocks can differ). So a copy that comes again, by either way, moves nothing
// and is answered "done", and a tap that comes too late is not used and is answered "late", so the phone can say so.
export type Judged = "new" | "done" | "late";
export class TapBook {
  private used = new Map<string, number[]>();
  // at: when the phone was pressed, by the screen's own clock (see screenTime); missing from older phone pages
  judge(phone: string, id: number, at: unknown, now: number): Judged {
    const used = this.used.get(phone) ?? [];
    if (used.includes(id)) return "done";
    if (id <= (used.at(-1) ?? 0) || (typeof at === "number" && now - at > TAP_FAIL_MS)) return "late";
    this.used.set(phone, [...used, id].slice(-20));
    return "new";
  }
}

// Taps go one at a time, in order: the next waits for the answer to the one before. With no answer a tap is sent again
// (sooner on the church's own network), and after 3 seconds it fails.
export const TAP_RESEND_MS = 1000;
export const TAP_RESEND_LAN_MS = 300;
export const TAP_FAIL_MS = 3000;
export interface PendingTap { id: number; key: string; pressedAt: number; sentAt: number }   // sentAt 0: not sent yet
export function tapDue(t: PendingTap, now: number, resendMs: number): "wait" | "send" | "fail" {
  if (now - t.pressedAt >= TAP_FAIL_MS) return "fail";
  return !t.sentAt || now - t.sentAt >= resendMs ? "send" : "wait";
}

// The screen's clock at a moment on this phone, from the newest time the screen sent. It can only be early by the time
// that message travelled, so an old tap is never taken for a fresh one.
export const screenTime = (heard: { screen: number; here: number }, moment: number) => heard.screen + (moment - heard.here);

// The phone's identity for counting phones (kept for the browser session, so a refresh is still one phone)
export function phoneId(): string {
  try {
    const have = sessionStorage.getItem("remotePhoneId");
    if (have) return have;
    const id = Math.random().toString(36).slice(2, 10);
    sessionStorage.setItem("remotePhoneId", id);
    return id;
  } catch {
    return Math.random().toString(36).slice(2, 10);
  }
}

// The words on one slide as plain text (formatting and verse-number marks removed)
export function slideText(deck: ProjDeck, i: number): string {
  const sl = deck.slides[i];
  if (!sl) return "";
  const rows = sl.segs ? sl.segs.map((l) => l.map((x) => x.text).join("")) : sl.rows ?? [];
  return rows.join(" ").replace(/[\u0001-\u0003]/g, "").replace(/\s+/g, " ").trim();
}

// The labelled sections of the item that holds slide `index`, in order, one entry per label (a repeated
// chorus jumps to its first slide). Slides with no label (titles, readings) give no sections.
export function sectionsFor(deck: ProjDeck, index: number, items: DeckItem[]): RemoteSection[] {
  const item = items.find((it) => index >= it.first && index < it.first + it.count);
  if (!item) return [];
  const found = new Map<string, number>();
  for (let i = item.first; i < item.first + item.count; i++) {
    const label = deck.slides[i]?.label?.trim();
    if (label && !found.has(label)) found.set(label, i);
  }
  return [...found].map(([label, first]) => ({ label, first }));
}

export function stateFor(deck: ProjDeck, s: { index: number; blackout: boolean; waiting: boolean; logo: boolean; clear: boolean; locked?: boolean; unseen?: string[] }): RemoteState {
  const items = deck.outline?.length ? deck.outline : [{ title: "Slides", first: 0, count: deck.slides.length }];
  const cues = deck.slides.map(slideCue);
  const { unseen = [], ...at } = s;
  const add = deck.service && deck.outline?.length ? { add: { unseen: stillUnseen(items, unseen, s.index) } } : {};
  return { ...at, ...add, locked: !!s.locked, total: deck.slides.length, now: slideText(deck, s.index), next: slideText(deck, s.index + 1), items, sections: sectionsFor(deck, s.index, items), cues };
}

// The same news comes by two ways, and the slower one can bring an older slide after a newer one: that one is not used.
// Much older means the screen's clock was set back, so it counts again.
export const isOldNews = (newest: number, clock: unknown) => typeof clock === "number" && clock < newest && newest - clock < 10_000;

// The screen window says it is alive every 2 seconds (a small "beat"), and once more when a listener says hello.
// Nothing for 6 seconds means the screen has gone, and the buttons on phones and other computers stop.
export const BEAT_MS = 2000;
export const BEAT_STALE_MS = 6000;
export const screenAlive = (now: number, lastBeat: number) => lastBeat > 0 && now - lastBeat < BEAT_STALE_MS;

// Do two programs list the same items in the same order? (The presenter warns when they do not.)
export function sameOrder(a: { title: string }[], b: { title: string }[]): boolean {
  const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  return a.length === b.length && a.every((x, i) => norm(x.title) === norm(b[i].title));
}
