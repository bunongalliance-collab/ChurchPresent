import { useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { onAuthChange, supabase } from "../lib/supabase";
import { cacheReadingCategories, cacheReadings, loadCachedReadingCategories, loadCachedReadings } from "../lib/offlineCache";
import { parseRows, readingCategoryRowSchema, readingRowSchema } from "../lib/schemas";
import { QUEUED_NOTE, newId, saveRow } from "../lib/outbox";
import { canEdit, churchReady, currentChurchId, saveChurchId, useChurch } from "../lib/church";
import SlideshowStrip from "../components/SlideshowStrip";
import { StepPill, useCarousel } from "../components/StepPill";
import { queueReading, recordAdded } from "../lib/slideshowQueue";
import NavBar from "../components/NavBar";
import { toast } from "../lib/toast";
import { READING_BOX_H, RECOMMENDED_PT, SCRIPTURE_BOX_W, SLIDE_PAD, browserMeasure, isReadMarker, layoutPassage, passageAutoSize, setSectionRead } from "../lib/slides";
import { carryFormattingSlides, carryLines, contrastText, HIGHLIGHT_OPTIONS, parseRich, setColors, setVerseMode, stripMarkers, TEXT_COLOR_OPTIONS, toggleMarker, type RichSeg } from "../lib/richtext";
import FormatCard, { type FormatCardProps } from "../components/FormatCard";
import FormatRow from "../components/FormatRow";
import { activeListAt, expandLists, toggleList, type ListKind } from "../lib/lists";
import { fmtAt, tokenLenAt } from "../lib/richeditor";
import { breakAt } from "../lib/slideBreak";
import { liveSelection, setTextSelection, VerseTextBox } from "../components/RichTextBox";
import { cleanLines, flowWords, keptState, LineKeeper } from "../lib/hardLines";
import { PICKER_PRESETS } from "../lib/slides";

// Theme colours for the Readings page: the five shared picker presets. Saved slides keep their own colours.
const READING_THEMES: { name: string; bg: string; fg: string }[] = [...PICKER_PRESETS];
import { photoTextColour } from "../lib/background";
import { downloadDeckPptx } from "../lib/pptx";
import { DEFAULT_SCRIM, OBSIDIAN_BG, OBSIDIAN_FG, slideBackground, startLook } from "../lib/background";
import type { ProjDeck, ProjSlide } from "./Projector";
import { mayDiscard, readingDirty, useUnsaved } from "../lib/unsaved";
import AdaptiveHint from "../components/AdaptiveHint";
import { readingKey } from "../lib/adaptive/rules";
import { useAdaptiveField } from "../lib/adaptive/useAdaptiveField";

// Readings V2: the Readings page in the Lyric V2 layout (find | edit | check). Same data and storage as Readings.
// Readings: non-song passages (Scripture readings, responsive readings, prayers, declarations...).
// Signed in: stored in Supabase (readings, reading_categories). Otherwise: this browser only.

export interface ReadingLook { font: string; perSlide: number; customSize: number; bg: string; fg: string; align?: "left" | "center" | "right" | "justify"; valign?: "auto" | "top" | "middle" | "bottom"; photo?: string | null; scrim?: number }
export interface Reading { id: string; number: string; title: string; subtitle: string; categoryId: string | null; content: string; look: Partial<ReadingLook>; owner?: string; church?: string }
export interface Category { id: string; name: string; sort: number }

const SEED_CATEGORIES = ["Scripture", "Responsive Reading", "Prayer", "Declaration", "Church Orders", "Special Occasions", "Other"];
const DEFAULT_LOOK: ReadingLook = { font: "Arial", perSlide: 4, customSize: 0, bg: OBSIDIAN_BG, fg: OBSIDIAN_FG, align: "left", valign: "auto" };
// Vertical position of the text block: Auto and Middle centre it, Top and Bottom anchor it
const vOf = (v?: ReadingLook["valign"]): "flex-start" | "center" | "flex-end" => (v === "top" ? "flex-start" : v === "bottom" ? "flex-end" : "center");
const PROJECTOR_KEY = "lyricsDeck";
const LOCAL_READINGS = "readingsLocal";
const LOCAL_CATEGORIES = "readingCategoriesLocal";
const FAV_KEY = "readingFavourites";
const RECENT_KEY = "readingRecent";
const DRAFT_KEY = "readingDraft";

const load = <T,>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; } catch { return fallback; } };
const store = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage blocked */ } };
const uid = () => Math.random().toString(36).slice(2, 10);

// Paragraphs are separated by blank lines. Each paragraph starts a new slide (never mixed with the next one).
// The paragraphs of a reading (split at blank lines). A "@read" line directly above a paragraph marks it as read
// on the lower third; the marker line itself is not shown. `start` is the paragraph's first line in the text.
function readParagraphs(content: string): { text: string; read: boolean; start: number }[] {
  const out: { text: string; read: boolean; start: number }[] = [];
  let cur: string[] = [];
  let start = 0;
  let read = false;
  let pending = false;
  const end = () => { if (cur.length) out.push({ text: cur.join("\n"), read, start }); cur = []; read = false; };
  content.split("\n").forEach((raw, idx) => {
    if (isReadMarker(raw)) { end(); pending = true; return; }
    if (!raw.trim()) { end(); pending = false; return; }
    if (!cur.length) { start = idx; read = pending; pending = false; }
    cur.push(raw);
  });
  end();
  return out;
}

export function readingSlides(content: string, look: ReadingLook): { rows: string[]; size: number; tooWide: string[]; read: boolean; start: number }[] {
  // List items show as "• " or "1. " on the slides
  const paragraphs = readParagraphs(content).map((p) => ({ ...p, lines: expandLists(p.text).split("\n").filter((l) => l.trim()) })).filter((p) => p.lines.length);
  const all = paragraphs.flatMap((p) => p.lines);
  if (!all.length) return [];
  // One font size for the whole reading, measured in the browser; words wrap and each paragraph fills the slides it needs
  const measure = browserMeasure(look.font);
  const size = look.customSize > 0 ? look.customSize : passageAutoSize(all.join(" ").split(/\s+/).filter(Boolean), look.font, RECOMMENDED_PT, measure);
  return paragraphs.flatMap((p) => {
    const words = flowWords(p.lines); // a line typed with Return starts a new line
    const laidOut = layoutPassage(words, look.font, size, SCRIPTURE_BOX_W, READING_BOX_H, measure);
    const tooWide = laidOut.tooWide;
    // Colours and bold/italic carry from one row to the next, so every row of a coloured run is coloured
    const laid = carryFormattingSlides(laidOut.slides);
    return laid.map((rows, k) => ({ rows, size, tooWide: k === 0 ? tooWide : [], read: p.read, start: p.start }));
  });
}

// Formatted segments of a row, for the preview and the projector
const segsOf = (rows: string[]): RichSeg[][] => rows.map((r) => parseRich(r));

function RowText({ rows }: { rows: string[] }) {
  return (
    <>
      {segsOf(rows).map((line, ri) => (
        <span key={ri} className="pv-row">
          {line.map((seg, k) => (
            <span key={k} style={{ fontWeight: seg.bold ? 700 : undefined, fontStyle: seg.italic ? "italic" : undefined, textDecoration: seg.underline ? "underline" : undefined, color: seg.color, backgroundColor: seg.highlight }}>{seg.text}</span>
          ))}
        </span>
      ))}
    </>
  );
}

export default function ReadingsV2() {
  const draft = useMemo(() => { try { return JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "null"); } catch { return null; } }, []);
  const [title, setTitle] = useState<string>(draft?.title ?? "");
  const [number, setNumber] = useState<string>(draft?.number ?? "");
  const [subtitle, setSubtitle] = useState<string>(draft?.subtitle ?? "");
  const [categoryId, setCategoryId] = useState<string>(draft?.categoryId ?? "");
  const [content, setContent] = useState<string>(draft?.content ?? "");
  const [look, setLook] = useState<ReadingLook>(() => {
    const l: ReadingLook = { ...DEFAULT_LOOK, ...(draft?.look ?? {}) };
    return draft?.selectedId ? l : startLook(l);   // a saved reading keeps its own colours
  });

  const [readings, setReadings] = useState<Reading[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedId, setSelectedId] = useState<string>(draft?.selectedId ?? "");
  const [query] = useState("");
  const [filterCat, setFilterCat] = useState(""); // "" all, "none" = Other (no category), else a category id
  const [favorites, setFavorites] = useState<string[]>(() => load(FAV_KEY, []));
  const [recent, setRecent] = useState<string[]>(() => load(RECENT_KEY, []));
  const [session, setSession] = useState<Session | null>(null);
  const [, setStatus] = useState("");
  const [, setStatusIsError] = useState(false);
  const [, setAddedNow] = useState<string[]>([]);
  const [sel, setSel] = useState({ start: 0, end: 0 });
  const seedingFor = useRef<string | null>(null);
  // The current church decides which categories show and who may edit; switching church reloads them
  const church = useChurch();
  const churchKey = church.ready ? church.current?.id ?? "" : null;
  const user = session?.user ?? null;

  const say = (msg: string, error = false) => { setStatus(msg); setStatusIsError(error); toast(msg, error); };

  useEffect(() => {
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ selectedId, title, number, subtitle, categoryId, content, look })); } catch { /* blocked */ }
  }, [selectedId, title, number, subtitle, categoryId, content, look]);

  // ----- Loading (Supabase when configured, otherwise this browser) -----
  const refresh = async (u: Session["user"] | null) => {
    if (supabase) {
      // The readings do not depend on the church, so their request starts at once
      const readingsP = Promise.resolve(supabase.from("readings").select("id, number, title, subtitle, category_id, content, look, owner_id, church_id").order("updated_at", { ascending: false }));
      // Categories belong to the current church (or are your own without one), so know the church first
      if (u) await churchReady();
      const catChurch = u ? currentChurchId() : null;
      const [r, c] = await Promise.all([
        readingsP,
        u ? (catChurch ? supabase.from("reading_categories").select("id, name, sort_order").eq("church_id", catChurch) : supabase.from("reading_categories").select("id, name, sort_order").is("church_id", null)).order("sort_order") : Promise.resolve({ data: [], error: null }),
      ]);
      if (r.error) {
        // Offline: show the readings saved on this device
        const savedReadings = await loadCachedReadings();
        const savedCats = await loadCachedReadingCategories();
        if (savedReadings.length) {
          setReadings(savedReadings.map((x) => ({ id: x.id, number: x.number, title: x.title, subtitle: x.subtitle, categoryId: x.categoryId, content: x.content, look: (x.look ?? {}) as Reading["look"], owner: x.owner ?? "", church: x.church })));
          setCategories(savedCats.map((x) => ({ id: x.id, name: x.name, sort: x.sort })));
          say("Offline: showing the readings saved on this device.");
        } else {
          say("Could not load readings: " + r.error.message, true);
        }
        return;
      }
      const parsedReadings = parseRows(readingRowSchema, r.data ?? []);
      const rows = parsedReadings.rows.map((x) => ({ id: x.id, number: x.number, title: x.title, subtitle: x.subtitle, categoryId: x.category_id, content: x.content, look: x.look as Reading["look"], owner: x.owner_id, church: x.church_id }));
      setReadings(rows);
      void cacheReadings(rows);
      if (parsedReadings.dropped) say(`${parsedReadings.dropped} reading${parsedReadings.dropped === 1 ? "" : "s"} could not be read and ${parsedReadings.dropped === 1 ? "was" : "were"} skipped.`, true);
      const parsedCats = parseRows(readingCategoryRowSchema, c.data ?? []);
      let cats: Category[] = parsedCats.rows.map((x) => ({ id: x.id, name: x.name, sort: x.sort_order }));
      if (u && !cats.length) {
        // Seed once per user: two loads can run at the same time (session check and auth event)
        if (seedingFor.current === `${u.id}/${catChurch}`) return;
        seedingFor.current = `${u.id}/${catChurch}`;
        const rows = SEED_CATEGORIES.map((name, i) => ({ owner_id: u.id, church_id: catChurch, name, sort_order: i }));
        const { data: seeded } = await supabase.from("reading_categories").insert(rows).select("id, name, sort_order");
        cats = (seeded ?? []).map((x) => ({ id: x.id, name: x.name, sort: x.sort_order }));
      }
      setCategories(cats);
      if (u && cats.length) void cacheReadingCategories(cats.map((x) => ({ id: x.id, name: x.name, sort: x.sort })));
    } else {
      setReadings(load(LOCAL_READINGS, []));
      let cats = load<Category[]>(LOCAL_CATEGORIES, []);
      if (!cats.length) { cats = SEED_CATEGORIES.map((name, i) => ({ id: uid(), name, sort: i })); store(LOCAL_CATEGORIES, cats); }
      setCategories(cats);
    }
  };

  useEffect(() => {
    if (!supabase) { refresh(null); return; }
    // The auth listener reports the current session as soon as it starts, so the first load happens there (not twice)
    const unsubAuth = onAuthChange((s) => { setSession(s); refresh(s?.user ?? null); });
    return unsubAuth;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Switching church shows that church's categories
  const lastChurch = useRef<string | null>(null);
  useEffect(() => {
    if (churchKey === null) return;
    if (lastChurch.current !== null && lastChurch.current !== churchKey && user) void refresh(user);
    lastChurch.current = churchKey;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [churchKey]);

  useEffect(() => store(FAV_KEY, favorites), [favorites]);
  useEffect(() => store(RECENT_KEY, recent), [recent]);

  const catName = (id: string | null) => categories.find((c) => c.id === id)?.name ?? "Other";

  // Library: search, category filter, favourites, recent
  const q = query.trim().toLowerCase();
  // "Other" is the seeded category; readings with no category also count as Other
  const otherId = categories.find((c) => c.name === "Other")?.id ?? "";
  // Ascending by number (numeric, so 2 comes before 10); readings without a number go last, then by title
  const byNumber = (x: Reading, y: Reading) => {
    const nx = parseFloat(x.number), ny = parseFloat(y.number);
    const hx = !isNaN(nx), hy = !isNaN(ny);
    if (hx !== hy) return hx ? -1 : 1;
    if (hx && hy && nx !== ny) return nx - ny;
    return (x.title || "").localeCompare(y.title || "", undefined, { numeric: true });
  };
  const visible = readings.filter((r) => {
    if (filterCat && filterCat === otherId ? !(r.categoryId === null || r.categoryId === otherId) : filterCat && r.categoryId !== filterCat) return false;
    return !q || `${r.title} ${r.content}`.toLowerCase().includes(q);
  }).sort(byNumber);
  const favs = visible.filter((r) => favorites.includes(r.id));
  const recents = recent.map((id) => visible.find((r) => r.id === id)).filter((r): r is Reading => !!r);

  // Category suggested from what the church usually picks for that Bible book (lib/adaptive). Filled in on a new reading only.
  const open = readings.find((r) => r.id === selectedId);
  const categoryHint = useAdaptiveField("reading.category", categories.length && (!selectedId || (open && canEdit(open))) ? readingKey(content, subtitle) : null, {
    value: categoryId, setValue: setCategoryId, form: selectedId || "new", mayFill: !selectedId,
    allowed: (v) => categories.some((c) => c.id === v),
  });

  // The form and the selected reading
  function fillForm(r: Reading | null) {
    categoryHint.reset();
    if (r) setRecent((cur) => [r.id, ...cur.filter((x) => x !== r.id)].slice(0, 8));
    setSelectedId(r?.id ?? "");
    setTitle(r?.title ?? "");
    setNumber(r?.number ?? "");
    setSubtitle(r?.subtitle ?? "");
    setCategoryId(r?.categoryId ?? "");
    setContent(r?.content ?? "");
    if (r?.look && Object.keys(r.look).length) setLook({ ...DEFAULT_LOOK, ...r.look });
    else if (!r) setLook(startLook);
    say(r ? `Opened "${r.title || "(untitled)"}".` : "New reading. Type or paste the text.");
  }
  // Before the editor is replaced: ask when it holds changes that aren't saved
  const dirty = () => readingDirty(readings.find((r) => r.id === selectedId) ?? null, { title, number, subtitle, categoryId, content, look });
  const mayLeave = () => mayDiscard(dirty(), "reading", title);
  // For the warning when the tab is closed (unknown while the open reading's saved copy hasn't loaded)
  useUnsaved("reading", selectedId && !readings.length ? null : dirty(), title);
  function newReading() { if (!mayLeave()) return; fillForm(null); setTitle(""); setNumber(""); setSubtitle(""); setContent(""); }

  const selected = readings.find((r) => r.id === selectedId) ?? null;
  const owned = !supabase || !selected || canEdit(selected);
  // An edited saved reading: offer to approve the update or not
  const pendingUpdate = selected && owned && (selected.content !== content || selected.title !== title.trim() || (selected.categoryId ?? "") !== categoryId || selected.number !== number.trim() || selected.subtitle !== subtitle.trim()) ? selected : null;

  // ----- Save: updates your own reading in place; someone else's, or copy=true, makes a new copy -----
  async function save(copy = false): Promise<Reading | null> {
    if (!content.trim()) { say("Type or paste the reading before saving.", true); return null; }
    if (supabase && !user) { say("Sign in to save readings.", true); return null; }
    const existing = copy ? null : selected && owned ? selected : null;
    const row = { title: title.trim(), number: number.trim(), subtitle: subtitle.trim(), category_id: categoryId || null, content, look };
    if (supabase && user) {
      const id = existing ? existing.id : newId();
      const r = existing
        ? await saveRow({ table: "readings", op: "update", id, data: row })
        : await saveRow({ table: "readings", op: "insert", id, data: { ...row, owner_id: user.id, church_id: saveChurchId() } });
      if (r.status === "error") { say("Could not save: " + r.message, true); return null; }
      // Only a choice made now: a new reading, or a category that differs from the saved one
      if (r.status === "sent" && !copy && (!selected || (selected.categoryId ?? "") !== categoryId)) categoryHint.record(categoryId);
      const saved: Reading = { id, number: row.number, title: row.title, subtitle: row.subtitle, categoryId: row.category_id, content, look,
        owner: existing ? existing.owner : user.id, church: existing ? existing.church : (saveChurchId() ?? undefined) };
      if (r.status === "queued") {
        // No connection: show the reading now; it uploads when the device is back online
        setReadings((cur) => (cur.some((x) => x.id === saved.id) ? cur.map((x) => (x.id === saved.id ? saved : x)) : [saved, ...cur]));
        say(QUEUED_NOTE);
      } else {
        await refresh(user);
      }
      setSelectedId(saved.id);
      return saved;
    }
    const list = load<Reading[]>(LOCAL_READINGS, []);
    const id = existing?.id ?? uid();
    const item: Reading = { id, number: row.number, title: row.title, subtitle: row.subtitle, categoryId: row.category_id, content, look };
    const idx = list.findIndex((r) => r.id === id);
    if (idx >= 0) list[idx] = item; else list.unshift(item);
    store(LOCAL_READINGS, list);
    await refresh(null);
    setSelectedId(id);
    return item;
  }

  async function onSaveCopy() {
    if (await save(true)) say(supabase ? "Copy saved. The original stays as it is." : "Copy saved in this browser. The original stays as it is.");
  }
  async function onSave() {
    if (await save()) say(supabase ? "Reading saved." : "Reading saved in this browser.");
  }
  async function onApprove() {
    if (await save()) say("Update approved and saved.");
  }
  function onDecline() {
    if (selected) fillForm(selected);
    say("Update not saved. The reading is back to its saved version.");
  }



  // The text box shows the reading without the typed-Return marks (see lib/hardLines.ts); every edit goes through
  // editContent, which puts them back
  const boxText = cleanLines(content);
  const lineKeeper = useMemo(() => new LineKeeper(), [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps
  const editContent = (text: string, undo = false) => setContent(lineKeeper.edit(content, text, undo));

  // ----- Formatting on the selected text (same behaviour as the Scripture text box) -----
  const active = () => {
    let at = sel.start;
    if (sel.end > sel.start) while (at < sel.end && tokenLenAt(boxText, at)) at += tokenLenAt(boxText, at);
    return fmtAt(boxText, at);
  };
  function put(text: string, start: number, end: number) {
    editContent(text);
    requestAnimationFrame(() => { const el = document.getElementById("rv2-content"); if (el) setTextSelection(el, text, start, end); });
  }
  function needSelection() {
    if (sel.start === sel.end) { say("Select the text in the box first, then choose the formatting.", true); return true; }
    return false;
  }
  function applyMarker(token: string) {
    if (needSelection()) return;
    const r = toggleMarker(boxText, sel.start, sel.end, token);
    if (!r) return;
    const text = carryLines(r.text);
    put(text, r.start, r.end);
  }
  // Colours the selection, replacing an earlier colour; pressing the same colour again removes it
  function applyColor(hex: string, kind: "text" | "highlight") {
    if (needSelection()) return;
    const key = kind === "text" ? "c" : "h";
    let at = sel.start;
    while (at < sel.end && tokenLenAt(boxText, at)) at += tokenLenAt(boxText, at);
    const off = fmtAt(boxText, at)[key] === hex;
    const r = kind === "text"
      ? setColors(boxText, sel.start, sel.end, { c: off ? null : hex })
      : setColors(boxText, sel.start, sel.end, off ? { h: null, c: null } : { h: hex, c: contrastText(hex) });
    if (r) put(r.text, r.start, r.end);
  }
  // Normal text / verse number on the selected text; pressing it again goes back to automatic
  function applyVerseMode(mode: "v" | "n") {
    if (sel.start === sel.end) { say("Select the text in the box first.", true); return; }
    const r = setVerseMode(boxText, sel.start, sel.end, mode);
    if (r) put(r.text, r.start, r.end);
  }
  function clearFormat() {
    if (needSelection()) return;
    const from = sel.start, to = sel.end;
    put(boxText.slice(0, from) + stripMarkers(boxText.slice(from, to)) + boxText.slice(to), from, from + stripMarkers(boxText.slice(from, to)).length);
  }

  // Bulleted or numbered list on the selected lines; pressing the same list again turns it off
  function applyList(kind: ListKind) {
    const at = liveSelection("rv2-content", boxText) ?? sel;
    const r = toggleList(boxText, at.start, at.end, kind);
    put(r.text, r.start, r.end);
  }

  // ----- Slides -----
  const slides = useMemo(() => readingSlides(content, look), [content, look]);
  const size = slides[0]?.size ?? 0;
  const [index, setIndex] = useState(0);
  const cur = Math.min(index, Math.max(0, slides.length - 1));
  useEffect(() => { setIndex(0); }, [selectedId]);

  function buildDeck(): ProjDeck {
    return {
      font: look.font, size, bg: look.bg, fg: look.fg, showLabels: false,
      photo: look.photo || undefined, scrim: look.scrim ?? DEFAULT_SCRIM,
      slides: slides.map((s) => ({ rows: s.rows, pad: SLIDE_PAD, ...(s.read ? { fmt: { read: true } } : {}), align: look.align ?? "left", vertical: vOf(look.valign), segs: segsOf(s.rows).map((line) => line.map((seg) => ({ text: seg.text, f: seg.bold || seg.italic || seg.underline || seg.color || seg.highlight ? { bold: seg.bold, italic: seg.italic, underline: seg.underline, color: seg.color, highlight: seg.highlight } : null }))), size } as ProjSlide)),
    };
  }
  function present() {
    if (!slides.length) return;
    try { localStorage.setItem(PROJECTOR_KEY, JSON.stringify(buildDeck())); } catch { /* blocked */ }
    window.open(`${import.meta.env.BASE_URL}#projector`, "_blank");
  }
  function download() {
    if (!slides.length) return;
    downloadDeckPptx(buildDeck(), title || "Reading");
  }

  // ----- Presentation Builder -----
  const [addedList, setAddedList] = useState<{ id: string; title: string }[]>([]);
  // "✓ Added" on the button for a moment after each add
  const [justAdded, setJustAdded] = useState(false);
  function addToPresentation() {
    if (!slides.length) { say("Type or paste the reading first.", true); return; }
    const item = { kind: "reading", id: uid(), title: title.trim() || "Reading", categoryName: categoryId ? catName(categoryId) : "Other", font: look.font, bg: look.bg, fg: look.fg, size, photo: look.photo || undefined, scrim: look.scrim, slides: slides.map((s) => ({ rows: s.rows, size: s.size, align: look.align ?? "left", vertical: vOf(look.valign) })) };
    // Every added reading waits for the Builder (before, a second reading replaced the first)
    queueReading(item);
    recordAdded({ id: item.id, kind: "reading", label: item.title });
    // Keep the newest 8 additions for the Builder's Recent readings list
    try {
      const log = JSON.parse(localStorage.getItem("addedReadingsLog") || "[]") as unknown[];
      localStorage.setItem("addedReadingsLog", JSON.stringify([item, ...log.filter((x) => (x as { id?: string }).id !== item.id)].slice(0, 8)));
    } catch { /* storage blocked */ }
    setAddedList((cur) => [{ id: item.id, title: item.title }, ...cur].slice(0, 20));
    setAddedNow((cur) => [...cur, item.id]);
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 2500);
    say(`✓ Added "${item.title}" to the presentation. Open the Presentation Builder to arrange it.`);
  }

  const isFav = !!selected && favorites.includes(selected.id);
  const [libOpen, setLibOpen] = useState(false); // phone only: the list is folded until a reading is chosen
  const toggleFav = () => selected && setFavorites((cur) => (cur.includes(selected.id) ? cur.filter((x) => x !== selected.id) : [...cur, selected.id]));
  const rowName = (r: Reading) => `${r.number ? r.number + ". " : ""}${r.title || (r.content.split("\n").find((l) => l.trim()) || "(untitled)").slice(0, 40)}`;
  const row = (r: Reading, group: string) => (
    <li key={`${group}-${r.id}`}>
      <button type="button" className="lv2-song" aria-current={r.id === selectedId ? "true" : undefined} onClick={() => { if (r.id !== selectedId) { if (!mayLeave()) return; fillForm(r); } else if (window.matchMedia("(max-width: 767px)").matches) goStep(1); setLibOpen(false); }}>
        <span className="lv2-song-name">{rowName(r)}</span>
        <span className="lv2-song-meta">{r.categoryId ? catName(r.categoryId) : "Other"}</span>
        {/* Phones only: the open reading says where its words are */}
        <span className="lv2-song-next" aria-hidden="true">Words ›</span>
      </button>
    </li>
  );
  const pickerEmpty = !readings.length ? "No saved readings yet. Type a reading and save it to start the list." : !visible.length ? "No readings in this category." : "";

  // Phones: the three steps and the slideshow swipe as a carousel (see components/StepPill.tsx and index.css, "Lyric carousel")
  const { gridRef, step, goStep, onGridScroll } = useCarousel();
  const stepPill = <StepPill labels={["Reading", "Words", "Slides", "Show"]} step={step} onGo={goStep} />;

  // The format controls for the reading. The desktop row and the phone card both take these props.
  const fmt: FormatCardProps = {
    label: "Format reading",
    themes: READING_THEMES.slice(0, 10),
    theme: { bg: look.bg, fg: look.fg },
    onTheme: (t) => setLook({ ...look, bg: t.bg, fg: t.fg }),
    // The page's background photo, under a dark layer (the same control as Lyric)
    photo: look.photo ?? null,
    scrim: look.scrim ?? DEFAULT_SCRIM,
    onPhoto: (url) => setLook({ ...look, photo: url, fg: photoTextColour(url) ?? look.fg }),
    onScrim: (s) => setLook({ ...look, scrim: s }),
    textColours: TEXT_COLOR_OPTIONS,
    text: active().c ?? null,
    onText: (hex) => applyColor(hex, "text"),
    highlights: HIGHLIGHT_OPTIONS,
    highlight: active().h ?? null,
    onHighlight: (hex) => applyColor(hex, "highlight"),
    size: look.customSize || size || 60,
    sizeAuto: !look.customSize,
    autoLabel: size ? `Automatic size: ${size} pt` : undefined,
    onSize: (n) => setLook({ ...look, customSize: n ?? 0 }),
    marks: { b: !!active().b, i: !!active().i, u: !!active().u, onMark: (k) => applyMarker(k === "b" ? "**" : k === "i" ? "~~" : "__") },
    verse: { normal: !!active().n, verse: !!active().v, onVerse: (m) => applyVerseMode(m) },
    onClear: clearFormat,
    lists: { active: activeListAt(boxText, sel.start, sel.end), onList: applyList },
    onReset: () => editContent(stripMarkers(boxText)),
    keepLines: { state: keptState(content), onToggle: () => setContent(lineKeeper.toggle(content)) },
    // Break+: a blank line at the cursor starts a new slide (the auto-split still runs on each part)
    onBreak: () => {
      const at = liveSelection("rv2-content", boxText) ?? sel;
      const r = breakAt(boxText, at.start);
      if ("error" in r) say(r.error, true);
      else put(r.text, r.caret, r.caret);
    },
    align: { value: look.align ?? "left", options: [{ v: "left", label: "Left", path: "" }, { v: "center", label: "Centre", path: "" }, { v: "right", label: "Right", path: "" }, { v: "justify", label: "Justify", path: "" }], onChange: (v) => setLook({ ...look, align: v as ReadingLook["align"] }) },
    valign: { value: look.valign ?? "auto", options: [{ v: "auto", label: "Auto", path: "" }, { v: "top", label: "Top", path: "" }, { v: "middle", label: "Middle", path: "" }, { v: "bottom", label: "Bottom", path: "" }], onChange: (v) => setLook({ ...look, valign: v as ReadingLook["valign"] }) },
  };
  const slideshowExtra = addedList.slice().reverse().map((a) => ({ id: a.id, label: a.title, kind: "reading" as const }));

  return (
    <>
      <NavBar center={stepPill} />
    <main className="lv2 lf ref rl">
      <h1 className="sr-only">Readings</h1>
      <header className="lv2-top">
        {/* Wide screens: the slideshow strip sits on the title row. Phones show it as the fourth carousel column instead */}
        <div className="lv2-top-desk">
          <SlideshowStrip inline extra={slideshowExtra}>
            <div className="lv2-top-actions lv2-top-actions-desk">
              <button className="secondary" onClick={download} disabled={!slides.length}>Download PowerPoint</button>
              <button className="primary" onClick={present} disabled={!slides.length}>Present</button>
            </div>
          </SlideshowStrip>
        </div>
      </header>

      <div className="lv2-grid" ref={gridRef} onScroll={onGridScroll}>
        {/* Find a reading */}
        <div className={`lf-stop lf-s1${step === 0 ? " is-focused" : ""}`}>
        <aside className={`lv2-card lv2-lib${libOpen ? " open" : ""}`} aria-label="Reading library">
          <div className="lv2-step-head"><span className="lv2-step-n">1</span><h2>Choose a reading</h2></div>
          {/* Phone: one row showing the current reading; the list opens from it */}
          <button type="button" className="lv2-lib-toggle" aria-expanded={libOpen} onClick={() => setLibOpen((v) => !v)}>
            <span className="lv2-lib-current">{selected ? rowName(selected) : "Choose a reading"}</span>
            <span className="lv2-lib-chev" aria-hidden="true">{libOpen ? "▴" : "▾"}</span>
          </button>
          <div className="lv2-lib-head">
            <select className="rd-filter" value={filterCat} onChange={(e) => setFilterCat(e.target.value)} aria-label="Filter by category">
              <option value="">All categories</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button type="button" className="secondary lv2-new" onClick={newReading}>+ New reading</button>
          </div>
          <ul className="lv2-songs">
            {pickerEmpty && <li className="lv2-list-note">{pickerEmpty}</li>}
            {filterCat ? (
              <>
                {visible.length > 0 && <li className="lv2-group">Results ({visible.length})</li>}
                {visible.map((r) => row(r, "res"))}
              </>
            ) : (
              <>
                {favs.length > 0 && <li className="lv2-group">Favourites</li>}
                {favs.map((r) => row(r, "fav"))}
                {recents.length > 0 && <li className="lv2-group">Recently used</li>}
                {recents.map((r) => row(r, "rec"))}
                {visible.length > 0 && <li className="lv2-group">All readings</li>}
                {visible.map((r) => row(r, "all"))}
              </>
            )}
          </ul>
        </aside>
        </div>

        {/* Edit the reading */}
        <div className={`lf-stop lf-s2${step === 1 ? " is-focused" : ""}`}>
        <section className="lv2-card lv2-editor" aria-label="Reading editor">
          <div className="lv2-step-head"><span className="lv2-step-n">2</span><h2>Check the words</h2>
            <button className="primary small step-save" onClick={onSave}>Save Reading</button>
            <button className="secondary small" onClick={onSaveCopy} title="Saves a new reading and leaves this one as it is">Save as copy</button>
          </div>
          <div className="lv2-title-row">
            <input className="lv2-title" aria-label="Reading title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Reading title" />
            <input className="lv2-number" aria-label="Number" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="No." />
            <button type="button" className={`lv2-star${isFav ? " on" : ""}`} onClick={toggleFav} disabled={!selected} aria-label="Favourite this reading" aria-pressed={isFav} title={selected ? "Favourite" : "Save or choose a reading to favourite it"}>★</button>
          </div>
          <div className="lv2-meta-row">
            <input aria-label="Subtitle" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} placeholder="Subtitle / reference" className="lv2-subtitle" />
            <select aria-label="Category" value={categoryId || otherId} onChange={(e) => setCategoryId(e.target.value)}>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {/* An empty category already shows as Other, so Other is never suggested in words */}
            {categoryHint.mode && categoryHint.value !== otherId && (
              <span className="adh-row"><AdaptiveHint field={categoryHint} name="category" label={categories.find((c) => c.id === categoryHint.value)?.name ?? ""} /></span>
            )}
          </div>

          {pendingUpdate && (
            <div className="lv2-approve" role="alert">
              <span><strong>Update this reading?</strong> You changed “{pendingUpdate.title || "this reading"}”.</span>
              <span className="lv2-approve-actions">
                <button className="primary small" onClick={onApprove}>Approve update</button>
                <button className="secondary small" onClick={onDecline}>Don’t update</button>
              </span>
            </div>
          )}
          {selected && !owned && <p className="lv2-status">This reading belongs to someone else. Saving makes your own copy.</p>}

          <div className="lv2-lyrics-field">
            <label className="lv2-field-label" htmlFor="rv2-content">Reading content</label>
            <FormatRow {...fmt} />
            <VerseTextBox id="rv2-content" value={boxText} onChange={editContent} onSelect={(start, end) => setSel({ start, end })} numbers={false} />
          </div>


            {slides.some((x) => x.tooWide.length > 0) && <p className="sc-warn" role="alert">A word is too wide for the slide at this size. Reduce the font size.</p>}

                {(step === 1 || step === 2) && <FormatCard {...fmt} />}
        </section>
        </div>

        {/* Check the slides */}
        <div className={`lf-stop lf-s3${step === 2 ? " is-focused" : ""}`}>
        <aside className={`lv2-card lv2-preview${slides.length ? "" : " empty"}`} aria-label="Slide preview">
          <div className="lv2-preview-head"><div className="lv2-step-head lv2-preview-row"><span className="lv2-step-n">3</span><h2>Preview the slides</h2>
            {/* Wider screens: Add to Presentation on the heading's row (phones keep it at the bottom of the preview) */}
            <button className={`primary lv2-add lv2-add-head${justAdded ? " flash" : ""}`} onClick={addToPresentation} disabled={!slides.length}>{justAdded ? "✓ Added" : "+ Add to Presentation"}</button>
          </div><span className="lv2-sub">Generated from the current text</span></div>
          {slides.length ? (
            <>
              <label className="sc-read">
                <input type="checkbox" checked={!!slides[cur].read} onChange={(e) => setContent(setSectionRead(content, slides[cur].start, e.target.checked))} />
                Read on the lower third
              </label>
              <div className="lv2-stage" style={{ background: slideBackground(look.bg, look.photo, look.scrim), color: look.fg, fontFamily: `${look.font}, sans-serif`, padding: SLIDE_PAD, alignItems: vOf(look.valign), justifyContent: "flex-start" }}>
                <span className="lv2-stage-num">{cur + 1}</span>
                <div className="lv2-stage-text" style={{ fontSize: `${(size / 960) * 100}cqw`, padding: 0, width: "100%", textAlign: look.align ?? "left" }}><RowText rows={slides[cur].rows} /></div>
              </div>
              <div className="lv2-preview-actions">
                <button className="primary small" onClick={present} disabled={!slides.length}>Present</button>
                <button className="secondary small lv2-dl" onClick={download} disabled={!slides.length}>Download PowerPoint</button>
              </div>
              <div className="lv2-nav">
                <button className="secondary small" onClick={() => setIndex(Math.max(0, cur - 1))} disabled={cur === 0}>← Previous</button>
                <span className="lv2-counter">Slide {cur + 1} of {slides.length}</span>
                <button className="secondary small" onClick={() => setIndex(Math.min(slides.length - 1, cur + 1))} disabled={cur >= slides.length - 1}>Next →</button>
              </div>
              <div className="lv2-thumbs" role="list">
                {slides.map((s, i) => (
                  <button key={i} type="button" role="listitem" className={`lv2-thumb${cur === i ? " current" : ""}`} style={{ background: slideBackground(look.bg, look.photo, look.scrim), color: look.fg, fontFamily: `${look.font}, sans-serif`, padding: SLIDE_PAD, alignItems: vOf(look.valign), justifyContent: "flex-start" }} onClick={() => setIndex(i)} aria-label={`Slide ${i + 1}`} aria-current={cur === i ? "true" : undefined}>
                    <span className="lv2-thumb-num">{i + 1}</span>
                    <span className="lv2-thumb-text" style={{ fontSize: `${(s.size / 960) * 100}cqw`, padding: 0, width: "100%", lineHeight: 1.3, textAlign: look.align ?? "left" }}><RowText rows={s.rows} /></span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="lv2-stage lv2-guide" aria-label="How to start">
              <ol>
                <li>Type or paste the reading, or import several readings.</li>
                <li>Press Return for a new line. Leave an empty line for a new slide.</li>
                <li>Choose the look in Slide Appearance.</li>
                <li>Save the reading.</li>
                <li>Click <strong>Add to Presentation</strong>.</li>
              </ol>
            </div>
          )}

          <button className={`primary lv2-add lv2-add-bottom${justAdded ? " flash" : ""}`} onClick={addToPresentation} disabled={!slides.length}>{justAdded ? "✓ Added" : "+ Add to Presentation"}</button>
        </aside>
        </div>

        {/* Phones: the slideshow is the fourth column of the carousel */}
        <div className={`lf-stop lf-s4${step === 3 ? " is-focused" : ""}`}>
          <div className="lv2-slideshow-col">
            <button className={`primary lv2-add lv2-add-show${justAdded ? " flash" : ""}`} onClick={addToPresentation} disabled={!slides.length}>{justAdded ? "✓ Added" : "+ Add to Presentation"}</button>
            <SlideshowStrip extra={slideshowExtra}>
              <div className="lv2-top-actions">
                <button className="secondary" onClick={download} disabled={!slides.length}>Download PowerPoint</button>
                <button className="primary" onClick={present} disabled={!slides.length}>Present</button>
              </div>
            </SlideshowStrip>
          </div>
        </div>
      </div>
    </main>
    </>
  );
}
