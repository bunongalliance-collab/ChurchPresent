import { askConfirm } from "../lib/dialog";
import { useEffect, useMemo, useRef, useState } from "react";
import { selectAll, supabase } from "../lib/supabase";
import { QUEUED_NOTE, newId, saveRow } from "../lib/outbox";
import { canDeleteWork, saveChurchId, useChurch } from "../lib/church";
import { GONE_NOTE, lostAccess, shownInChurch, useRecheck } from "../lib/access";
import NavBar from "../components/NavBar";
import { buildDeck, deckSize, flowLines, FONTS, type Slide } from "../lib/slides";
import { PROJECTOR_KEY, type ProjDeck } from "./Projector";
import { forgetAdded, readQueuedEntries, writeQueuedEntries, type QueuedEntry } from "../lib/slideshowQueue";
import { buildOutput } from "./Scripture";
import type { SlideFmt, Seg } from "./Projector";
import { carryFormattingSlides, markVerses, parseRich, VERSE_SPLIT } from "../lib/richtext";
import { toast } from "../lib/toast";
import { HIDDEN_SCRIPTURES_KEY, HIDDEN_SONGS_KEY, pickRecent, readHiddenIds, readHiddenScriptureIds, RECENT_LIMIT, useAddedSongIds } from "../lib/recentSongs";
import { programLinks } from "../lib/orderLines";
import { StepPill, useCarousel } from "../components/StepPill";
import PhotoBackground from "../components/PhotoBackground";
import { photoTextColour } from "../lib/background";
import { DEFAULT_SCRIM, OBSIDIAN_BG, slideBackground } from "../lib/background";

// Formatted segments for the projector and preview, from the slide text
const toSegs = (rows: string[]): Seg[][] => rows.map((r) => parseRich(r).map((seg) => ({
  text: seg.text,
  f: seg.bold || seg.italic || seg.underline || seg.color || seg.highlight ? { bold: seg.bold, italic: seg.italic, underline: seg.underline, color: seg.color, highlight: seg.highlight } : null,
})));

// ---------- Data model ----------
// A presentation is one ordered list of items. A song item keeps its own copy of the lyrics and the
// slides generated from them, so editing a slide never changes the library song.
interface SongItem {
  libraryLook?: string;  // the library song's look when this was added or refreshed (to spot changes)
  kind: "song";
  id: string;
  songId: string;
  title: string;
  number: string;
  lyrics: string;      // snapshot taken when added
  slides: string[][];  // generated from the snapshot, with labels in slideLabels
  slideLabels: string[];
  look: { bg: string; fg: string; font: string };  // this song's own colours and font
  size: number;        // font size (pt) worked out for this song's slides
  libraryChanged?: boolean;
}
interface CustomItem {
  kind: "custom";
  id: string;
  title: string;
  text: string;        // one line per row
  photo?: string;      // background photo (none by default)
  scrim?: number;
}
// A saved scripture study, added as one block with its slides in order
interface ScriptureItem {
  kind: "scripture";
  id: string;
  studyId: string;
  title: string;
  slides: { rows: string[]; label: string; ref?: string; verse: boolean; fmt?: SlideFmt; bg?: string; fg?: string; font?: string; size?: number; numColor?: string }[];
  numColor: string;
  labelColor: string;
  size: number;
  photo?: string;      // the study's background photo (from its Scripture page look)
  scrim?: number;
}
interface RecentStudy { id: string; title: string; updated: string; data: Record<string, unknown>; church?: string }
// A reading (non-song passage) added from the Readings page
interface ReadingItem {
  kind: "reading";
  id: string;
  title: string;
  categoryName: string;
  font: string;
  bg: string;
  fg: string;
  size: number;
  slides: { rows: string[]; size: number }[];
  photo?: string;      // background photo for every slide of this reading (none by default)
  scrim?: number;
}
export type Item = SongItem | CustomItem | ScriptureItem | ReadingItem;

export interface Settings {
  font: string;
  perSlide: number;
  bg: string;
  fg: string;
  showLabels: boolean;
  removeRepeats: boolean;
}
export interface PresentationData extends Settings {
  serviceDate?: string;  // the service date, set on the Presentations page
  items: Item[];
}
export interface Presentation {
  id: string;
  title: string;
  data: PresentationData;
  owner_id?: string;      // who made it (database rows)
  church_id?: string | null;
}
interface LibrarySong { id: string; title: string; number: string; lyrics: string; look?: Partial<Settings> & { bg?: string; fg?: string; customSize?: number } }

const DEFAULT_SETTINGS: Settings = {
  font: "Arial", perSlide: 4, bg: OBSIDIAN_BG, fg: "#F1F5F9", showLabels: true, removeRepeats: false,
};
const uid = () => Math.random().toString(36).slice(2, 10);
const DRAFT_KEY = "builderDraft";
const RETURN_KEY = "returnToBuilder";
function loadDraft(): { settings?: Settings; items?: Item[]; title?: string; currentId?: string; currentOwner?: string } | null {
  try { return JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "null"); } catch { return null; }
}
const LOCAL_KEY = "presentationsLocal";

// Make slides for one song with the shared engine (same as the Lyrics page)
function slidesForSong(lyrics: string, title: string, number: string, s: Settings & { customSize?: number }) {
  const deck = buildDeck({
    lyrics, font: s.font, perSlide: s.perSlide, removeRepeats: s.removeRepeats,
    showTitle: false, songTitle: title, songNumber: number, customSize: s.customSize ?? 0,
  });
  return {
    slides: deck.slides.map((sl) => [...sl]),
    slideLabels: deck.slides.map((sl) => sl.label ?? ""),
    size: deck.size,
  };
}

// Flatten the sequence into projector slides, in order. Each song keeps its own size.
export function flatten(items: Item[], s: Settings, size: number): ProjDeck {
  const slides: ProjDeck["slides"] = [];
  const outline: NonNullable<ProjDeck["outline"]> = [];
  for (const it of items) {
    const first = slides.length;
    if (it.kind === "reading") {
      it.slides.forEach((sl) => slides.push({ label: "", rows: sl.rows, segs: toSegs(sl.rows), verse: false, size: sl.size || it.size, bg: it.bg, fg: it.fg, font: it.font, photo: it.photo, scrim: it.scrim }));
    } else if (it.kind === "scripture") {
      it.slides.forEach((sl) => slides.push({ label: sl.label, ref: sl.ref, rows: sl.rows, segs: toSegs(sl.rows ?? []), verse: sl.verse, fmt: sl.fmt, numColor: sl.numColor ?? it.numColor, size: sl.size ?? it.size, bg: sl.bg, fg: sl.fg, font: sl.font, photo: it.photo, scrim: it.scrim }));
    } else if (it.kind === "custom") {
      // Verses typed or pasted into a custom slide get the same number marks as scripture; other numbers stay as typed
      // Text that is too long for one slide flows onto the next slides (same engine as Scripture and Lyrics)
      const lines = it.text.split("\n").filter((l) => l.trim()).map((l) => markVerses(l, "typed"));
      // With no size given, use the automatic size for this text (same as the rest of the deck)
      const fsize = size > 0 ? size : deckSize([lines], s.font, s.perSlide);
      for (const rows of carryFormattingSlides(flowLines(lines, s.font, fsize))) {
        slides.push({ label: "", rows, segs: toSegs(rows), verse: true, numColor: "#f2c14e", size: fsize, photo: it.photo, scrim: it.scrim });
      }
    } else {
      it.slides.forEach((rows, i) => slides.push({ label: it.slideLabels[i] ?? "", rows, size: it.size, bg: it.look?.bg, fg: it.look?.fg, font: it.look?.font }));
    }
    if (slides.length > first) outline.push({ title: it.title || "Untitled", first, count: slides.length - first });
  }
  return { font: s.font, size, bg: s.bg, fg: s.fg, showLabels: s.showLabels, slides, outline };
}

export default function Builder() {
  // The working presentation is kept for this browser session, so going to the Lyrics page and back keeps it
  const draft = useMemo(() => loadDraft(), []);
  const [settings, setSettings] = useState<Settings>(draft?.settings ?? DEFAULT_SETTINGS);
  const [items, setItems] = useState<Item[]>(draft?.items ?? []);
  // The presentation name typed on the Scripture page
  useEffect(() => {
    try {
      const name = sessionStorage.getItem("pendingBuilderTitle");
      if (name) { sessionStorage.removeItem("pendingBuilderTitle"); setTitle(name); }
    } catch { /* storage blocked */ }
  }, []);
  // Recent readings: the readings added from the Readings page, newest first
  const recentReadings = useMemo<ReadingItem[]>(() => {
    try { return JSON.parse(localStorage.getItem("addedReadingsLog") || "[]") as ReadingItem[]; } catch { return []; }
  }, []);
  function addRecentReading(item: ReadingItem, quiet = false): boolean {
    const copy = { ...item, id: uid() } as ReadingItem;
    setItems((cur) => [...cur, copy]);
    setSelectedItem(copy.id);
    if (!quiet) say(`✓ Added reading "${item.title || "(untitled)"}".`);
    return true;
  }
  const [selectedItem, setSelectedItem] = useState<string>("");
  const [title, setTitle] = useState(draft?.title ?? "Sunday Worship");
  const [savedList, setSavedList] = useState<Presentation[]>([]);
  const [currentId, setCurrentId] = useState<string>(draft?.currentId ?? "");
  const [currentOwner, setCurrentOwner] = useState<string>(draft?.currentOwner ?? "");   // who made the open presentation
  useEffect(() => {
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ settings, items, title, currentId, currentOwner })); } catch { /* storage blocked */ }
  }, [settings, items, title, currentId, currentOwner]);
  const [library, setLibrary] = useState<LibrarySong[]>([]);
  const [recent, setRecent] = useState<RecentStudy[]>([]);
  // Everything added on the Lyric, Readings and Scripture pages goes into the presentation order here, in the order it was added.
  // Songs and studies are found in the lists above; one that is not loaded yet waits in the queue.
  useEffect(() => {
    const queue = readQueuedEntries();
    if (!queue.length) return;
    const keep: QueuedEntry[] = [];
    const taken: string[] = [];
    for (const e of queue) {
      if (e.kind === "reading") {
        const item = e.item as ReadingItem;
        setItems((cur) => (cur.some((c) => c.id === item.id) ? cur : [...cur, item]));
        taken.push(item.id);
      } else if (e.kind === "song") {
        const song = library.find((x) => x.id === e.id);
        if (!song) { keep.push(e); continue; }
        if (!items.some((i) => "songId" in i && i.songId === e.id)) addSong(song, true);
        taken.push(e.id);
      } else {
        const study = recent.find((x) => x.id === e.id);
        if (!study) { keep.push(e); continue; }
        if (!items.some((i) => "studyId" in i && i.studyId === e.id)) addScripture(study, true);
        taken.push(e.id);
      }
    }
    writeQueuedEntries(keep);
    forgetAdded(taken);
  }, [library, recent]);
  const [, setStatus] = useState("Pick songs from the library to start a presentation.");
  const [userId, setUserId] = useState<string | null>(null);

  const say = (m: string) => { setStatus(m); toast(m); };
  // "✓ Added" on a Recent list's Add button for a moment (the add itself shows a message at the top)
  const [addedKey, setAddedKey] = useState("");
  const confirmAdded = (key: string) => {
    setAddedKey(key);
    window.setTimeout(() => setAddedKey((k) => (k === key ? "" : k)), 2500);
  };
  const addBtn = (key: string) => `primary small${addedKey === key ? " flash" : ""}`;
  const addLabel = (key: string) => (addedKey === key ? "✓ Added" : "Add");

  // Opened from the Presentations list: the address carries the id (#builder:<id>)
  useEffect(() => {
    const m = window.location.hash.match(/^#builder:(.+)$/);
    if (!m || !supabase) return;
    supabase.from("presentations").select("id, title, data, owner_id, church_id").eq("id", m[1]).single().then(({ data }) => {
      if (data) openPresentation(data as Presentation);
      else say("That presentation could not be found.");
    });
    // Runs once when the page opens with an id
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- Library ----------
  useEffect(() => {
    (async () => {
      if (supabase) {
        const { data: sess } = await supabase.auth.getSession();
        setUserId(sess.session?.user.id ?? null);
        const sb = supabase;
        const { data } = await selectAll((from, to) => sb.from("lyric_songs").select("id, title, song_number, lyrics, look").order("updated_at", { ascending: false }).order("id").range(from, to));
        setLibrary((data || []).map((r) => ({ id: r.id, title: r.title, number: r.song_number, lyrics: r.lyrics, look: (r.look ?? {}) as LibrarySong["look"] })));
        if (sess.session) { await loadPresentations(); await loadRecent(); }
      } else {
        try { setLibrary(JSON.parse(localStorage.getItem("lyricsSongs") || "[]")); } catch { setLibrary([]); }
        loadLocalPresentations();
      }
    })();
    // loaders below are stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recent songs: the library is already newest first, so the top 8 are the latest saved songs
  // Removing an entry from Recent only hides it from this list; the saved song or study is not deleted
  const [hiddenSongs, setHiddenSongs] = useState<string[]>(() => readHiddenIds());
  const [hiddenScriptures, setHiddenScriptures] = useState<string[]>(() => readHiddenScriptureIds());
  useEffect(() => { try { localStorage.setItem(HIDDEN_SONGS_KEY, JSON.stringify(hiddenSongs)); } catch { /* blocked */ } }, [hiddenSongs]);
  useEffect(() => { try { localStorage.setItem(HIDDEN_SCRIPTURES_KEY, JSON.stringify(hiddenScriptures)); } catch { /* blocked */ } }, [hiddenScriptures]);
  // Recent songs are the songs added with Add to Presentation on the Lyrics page, newest first
  // Kept up to date: a song added on the Lyric page (in another tab or on another device) appears without a reload
  const addedLog = useAddedSongIds();
  // A recent song the library does not hold yet (saved after this page loaded, or on another device): fetch just that song
  const missingKey = library.length ? addedLog.slice(0, RECENT_LIMIT * 2).filter((id) => !library.some((x) => x.id === id)).join(",") : "";
  useEffect(() => {
    if (!missingKey || !supabase) return;
    supabase.from("lyric_songs").select("id, title, song_number, lyrics, look").in("id", missingKey.split(",")).then(({ data }) => {
      const found = (data || []).map((r) => ({ id: r.id, title: r.title, number: r.song_number, lyrics: r.lyrics, look: (r.look ?? {}) as LibrarySong["look"] }));
      if (found.length) setLibrary((cur) => [...found.filter((f) => !cur.some((x) => x.id === f.id)), ...cur]);
    });
  }, [missingKey]);
  const recentSongs = useMemo(() => pickRecent(library, addedLog, hiddenSongs), [addedLog, library, hiddenSongs]);
  // The chosen church's newest studies
  const churchId = useChurch().current?.id;
  const recentScriptures = useMemo(() => recent.filter((x) => shownInChurch(x.church, churchId)).slice(0, RECENT_LIMIT).filter((x) => !hiddenScriptures.includes(x.id)), [recent, hiddenScriptures, churchId]);

  // Add a saved song as a snapshot with its own slides, the same way scripture studies are added
  function addSong(song: LibrarySong, quiet = false): boolean {
    // The song's own saved look wins; anything it doesn't have comes from the builder's settings
    const eff = { ...settings, ...(song.look ?? {}) } as Settings & { customSize?: number };
    const gen = slidesForSong(song.lyrics, song.title, song.number, eff);
    const look = { bg: eff.bg, fg: eff.fg, font: eff.font };
    const item: Item = { kind: "song", id: uid(), songId: song.id, title: song.title, number: song.number, lyrics: song.lyrics, look, libraryLook: JSON.stringify(song.look ?? {}), ...gen };
    setItems((cur) => [...cur, item]);
    setSelectedItem(item.id);
    if (!quiet) say(`✓ Added song ${song.number ? song.number + ". " : ""}${song.title || ""}.`);
    return true;
  }

  // Everything chosen on the Program page from the Recent lists, added in service order: songs with their lyrics,
  // readings and saved scriptures. Anything already in the presentation is not added twice.
  async function addProgramItems() {
    const links = programLinks();
    if (!links.length) { say("Nothing is chosen in the Program yet. Pick songs, readings or scriptures on the Program page first."); return; }
    // A scripture chosen from outside the Recent list is fetched by its id
    const needStudy = links.filter((l) => l.kind === "scripture" && !recent.some((r) => r.id === l.id)).map((l) => l.id);
    const fetched: RecentStudy[] = [];
    if (needStudy.length && supabase) {
      const { data } = await supabase.from("scripture_studies").select("id, study_title, updated_at, data").in("id", needStudy);
      fetched.push(...(data || []).map((r) => ({ id: r.id, title: r.study_title, updated: r.updated_at, data: r.data as Record<string, unknown> })));
    }
    const haveSong = new Set(items.filter((x): x is SongItem => x.kind === "song").map((x) => x.songId));
    const haveStudy = new Set(items.filter((x): x is ScriptureItem => x.kind === "scripture").map((x) => x.studyId));
    const haveReading = new Set(items.filter((x): x is ReadingItem => x.kind === "reading").map((x) => x.title));
    let added = 0;
    let missing = 0;
    for (const l of links) {
      if (l.kind === "song") {
        const song = library.find((x) => x.id === l.id);
        if (!song) missing++;
        else if (!haveSong.has(l.id)) { addSong(song, true); haveSong.add(l.id); added++; }
      } else if (l.kind === "reading") {
        const reading = recentReadings.find((x) => x.id === l.id);
        if (!reading) missing++;
        else if (!haveReading.has(reading.title)) { addRecentReading(reading, true); haveReading.add(reading.title); added++; }
      } else {
        const study = recent.find((x) => x.id === l.id) ?? fetched.find((x) => x.id === l.id);
        if (!study) missing++;
        else if (!haveStudy.has(l.id)) { addScripture(study, true); haveStudy.add(l.id); added++; }
      }
    }
    const tail = missing ? ` ${missing} could not be found.` : "";
    say(added ? `✓ Added ${added} item${added === 1 ? "" : "s"} from the Program.${tail}` : missing ? `Those items could not be found.` : "Everything chosen in the Program is already in this presentation.");
  }

  // ---------- Sequence editing ----------
  function addCustomAt(index: number | null) {
    const item: CustomItem = { kind: "custom", id: uid(), title: "Custom slide", text: "" };
    setItems((cur) => {
      const at = index === null ? cur.length : index;
      return [...cur.slice(0, at), item, ...cur.slice(at)];
    });
    setSelectedItem(item.id);
  }
  function move(id: string, dir: -1 | 1) {
    setItems((cur) => {
      const i = cur.findIndex((x) => x.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= cur.length) return cur;
      const next = cur.slice();
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }
  // Drag and drop: moves one whole item (a song or scripture keeps all its slides together)
  function moveTo(id: string, toIndex: number) {
    setItems((cur) => {
      const from = cur.findIndex((x) => x.id === id);
      if (from < 0) return cur;
      const next = cur.slice();
      const [moved] = next.splice(from, 1);
      const at = Math.max(0, Math.min(toIndex > from ? toIndex - 1 : toIndex, next.length));
      next.splice(at, 0, moved);
      return next;
    });
  }
  const [dragId, setDragId] = useState<string>("");
  const [dropAt, setDropAt] = useState<number | null>(null);

  // Duplicate an item: an independent copy with a new id (its slides are copied, not shared)
  function duplicateItem(id: string) {
    setItems((cur) => {
      const i = cur.findIndex((x) => x.id === id);
      if (i < 0) return cur;
      const copy = { ...JSON.parse(JSON.stringify(cur[i])), id: uid() } as Item;
      if (copy.kind === "custom") copy.title = `${copy.title} (copy)`;
      return [...cur.slice(0, i + 1), copy, ...cur.slice(i + 1)];
    });
  }
  function removeItem(id: string) {
    setItems((cur) => cur.filter((x) => x.id !== id));
    if (selectedItem === id) setSelectedItem("");
  }
  function updateCustom(id: string, patch: Partial<CustomItem>) {
    setItems((cur) => cur.map((x) => (x.id === id && x.kind === "custom" ? { ...x, ...patch } : x)));
  }
  // The background photo of one reading, scripture or custom item (every slide of that item)
  function setItemPhoto(id: string, patch: { photo?: string; scrim?: number; fg?: string }) {
    setItems((cur) => cur.map((x) => (x.id === id && (x.kind === "reading" || x.kind === "scripture" || x.kind === "custom") ? { ...x, ...patch } : x)));
  }

  // Regenerate a song's slides from the current library copy (only when the user asks)
  // Go to the Lyrics page with this song open. The builder remembers the way back.
  function editSongLook(songId: string) {
    try { sessionStorage.setItem(RETURN_KEY, "builder"); } catch { /* storage blocked */ }
    window.location.hash = `#lyrics:${songId}`;
  }

  function refreshSong(id: string) {
    setItems((cur) => cur.map((x) => {
      if (x.id !== id || x.kind !== "song") return x;
      const lib = library.find((s) => s.id === x.songId);
      if (!lib) return x;
      const eff = { ...settings, ...(lib.look ?? {}) } as Settings & { customSize?: number };
      const gen = slidesForSong(lib.lyrics, lib.title, lib.number, eff);
      const look = { bg: eff.bg, fg: eff.fg, font: eff.font };
      return { ...x, title: lib.title, number: lib.number, lyrics: lib.lyrics, look, libraryLook: JSON.stringify(lib.look ?? {}), libraryChanged: false, ...gen };
    }));
    say("Song refreshed from the library.");
  }

  // Mark songs whose library copy has changed since they were added
  const itemsWithFlags = useMemo(
    () => items.map((x) => {
      if (x.kind !== "song") return x;
      const lib = library.find((s) => s.id === x.songId);
      const lookChanged = !!lib && x.libraryLook !== undefined && x.libraryLook !== JSON.stringify(lib.look ?? {});
      return lib ? { ...x, libraryChanged: lib.lyrics !== x.lyrics || lib.title !== x.title || lib.number !== x.number || lookChanged } : x;
    }),
    [items, library],
  );

  // ---------- Preview ----------
  const deck = useMemo(() => flatten(items, settings, 0), [items, settings]);
  const previewSlides = deck.slides;
  const [previewIndex, setPreviewIndex] = useState(0);
  useEffect(() => { setPreviewIndex((i) => Math.min(i, Math.max(0, previewSlides.length - 1))); }, [previewSlides.length]);
  // The preview follows the selected item; with nothing selected it shows the whole presentation
  const selectedEntry = items.find((x) => x.id === selectedItem) ?? null;
  const shownSlides = selectedEntry ? flatten([selectedEntry], settings, 0).slides : previewSlides;
  // Which item and slide the preview is on, for the editor
  const currentItem = itemsWithFlags.find((x) => x.id === selectedItem) ?? null;

  // ---------- Saving ----------
  // Most recent saved scripture studies (signed in only; the table is owner-only)
  async function loadRecent() {
    if (!supabase) return;
    const { data } = await supabase
      .from("scripture_studies")
      .select("id, study_title, updated_at, data, church_id")
      .order("updated_at", { ascending: false });
    if (data) setRecent(data.map((r) => ({ id: r.id, title: r.study_title, updated: r.updated_at, data: r.data as Record<string, unknown>, church: r.church_id ?? "" })));
  }

  // The Recent list follows changes made elsewhere (a study saved, made Only me or shared again by its maker):
  // it reloads when you come back to this page and every minute while it's open
  const loadRecentRef = useRef(loadRecent);
  loadRecentRef.current = loadRecent;
  useEffect(() => {
    if (!userId) return;
    const refresh = () => { if (document.visibilityState === "visible") void loadRecentRef.current(); };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    const t = window.setInterval(refresh, 60000);
    return () => { document.removeEventListener("visibilitychange", refresh); window.removeEventListener("focus", refresh); window.clearInterval(t); };
  }, [userId]);

  // Add a saved scripture study to the sequence, with its slides built the same way as on the scripture page
  function addScripture(study: RecentStudy, quiet = false): boolean {
    const d = study.data as { slides?: { kind: "passage" | "custom" | "questions"; title: string; text: string }[] } & Record<string, unknown>;
    const look = { font: "Arial", perSlide: 4, aspect: "16:9", bg: OBSIDIAN_BG, fg: "#F1F5F9", verseNumbers: true, showLabels: false, numColor: "#f2c14e", labelColor: "#f2c14e", ...d };
    const out = buildOutput((d.slides ?? []) as never, look as never);
    if (!out.slides.length) { say("That study has no text yet."); return false; }
    const item: ScriptureItem = {
      kind: "scripture", id: uid(), studyId: study.id, title: study.title,
      slides: out.slides.map((x) => ({ rows: [...x.rows], label: x.label, ref: x.ref, verse: x.verse, fmt: x.fmt, bg: x.bg, fg: x.fg, font: x.font, size: x.size, numColor: x.numColor })),
      numColor: String(look.numColor),
      labelColor: String(look.labelColor),
      size: out.size,
      photo: typeof d.photo === "string" ? d.photo : undefined,
      scrim: typeof d.scrim === "number" ? d.scrim : undefined,
    };
    setItems((cur) => [...cur, item]);
    setSelectedItem(item.id);
    if (!quiet) say(`✓ Added scripture "${study.title}" (${out.slides.length} slide${out.slides.length === 1 ? "" : "s"}).`);
    return true;
  }

  // The ids in the latest list read from the database, to notice when the open presentation is no longer shared
  const [fresh, setFresh] = useState<{ uid: string; ids: string[] } | null>(null);
  async function loadPresentations(quiet = false) {
    if (!supabase) return;
    const who = (await supabase.auth.getSession()).data.session?.user.id ?? "";
    const { data, error } = await supabase.from("presentations").select("id, title, data, owner_id, church_id").order("updated_at", { ascending: false });
    if (error) { if (!quiet) say("Could not load presentations: " + error.message); return; }
    setSavedList((data || []) as Presentation[]);
    if (who) setFresh({ uid: who, ids: (data || []).map((r) => r.id) });
  }
  useRecheck(() => void loadPresentations(true), !!userId);
  useEffect(() => {
    if (!fresh || !lostAccess(currentId, currentOwner, fresh.uid, fresh.ids)) return;
    newPresentation();
    toast(GONE_NOTE("presentation"), true);
    // Only when a new list arrives
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fresh]);
  function loadLocalPresentations() {
    try { setSavedList(JSON.parse(localStorage.getItem(LOCAL_KEY) || "[]")); } catch { setSavedList([]); }
  }

  async function savePresentation() {
    const data: PresentationData = { ...settings, items };
    if (!title.trim()) { say("Give the presentation a title."); return; }
    if (supabase) {
      if (!userId) { say("Sign in on the Lyrics page to save presentations."); return; }
      const id = currentId || newId();
      const r = currentId
        ? await saveRow({ table: "presentations", op: "update", id, data: { title, data } })
        : await saveRow({ table: "presentations", op: "insert", id, data: { title, data, owner_id: userId, church_id: saveChurchId() } });
      if (r.status === "error") { say("Could not save: " + r.message); void loadPresentations(true); return; }
      if (!currentId) setCurrentOwner(userId);
      setCurrentId(id);
      if (r.status === "queued") { say(QUEUED_NOTE); return; }
      await loadPresentations();
    } else {
      const list = savedList.filter((p) => p.id !== currentId);
      const id = currentId || uid();
      const next = [{ id, title, data }, ...list];
      try { localStorage.setItem(LOCAL_KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
      setCurrentId(id);
      setSavedList(next);
    }
    say("Presentation saved.");
  }

  function openPresentation(p: Presentation) {
    const { items: its, ...s } = p.data;
    setSettings({ ...DEFAULT_SETTINGS, ...s });
    setItems(its || []);
    setTitle(p.title);
    setCurrentId(p.id);
    setCurrentOwner(p.owner_id ?? "");
    setSelectedItem("");
    say(`Opened "${p.title}".`);
  }

  function newPresentation() {
    setItems([]); setCurrentId(""); setTitle("New presentation"); setSelectedItem(""); say("New presentation.");
  }

  async function duplicatePresentation() {
    if (!currentId) { say("Save the presentation before duplicating it."); return; }
    setCurrentId("");
    setTitle(`${title} (copy)`);
    say("Copy ready: press Save to store it as a new presentation.");
  }

  async function deletePresentation() {
    if (!currentId) { newPresentation(); return; }
    if (!(await askConfirm("Delete this presentation?"))) return;
    if (supabase) {
      const r = await saveRow({ table: "presentations", op: "delete", id: currentId });
      if (r.status === "error") { say("Could not delete: " + r.message); return; }
      if (r.status === "sent") await loadPresentations();
      else say(QUEUED_NOTE);
    } else {
      const next = savedList.filter((p) => p.id !== currentId);
      try { localStorage.setItem(LOCAL_KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
      setSavedList(next);
    }
    newPresentation();
  }

  const listedSaved = savedList.filter((p) => shownInChurch(p.church_id, churchId));
  const openSaved = savedList.find((p) => p.id === currentId);
  const mayDelete = !openSaved?.owner_id || canDeleteWork({ owner: openSaved.owner_id, church: openSaved.church_id });

  function present() {
    if (!deck.slides.length) { say("Add songs or slides first."); return; }
    const payload = flatten(items, settings, 84);
    try { localStorage.setItem(PROJECTOR_KEY, JSON.stringify(payload)); } catch { /* storage blocked */ }
    window.open(`${import.meta.env.BASE_URL}#projector`, "_blank");
  }

  // ---------- UI ----------
  // The contents of one preview slide (number, text, label), shared by the big slide and the small cards
  const pvInner = (sl: typeof shownSlides[number], i: number) => (
    <>
      <span className="pv-num">{i + 1}</span>
      {sl.ref && <span className="pv-ref">{sl.ref}</span>}
      <span className="pv-text" style={sl.size ? { fontSize: `${(sl.size / 960) * 100}cqw` } : undefined}>
        {(sl.segs ?? toSegs(sl.rows ?? [])).map((line, ri) => (
          <span key={ri} className="pv-row">
            {line.map((seg, k) =>
              seg.text.split(VERSE_SPLIT).map((part, j) => {
                if (!part) return null;
                if (j % 2) return <span key={`${k}-${j}`} className="pv-vnum" style={{ color: sl.numColor || "#f2c14e" }}>{part} </span>;
                return <span key={`${k}-${j}`} style={{ fontWeight: seg.f?.bold ? 700 : undefined, fontStyle: seg.f?.italic ? "italic" : undefined, textDecoration: seg.f?.underline ? "underline" : undefined, color: seg.f?.color, backgroundColor: seg.f?.highlight }}>{j ? part.replace(/^ /, "") : part}</span>;
              })
            )}
          </span>
        ))}
      </span>
      {sl.label && settings.showLabels && <span className="pv-tag">{sl.label}</span>}
    </>
  );

  const { gridRef, step, goStep, onGridScroll } = useCarousel();
  const stepPill = <StepPill labels={["Choose", "Order", "Preview", "Show"]} step={step} onGo={goStep} />;

  return (
    <>
    <NavBar center={stepPill} />
    <main className="builder-page lt">
      <header>
        <h1 className="sr-only">Presentation Builder</h1>
      </header>

      <div className="builder-top">
        <input className="title-in" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Presentation title" />
        <select value={currentId} onChange={(e) => { const p = savedList.find((x) => x.id === e.target.value); if (p) openPresentation(p); else newPresentation(); }} aria-label="Saved presentations">
          <option value="">{listedSaved.length ? "Open a saved presentation" : "No saved presentations"}</option>
          {listedSaved.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
        </select>
        <div className="row">
          <button onClick={savePresentation}>Save</button>
          <button className="secondary" onClick={newPresentation}>New presentation</button>
          <button className="secondary" onClick={duplicatePresentation}>Duplicate</button>
          <button className="secondary" onClick={deletePresentation} disabled={!mayDelete} title={mayDelete ? undefined : "Only the person who made it, or a church admin, can delete it"}>Delete</button>
          <button className="primary" onClick={present} disabled={!items.length}>Present</button>
        </div>
      </div>

      <div className="builder-grid" ref={gridRef} onScroll={onGridScroll}>
        <div className={`lf-stop lf-s1${step === 0 ? " is-focused" : ""}`}>
          {/* A. Content selection */}
          <section className="panel">
            <h2 className="bd-col-title"><span className="lv2-step-n" aria-hidden="true">1</span>Recent songs</h2>
            <p className="empty">Save songs on the Lyrics page, then add them here.</p>
            {!recentSongs.length && <p className="empty">No saved songs yet.</p>}
            <ul className="recent-list">
              {recentSongs.map((r) => (
                <li key={r.id} className="recent-item recent-song">
                  <span className="recent-title"><strong>{r.number ? `${r.number}. ` : ""}{r.title || "(untitled)"}</strong><small>Song</small></span>
                  <button className={addBtn(`song:${r.id}`)} onClick={() => { if (addSong(r)) confirmAdded(`song:${r.id}`); }} aria-label={`Add ${r.title || "song"}`}>{addLabel(`song:${r.id}`)}</button>
                  <button className="secondary small recent-x" onClick={() => setHiddenSongs((cur) => [...cur, r.id])} aria-label={`Remove ${r.title || "song"} from recent`} title="Remove from this list">×</button>
                </li>
              ))}
            </ul>
            {hiddenSongs.length > 0 && <button className="link small" onClick={() => setHiddenSongs([])}>Show {hiddenSongs.length} removed song{hiddenSongs.length === 1 ? "" : "s"}</button>}

            <h2 className="recent-h">Recent readings</h2>
            {!recentReadings.length && <p className="empty">Add a reading on the Readings page, then add it here.</p>}
            <ul className="recent-list">
              {recentReadings.map((r) => (
                <li key={r.id} className="recent-item recent-reading">
                  <span className="recent-title"><strong>{r.title || "(untitled)"}</strong><small>Reading{r.categoryName ? ` · ${r.categoryName}` : ""}</small></span>
                  <button className={addBtn(`reading:${r.id}`)} onClick={() => { if (addRecentReading(r)) confirmAdded(`reading:${r.id}`); }} aria-label={`Add ${r.title || "reading"}`}>{addLabel(`reading:${r.id}`)}</button>
                </li>
              ))}
            </ul>

            <h2 className="recent-h">Recent scriptures</h2>
            {!userId && <p className="empty">Sign in on the Lyrics page to see your saved scriptures.</p>}
            {userId && !recentScriptures.length && <p className="empty">No saved scripture studies yet.</p>}
            <ul className="recent-list">
              {recentScriptures.map((r) => (
                <li key={r.id} className="recent-item recent-scripture">
                  <span className="recent-title"><strong>{r.title || "(untitled)"}</strong><small>Scripture · {new Date(r.updated).toLocaleDateString()}</small></span>
                  <button className={addBtn(`study:${r.id}`)} onClick={() => { if (addScripture(r)) confirmAdded(`study:${r.id}`); }} aria-label={`Add ${r.title || "study"}`}>{addLabel(`study:${r.id}`)}</button>
                  <button className="secondary small recent-x" onClick={() => setHiddenScriptures((cur) => [...cur, r.id])} aria-label={`Remove ${r.title || "study"} from recent`} title="Remove from this list">×</button>
                </li>
              ))}
            </ul>
            {hiddenScriptures.length > 0 && <button className="link small" onClick={() => setHiddenScriptures([])}>Show {hiddenScriptures.length} removed stud{hiddenScriptures.length === 1 ? "y" : "ies"}</button>}
          </section>
        </div>
        <div className={`lf-stop lf-s2${step === 1 ? " is-focused" : ""}`}>
          {/* B. Presentation sequence */}
          <section className="panel">
            <div className="order-head">
              <h2 className="bd-col-title"><span className="lv2-step-n" aria-hidden="true">2</span>Presentation order</h2>
              <div className="row">
                <button className="secondary small" onClick={() => addCustomAt(0)}>+ At start</button>
                <button className="secondary small" onClick={() => addCustomAt(null)}>+ At end</button>
                <button className="secondary small" onClick={() => void addProgramItems()} title="Add the songs, readings and scriptures chosen on the Program page, in service order">Add from the Program</button>
              </div>
            </div>
            {!itemsWithFlags.length && <p className="empty">Nothing added yet.</p>}
            <ol className="sequence" onDragLeave={() => setDropAt(null)}>
              {itemsWithFlags.map((it, i) => (
                <li
                  key={it.id}
                  draggable
                  onDragStart={(e) => { setDragId(it.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", it.id); }}
                  onDragEnd={() => { setDragId(""); setDropAt(null); }}
                  onDragOver={(e) => { if (!dragId) return; e.preventDefault(); setDropAt(i); }}
                  onDrop={(e) => { e.preventDefault(); if (dragId) moveTo(dragId, i); setDragId(""); setDropAt(null); }}
                  className={`seq-item ${it.kind}${selectedItem === it.id ? " selected" : ""}${dragId === it.id ? " dragging" : ""}${dropAt === i && dragId && dragId !== it.id ? " drop-before" : ""}`}
                >
                  <div className="seq-head" onClick={() => setSelectedItem(it.id)}>
                    <span className="seq-grip" aria-hidden="true">⠿</span>
                    <span className="seq-num" aria-label={`Position ${i + 1}`}>{i + 1}</span>
                    <span className={`kind-badge ${it.kind}`}>{it.kind === "song" ? "Song" : it.kind === "scripture" ? "Scripture" : it.kind === "reading" ? "Reading" : "Custom"}</span>
                    <strong>{it.kind === "song" ? `${it.number ? it.number + ". " : ""}${it.title}` : it.title}</strong>
                    {it.kind === "song" && it.libraryChanged && <span className="badge">Library changed</span>}
                  </div>
                  <div className="seq-actions">
                    <button className="secondary small" onClick={() => move(it.id, -1)} disabled={i === 0} aria-label="Move up">↑</button>
                    <button className="secondary small" onClick={() => move(it.id, 1)} disabled={i === itemsWithFlags.length - 1} aria-label="Move down">↓</button>
                    <button className="secondary small" onClick={() => addCustomAt(i)} aria-label="Insert custom slide above">+ above</button>
                    <button className="secondary small" onClick={() => duplicateItem(it.id)}>Duplicate</button>
                    {it.kind === "song" && <button className="secondary small" onClick={() => editSongLook(it.songId)}>Edit formatting</button>}
                    {it.kind === "song" && it.libraryChanged && <button className="secondary small" onClick={() => refreshSong(it.id)}>Refresh</button>}
                    <button className="secondary small" onClick={() => removeItem(it.id)}>Remove</button>
                  </div>
                  {it.kind === "song" && <div className="seq-sub">{it.slides.length} slide{it.slides.length === 1 ? "" : "s"}</div>}
                </li>
              ))}
              {dragId && (
                <li
                  className={`seq-drop-end${dropAt === itemsWithFlags.length ? " active" : ""}`}
                  onDragOver={(e) => { e.preventDefault(); setDropAt(itemsWithFlags.length); }}
                  onDrop={(e) => { e.preventDefault(); moveTo(dragId, itemsWithFlags.length); setDragId(""); setDropAt(null); }}
                >
                  Drop here to move to the end
                </li>
              )}
            </ol>
          </section>
        </div>
        <div className={`lf-stop lf-s3${step === 2 ? " is-focused" : ""}`}>
          {/* C. Slide preview and editing */}
          <section className="panel preview">
            <h2 className="bd-col-title"><span className="lv2-step-n" aria-hidden="true">3</span>Preview</h2>
            <p className="empty pv-from">
              {selectedEntry ? `Showing: ${selectedEntry.kind === "song" ? (selectedEntry.number ? selectedEntry.number + ". " : "") + selectedEntry.title : selectedEntry.title}` : "Showing: whole presentation"}
            </p>
            {shownSlides.length ? (
              <>
                {(() => { const cur = shownSlides[Math.min(previewIndex, shownSlides.length - 1)]; return (
                  <div className="pv-big" style={{ background: slideBackground(cur.bg ?? settings.bg, cur.photo, cur.scrim), color: cur.fg ?? settings.fg, fontFamily: `${cur.font ?? settings.font}, sans-serif` }}>
                    {pvInner(cur, Math.min(previewIndex, shownSlides.length - 1))}
                  </div>
                ); })()}
                <div className="pv-cards">
                  {shownSlides.map((sl, i) => (
                    <button
                      key={i}
                      type="button"
                      className={`pv-card${Math.min(previewIndex, shownSlides.length - 1) === i ? " current" : ""}`}
                      style={{ background: slideBackground(sl.bg ?? settings.bg, sl.photo, sl.scrim), color: sl.fg ?? settings.fg, fontFamily: `${sl.font ?? settings.font}, sans-serif` }}
                      onClick={() => setPreviewIndex(i)}
                      aria-label={`Slide ${i + 1}`}
                    >
                      <span className="pv-pos" aria-hidden="true">{i + 1}</span>
                      {pvInner(sl, i)}
                    </button>
                  ))}
                </div>
                <div className="row">
                  <button className="secondary small" onClick={() => setPreviewIndex((i) => Math.max(0, i - 1))} disabled={previewIndex === 0}>← Prev</button>
                  <span>{Math.min(previewIndex, shownSlides.length - 1) + 1} / {shownSlides.length}</span>
                  <button className="secondary small" onClick={() => setPreviewIndex((i) => Math.min(shownSlides.length - 1, i + 1))} disabled={previewIndex >= shownSlides.length - 1}>Next →</button>
                </div>
              </>
            ) : <p className="empty">No slides yet.</p>}

            {currentItem?.kind === "custom" && (
              <div className="editor">
                <h3>Edit custom slide</h3>
                <input value={currentItem.title} onChange={(e) => updateCustom(currentItem.id, { title: e.target.value })} aria-label="Custom slide title" />
                <textarea value={currentItem.text} onChange={(e) => updateCustom(currentItem.id, { text: e.target.value })} aria-label="Custom slide text" />
                <p className="empty">Each line is one row on the slide. Changes here do not affect any song.</p>
              </div>
            )}

            {(currentItem?.kind === "reading" || currentItem?.kind === "scripture" || currentItem?.kind === "custom") && (
              <div className="editor">
                <h3>Background photo</h3>
                <p className="empty">The photo fills every slide of this item. Without a photo, the item&apos;s own colour is used.</p>
                <PhotoBackground
                  photo={currentItem.photo ?? null}
                  scrim={currentItem.scrim ?? DEFAULT_SCRIM}
                  onPhoto={(url) => setItemPhoto(currentItem.id, { photo: url ?? undefined, ...(photoTextColour(url) ? { fg: photoTextColour(url) as string } : {}) })}
                  onScrim={(s) => setItemPhoto(currentItem.id, { scrim: s })}
                />
              </div>
            )}

            <div className="editor">
              <h3>Look</h3>
              <div className="grid2">
                <div>
                  <label htmlFor="b-font">Font</label>
                  <select id="b-font" value={settings.font} onChange={(e) => setSettings({ ...settings, font: e.target.value })}>
                    {FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="b-per">Lines per slide</label>
                  <select id="b-per" value={settings.perSlide} onChange={(e) => setSettings({ ...settings, perSlide: parseInt(e.target.value, 10) })}>
                    {[2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
              </div>
              <label className="check"><input type="checkbox" checked={settings.showLabels} onChange={(e) => setSettings({ ...settings, showLabels: e.target.checked })} /> Show section labels</label>
              <p className="empty">Song slides are regenerated when you add a song. Changing the look here applies to songs added after this.</p>
            </div>
          </section>
        </div>
        <div className={`lf-stop lf-s4${step === 3 ? " is-focused" : ""}`}>
          <div className="lv2-slideshow-col">
          <div className="builder-top bd-top-copy">
            <input className="title-in" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Presentation title" />
            <select value={currentId} onChange={(e) => { const p = savedList.find((x) => x.id === e.target.value); if (p) openPresentation(p); else newPresentation(); }} aria-label="Saved presentations">
              <option value="">{listedSaved.length ? "Open a saved presentation" : "No saved presentations"}</option>
              {listedSaved.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
            <div className="row">
              <button onClick={savePresentation}>Save</button>
              <button className="secondary" onClick={newPresentation}>New presentation</button>
              <button className="secondary" onClick={duplicatePresentation}>Duplicate</button>
              <button className="secondary" onClick={deletePresentation} disabled={!mayDelete} title={mayDelete ? undefined : "Only the person who made it, or a church admin, can delete it"}>Delete</button>
              <button className="primary" onClick={present} disabled={!items.length}>Present</button>
            </div>
          </div>
          </div>
        </div>
      </div>
    </main>
    </>
  );
}

// Slide type is re-exported for the editor's type checks
export type { Slide };
