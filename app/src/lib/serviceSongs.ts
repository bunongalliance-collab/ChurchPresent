// The songs that can be added to the running service: the hymn book and the church's own songs. The screen window loads
// them when it opens and keeps a copy in this browser, so they are there without internet.
import { selectAll, supabase } from "./supabase";
import { loadServiceSongs, saveServiceSongs, type ServiceSong } from "./offlineCache";
import { songKey } from "../reader/lyrics";
import { findSongs, type Found } from "./addSong";

const COLUMNS = "id, title, song_number, lyrics, look, church_id, updated_at";
const FRESH_MS = 60_000;   // a song saved during the service is found after this long
const RETRY_MS = 3000;

interface Row { id: string; title: string | null; song_number: string | null; lyrics: string | null; look: unknown; church_id: string | null; updated_at: string | null }
const toSong = (r: Row): ServiceSong => ({ id: r.id, title: r.title ?? "", number: r.song_number ?? "", lyrics: r.lyrics ?? "", look: (r.look ?? {}) as ServiceSong["look"], church: r.church_id ?? "", updated: r.updated_at ?? "" });

// Each song once: the copy with words, then the church's own copy, then the newest
export function oneCopyEach(songs: ServiceSong[]): ServiceSong[] {
  const best = new Map<string, ServiceSong>();
  const rank = (s: ServiceSong) => (s.lyrics.trim() ? 2 : 0) + (s.church ? 1 : 0);
  for (const s of songs) {
    const had = best.get(songKey(s));
    if (!had || rank(s) > rank(had) || (rank(s) === rank(had) && s.updated > had.updated)) best.set(songKey(s), s);
  }
  return [...best.values()];
}

export async function songsByIds(ids: string[]): Promise<ServiceSong[]> {
  if (!supabase || !ids.length) return [];
  const { data } = await supabase.from("lyric_songs").select(COLUMNS).in("id", ids);
  return ((data ?? []) as Row[]).map(toSong);
}

async function fromDatabase(church: string): Promise<ServiceSong[]> {
  if (!supabase) return [];
  const sb = supabase;
  const { data } = await selectAll<Row>((from, to) => {
    const all = sb.from("lyric_songs").select(COLUMNS);
    const mine = /^[\w-]+$/.test(church) ? all.or(`church_id.eq.${church},and(owner_id.is.null,church_id.is.null)`) : all.is("owner_id", null).is("church_id", null);
    return mine.order("id").range(from, to);
  });
  return (data ?? []).map(toSong);
}

export interface SongBook { find: (q: string) => Found; get: (id: string) => ServiceSong | undefined }
export function openSongBook(church: string): SongBook {
  let songs: ServiceSong[] = [], state: Found["songs"] = "loading", asked = 0, busy = false;
  const load = async () => {
    busy = true; asked = Date.now();
    try {
      if (!songs.length) {
        songs = oneCopyEach((await loadServiceSongs()).filter((s) => !s.church || s.church === church));
        if (songs.length) state = "ready";
      }
      const rows = await fromDatabase(church);
      if (rows.length) { songs = oneCopyEach(rows); void saveServiceSongs(rows); }
    } catch { /* no internet: the copy stays */ }
    state = songs.length ? "ready" : "none";
    busy = false;
  };
  void load();
  return {
    find: (q) => {
      if (!busy && Date.now() - asked > (songs.length ? FRESH_MS : RETRY_MS)) void load();
      return { q, songs: state, hits: findSongs(songs, q) };
    },
    get: (id) => songs.find((s) => s.id === id),
  };
}
