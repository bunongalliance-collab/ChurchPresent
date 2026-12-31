import { useEffect, useMemo, useRef, useState } from "react";
import { StepPill, useCarousel } from "../components/StepPill";
import PptxGenJS from "pptxgenjs";
import { DEFAULT_SCRIM, OBSIDIAN_BG, OBSIDIAN_FG, slideBackground, solidColor, startLook } from "../lib/background";
import { applyPhotoBackground, preparePhoto } from "../lib/pptx";
import { photoTextColour } from "../lib/background";
import type { Session } from "@supabase/supabase-js";
import { onAuthChange, selectAll, supabase, withTimeout } from "../lib/supabase";
import SlideshowStrip from "../components/SlideshowStrip";
import FormatCard from "../components/FormatCard";
import FormatRow from "../components/FormatRow";
import { breakAt } from "../lib/slideBreak";
import { queueBuilderEntry, recordAdded } from "../lib/slideshowQueue";
import NavBar from "../components/NavBar";
import { toast as showToast } from "../lib/toast";
import {
  browserMeasure, buildDeck, fitLyricSize, PICKER_PRESETS, expandShortcuts, LYRIC_LABEL_INSET, LYRIC_LABEL_PT, LYRIC_LH, LYRIC_PAD_BOTTOM, LYRIC_PAD_CSS, LYRIC_PAD_TOP, LYRIC_PAD_X, LYRIC_PT, NATURAL_LH, SLIDE_PAD, SLIDE_H_IN, SLIDE_W_IN, SLIDE_W_PT, setSectionRead, takeMetaLines, type Slide, isLyricLabel } from "../lib/slides";
import { SONG_CATEGORIES, SONG_LANGUAGES, type SongLook } from "../lib/songOptions";
import { placeText, type HAlign, type VAlign } from "../lib/slides";
// Lyric has no Justify (its rules say left-aligned unless the deck chooses another position)
type LyricH = Exclude<HAlign, "justify">;
const LYRIC_H_OPTIONS = [{ v: "auto", label: "Auto", path: "" }, { v: "left", label: "Left", path: "" }, { v: "center", label: "Centre", path: "" }, { v: "right", label: "Right", path: "" }];
const LYRIC_V_OPTIONS = [{ v: "auto", label: "Auto", path: "" }, { v: "top", label: "Top", path: "" }, { v: "middle", label: "Middle", path: "" }, { v: "bottom", label: "Bottom", path: "" }];
import { cacheLyrics, cacheSongList, loadCachedLyrics, loadCachedSongs } from "../lib/offlineCache";
import { recordAddedSong } from "../lib/recentSongs";
import { parseRows, songRowSchema } from "../lib/schemas";
import { QUEUED_NOTE, newId, saveRow } from "../lib/outbox";
import { canEdit, saveChurchId, useChurch, useChurchNames } from "../lib/church";
import { mayDiscard, songDirty, useUnsaved } from "../lib/unsaved";
import { cleanLines, keptState, LineKeeper } from "../lib/hardLines";
import { splitNote, splitSong } from "../lib/songParts";
import { nextNumber, numberProblem } from "../lib/songNumber";
import AdaptiveHint from "../components/AdaptiveHint";
import { lettersKey, tidyKey } from "../lib/adaptive/rules";
import { useAdaptiveField } from "../lib/adaptive/useAdaptiveField";

// Theme colours for the Lyric page: the five shared slide presets from the picker. Saved slides keep their own colours.
const LYRIC_THEMES: { name: string; bg: string; fg: string }[] = [...PICKER_PRESETS];

// Lyric V2: the Lyrics page in the find | edit | check layout.
// It reads and writes the same songs, drafts and browser storage as the Lyrics page, so the two stay in step.
interface SavedSong {
  look?: Partial<SongLook>;
  id: string;
  title: string;
  number: string;
  lyrics?: string;   // undefined until the song is opened (the list loads without lyrics)
  owner?: string;
  church?: string;
  category?: string;
  language?: string;
}

const SONGS_KEY = "lyricsSongs";
const LYRICS_DRAFT = "lyricsDraft";
const PROJECTOR_KEY = "lyricsDeck";

function loadLocal(): SavedSong[] {
  try { return JSON.parse(localStorage.getItem(SONGS_KEY) || "[]"); } catch { return []; }
}
function storeLocal(list: SavedSong[]) {
  try { localStorage.setItem(SONGS_KEY, JSON.stringify(list)); } catch { /* storage blocked */ }
}

// Sort by song number (numeric, so 9 comes before 10). Songs with no number go last, then by name.
function songLabel(s: SavedSong): string {
  const first = (s.lyrics || "").split("\n").find((l) => l.trim()) || "";
  const name = s.title || first.slice(0, 40) || "(untitled)";
  return s.number ? `${s.number}. ${name}` : name;
}
function sortedSongs(songs: SavedSong[]): SavedSong[] {
  const num = (s: SavedSong) => { const n = parseFloat(s.number); return isNaN(n) ? Infinity : n; };
  return songs.slice().sort((a, b) => {
    const d = num(a) - num(b);
    if (d !== 0 && !isNaN(d)) return d;
    return songLabel(a).localeCompare(songLabel(b), undefined, { numeric: true });
  });
}

// Song ids that are in the Presentation Builder's working presentation (kept for this browser tab)
function songIdsInPresentation(): Set<string> {
  try {
    const d = JSON.parse(sessionStorage.getItem("builderDraft") || "null");
    const items: { kind?: string; songId?: string }[] = d?.items ?? [];
    return new Set(items.filter((i) => i.kind === "song" && i.songId).map((i) => i.songId as string));
  } catch {
    return new Set();
  }
}



export default function LyricsV2() {
  // Form
  // The unsaved song and its formatting are kept for this browser tab, so moving to another page keeps them
  const draft = useMemo(() => {
    try {
      const d = JSON.parse(sessionStorage.getItem(LYRICS_DRAFT) || "null");
      if (!d || d.selectedId) return d;   // a saved song keeps its own colours
      const c = startLook({ bg: d.colorBg, fg: d.colorText });
      return { ...d, colorBg: c.bg, colorText: c.fg };
    } catch { return null; }
  }, []);
  const [selectedId, setSelectedId] = useState<string>(draft?.selectedId ?? "");
  const [songTitle, setSongTitle] = useState<string>(draft?.songTitle ?? "");
  const [songNumber, setSongNumber] = useState<string>(draft?.songNumber ?? "");
  const [songCategory, setSongCategory] = useState<string>(draft?.songCategory ?? "");
  const [songLanguage, setSongLanguage] = useState<string>(draft?.songLanguage ?? "");
  const [lyrics, setLyrics] = useState<string>(draft?.lyrics ?? "");
  const [font, setFont] = useState<string>(draft?.font ?? "Arial");
  const [perSlide, setPerSlide] = useState<number>(draft?.perSlide ?? 4);
  const [customSize, setCustomSize] = useState<string>(draft?.customSize ?? "");
  const [colorBg, setColorBg] = useState<string>(draft?.colorBg ?? OBSIDIAN_BG);
  const [colorText, setColorText] = useState<string>(draft?.colorText ?? OBSIDIAN_FG);
  // A background photo (none by default) and its dark layer (lib/background.ts)
  const [photo, setPhoto] = useState<string | null>(draft?.photo ?? null);
  const [scrim, setScrim] = useState<number>(typeof draft?.scrim === "number" ? draft.scrim : DEFAULT_SCRIM);
  const [showTitle, setShowTitle] = useState<boolean>(draft?.showTitle ?? true);
  const [showLabels, setShowLabels] = useState<boolean>(draft?.showLabels ?? true);
  const [hAlign, setHAlign] = useState<LyricH>((draft?.hAlign as LyricH) ?? "auto");
  const [vAlign, setVAlign] = useState<VAlign>((draft?.vAlign as VAlign) ?? "auto");
  const placeOf = (titleOnly?: boolean) => placeText(!!titleOnly, hAlign, vAlign);
  const [removeRepeats, setRemoveRepeats] = useState<boolean>(draft?.removeRepeats ?? false);
  useEffect(() => {
    try {
      sessionStorage.setItem(LYRICS_DRAFT, JSON.stringify({
        selectedId, songTitle, songNumber, songCategory, songLanguage, lyrics, font, perSlide, customSize, colorBg, colorText, photo, scrim, showTitle, showLabels, removeRepeats, hAlign, vAlign,
      }));
    } catch { /* storage blocked */ }
  }, [selectedId, songTitle, songNumber, songCategory, songLanguage, lyrics, font, perSlide, customSize, colorBg, colorText, photo, scrim, showTitle, showLabels, removeRepeats, hAlign, vAlign]);
  // How many preview slides sit side by side (a smaller preview shows more slides at once)

  // Saved songs and account
  const [songs, setSongs] = useState<SavedSong[]>([]);
  const [loaded, setLoaded] = useState(false); // the song list has arrived (or failed)
  const [confirmDel, setConfirmDel] = useState(false); // Delete asks first, in the page
  const [libOpen, setLibOpen] = useState(false); // phone only: the song list is folded away until chosen
  const [session, setSession] = useState<Session | null>(null);
  // Who may edit each song depends on the account's churches; names label songs from other churches
  const church = useChurch();
  const churchNames = useChurchNames();
  const fromOtherChurch = (s: { church?: string }) => (s.church && s.church !== church.current?.id ? churchNames[s.church] ?? "" : "");
  const [, setStatus] = useState("");
  const [, setStatusIsError] = useState(false);

  const lyricsRef = useRef<HTMLTextAreaElement>(null);

  // Opened from the Presentation Builder: #lyrics:<songId> opens that song, and a link goes back
  const [openId] = useState(() => window.location.hash.match(/^#lyrics(?:-v2)?:(.+)$/)?.[1] ?? "");
  const openedRef = useRef(false);
  const [returnToBuilder] = useState(() => {
    try { return sessionStorage.getItem("returnToBuilder") === "builder"; } catch { return false; }
  });
  useEffect(() => {
    if (!openId || openedRef.current || !songs.length) return;
    const song = songs.find((x) => x.id === openId);
    openedRef.current = true;
    if (!song) return;
    ensureLyrics(song).then(async (full) => {
      if (!full || !(await mayLeave())) return;
      fillForm(full);
      say(`Editing "${song.title || "(untitled)"}". Change the formatting, save, then go back.`);
    });
    // Runs when the song list arrives
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [songs]);

  const say = (msg: string, error = false) => { setStatus(msg); setStatusIsError(error); showToast(msg, error); };

  // The slides, rebuilt whenever a setting changes
  const measure = useMemo(() => browserMeasure(font), [font]);
  const deck = useMemo(
    () => buildDeck({
      lyrics, font, perSlide, removeRepeats, showTitle, songTitle, songNumber,
      customSize: parseInt(customSize, 10) || 0,
      // Lyric slides: a fixed size (70 pt unless you choose one), left-aligned and padded. The lines of a verse flow
      // together and wrap across the width; text that passes the bottom continues on a new slide.
      keepLines: true,
      fill: true,
      measure,
    }),
    [lyrics, font, perSlide, removeRepeats, showTitle, songTitle, songNumber, customSize, measure],
  );
  const slides = deck.slides;
  const warning = deck.tooWide ? "Warning: a word is wider than the slide at this size. Try a smaller size." : "";

  // ---------- Saved songs ----------
  // The list loads without the lyrics text (it can be large). A song's lyrics are fetched when it is opened,
  // and kept in this cache so the list does not fetch them again.
  const lyricsCache = useRef(new Map<string, string>());
  const withCached = (s: SavedSong): SavedSong => {
    const l = lyricsCache.current.get(s.id);
    return l === undefined ? s : { ...s, lyrics: l };
  };
  // Returns the song with its lyrics, fetching them if needed (null if the fetch failed)
  async function ensureLyrics(s: SavedSong): Promise<SavedSong | null> {
    if (s.lyrics !== undefined || !supabase) return s.lyrics === undefined ? { ...s, lyrics: "" } : s;
    const cached = lyricsCache.current.get(s.id);
    if (cached !== undefined) return { ...s, lyrics: cached };
    const { data, error } = await supabase.from("lyric_songs").select("lyrics").eq("id", s.id).single();
    if (error) {
      // Offline: use the lyrics saved on this device, if the song was opened before
      const saved = await loadCachedLyrics(s.id);
      if (saved !== undefined) {
        lyricsCache.current.set(s.id, saved);
        setSongs((cur) => cur.map((x) => (x.id === s.id ? { ...x, lyrics: saved } : x)));
        say("Offline: using the copy saved on this device.");
        return { ...s, lyrics: saved };
      }
      say("Could not open the song: " + error.message, true);
      return null;
    }
    const text = data.lyrics ?? "";
    lyricsCache.current.set(s.id, text);
    setSongs((cur) => cur.map((x) => (x.id === s.id ? { ...x, lyrics: text } : x)));
    void cacheLyrics(s.id, text);
    return { ...s, lyrics: text };
  }
  // For the warning when the tab is closed. The open song's words are fetched (after a reload) so it can be compared.
  const opened = songs.find((x) => x.id === selectedId);
  useEffect(() => { if (opened && opened.lyrics === undefined) void ensureLyrics(opened); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [opened?.id, opened?.lyrics === undefined]);
  const songName = songTitle.trim() ? `${songNumber.trim() ? `${songNumber.trim()}. ` : ""}${songTitle.trim()}` : "";
  useUnsaved("song", (selectedId && !loaded) || (opened && opened.lyrics === undefined) ? null
    : songDirty(opened ?? null, { title: songTitle, number: songNumber, lyrics, look: currentLook() }), songName);

  // Before the editor is replaced: ask when it holds changes that aren't saved
  async function mayLeave(): Promise<boolean> {
    const open = songs.find((x) => x.id === selectedId);
    const saved = open ? await ensureLyrics(open) : null;
    // The saved copy couldn't be loaded to compare: ask, to be safe
    const dirty = open && !saved ? true : songDirty(saved, { title: songTitle, number: songNumber, lyrics, look: currentLook() });
    return mayDiscard(dirty, "song", songName);
  }
  async function newSong() {
    if (await mayLeave()) fillForm(null);
  }
  async function pickSong(s: SavedSong) {
    const full = await ensureLyrics(s);
    if (full && (await mayLeave())) fillForm(full);
  }

  const refreshSongs = async (user: Session["user"] | null) => {
    if (supabase) {
      // Reading is public: everyone sees the shared songs, signed in or not. Lyrics are not loaded here.
      // Gives up after 12 seconds (a stalled phone connection) and falls back to the copy saved on this device
      const { data, error } = await withTimeout(
        selectAll((from, to) => supabase!.from("lyric_songs").select("id, title, song_number, owner_id, church_id, look, category, language").order("updated_at", { ascending: false }).order("id").range(from, to)),
        12000,
        { data: null, error: { message: "The connection is slow. Try again in a moment." } } as never,
      );
      if (error) {
        // Offline: show the song list saved on this device
        const saved = await loadCachedSongs();
        if (saved.length) {
          setSongs(saved.map((r) => withCached({ id: r.id, title: r.title, number: r.number, owner: r.owner, church: r.church, look: (r.look ?? {}) as Partial<SongLook>, category: r.category ?? "", language: r.language ?? "" })));
          say("Offline: showing the songs saved on this device.");
        } else {
          say("Could not load songs: " + error.message, true);
          setSongs([]);
        }
        setLoaded(true);
        return;
      }
      const { rows: valid, dropped } = parseRows(songRowSchema, data ?? []);
      const list = valid.map((r) => ({ id: r.id, title: r.title, number: r.song_number, owner: r.owner_id, church: r.church_id, look: r.look as Partial<SongLook>, category: r.category, language: r.language }));
      setSongs(list.map(withCached));
      void cacheSongList(list);
      if (dropped) say(`${dropped} song${dropped === 1 ? "" : "s"} could not be read and ${dropped === 1 ? "was" : "were"} skipped.`, true);
    } else {
      setSongs(loadLocal());
    }
    void user;
    setLoaded(true);
  };

  useEffect(() => {
    if (!supabase) { refreshSongs(null); return; }
    // The listener reports the current session as soon as it starts: that first event loads the list (once).
    // Signing in or out reloads it too (a token refresh does not)
    return onAuthChange((s, event) => {
      setSession(s);
      if (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "SIGNED_OUT") refreshSongs(s?.user ?? null);
    });
  }, []);
    const user = session?.user ?? null;

  // Favourites and recently used songs (this browser)
  const FAV_KEY = "lyricsFavorites";
  const RECENT_KEY = "lyricsRecent";
  const [favorites, setFavorites] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(FAV_KEY) || "[]"); } catch { return []; }
  });
  const [recent, setRecent] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); } catch { return []; }
  });
  const [query, setQuery] = useState("");
  useEffect(() => { try { localStorage.setItem(FAV_KEY, JSON.stringify(favorites)); } catch { /* blocked */ } }, [favorites]);
  useEffect(() => { try { localStorage.setItem(RECENT_KEY, JSON.stringify(recent)); } catch { /* blocked */ } }, [recent]);

  function toggleFavorite() {
    if (!selectedId) return;
    setFavorites((cur) => (cur.includes(selectedId) ? cur.filter((x) => x !== selectedId) : [...cur, selectedId]));
  }

  // Language and category suggested from what the church usually picks (lib/adaptive). Filled in on a new song only.
  const maySuggest = !selectedId || !!(opened && canEdit(opened));
  const lyricsKey = useMemo(() => lettersKey(cleanLines(lyrics)), [lyrics]);
  const languageHint = useAdaptiveField("song.language", maySuggest ? lyricsKey : null, {
    value: songLanguage, setValue: (v) => void setSongMeta("language", v), form: selectedId || "new", mayFill: !selectedId,
    allowed: (v) => SONG_LANGUAGES.some((x) => x === v),
  });
  const categoryHint = useAdaptiveField("song.category", maySuggest && lyrics.trim() && songLanguage ? tidyKey(songLanguage) : null, {
    value: songCategory, setValue: (v) => void setSongMeta("category", v), form: selectedId || "new", mayFill: !selectedId,
    allowed: (v) => SONG_CATEGORIES.some((x) => x === v),
  });

  function fillForm(song: SavedSong | null) {
    languageHint.reset(); categoryHint.reset();
    if (song) setRecent((cur) => [song.id, ...cur.filter((x) => x !== song.id)].slice(0, 8));
    setSelectedId(song?.id ?? "");
    setConfirmDel(false);
    setSongTitle(song?.title ?? "");
    setSongNumber(song?.number ?? "");
    setSongCategory(song?.category ?? "");
    setSongLanguage(song?.language ?? "");
    setLyrics(song?.lyrics ?? "");
    // A song brings back its own formatting; a new song keeps the current settings (the old default colours become Obsidian)
    if (!song) { const c = startLook({ bg: colorBg, fg: colorText }); setColorBg(c.bg); setColorText(c.fg); }
    if (song?.look && Object.keys(song.look).length) {
      const l = song.look;
      if (l.font) setFont(l.font);
      if (l.perSlide) setPerSlide(l.perSlide);
      if (l.customSize !== undefined) setCustomSize(l.customSize ? String(l.customSize) : "");
      if (l.bg) setColorBg(l.bg);
      if (l.fg) setColorText(l.fg);
      if (l.showTitle !== undefined) setShowTitle(l.showTitle);
      if (l.showLabels !== undefined) setShowLabels(l.showLabels);
      if (l.removeRepeats !== undefined) setRemoveRepeats(l.removeRepeats);
      // A song saved before placement existed loads as Auto
      setHAlign(l.hAlign ?? "auto");
      setVAlign(l.vAlign ?? "auto");
    }
  }

  // The current formatting, saved with the song
  function currentLook(): SongLook {
    return {
      font, perSlide, customSize: parseInt(customSize, 10) || 0, bg: colorBg, fg: colorText,
      showTitle, showLabels, removeRepeats, hAlign, vAlign,
    };
  }

  // Picking a category or language saves it straight away for a song you own
  async function setSongMeta(field: "category" | "language", value: string) {
    if (field === "category") setSongCategory(value); else setSongLanguage(value);
    const song = songs.find((x) => x.id === selectedId);
    if (!song || (supabase && !canEdit(song))) return; // not saved yet, or someone else's: saved with the next Save
    if (supabase && user) {
      const r = await saveRow({ table: "lyric_songs", op: "update", id: song.id, data: { [field]: value } });
      if (r.status === "error") { say("Could not save " + field + ": " + r.message, true); return; }
      if (r.status === "queued") { setSongs((cur) => cur.map((x) => (x.id === song.id ? { ...x, [field]: value } : x))); say(QUEUED_NOTE); return; }
      (field === "category" ? categoryHint : languageHint).record(value);
    } else {
      storeLocal(loadLocal().map((x) => (x.id === song.id ? { ...x, [field]: value } : x)));
    }
    setSongs((cur) => cur.map((x) => (x.id === song.id ? { ...x, [field]: value } : x)));
    say(`${field === "category" ? "Category" : "Language"} saved.`);
  }

  // copy = true makes a new song and leaves the open one as it is
  // Numbers for new songs only: 1 to 999 are the hymn book's, so new songs start at 1000 (lib/songNumber.ts)
  const numberScope = { church: supabase ? saveChurchId() : null, user: user?.id ?? null, local: !supabase };
  const numberCheck = (copy = false) => {
    const open = songs.find((s) => s.id === selectedId) ?? null;
    return numberProblem({ number: songNumber, songs, scope: numberScope, open, savesOver: !copy && !!open && (!supabase || canEdit(open)) });
  };
  const numberIssue = numberCheck();
  // Shown after a short pause, so typing 1000 does not show a message for 1, 10 and 100 on the way
  const [numberNote, setNumberNote] = useState("");
  useEffect(() => {
    if (!numberIssue) { setNumberNote(""); return; }
    const t = window.setTimeout(() => setNumberNote(numberIssue), 500);
    return () => window.clearTimeout(t);
  }, [numberIssue]);
  // Says why nothing was saved. True when the number stopped it (only when the song could be saved otherwise).
  function numberStops(copy = false): boolean {
    const issue = lyrics.trim() && (!supabase || user) ? numberCheck(copy) : null;
    if (issue) { setNumberNote(copy ? "" : issue); say(`Not saved. ${issue} Try ${nextNumber(songs, numberScope)}.`, true); }
    return !!issue;
  }

  async function saveCurrent(copy = false): Promise<SavedSong | null> {
    if (!lyrics.trim()) return null;
    if (supabase && !user) { say("Sign in to save songs. Everyone can view them without signing in.", true); return null; }
    if (numberStops(copy)) return null;
    let existing: SavedSong | null = copy ? null : songs.find((s) => s.id === selectedId) ?? null;
    // A song someone else saved can't be changed: saving makes your own copy
    if (supabase && existing && !canEdit(existing)) existing = null;
    const look = currentLook();
    // A new song saved without a number gets the next free one
    const newNumber = !selectedId && !songNumber.trim() && (songs.length || !supabase) ? String(nextNumber(songs, numberScope)) : songNumber.trim();
    if (newNumber !== songNumber.trim()) setSongNumber(newNumber);
    const row = { title: songTitle.trim(), song_number: newNumber, lyrics, look, category: songCategory, language: songLanguage };
    if (supabase && user) {
      // New songs get their id here, so a save made offline can be sent later with the same id
      const id = existing ? existing.id : newId();
      const r = existing
        ? await saveRow({ table: "lyric_songs", op: "update", id, data: row })
        : await saveRow({ table: "lyric_songs", op: "insert", id, data: { ...row, owner_id: user.id, church_id: saveChurchId() } });
      if (r.status === "error") { say("Could not save: " + r.message, true); return null; }
      if (r.status === "queued") say(QUEUED_NOTE);
      if (r.status === "sent" && !copy) {
        // Only a choice made now: a new song, or a value that differs from the saved one
        const before = songs.find((s) => s.id === selectedId);
        if (!before || (before.language ?? "") !== songLanguage) languageHint.record(songLanguage);
        if (!before || (before.category ?? "") !== songCategory) categoryHint.record(songCategory);
      }
      const saved: SavedSong = { id, title: row.title, number: row.song_number, lyrics, look, category: row.category, language: row.language,
        owner: existing ? existing.owner : user.id, church: existing ? existing.church : (saveChurchId() ?? undefined) };
      // Update just this song in the list (no reload of the whole list)
      lyricsCache.current.set(saved.id, lyrics);
      setSongs((cur) => (cur.some((x) => x.id === saved.id) ? cur.map((x) => (x.id === saved.id ? saved : x)) : [saved, ...cur]));
      setSelectedId(saved.id);
      return saved;
    }
    const list = loadLocal();
    const id = existing?.id ?? String(Date.now());
    const song: SavedSong = { id, title: row.title, number: row.song_number, lyrics, look, category: row.category, language: row.language };
    const idx = list.findIndex((s) => s.id === id);
    if (idx >= 0) list[idx] = song; else list.unshift(song);
    storeLocal(list);
    await refreshSongs(null);
    setSelectedId(id);
    return song;
  }

  // A saved song that has been edited (and that you may change): offer to approve the update or not
  const pendingUpdate = (() => {
    const saved = songs.find((s) => s.id === selectedId);
    if (!saved || saved.lyrics === undefined || (supabase && !canEdit(saved))) return null;
    const changed = saved.lyrics !== lyrics || saved.title !== songTitle.trim() || saved.number !== songNumber.trim();
    return changed ? saved : null;
  })();
  async function onApproveUpdate() {
    if (await saveCurrent()) say(supabase ? "Update approved and saved." : "Update approved and saved in this browser.");
  }
  // Not approved: the editor goes back to the saved version
  function onDeclineUpdate() {
    if (!pendingUpdate) return;
    fillForm(pendingUpdate);
    say("Update not saved. The song is back to its saved version.");
  }

  // Copy the open song (from the hymn book or another church) into your church's songs. Saving a song you can't
  // change already makes a copy; this makes it a clear choice.
  const openSong = songs.find((x) => x.id === selectedId);
  const copyable = !!supabase && !!user && !!openSong && !canEdit(openSong) && !!saveChurchId();
  async function copyToMyChurch() {
    const copy = await saveCurrent(true);
    if (copy) say(`Copied to ${church.current?.name ?? "your church"}. Your team can edit this copy; the original stays as it is.`);
  }

  async function onSaveCopy() {
    if (await saveCurrent(true)) say(supabase ? "Copy saved. The original stays as it is." : "Copy saved in this browser. The original stays as it is.");
    else if (!lyrics.trim()) say("Paste lyrics before saving.", true);
  }
  async function onSave() {
    if (await saveCurrent()) say(supabase ? "Song saved." : "Song saved in this browser.");
    else if (!lyrics.trim()) say("Paste lyrics before saving.", true);
  }

  // Save the song, then open the Presentation Builder, where it is at the top of Recent songs
  // Stays on this page: confirms the song was saved and listed for the Presentation Builder
  async function onAddToPresentation() {
    if (numberStops()) return;
    const saved = await saveCurrent();
    if (!saved) { say("Not added. Paste lyrics and sign in first, so the song can be saved.", true); return; }
    setAddedNow((cur) => [...cur.filter((x) => x.id !== saved.id), { id: saved.id, title: saved.title || "(untitled)", number: saved.number }]);
    // Remember this addition for Recent songs in the Presentation Builder and the Program (newest first),
    // in this browser and on the account, so it shows on every device
    void recordAddedSong(saved.id);
    // And for "Your slideshow" on every page this session
    queueBuilderEntry({ kind: "song", id: saved.id });
    recordAdded({ id: saved.id, kind: "song", label: `${saved.number ? `${saved.number}. ` : ""}${saved.title || "(untitled)"}` });
    // Visible confirmation: a toast and a short "Added" label on the button
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 2500);
    say(`✓ Added "${saved.title || "(untitled)"}" to the presentation. Open the Presentation Builder to arrange it.`);
  }

  async function onNext() {
    if (numberStops()) return;
    if (!(await saveCurrent()) && !(await mayLeave())) return;   // not saved (signed out, no words): don't lose it
    fillForm(null);
    say("Ready for the next song.");
  }

  async function onDelete() {
    if (!selectedId) return;
    if (supabase && !user) { say("Sign in to delete songs.", true); return; }
    if (!confirmDel) { setConfirmDel(true); return; }
    setConfirmDel(false);
    if (supabase && user) {
      const mine = songs.find((s) => s.id === selectedId);
      if (mine && !canEdit(mine)) { say(mine.church ? "Only that church's team can delete this song." : "You can only delete songs you saved.", true); return; }
      const r = await saveRow({ table: "lyric_songs", op: "delete", id: selectedId });
      if (r.status === "error") { say("Could not delete: " + r.message, true); return; }
      if (r.status === "queued") say(QUEUED_NOTE);
    } else {
      storeLocal(loadLocal().filter((s) => s.id !== selectedId));
    }
    lyricsCache.current.delete(selectedId);
    await refreshSongs(user);
    fillForm(null);
  }


  // Search: signed in, the server searches every song's title, number and lyrics (200 results at most).
  // Signed out, the lyrics are already in this browser, so the search runs here.
  const [serverHits, setServerHits] = useState<SavedSong[] | null>(null);
  useEffect(() => {
    const term = query.trim();
    if (!supabase || !term) { setServerHits(null); return; }
    const timer = window.setTimeout(async () => {
      const safe = term.replace(/[,()*%]/g, " ");
      if (!supabase) return;
      const { data, error } = await supabase
        .from("lyric_songs")
        .select("id, title, song_number, owner_id, church_id, look, category, language")
        .or(`title.ilike.%${safe}%,song_number.ilike.%${safe}%,lyrics.ilike.%${safe}%`)
        .order("updated_at", { ascending: false })
        .limit(200);
      if (error) { say("Search failed: " + error.message, true); return; }
      setServerHits((data ?? []).map((r) => withCached({ id: r.id, title: r.title, number: r.song_number, owner: r.owner_id, church: r.church_id, look: r.look ?? {}, category: r.category ?? "", language: r.language ?? "" })));
    }, 300);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  // ---------- Editor helpers ----------
  // Shortcuts ("v1" → "Verse 1") and Title/Number lines move as you type
  // Break+: a blank line at the cursor starts a new slide (the lyrics auto-split still runs on each part)
  function breakLyrics() {
    const ta = lyricsRef.current;
    const r = breakAt(boxText, ta?.selectionStart ?? boxText.length);
    if ("error" in r) { showToast(r.error, true); return; }
    onLyricsChange(r.text, r.caret);
  }

  // The box shows the lyrics without the typed-Return marks (see lib/hardLines.ts); an edit puts them back
  const boxText = cleanLines(lyrics);
  const lineKeeper = useMemo(() => new LineKeeper(), [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps
  function onLyricsChange(text: string, caret: number, undo = false) {
    const expanded = expandShortcuts(text, caret);
    const taken = takeMetaLines(expanded.text, expanded.caret);
    if (taken.title) setSongTitle(taken.title);
    if (taken.number) setSongNumber(taken.number);
    setLyrics(lineKeeper.edit(lyrics, taken.text, undo));
    requestAnimationFrame(() => {
      const ta = lyricsRef.current;
      if (ta) ta.selectionStart = ta.selectionEnd = taken.caret;
    });
  }

  // Split verses: labels the parts of a pasted song (lib/songParts.ts). Undo is offered until the lyrics change again.
  const [split, setSplit] = useState<{ note: string; after: string; before: string; size: string; title: string } | null>(null);
  function splitVerses() {
    const r = splitSong(lyrics);
    if ("error" in r) { showToast(r.error, true); return; }
    if (r.text === lyrics) { showToast("The verses are already split."); return; }
    // A title found above the verses goes to its box, when that is empty
    const taken = songTitle.trim() ? { text: r.text } : takeMetaLines(r.text, r.text.length);
    if ("title" in taken && taken.title) setSongTitle(taken.title);
    setSplit({ note: splitNote(r), after: taken.text, before: lyrics, size: customSize, title: ("title" in taken && taken.title) || "" });
    setLyrics(taken.text);
    // Two languages need more room: the biggest size at which each part and its English share a slide
    if (r.pairs) {
      const size = fitLyricSize({ lyrics: r.text, removeRepeats, font, measure });
      setCustomSize(size < LYRIC_PT ? String(size) : "");
    }
  }
  const undoSplit = () => { if (split) { setLyrics(split.before); setCustomSize(split.size); if (split.title && split.title === songTitle) setSongTitle(""); setSplit(null); } };

  const keepLinesButton = { state: keptState(lyrics, isLyricLabel), onToggle: () => setLyrics(lineKeeper.toggle(lyrics, isLyricLabel)) };

  // ---------- Output ----------
  async function downloadPptx() {
    if (!slides.length) return;
    const pptx = new PptxGenJS();
    pptx.layout = "LAYOUT_WIDE";
    pptx.title = deck.title || "Lyrics";
    const bg = solidColor(colorBg).replace("#", "");
    const fg = colorText.replace("#", "");
    // With a photo: the photo is the background, under a dark layer at the same strength as the preview
    const photoPath = await preparePhoto(photo);
    for (const lines of slides) {
      const sl = pptx.addSlide();
      if (photoPath) applyPhotoBackground(pptx, sl, photoPath, scrim);
      else sl.background = { color: bg };
      if (lines.label && showLabels) {
        // The label sits small inside the bottom padding, so it never touches the lyrics
        sl.addText(lines.label, {
          x: SLIDE_W_IN * (1 - LYRIC_PAD_X) - 1.5, y: SLIDE_H_IN * (1 - LYRIC_PAD_BOTTOM), w: 1.5, h: SLIDE_H_IN * (LYRIC_PAD_BOTTOM - LYRIC_PAD_TOP),
          fontFace: font, fontSize: LYRIC_LABEL_PT, bold: true, color: fg,
          transparency: lines.label.startsWith("V") ? 35 : 0,
          align: "right", valign: "middle", margin: 0,
        });
      }
      // The padded area (3% of the width on every side, and the label band at the bottom). Body text starts at the
      // left margin and is centred vertically; a title is centred both ways. Same rule as the preview.
      const areaX = SLIDE_W_IN * LYRIC_PAD_X, areaW = SLIDE_W_IN * (1 - 2 * LYRIC_PAD_X);
      const size = lines.size || deck.size;
      const placed = placeOf(lines.titleOnly);
      const align = placed.textAlign === "justify" ? "left" : placed.textAlign;
      const valign = placed.vertical === "flex-start" ? "top" : placed.vertical === "flex-end" ? "bottom" : "middle";
      sl.addText(lines.join("\n"), {
        x: areaX, y: SLIDE_H_IN * LYRIC_PAD_TOP, w: areaW, h: SLIDE_H_IN * (1 - LYRIC_PAD_TOP - LYRIC_PAD_BOTTOM),
        fontFace: font, fontSize: size, bold: true, color: fg,
        align, valign, margin: 0,
        lineSpacingMultiple: Math.round(((lines.lineH || LYRIC_LH) / (NATURAL_LH[font] || 1.15)) * 100) / 100, fit: "none",
      });
    }
    const safe = (deck.title || "lyrics").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "lyrics";
    pptx.writeFile({ fileName: `${safe}.pptx` });
  }

  function openProjector() {
    const payload = {
      font,
      size: deck.size,
      bg: colorBg,
      fg: colorText,
      ...(photo ? { photo, scrim } : {}),
      showLabels,
      // size: a slide's own font size (a long chorus line is smaller), so the projector keeps it on the slide
      slides: slides.map((s: Slide) => ({ label: s.label || "", rows: [...s], size: s.size, lineH: s.lineH, pad: s.left ? LYRIC_PAD_CSS : SLIDE_PAD, ...(s.read ? { fmt: { read: true } } : {}), ...(s.left || s.titleOnly ? { align: placeOf(s.titleOnly).textAlign, vertical: placeOf(s.titleOnly).vertical, ...(s.left ? { lyric: true } : {}), ...(s.titleOnly ? { titleOnly: true } : {}) } : {}) })),
    };
    try { localStorage.setItem(PROJECTOR_KEY, JSON.stringify(payload)); } catch { /* storage blocked */ }
    window.open(`${import.meta.env.BASE_URL}#projector`, "_blank");
  }

  // Your church's songs first, then the shared hymn book and other churches' songs (each part by number)
  const sorted = (() => {
    const all = sortedSongs(songs);
    const cid = church.current?.id;
    return cid ? [...all.filter((x) => x.church === cid), ...all.filter((x) => x.church !== cid)] : all;
  })();
  // Category and language filters for the picker ("" = all, "none" = not set)
  const [filterCat, setFilterCat] = useState("");
  const [filterLang, setFilterLang] = useState("");
  const matchesFilter = (s: SavedSong) =>
    (!filterCat || (filterCat === "none" ? !s.category : s.category === filterCat)) &&
    (!filterLang || (filterLang === "none" ? !s.language : s.language === filterLang));
  const shown = sorted.filter(matchesFilter);

  // Songs added from this page in this browser tab, so each add can be confirmed and listed
  const [addedNow, setAddedNow] = useState<{ id: string; title: string; number: string }[]>(() => {
    try { return JSON.parse(sessionStorage.getItem("lyricsAddedNow") || "[]"); } catch { return []; }
  });
  useEffect(() => {
    try { sessionStorage.setItem("lyricsAddedNow", JSON.stringify(addedNow)); } catch { /* storage blocked */ }
  }, [addedNow]);

  // Search over title, number and lyrics; favourites and recent songs are shown when not searching
  const q = query.trim().toLowerCase();
  const searchResults = q
    ? (supabase ? (serverHits ?? []).filter(matchesFilter) : shown.filter((s) => `${s.number} ${s.title} ${s.lyrics ?? ""}`.toLowerCase().includes(q)))
    : [];
  // The default list shows each song once: the selected copy, else your own, else the first one
  const songKey = (s: SavedSong) => `${s.number.trim()}|${s.title.trim()}`.toLowerCase();
  const bestOf = new Map<string, SavedSong>();
  for (const s of shown) {
    const cur = bestOf.get(songKey(s));
    if (!cur || s.id === selectedId || (cur.id !== selectedId && user && canEdit(s) && !canEdit(cur))) bestOf.set(songKey(s), s);
  }
  const allDefault = shown.filter((s) => bestOf.get(songKey(s))?.id === s.id);
  const favSongs = shown.filter((s) => favorites.includes(s.id));
  const recentSongs = recent.map((id) => songs.find((s) => s.id === id)).filter((s): s is SavedSong => !!s && matchesFilter(s));
  const inPresentation = new Set<string>([...songIdsInPresentation(), ...addedNow.map((x) => x.id)]);
  const selectedInPresentation = !!selectedId && inPresentation.has(selectedId);
  const slideshowExtra = addedNow.map((x) => {
    const found = songs.find((y) => y.id === x.id);
    return { id: x.id, kind: "song" as const, label: `${found?.number || x.number ? (found?.number || x.number) + ". " : ""}${found?.title || x.title || "(untitled)"}` };
  });

  const [justAdded, setJustAdded] = useState(false);

  // Slide shown in the main preview (the thumbnails below pick it)
  const [previewIdx, setPreviewIdx] = useState(0);
  const shownIdx = Math.min(previewIdx, Math.max(0, slides.length - 1));
  const current = slides[shownIdx];

  // One row of the song list
  const songRow = (s: SavedSong, group: string) => (
    <li key={`${group}-${s.id}`}>
      <button
        type="button"
        className="lv2-song"
        aria-current={s.id === selectedId ? "true" : undefined}
        // On phones, tapping the open song goes on to its words (the next step)
        onClick={() => { if (s.id !== selectedId) pickSong(s); else if (window.matchMedia("(max-width: 767px)").matches) goStep(1); setLibOpen(false); }}
      >
        <span className="lv2-song-name">
          {inPresentation.has(s.id) && <span className="lv2-tick" title="In presentation" aria-label="In presentation">✓ </span>}
          {songLabel(s)}
        </span>
        <span className="lv2-song-meta">{[s.category || "No category", s.language || "No language", fromOtherChurch(s)].filter(Boolean).join(" · ")}</span>
        {/* Phones only: the open song says where its words are */}
        <span className="lv2-song-next" aria-hidden="true">Words ›</span>
      </button>
    </li>
  );
  const listIsEmpty = q ? !searchResults.length : !allDefault.length;
  const filtering = !!(q || filterCat || filterLang);
  const isFavourite = !!selectedId && favorites.includes(selectedId);
  // Font size next to the theme colours: the same size setting as the slider in Slide Appearance
  // In Auto the lyric size is 70 pt, so the first nudge starts from there
  const sizeNow = customSize ? parseInt(customSize, 10) : LYRIC_PT;
  const setSizeClamped = (n: number) => setCustomSize(String(Math.min(200, Math.max(20, Math.round(n)))));

  // The step switcher sits in the navbar's row on phones (desktop shows the three columns; the pill is hidden there)
  const { gridRef, step, goStep, onGridScroll } = useCarousel();
  const stepPill = <StepPill labels={["Song", "Words", "Slides", "Show"]} step={step} onGo={goStep} />;

  return (
    <>
      <NavBar center={stepPill} />
      <main className="lv2 lf ref">
        <h1 className="sr-only">Create Slide Show</h1>
        <header className="lv2-top">
          {/* Wide screens: the slideshow strip sits on the title row. Phones show it as the fourth carousel column instead */}
          <div className="lv2-top-desk">
            <SlideshowStrip inline extra={slideshowExtra}>
              <div className="lv2-top-actions lv2-top-actions-desk">
                <button className="secondary" onClick={downloadPptx} disabled={!slides.length}>Download PowerPoint</button>
                <button className="primary" onClick={openProjector} disabled={!slides.length}>Present</button>
              </div>
            </SlideshowStrip>
          </div>
        </header>

        {returnToBuilder && (
          <div className="return-bar">
            <span>Editing a song for a presentation.</span>
            <button onClick={() => {
              try { sessionStorage.removeItem("returnToBuilder"); } catch { /* storage blocked */ }
              window.location.hash = "#builder";
            }}>Back to Presentation Builder</button>
          </div>
        )}

        <div className="lv2-grid" ref={gridRef} onScroll={onGridScroll}>
          {/* Step 1: find a song */}
          <div className={`lf-stop lf-s1${step === 0 ? " is-focused" : ""}`}>
            <aside className={`lv2-card lv2-lib${libOpen ? " open" : ""}`} aria-label="Song library">
              <div className="lv2-step-head"><span className="lv2-step-n">1</span><h2>Choose a song</h2></div>
              {/* Phone: one row showing the current song; the list opens from it */}
              <button type="button" className="lv2-lib-toggle" aria-expanded={libOpen} onClick={() => setLibOpen((v) => !v)}>
                <span className="lv2-lib-current">{selectedId ? `${songNumber ? songNumber + ". " : ""}${songTitle || "(untitled)"}` : "Choose a song"}</span>
                <span className="lv2-lib-chev" aria-hidden="true">{libOpen ? "▴" : "▾"}</span>
              </button>
              <div className="lv2-lib-head">
                <div className="lf-search-row">
                  <input className="lv2-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search title, number or lyrics" aria-label="Search songs" />
                  <button type="button" className="secondary small lv2-new" onClick={() => void newSong()}>+ New song</button>
                </div>
                <div className="lv2-filters">
                  <select value={filterCat} onChange={(e) => setFilterCat(e.target.value)} aria-label="Filter songs by category">
                    <option value="">All categories</option>
                    {SONG_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    <option value="none">No category</option>
                  </select>
                  <select value={filterLang} onChange={(e) => setFilterLang(e.target.value)} aria-label="Filter songs by language">
                    <option value="">All languages</option>
                    {SONG_LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}
                    <option value="none">No language</option>
                  </select>
                </div>
              </div>
              <ul className="lv2-songs">
                {!loaded && <li className="lv2-list-note">Loading songs…</li>}
                {loaded && !songs.length && <li className="lv2-list-note">No saved songs yet. Paste lyrics and save to start the list.</li>}
                {loaded && songs.length > 0 && listIsEmpty && (
                  <li className="lv2-list-note">
                    No songs match.
                    {filtering && <button type="button" className="quiet small" onClick={() => { setQuery(""); setFilterCat(""); setFilterLang(""); }}>Clear search and filters</button>}
                  </li>
                )}
                {q ? (
                  <>
                    {searchResults.length > 0 && <li className="lv2-group">Results ({searchResults.length})</li>}
                    {searchResults.map((s) => songRow(s, "res"))}
                  </>
                ) : (
                  <>
                    {favSongs.length > 0 && <li className="lv2-group">Favourites</li>}
                    {favSongs.map((s) => songRow(s, "fav"))}
                    {recentSongs.length > 0 && <li className="lv2-group">Recently used</li>}
                    {recentSongs.map((s) => songRow(s, "rec"))}
                    {allDefault.length > 0 && <li className="lv2-group">All songs</li>}
                    {allDefault.map((s) => songRow(s, "all"))}
                  </>
                )}
              </ul>
            </aside>
          </div>

          {/* Step 2: edit the song */}
          <div className={`lf-stop lf-s2${step === 1 ? " is-focused" : ""}`}>
            <section className="lv2-card lv2-editor" aria-label="Song editor">
              <div className="lv2-step-head"><span className="lv2-step-n">2</span><h2>Check the words</h2>
                <button className="primary small step-save" onClick={onSave}>Save Song</button>
                <button className="secondary small" onClick={onSaveCopy} title="Saves a new song and leaves this one as it is">Save as copy</button>
              </div>
              <p className="lv2-note">
                If the lyric is incorrect, you can make changes and then save the song.
                <span lang="vi">Nếu lời bài hát chưa đúng, bạn có thể chỉnh sửa rồi lưu bài hát.</span>
              </p>

              <div className="lv2-title-row">
                <input id="songTitle" className="lv2-title" aria-label="Song title" value={songTitle} placeholder="Song title" onChange={(e) => setSongTitle(e.target.value)} />
                <input id="songNumber" className="lv2-number" aria-label="Number" value={songNumber} placeholder="No." onChange={(e) => setSongNumber(e.target.value)}
                  aria-invalid={!!numberNote} aria-describedby={numberNote ? "songNumberNote" : undefined} />
                <button type="button" className={`lv2-star${isFavourite ? " on" : ""}`} onClick={toggleFavorite} disabled={!selectedId} aria-label="Favourite this song" aria-pressed={isFavourite} title={selectedId ? "Favourite" : "Save or choose a song to favourite it"}>★</button>
              </div>
              {numberNote && (
                <p className="lv2-numnote" id="songNumberNote" role="status">
                  <span>{numberNote}</span>
                  <button type="button" className="secondary small" onClick={() => setSongNumber(String(nextNumber(songs, numberScope)))}>Use {nextNumber(songs, numberScope)}</button>
                </p>
              )}
              <div className="lv2-meta-row">
                <select id="songCategory" aria-label="Category" value={songCategory} onChange={(e) => setSongMeta("category", e.target.value)}>
                  <option value="">No category</option>
                  {SONG_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <select id="songLanguage" aria-label="Language" value={songLanguage} onChange={(e) => setSongMeta("language", e.target.value)}>
                  <option value="">No language</option>
                  {SONG_LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
                {(languageHint.mode || categoryHint.mode) && (
                  <span className="adh-row">
                    <AdaptiveHint field={categoryHint} name="category" />
                    <AdaptiveHint field={languageHint} name="language" />
                  </span>
                )}
                {split && split.after === lyrics && (
                  <span className="adh-row"><span className="adh" role="status"><span>{split.note}</span><button type="button" className="adh-undo" onClick={undoSplit} aria-label="Undo Split verses">Undo</button></span></span>
                )}
                {selectedInPresentation && <span className="lv2-chip">In presentation</span>}
                {/* A song from the hymn book or another church: copy it to your church to change it there */}
                {copyable && (
                  <button type="button" className="secondary small lv2-copy" onClick={() => void copyToMyChurch()}
                    title="Saves a copy in your church's songs, which your team can edit. The original stays as it is.">
                    Copy to my church
                  </button>
                )}

              </div>
                {/* Slide Appearance: a button here; the controls open over the lyrics box */}

              {pendingUpdate && (
                <div className="lv2-approve" role="alert">
                  <span><strong>Update this song?</strong> You changed the lyrics of “{pendingUpdate.title || "this song"}”.</span>
                  <span className="lv2-approve-actions">
                    <button className="primary small" onClick={onApproveUpdate}>Approve update</button>
                    <button className="secondary small" onClick={onDeclineUpdate}>Don’t update</button>
                  </span>
                </div>
              )}

              {/* Desktop: the format row sits above the lyrics, the same look as Scripture and Readings (theme and size only) */}
              <FormatRow
                label="Format lyrics"
                themes={LYRIC_THEMES}
                theme={{ bg: colorBg, fg: colorText }}
                onTheme={(t) => { setColorBg(t.bg); setColorText(t.fg); }} photo={photo} scrim={scrim} onPhoto={(url) => { setPhoto(url); const c = photoTextColour(url); if (c) setColorText(c); }} onScrim={setScrim}
                size={sizeNow}
                sizeAuto={!customSize}
                autoLabel={`Automatic size: ${LYRIC_PT} pt`}
                onSize={(n) => (n == null ? setCustomSize("") : setSizeClamped(n))}
                align={{ value: hAlign, options: LYRIC_H_OPTIONS, onChange: (v) => setHAlign(v as LyricH) }}
                valign={{ value: vAlign, options: LYRIC_V_OPTIONS, onChange: (v) => setVAlign(v as VAlign) }}
                onBreak={breakLyrics}
                onSplit={splitVerses}
                keepLines={keepLinesButton}
              />
              <div className="lv2-lyrics-field">
                <textarea
                  id="lyrics" aria-label="Lyrics"
                  ref={lyricsRef}
                  className="lv2-lyrics"
                  value={boxText}
                  placeholder=""
                  onChange={(e) => onLyricsChange(e.target.value, e.target.selectionStart, /^history/.test((e.nativeEvent as InputEvent).inputType ?? ""))}
                />
                {!lyrics && <span className="lv2-empty-hint" aria-hidden="true">Choose a song or paste your lyric here</span>}
              </div>

              {/* Quick theme colours, then the font size, right under the lyrics */}
              {warning && <p className="lv2-status">{warning}</p>}

              <div className="lv2-actions">
                <span className="lv2-actions-end">
                  <details className="lv2-more">
                    <summary>More</summary>
                    <div className="lv2-menu">
                      <button className="secondary danger" onClick={(e) => { (e.currentTarget.closest("details") as HTMLDetailsElement).open = false; onDelete(); }} disabled={!selectedId}>Delete song</button>
                    </div>
                  </details>
                  <button className="secondary" onClick={onNext}>Next Song</button>
                </span>
              </div>
              {confirmDel && (
                <div className="lv2-confirm" role="alertdialog" aria-label="Delete song">
                  <span>Delete “{songTitle || "this song"}”? This cannot be undone.</span>
                  <span className="lv2-approve-actions">
                    <button className="secondary danger small" onClick={onDelete}>Delete</button>
                    <button className="secondary small" onClick={() => setConfirmDel(false)}>Cancel</button>
                  </span>
                </div>
              )}

              {/* Phones: the format card (theme and size in one sheet). Desktop keeps the row below. */}
              {(step === 1 || step === 2) && <FormatCard
                label="Format lyrics"
                barThemeSize
                themes={LYRIC_THEMES}
                theme={{ bg: colorBg, fg: colorText }}
                onTheme={(t) => { setColorBg(t.bg); setColorText(t.fg); }} photo={photo} scrim={scrim} onPhoto={(url) => { setPhoto(url); const c = photoTextColour(url); if (c) setColorText(c); }} onScrim={setScrim}
                size={sizeNow}
                sizeAuto={!customSize}
                autoLabel={`Automatic size: ${LYRIC_PT} pt`}
                onSize={(n) => (n == null ? setCustomSize("") : setSizeClamped(n))}
                align={{ value: hAlign, options: LYRIC_H_OPTIONS, onChange: (v) => setHAlign(v as LyricH) }}
                valign={{ value: vAlign, options: LYRIC_V_OPTIONS, onChange: (v) => setVAlign(v as VAlign) }}
                onBreak={breakLyrics}
                onSplit={splitVerses}
                keepLines={keepLinesButton}
              />}
            </section>
          </div>

          {/* Step 3: check the slides */}
          <div className={`lf-stop lf-s3${step === 2 ? " is-focused" : ""}`}>
            <aside className={`lv2-card lv2-preview${current ? "" : " empty"}`} aria-label="Slide preview">
              {/* Wider screens: Add to Presentation on the heading's row (phones keep it in the pinned preview) */}
              <div className="lv2-step-head lv2-preview-row">
                <span className="lv2-step-n">3</span><h2>Preview the slides</h2>
                <button className={`primary lv2-add lv2-add-head${justAdded ? " flash" : ""}`} onClick={onAddToPresentation}>{justAdded ? "✓ Added" : selectedInPresentation ? "✓ In presentation" : "+ Add to Presentation"}</button>
              </div>
              <p className="lf-sub">Generated from the current lyrics</p>
              {current ? (
                <div className="lv2-stage" style={{ background: slideBackground(colorBg, photo, scrim), color: colorText, fontFamily: `${font}, sans-serif`, ...(current.left ? { padding: LYRIC_PAD_CSS, alignItems: placeOf(current.titleOnly).vertical, justifyContent: "flex-start" } : {}) }}>
                  {/* Body text is a block centred in the padded area and grows up and down; a title is centred both ways */}
                  <div className="lv2-stage-text" style={{ fontSize: `${((current.size || deck.size) / SLIDE_W_PT) * 100}cqw`, lineHeight: current.lineH || 1.3, padding: current.left ? 0 : SLIDE_PAD, width: "100%", textAlign: current.left ? placeOf(current.titleOnly).textAlign : "center" }}>{current.join("\n")}</div>
                  {current.label && showLabels && <div className="lv2-stage-tag" style={current.left ? { right: LYRIC_LABEL_INSET, bottom: LYRIC_LABEL_INSET, fontSize: `${(LYRIC_LABEL_PT / SLIDE_W_PT) * 100}cqw`, lineHeight: 1 } : undefined}>{current.label}</div>}
                </div>
              ) : (
                <div className="lv2-stage lv2-guide" aria-label="How to start">
                  <ol>
                    <li>Choose a song from the list, or paste the lyrics.</li>
                    <li>Check that every verse and chorus is correct.</li>
                    <li>Make any changes you like, the way you want them.</li>
                    <li>Press Return for a new line. Leave an empty line for a new slide.</li>
                    <li>Save the song.</li>
                    <li>Click <strong>Add to Presentation</strong> to put your saved song in the slideshow.</li>
                  </ol>
                </div>
              )}

              {slides.length > 0 && (
                <>
                {current && !current.titleOnly && current.start !== undefined && (
                  <label className="sc-read">
                    <input type="checkbox" checked={!!current.read} onChange={(e) => setLyrics((cur) => setSectionRead(cur, current.start as number, e.target.checked))} />
                    Read on the lower third
                  </label>
                )}
                <div className="lv2-preview-actions">
                  <button className="primary small" onClick={openProjector} disabled={!slides.length}>Present</button>
                  <button className="secondary small lv2-dl" onClick={downloadPptx} disabled={!slides.length}>Download PowerPoint</button>
                </div>
                <div className="lv2-nav">
                  <button className="secondary small" onClick={() => setPreviewIdx((i) => Math.max(0, i - 1))} disabled={shownIdx === 0}>← Previous</button>
                  <span className="lv2-counter">Slide {shownIdx + 1} of {slides.length}</span>
                  <button className="secondary small" onClick={() => setPreviewIdx((i) => Math.min(slides.length - 1, i + 1))} disabled={shownIdx >= slides.length - 1}>Next →</button>
                </div>
                </>
              )}

              {slides.length > 0 && (
                <div className="lv2-thumbs" role="list">
                  {slides.map((sl, i) => (
                    <button key={i} role="listitem" className={`lv2-thumb${i === shownIdx ? " current" : ""}`} onClick={() => setPreviewIdx(i)} style={{ background: slideBackground(colorBg, photo, scrim), color: colorText, fontFamily: `${font}, sans-serif`, ...(sl.left ? { padding: LYRIC_PAD_CSS, alignItems: placeOf(sl.titleOnly).vertical, justifyContent: "flex-start" } : {}) }} aria-label={`Slide ${i + 1}`} aria-current={i === shownIdx ? "true" : undefined}>
                      <span className="lv2-thumb-num">{i + 1}</span>
                      <span className="lv2-thumb-text" style={{ fontSize: `${((sl.size || deck.size) / SLIDE_W_PT) * 100}cqw`, lineHeight: sl.lineH || 1.3, ...(sl.left ? { padding: 0, width: "100%", textAlign: placeOf(sl.titleOnly).textAlign, whiteSpace: "pre-line" as const } : {}) }}>{sl.left ? sl.join("\n") : sl.join(" ")}</span>
                      {sl.label && showLabels && <span className="lv2-thumb-tag">{sl.label}</span>}
                    </button>
                  ))}
                </div>
              )}

              <button className={`primary lv2-add lv2-add-bottom${justAdded ? " flash" : ""}`} onClick={onAddToPresentation}>{justAdded ? "✓ Added" : selectedInPresentation ? "✓ In presentation" : "+ Add to Presentation"}</button>
            </aside>
          </div>

          {/* Phones: the slideshow is the fourth column of the carousel (wide screens show it on the title row) */}
          <div className={`lf-stop lf-s4${step === 3 ? " is-focused" : ""}`}>
            <div className="lv2-slideshow-col">
              <button className={`primary lv2-add lv2-add-show${justAdded ? " flash" : ""}`} onClick={onAddToPresentation} disabled={!lyrics.trim()}>{justAdded ? "✓ Added" : "+ Add to Presentation"}</button>
              <SlideshowStrip extra={slideshowExtra}>
                <div className="lv2-top-actions">
                  <button className="secondary" onClick={downloadPptx} disabled={!slides.length}>Download PowerPoint</button>
                  <button className="primary" onClick={openProjector} disabled={!slides.length}>Present</button>
                </div>
              </SlideshowStrip>
            </div>
          </div>
        </div>

      </main>
    </>
  );
}
