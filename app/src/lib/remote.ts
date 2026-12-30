import qrcode from "qrcode-generator";
import { slideCue } from "./recorder/lowerThird";
import type { DeckItem, ProjDeck } from "../pages/Projector";

// Phone remote: a phone controls the screen window over the internet through a Supabase Realtime
// broadcast channel. Nothing is stored in the database. The screen window and the phone join the same
// channel, named after a pairing code that only this computer shows (in the presenter's Phone remote panel).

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
}

// One short text for where the screen is. The screen's beat carries it, so a listener that missed a message can tell
// that its copy is out of date and ask for the full state again.
export const stateKey = (s: Pick<RemoteState, "index" | "blackout" | "waiting" | "logo" | "clear" | "locked">): string =>
  [s.index, ...[s.blackout, s.waiting, s.logo, s.clear, s.locked].map(Number)].join("-");

// Each tap carries a number taken from the phone's clock. The screen acts only on a number newer than the last
// one it acted on from that same phone (two phones' clocks can differ), so a late copy never undoes a newer tap. A resent tap has the same number, so it is not repeated.
export const isNewerCommand = (id: number, last: number) => id > last;

// A tap waits for the screen's reply. After 1 second with no reply it is sent once more; after 3 seconds it fails.
export const TAP_RESEND_MS = 1000;
export const TAP_FAIL_MS = 3000;
export interface PendingTap { id: number; key: string; sentAt: number; resent: boolean }
export function tapDue(t: PendingTap, now: number): "wait" | "resend" | "fail" {
  const age = now - t.sentAt;
  if (age >= TAP_FAIL_MS) return "fail";
  if (!t.resent && age >= TAP_RESEND_MS) return "resend";
  return "wait";
}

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

export function stateFor(deck: ProjDeck, s: { index: number; blackout: boolean; waiting: boolean; logo: boolean; clear: boolean; locked?: boolean }): RemoteState {
  const items = deck.outline?.length ? deck.outline : [{ title: "Slides", first: 0, count: deck.slides.length }];
  const cues = deck.slides.map(slideCue);
  return { ...s, locked: !!s.locked, total: deck.slides.length, now: slideText(deck, s.index), next: slideText(deck, s.index + 1), items, sections: sectionsFor(deck, s.index, items), cues };
}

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
