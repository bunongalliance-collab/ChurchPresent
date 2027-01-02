import { keepOnProjector, type Place } from "../lib/projectorScreen";
import { readSunday } from "../lib/sunday/prefs";
import { LYRIC_LABEL_INSET, LYRIC_LABEL_PT, SCRIPTURE_PAD_BOTTOM, SLIDE_PAD } from "../lib/slides";
import { groupParagraphs, paragraphEnds, VERSE_SPLIT } from "../lib/richtext";
import { isHard } from "../lib/hardLines";
import { slideBackground } from "../lib/background";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { isItemBoundary } from "../lib/servicePresentation";
import Presenter from "./Presenter";
import { supabase } from "../lib/supabase";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { BEAT_MS, deckName, getRemoteCode, remoteChannel, REMOTE_CODE_KEY, stateFor, stateKey, TapBook } from "../lib/remote";
import { LAN_KEY, lanPort, openScreenLan, type LanInfo, type LanLink } from "../lib/remoteLan";
import { insertSong, placeFor, removeSong, stillUnseen, type AddLink, type Found } from "../lib/addSong";
import { openSongBook, type SongBook } from "../lib/serviceSongs";
import { isTyping, listenSlideInput } from "../lib/slideInput";
import { keepAwake } from "../lib/keepAwake";
import { joinLiveChannel, LIVE_KEY, readLocalService } from "../lib/liveService";
import { drawHoldCard } from "../lib/recorder/holdCards";

// The running service's title and date, sent to the Live page with each slide (empty when none is running here)
const serviceFields = () => { const svc = readLocalService(); return { title: svc?.title ?? "", serviceDate: svc?.serviceDate ?? "" }; };

// A slide as saved by the lyrics page (and later the scripture and builder pages).
// rows: plain lines. segs: optional formatted segments per line (scripture decks).
export interface Seg { text: string; f?: { bold?: boolean; italic?: boolean; underline?: boolean; color?: string; highlight?: string } | null }
export interface SlideFmt { bold?: boolean; italic?: boolean; underline?: boolean; color?: string; read?: boolean } // read: shown on the lower third while it is read
export interface ProjSlide {
  ref?: string;        // passage reference, shown bottom-right on every slide of the passage
  bg?: string;          // this slide's background (falls back to the deck's)
  photo?: string;       // this slide's background photo (falls back to the deck's); set per item in the Builder
  scrim?: number;       // the dark layer over this slide's photo
  fg?: string;          // this slide's text colour
  font?: string;        // this slide's font
  fmt?: SlideFmt;       // whole-slide text formatting
  numColor?: string;    // verse-number colour for this slide
  label?: string;
  rows?: string[];
  segs?: Seg[][];
  size?: number;
  lineH?: number;       // line spacing for this slide
  pad?: string;         // padding around the text on this slide (singing slides use less)
  wrap?: boolean;       // one text block that wraps at word boundaries, with a band at the bottom for the reference
  align?: "left" | "center" | "right" | "justify";
  verse?: boolean;
  top?: boolean;        // no longer used: body text is always a block centred in the slide (kept for saved decks)
  titleOnly?: boolean;  // a title, number or heading on its own: centred both ways
  vertical?: "flex-start" | "center" | "flex-end"; // where the text block sits (Auto: middle)
  lyric?: boolean;      // a lyric slide: the label sits small inside the bottom padding
  cats?: ("item" | "detail" | "name")[]; // what each row is, for service slides' sizes (deck.sizes)
}
export interface ProjDeck {
  service?: boolean;    // made from a program: songs can be added while it runs (lib/addSong.ts)
  font: string;
  size: number;
  bg: string;
  fg: string;
  photo?: string;       // a background photo (https address in the lyric-backgrounds bucket); none by default
  scrim?: number;       // the dark layer over the photo, 0 to 0.7 (lib/background.ts)
  showLabels: boolean;
  numColor?: string;
  sizes?: { item: number; detail: number; name: number; ref: number }; // service slides: size per kind of line, % of slide width
  labelColor?: string;  // slide title / label colour
  padBottomPct?: number;
  reserve?: boolean;
  tagPt?: number;
  tagOpacity?: number;
  slideBetweenItems?: boolean; // the text rises in when Next or Back reaches another item (on when missing)
  slides: ProjSlide[];
  outline?: DeckItem[]; // the order of worship items, for the presenter's side list (each item's first slide and slide count)
}
// item and detail: the Program Order title and sub-items, kept apart for the Recorder's lower third
// label: the item name in the program's language, when it differs from the English name
// added: a song added while the service runs: which song, and a name for this one time it was added
export interface DeckItem { title: string; first: number; count: number; item?: string; detail?: string; label?: string; added?: { song: string; key: string } }

export const PROJECTOR_KEY = "lyricsDeck";

export function loadDeck(): ProjDeck | null {
  try {
    const d = JSON.parse(localStorage.getItem(PROJECTOR_KEY) || "null");
    return d && Array.isArray(d.slides) && d.slides.length ? (d as ProjDeck) : null;
  } catch {
    return null;
  }
}

// Whole-slide formatting: bold, italic, underline and colour
function fmtStyle(f?: SlideFmt): React.CSSProperties {
  if (!f) return {};
  return {
    fontWeight: f.bold ? 700 : undefined,
    fontStyle: f.italic ? "italic" : undefined,
    textDecoration: f.underline ? "underline" : undefined,
    color: f.color || undefined,
  };
}

// Split one text line into segments, drawing verse numbers (marked with \u0001) small and coloured
function lineNodes(segs: Seg[], numColor: string | null) {
  return segs.map((seg, j) => {
    const parts = numColor ? seg.text.split(VERSE_SPLIT) : [seg.text.replace(/[\u0001-\u0003]/g, "")];
    const style: React.CSSProperties = {};
    if (seg.f) {
      style.fontWeight = seg.f.bold ? 700 : 400;
      if (seg.f.italic) style.fontStyle = "italic";
      if (seg.f.underline) style.textDecoration = "underline";
      if (seg.f.color) style.color = seg.f.color;
      if (seg.f.highlight) style.backgroundColor = seg.f.highlight;
    }
    const prevIsNum = j > 0 && segs[j - 1].text.startsWith("\u0001");
    return (
      <span key={j} style={style}>
        {j > 0 && !prevIsNum ? " " : null}
        {parts.map((part, k) =>
          k % 2
            ? <span key={k} className="vnum" style={{ color: numColor ?? undefined }}>{part} </span>
            : part ? <span key={k}>{k ? part.replace(/^ /, "") : part}</span> : null,
        )}
      </span>
    );
  });
}

const INDEX_KEY = "projectorIndex";
// The added songs that were not on the screen yet, so Undo is still there after the screen window is opened again
const UNSEEN_KEY = "projectorUnseen";
const readUnseen = (): string[] => { try { const v = JSON.parse(localStorage.getItem(UNSEEN_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
// The image for the Logo screen, chosen in the presenter window (a data URL kept in this browser)
export const LOGO_KEY = "projectorLogo";
const CHURCH_NAME = "Montagnard Bunong Alliance Church";

// The Welcome screen: the Christmas 2026 card, drawn on a canvas each frame (the same drawing as the video's card).
// It is mounted when the screen comes on, so its words rise in from that moment. The canvas keeps 16:9 in any window.
function HoldCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    const canvas = ref.current;
    if (!ctx || !canvas) return;
    const since = performance.now();
    let raf = 0;
    const frame = () => {
      const now = performance.now();
      drawHoldCard(ctx, canvas.width, canvas.height, "welcome", { age: now - since, now });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} width={1920} height={1080} style={{ width: "100vw", height: "100vh", objectFit: "contain", display: "block" }} />;
}

// Open the audience window (the screen people see). With second = true, Chrome and Edge move it onto
// another connected screen and fill it; other browsers open it as a normal window to drag across.
// The window opens first, straight from the click, so the browser does not block it as a pop-up.
export async function openAudience(second: boolean) {
  const w = window.open(`${import.meta.env.BASE_URL}#projector`, "churchAudience", "popup,width=960,height=540");
  if (!w || !second) return;
  await moveToOtherScreen(w);
}

// Moves a window that is already open onto another connected screen and fills it. Call it straight from a click:
// the screen list needs the click's permission. Opened windows stay where they are when it is refused.
export async function moveToOtherScreen(w: Window) {
  type Scr = { availLeft: number; availTop: number; availWidth: number; availHeight: number; isPrimary?: boolean };
  const getDetails = (window as unknown as { getScreenDetails?: () => Promise<{ screens: Scr[]; currentScreen: Scr }> }).getScreenDetails;
  if (!getDetails) return;
  try {
    const { screens, currentScreen } = await getDetails.call(window);
    const other = screens.find((sc) => sc !== currentScreen && sc.availLeft !== currentScreen.availLeft) ?? screens.find((sc) => !sc.isPrimary);
    if (!other) return;
    w.moveTo(other.availLeft, other.availTop);
    w.resizeTo(other.availWidth, other.availHeight);
  } catch { /* permission refused: the window stays where it opened */ }
}
const CHANNEL = "church-projector";

// One slide as a stage. The audience uses it full screen; the presenter window shows it small.
export function renderStage(slide: ProjSlide, deck: ProjDeck, extraClass = "", onClick?: () => void) {
  const lines: Seg[][] = slide.segs ?? (slide.rows ?? []).map((r) => [{ text: r, f: null }]);
  // A wrapped block is one paragraph: its rows run together and the browser wraps them at word boundaries
  // (a line typed with Return starts a new one)
  const shownLines: Seg[][] = slide.wrap
    ? lines.reduce<Seg[][]>((out, l, i) => {
        if (i && !isHard(l.map((s) => s.text).join(""))) out[out.length - 1].push({ text: " ", f: null }, ...l);
        else out.push([...l]);
        return out;
      }, [])
    : lines;
  const numColor = slide.verse ? (slide.numColor || deck.numColor || "#f2c14e") : null;
  const textStyle = { "--size": slide.size || deck.size, ...(slide.lineH ? { "--lh": slide.lineH } : {}), ...(slide.pad ? { "--pad": slide.pad } : {}) } as React.CSSProperties;
  const ends = paragraphEnds(lines.map((l) => l.map((s) => s.text).join("")));
  const catVars = deck.sizes ? Object.fromEntries(Object.entries(deck.sizes).map(([k, v]) => [`--cat-${k}`, `${v}cqw`])) : {};
  const catClass = (i: number) => (slide.cats?.[i] ? `cat-${slide.cats[i]}` : undefined);
  return (
    <div
      className={`stage${deck.reserve || slide.ref ? " reserve" : ""}${deck.sizes ? " cats" : ""}${extraClass}`}
      style={{ ...catVars, background: slideBackground(slide.bg ?? deck.bg, slide.photo ?? deck.photo, slide.photo ? slide.scrim : deck.scrim), color: slide.fg ?? deck.fg, fontFamily: `${slide.font ?? deck.font}, Arial, sans-serif` }}
      onClick={onClick}
    >
      <div className="text" style={{
        ...textStyle,
        // Horizontal position is the text-align (set below); the block sits at the chosen vertical position
        justifyContent: "flex-start",
        alignItems: slide.vertical ?? "center",
        paddingBottom: slide.ref ? SCRIPTURE_PAD_BOTTOM : deck.padBottomPct ? `${deck.padBottomPct}%` : undefined,
        // Passage (has a reference): inset 3% on every side, the text block centred in the area above the reference band
        ...(slide.ref ? { paddingTop: SLIDE_PAD, paddingLeft: SLIDE_PAD, paddingRight: SLIDE_PAD } : {}),
      }}>
        {/* Body text is a block centred in the area (it grows up and down as lines are added); a title is centred both
            ways; justified text fills the width. Old decks saved with "top" are centred too. */}
        <div style={{ width: "100%", textAlign: slide.align === "justify" ? "justify" : slide.titleOnly ? "center" : slide.align ?? "left", ...fmtStyle(slide.fmt) }}>
          {slide.align === "justify" && !slide.wrap
            // Justified: each paragraph (verse) is one block, so the browser wraps it and fills the full width
            ? groupParagraphs(ends).map((grp, gi) => (
              <div key={gi} style={{ textAlign: "justify", "--li": gi } as React.CSSProperties}>
                {grp.map((i, k) => <span key={i}>{k > 0 ? " " : null}{lineNodes(lines[i], numColor)}</span>)}
              </div>
            ))
            : shownLines.map((segs, i) => <div key={i} className={catClass(i)} style={{ "--li": i } as React.CSSProperties}>{lineNodes(segs, numColor)}</div>)}
        </div>
      </div>
      {slide.ref && <div className="ref-tag">{slide.ref}</div>}
      {slide.label && deck.showLabels && (
        <div
          className="tag"
          style={{
            opacity: deck.tagOpacity ?? (slide.label.startsWith("V") ? 0.65 : 1),
            color: deck.labelColor || undefined,
            fontSize: deck.tagPt ? `calc(${deck.tagPt} / 960 * 100cqw)` : slide.lyric ? `calc(${LYRIC_LABEL_PT} / 960 * 100cqw)` : undefined,
            textTransform: deck.tagPt ? "uppercase" : undefined,
            ...(slide.lyric ? { right: LYRIC_LABEL_INSET, bottom: LYRIC_LABEL_INSET, lineHeight: 1 } : {}),
          }}
        >
          {slide.label}
        </div>
      )}
    </div>
  );
}

// The text rise between order-of-worship items. Only a one-step move (Next or Back) across an item plays it:
// call jumpTo(target) before a jump (outline, thumbnail, first, last). draw() marks the new slide with "rise".
export function useItemSlide(deck: ProjDeck | null, index: number) {
  const prev = useRef(index);
  const shown = useRef(deck); // the deck on screen at the last change: a rebuilt preview is not a step
  const jump = useRef<number | null>(null);
  const [move, setMove] = useState<{ to: number } | null>(null);
  useLayoutEffect(() => {
    const from = prev.current;
    const jumped = jump.current === index || shown.current !== deck;
    shown.current = deck;
    prev.current = index;
    jump.current = null;
    if (from === index) { if (jumped) setMove(null); return; }
    const on = deck && deck.slideBetweenItems !== false && !jumped && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setMove(on && isItemBoundary(deck.outline ?? [], from, index) ? { to: index } : null);
  }, [index, deck]);
  // A timer ends the move: each line has its own animation, so the first one to finish must not end it.
  // 1.2s, longer for a slide with so many lines that the last one is still rising then.
  useEffect(() => {
    if (!move) return;
    const slide = deck?.slides[move.to];
    const lines = (slide?.segs ?? slide?.rows ?? []).length;
    const timer = window.setTimeout(() => setMove(null), Math.max(1200, 400 + lines * 120));
    return () => window.clearTimeout(timer);
  }, [move, deck]);
  const jumpTo = useCallback((target: number) => { jump.current = target; }, []);
  const draw = (slide: ProjSlide, extraClass = "", onClick?: () => void) => {
    if (!deck) return null;
    // The key gives each slide a new stage, so the rise starts again on every move
    return <Fragment key={index}>{renderStage(slide, deck, `${extraClass}${move?.to === index ? " rise" : ""}`, onClick)}</Fragment>;
  };
  return { jumpTo, draw };
}

// Leave the presentation: close the window the app opened. A window the app did not open cannot close itself,
// so after a moment it goes back to the Builder instead.
function exitPresentation() {
  try { if (document.fullscreenElement) void document.exitFullscreen(); } catch { /* not in full screen */ }
  window.close();
  window.setTimeout(() => { window.location.hash = "#builder"; }, 250);
}

// A small Exit button that appears when the mouse moves or the screen is touched, then fades away
function ExitButton({ show }: { show: boolean }) {
  return (
    <button type="button" className={`proj-exit${show ? " show" : ""}`} aria-label="Exit presentation" tabIndex={show ? 0 : -1}
      onClick={(e) => { e.stopPropagation(); exitPresentation(); }}>
      Exit (Esc)
    </button>
  );
}

export default function Projector() {
  // "#projector:presenter" opens the presenter window (current slide, next slide, count)
  const presenter = window.location.hash.startsWith("#projector:presenter");
  const [deck, setDeck] = useState<ProjDeck | null>(loadDeck);
  // "#projector:fill": opened by the Sunday agent. It fills the projector by itself and says how that went.
  const fills = window.location.hash.startsWith("#projector:fill");
  const placeRef = useRef<Place | null>(null);
  const [index, setIndex] = useState(() => {
    // Resume where the projector was, after a refresh
    const n = parseInt(sessionStorage.getItem(INDEX_KEY) || "0", 10);
    return deck && n >= 0 && n < deck.slides.length ? n : 0;
  });
  const [blackout, setBlackout] = useState(false);
  // Waiting screen: a welcome message before the service, turned on and off with W
  const [waiting, setWaiting] = useState(false);
  // Logo screen (L) and Clear text (C): the background stays, the words are hidden
  const [logo, setLogo] = useState(false);
  const [clear, setClear] = useState(false);
  // Presenter only: is the projector window answering?
  // (The presenter starts disconnected until the screen window answers, so Next and Back wait for it.)
  const [connected, setConnected] = useState(() => !presenter);
  const connectedRef = useRef(connected);
  connectedRef.current = connected;
  const lastSeen = useRef(0);
  const chRef = useRef<BroadcastChannel | null>(null);
  const [unseen, setUnseen] = useState(readUnseen);
  const latest = useRef({ index, blackout, waiting, logo, clear, locked: false, unseen });
  // Phone remote lock: while on, the screen ignores phone taps (the presenter's own keys still work). Not kept after
  // the screen window closes, so a new service starts unlocked.
  const [locked, setLocked] = useState(false);
  const lockedRef = useRef(false);
  lockedRef.current = locked;
  latest.current = { index, blackout, waiting, logo, clear, locked, unseen };
  // The taps used so far, and the phones heard lately (by their id) for the count in the presenter view
  const taps = useRef(new TapBook());
  const phoneSeen = useRef(new Map<string, number>());
  const [phones, setPhones] = useState(0);
  const phoneCountNow = () => {
    const cut = Date.now() - 60000;
    for (const [k, t] of phoneSeen.current) if (t < cut) phoneSeen.current.delete(k);
    return phoneSeen.current.size;
  };
  // Who sent a state message, whether that window can be seen, and when its slide last changed. Old projector tabs
  // left open in the background also answer, so listeners such as the Recorder use this to follow the right window.
  const sender = useRef({ sid: Math.random().toString(36).slice(2), changedAt: Date.now() });
  const meta = () => ({ sid: sender.current.sid, changedAt: sender.current.changedAt, visible: document.visibilityState === "visible", ...(placeRef.current ? { place: placeRef.current } : {}) });
  // Only one screen window is live. Present and "Show on second screen" each open a new one; the newest announces
  // itself and older ones stop acting on commands, stop answering and try to close, so the presenter view, the phone
  // remote and the Recorder all follow the same slide.
  const [replaced, setReplaced] = useState(false);
  const announced = useRef(false);
  const { jumpTo, draw } = useItemSlide(deck, index);
  // The command handler, shared with the phone remote
  const actRef = useRef<(cmd: string, arg?: number) => void>(() => {});
  // Phone remote: the pairing code (changed from the presenter's "New code"), and when a phone was last heard
  const [remoteCode, setRemoteCode] = useState(getRemoteCode);
  const [phoneAt, setPhoneAt] = useState(0);
  const phoneAtRef = useRef(0);
  phoneAtRef.current = phoneAt;
  const remoteRef = useRef<RealtimeChannel | null>(null);
  // The same remote on the church's own network: the helper on this computer, when it is turned on here
  const lanRef = useRef<LanLink | null>(null);
  const [lanOn, setLanOn] = useState(lanPort);
  const [lan, setLan] = useState<LanInfo | null>(null);
  const lanInfo = useRef<LanInfo | null>(null);
  lanInfo.current = lan;
  // The slides and the place in them, as they are now and not as they were last drawn: a tap and a song can come in the
  // same instant. New slides never close the channels below, so phones stay connected when a song is added.
  const here = useRef({ deck, index });
  const open = !!deck;
  const move = useCallback((to: number | ((i: number) => number)) => {
    here.current.index = typeof to === "number" ? to : to(here.current.index);
    setIndex(here.current.index);
  }, []);
  const swap = useCallback((next: ProjDeck | null, index: number) => { here.current.deck = next; setDeck(next); move(index); }, [move]);
  const name = useMemo(() => (deck ? deckName(deck) : ""), [deck]);
  const nameRef = useRef(name);
  nameRef.current = name;
  // Everything about the phones that the presenter window shows
  const phoneInfo = () => ({ phones: phoneCountNow(), phoneAt: phoneAtRef.current, lan: lanInfo.current });

  useEffect(() => {
    try { sessionStorage.setItem(INDEX_KEY, String(index)); } catch { /* storage blocked */ }
  }, [index]);

  // Both windows listen on one channel. The audience window acts on commands; the presenter window sends them.
  useEffect(() => {
    if (!open || replaced) return;
    // Moving to a slide brings the words back and leaves any special screen
    const show = () => { setBlackout(false); setWaiting(false); setLogo(false); setClear(false); };
    const act = (cmd: string, arg?: number) => {
      const total = here.current.deck?.slides.length ?? 1;
      switch (cmd) {
        case "goto": { const to = Math.max(0, Math.min(total - 1, arg ?? 0)); jumpTo(to); move(to); show(); break; }
        case "next": move((i) => Math.min(total - 1, i + 1)); show(); break;
        case "prev": move((i) => Math.max(0, i - 1)); show(); break;
        case "first": jumpTo(0); move(0); show(); break;
        case "last": jumpTo(total - 1); move(total - 1); show(); break;
        case "blackout": setBlackout((b) => !b); break;
        case "waiting": setWaiting((w) => !w); break;
        case "logo": setLogo((v) => !v); break;
        case "clear": setClear((v) => !v); break;
      }
    };
    actRef.current = act;
    let ch: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      ch = new BroadcastChannel(CHANNEL);
      chRef.current = ch;
      if (!presenter && !announced.current) { announced.current = true; ch.postMessage({ type: "takeover", sid: sender.current.sid }); }
      ch.onmessage = (e: MessageEvent) => {
        const m = e.data;
        if (!presenter && m?.type === "takeover" && m.sid !== sender.current.sid) {
          setReplaced(true);
          window.close(); // works for windows the app opened; others show a note instead
          return;
        }
        // The program changed before the service began: the new slides, from the first one
        if (m?.type === "deck") { swap(loadDeck(), 0); return; }
        // A song was added or taken out: the new slides, on the same slide. They come in the message, because another
        // window can read the saved copy a moment too early.
        if (presenter && m?.type === "slides") { swap(m.deck, m.index); return; }
        if (presenter && m?.type === "found") setFound(m);
        if (!presenter && m?.type === "find") ch?.postMessage({ type: "found", ...findRef.current(String(m.q ?? "")) });
        if (!presenter && m?.type === "cmd" && (m.cmd === "add" || m.cmd === "undo")) { changeRef.current(m.cmd, m); return; }
        if (!presenter && m?.type === "cmd") act(m.cmd, m.index);
        if (!presenter && m?.type === "hello") ch?.postMessage({ type: "state", ...latest.current, ...phoneInfo(), ...meta() });
        // The Sunday agent asks which windows are open. An answer to a message is not slowed down in a covered window, as timers are.
        if (presenter && m?.type === "hello") ch?.postMessage({ type: "presenter" });
        if (!presenter && m?.type === "lock") setLocked(!!m.on);
        if (presenter && m?.type === "state") {
          lastSeen.current = Date.now();
          setConnected(true);
          move(m.index); setUnseen((was) => (String(was) === String(m.unseen ?? []) ? was : m.unseen ?? [])); setBlackout(!!m.blackout); setWaiting(!!m.waiting); setLogo(!!m.logo); setClear(!!m.clear);
          setPhoneAt(m.phoneAt ?? 0);
          setLocked(!!m.locked); setPhones(m.phones ?? 0);
          setLan((was) => (JSON.stringify(was) === JSON.stringify(m.lan ?? null) ? was : m.lan ?? null));
        }
      };
      if (presenter) {
        ch.postMessage({ type: "hello" });
        // Ask again every 2 seconds, and report when the projector window stops answering
        const timer = window.setInterval(() => {
          ch?.postMessage({ type: "hello" });
          setConnected(Date.now() - lastSeen.current < 4000);
        }, 2000);
        const cleanupTimer = () => window.clearInterval(timer);
        (ch as BroadcastChannel & { _cleanup?: () => void })._cleanup = cleanupTimer;
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e)) return;
      if (e.key === "f" || e.key === "F") {
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen();
        return;
      }
      if (e.key === "Escape") {
        // In full screen the browser uses Esc to leave full screen first; a second Esc exits the presentation
        if (!document.fullscreenElement) exitPresentation();
        return;
      }
      if (e.key === "p" || e.key === "P") {
        if (!presenter) window.open(`${import.meta.env.BASE_URL}#projector:presenter`, "_blank");
        return;
      }
    };
    document.addEventListener("keydown", onKey);
    const stopInput = listenSlideInput((cmd) => {
      // The presenter sends nothing while no screen window is answering: its keys wait like its buttons
      if (presenter) { if (connectedRef.current) ch?.postMessage({ type: "cmd", cmd }); }
      else act(cmd);
    });
    return () => {
      stopInput();
      document.removeEventListener("keydown", onKey);
      (ch as (BroadcastChannel & { _cleanup?: () => void }) | null)?._cleanup?.();
      ch?.close();
      chRef.current = null;
    };
  }, [open, presenter, replaced, jumpTo, move, swap]);

  // Adding a song to the running service. This window holds the slides, so it finds the song, puts it behind the item on
  // the screen and tells every other window. The slide on the screen never moves.
  const bookRef = useRef<SongBook | null>(null);
  const [found, setFound] = useState<Found | null>(null);   // presenter window: the screen's answer to a search
  const findRef = useRef<(q: string) => Found>(() => ({ q: "", songs: "loading", hits: [] }));
  findRef.current = (q) => bookRef.current?.find(q) ?? { q, songs: "loading", hits: [] };
  // False when nothing could be done: the person is then told to try again
  const changeRef = useRef<(cmd: string, p: { song?: string; key?: string }) => boolean>(() => false);
  changeRef.current = (cmd, p) => {
    const { deck: now, index: at } = here.current;
    if (!now?.service || !now.outline) return false;
    const waiting = stillUnseen(now.outline, latest.current.unseen, at);
    let next: { deck: ProjDeck; index: number } | null = null, left = waiting;
    if (cmd === "add") {
      // Already added and not sung yet: a second tap, or a try again after a lost answer, never adds it twice
      if (now.outline.some((it) => it.added && it.added.song === p.song && waiting.includes(it.added.key))) return true;
      const song = bookRef.current?.get(String(p.song)), key = Math.random().toString(36).slice(2, 10);
      const more = song && insertSong(now, placeFor(now.outline, at), song, key);
      if (more) { next = { deck: more, index: at }; left = [...waiting, key]; }
    } else {
      if (!waiting.includes(String(p.key))) return true;   // undone before, or it has been on the screen
      next = removeSong(now, String(p.key), at);
      left = waiting.filter((k) => k !== p.key);
    }
    if (!next) return false;
    // The saved copy is what a window opened later shows, so a song that can't be kept is not added
    try { localStorage.setItem(PROJECTOR_KEY, JSON.stringify(next.deck)); } catch { return false; }
    latest.current = { ...latest.current, unseen: left };
    setUnseen(left);
    swap(next.deck, next.index);
    chRef.current?.postMessage({ type: "slides", ...next });
    return true;
  };
  // Once it has been on the screen, an added song is part of the service and Undo goes away
  useEffect(() => {
    if (presenter) return;
    const left = stillUnseen(deck?.outline ?? [], unseen, index);
    if (left.length !== unseen.length) { setUnseen(left); return; }
    try { localStorage.setItem(UNSEEN_KEY, JSON.stringify(unseen)); } catch { /* storage blocked */ }
  }, [deck, index, unseen, presenter]);

  // A long sermon on one slide must not let the computer turn the projector off (the Presenter asks too)
  const showing = !!deck && !replaced;
  useEffect(() => (showing ? keepAwake() : undefined), [showing]);

  // The audience window tells the presenter window (and a paired phone) where it is
  useEffect(() => {
    if (presenter) return;
    sender.current.changedAt = Date.now();
    chRef.current?.postMessage({ type: "state", index, blackout, waiting, logo, clear, locked, unseen, ...phoneInfo(), ...meta() });
  }, [index, blackout, waiting, logo, clear, locked, unseen, phones, phoneAt, lan, presenter]);
  // Opened by the Sunday agent: onto the projector, full screen, again whenever the projector comes back
  useEffect(() => {
    if (!fills || replaced) return;
    return keepOnProjector(() => readSunday().monitor, (p) => {
      placeRef.current = p;
      chRef.current?.postMessage({ type: "state", ...latest.current, ...phoneInfo(), ...meta() });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fills, replaced]);
  // Coming to the front or going to the background is reported straight away
  useEffect(() => {
    if (presenter) return;
    const onVis = () => chRef.current?.postMessage({ type: "state", ...latest.current, ...phoneInfo(), ...meta() });
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [presenter]);
  // The phone count: phones heard in the last minute (each phone says hello about every 3 seconds)
  useEffect(() => {
    if (presenter) return;
    const t = window.setInterval(() => setPhones(phoneCountNow()), 2000);
    return () => window.clearInterval(t);
  }, [presenter]);
  // A beat every 2 seconds: phones, other computers and the Live page know this screen is still answering, and where it is
  const beatNow = () => ({ key: stateKey(latest.current), deck: nameRef.current, clock: Date.now() });
  const stateNow = () => ({ ...stateFor(here.current.deck!, latest.current), deck: nameRef.current, clock: Date.now() });
  // A channel that is not joined (no internet) would send each message as a web request of its own, which only fails
  const cast = (ch: RealtimeChannel | null, event: string, payload: object) => { if (ch?.state === "joined") void ch.send({ type: "broadcast", event, payload }); };
  useEffect(() => {
    if (presenter || !open) return;
    const t = window.setInterval(() => {
      for (const ch of [remoteRef.current, liveRef.current]) cast(ch, "beat", beatNow());
      lanRef.current?.send("beat", beatNow());
    }, BEAT_MS);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presenter, open]);
  useEffect(() => {
    if (presenter || !deck) return;
    const payload = stateNow();
    cast(remoteRef.current, "state", payload);
    lanRef.current?.send("state", payload);
    cast(liveRef.current, "state", { ...payload, ...serviceFields() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, blackout, waiting, logo, clear, locked, unseen, presenter, deck]);

  // The running service (Start service on the Program page): while it runs on this computer, this window also sends
  // its slides to the church's live channel, so the Live page follows them with no pairing code.
  const [liveChurch, setLiveChurch] = useState(() => readLocalService()?.churchId ?? "");
  const liveRef = useRef<RealtimeChannel | null>(null);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === LIVE_KEY) setLiveChurch(readLocalService()?.churchId ?? ""); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  useEffect(() => {
    if (presenter || !open || replaced || !liveChurch) return;
    const sendState = (lc: RealtimeChannel) => cast(lc, "state", { ...stateNow(), ...serviceFields() });
    const leave = joinLiveChannel(
      liveChurch,
      // A Live page that joins asks for the current state, and gets it at once. One that has it only needs a beat.
      (lc) => { lc.on("broadcast", { event: "hello" }, ({ payload }) => ((payload as { have?: boolean } | undefined)?.have ? cast(lc, "beat", beatNow()) : sendState(lc))); },
      (lc) => { liveRef.current = lc; sendState(lc); },
    );
    return () => { liveRef.current = null; leave(); };
  }, [open, presenter, replaced, liveChurch]);

  // A new pairing code made in the presenter window reaches this window through storage
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === REMOTE_CODE_KEY && e.newValue) setRemoteCode(e.newValue);
      if (e.key === LAN_KEY) setLanOn(lanPort());   // turned on in the presenter's Phone remote panel
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Phone remote: the audience window acts on the phone's commands and answers its hello with the current state. It
  // listens on two ways, and answers by the way the message came: the pairing code's channel (needs internet), and this
  // computer's helper for the church's own network. Without both, the keys and the presenter still work.
  useEffect(() => {
    if (presenter || !open || replaced) return;
    const heard = (phone?: string) => { setPhoneAt(Date.now()); if (phone) phoneSeen.current.set(phone, Date.now()); };
    const onMessage = (event: string, payload: unknown, answer: (event: string, payload: object) => void) => {
      const p = (payload ?? {}) as { id?: number; cmd?: string; index?: number; phone?: string; on?: boolean; role?: string; at?: number; have?: boolean; deck?: string; song?: string; key?: string; q?: string };
      // A Recorder or the OBS lower third ("follower") and a presenter on another computer are not phones
      if (p.role !== "follower" && p.role !== "presenter") heard(p.phone);
      // The full state is large, so it is sent only to a listener that does not have it yet
      if (event === "hello") { if (p.have) answer("beat", beatNow()); else answer("state", stateNow()); return; }
      if (event === "find") { answer("found", { ...findRef.current(String(p.q ?? "").slice(0, 200)), to: p.phone }); return; }
      if (event !== "cmd") return;
      const id = typeof p.id === "number" ? p.id : 0;
      // The lock switch of a presenter on another computer (it is not a tap, so it works while the screen is locked)
      if (p.cmd === "lock" && p.role === "presenter") { setLocked(!!p.on); answer("ack", { id, locked: !!p.on }); return; }
      // Every tap is answered, so the phone knows what became of it: used (now or before), too late, or locked.
      // The lock is for phones: a presenter on another computer keeps working.
      if (lockedRef.current && p.role !== "presenter") { answer("ack", { id, locked: true }); return; }
      // A jump made on a list from before a song was added would land on the wrong slide
      if (p.cmd === "goto" && p.deck && p.deck !== nameRef.current) { answer("ack", { id, locked: false, stale: true }); return; }
      const judged = id ? taps.current.judge(p.phone ?? "", id, p.at, Date.now()) : "new";
      if (judged === "new" && (p.cmd === "add" || p.cmd === "undo")) {
        if (!changeRef.current(p.cmd, p)) { answer("ack", { id, locked: false, no: true }); return; }
      } else if (judged === "new" && typeof p.cmd === "string") actRef.current(p.cmd, typeof p.index === "number" ? p.index : undefined);
      answer("ack", { id, locked: false, ...(judged === "late" ? { late: true } : {}) });
    };

    const sb = supabase;
    const rc = sb?.channel(remoteChannel(remoteCode), { config: { broadcast: { self: false } } });
    if (rc) {
      const answer = (event: string, payload: object) => cast(rc, event, payload);
      for (const event of ["cmd", "hello", "find"]) rc.on("broadcast", { event }, ({ payload }) => onMessage(event, payload, answer));
      rc.subscribe((status) => { if (status === "SUBSCRIBED") answer("state", stateNow()); });
      remoteRef.current = rc;
    }
    const helper = lanOn ? openScreenLan({
      code: () => remoteCode,
      onInfo: setLan,
      onJoin: () => helper?.send("state", stateNow()),
      onEvent: (event, payload, from) => {
        // A presenter on another computer shows the same slides, so it asks for them
        if (event === "deck") helper?.send("deck", { name: nameRef.current, deck: here.current.deck }, from);
        else onMessage(event, payload, (e, p) => helper?.send(e, p, from));
      },
    }) : null;
    lanRef.current = helper;
    return () => {
      remoteRef.current = null; lanRef.current = null;
      helper?.close();
      if (sb && rc) void sb.removeChannel(rc);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, presenter, remoteCode, replaced, lanOn]);

  // The songs that can be added, and the font their lines are measured with: ready before anyone asks
  const service = !presenter && !replaced && !!deck?.service, font = deck?.font;
  useEffect(() => {
    bookRef.current = service ? openSongBook(liveChurch) : null;
    if (service) for (const w of ["400", "700"]) void document.fonts?.load(`${w} 40px "${font}"`).catch(() => undefined);
  }, [service, liveChurch, font]);

  // The Exit button shows for 3 seconds after the mouse moves or the screen is touched
  const [showExit, setShowExit] = useState(false);
  useEffect(() => {
    let timer = 0;
    const wake = () => { setShowExit(true); window.clearTimeout(timer); timer = window.setTimeout(() => setShowExit(false), 3000); };
    window.addEventListener("pointermove", wake);
    window.addEventListener("pointerdown", wake);
    return () => { window.removeEventListener("pointermove", wake); window.removeEventListener("pointerdown", wake); window.clearTimeout(timer); };
  }, []);

  if (replaced) {
    return <div className="projector-message">This presentation is now showing in another window. You can close this one.</div>;
  }

  if (!deck) {
    return (
      <div className="projector-message">
        No slides yet. Go to the lyrics page, paste the song, then press "Open projector view".
      </div>
    );
  }

  const total = deck.slides.length;

  // Presenter buttons send the same commands as the keys
  const send = (cmd: string, arg?: number) => {
    if (presenter && !connected) return;   // no screen window open: nothing to command
    if (chRef.current) chRef.current.postMessage({ type: "cmd", cmd, index: arg });
  };

  if (presenter) {
    // The lock switch and the phone count: the screen window holds them and tells this window
    const sendLock = (on: boolean) => chRef.current?.postMessage({ type: "lock", on });
    const add: AddLink | null = deck.service ? {
      unseen, found,
      find: (q) => chRef.current?.postMessage({ type: "find", q }),
      add: (song) => chRef.current?.postMessage({ type: "cmd", cmd: "add", song }),
      undo: (key) => chRef.current?.postMessage({ type: "cmd", cmd: "undo", key }),
    } : null;
    return <Presenter add={add} deck={deck} state={{ index, blackout, waiting, logo, clear }} connected={connected} send={send} phoneAt={phoneAt} locked={locked} phones={phones} onLock={sendLock} lan={lan} />;
  }

  if (blackout) {
    return <div className="projector-blackout" onClick={() => setBlackout(false)}><ExitButton show={showExit} /></div>;
  }

  if (logo) {
    let src = "";
    try { src = localStorage.getItem(LOGO_KEY) || ""; } catch { /* storage blocked */ }
    return (
      <div className="projector-logo">
        {src ? <img src={src} alt={CHURCH_NAME} /> : <div>{CHURCH_NAME}</div>}
        <ExitButton show={showExit} />
      </div>
    );
  }

  if (waiting) {
    return <div className="projector-waiting"><HoldCanvas /><ExitButton show={showExit} /></div>;
  }

  const slide = clear ? { ...deck.slides[index], rows: [], segs: [], ref: undefined, label: undefined } : deck.slides[index];
  return (
    <>
      {draw(slide, "", () => move((i) => Math.min(total - 1, i + 1)))}
      <div className="counter">{index + 1} / {total}</div>
      <ExitButton show={showExit} />
    </>
  );
}
