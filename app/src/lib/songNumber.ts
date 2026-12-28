// Numbers for new songs: 1 to 999 belong to the hymn book, so a church's new songs start at 1000. Songs that are already
// saved, and copies of them, keep whatever number they have.
// Pure functions: the Lyric page passes the song list it already has.

export const HYMN_BOOK_MAX = 999;
export const HYMN_BOOK_NOTE = `Numbers 1 to ${HYMN_BOOK_MAX} are for the hymn book.`;

export interface NumberedSong { id: string; title: string; number: string; owner?: string | null; church?: string | null }
// Whose songs a new song joins: the church's, or the person's own when they have no church
export interface NumberScope { church: string | null; user: string | null; local?: boolean } // local: no database, one list in this browser

// "100", "#100" and "0100" are all 100. Anything else ("A12", empty) is not a number: null.
export function songNo(number: string): number | null {
  const m = number.match(/^\s*#?\s*(\d+)\s*$/);
  return m ? parseInt(m[1], 10) : null;
}

// The shared hymn book: songs with no owner and no church (the same rule as canEdit in church.ts)
const inHymnBook = (s: NumberedSong, scope: NumberScope) => !scope.local && !s.owner && !s.church;
const inScope = (s: NumberedSong, scope: NumberScope) =>
  scope.local ? true : scope.church ? s.church === scope.church : !s.church && !!s.owner && s.owner === scope.user;

// Hymn titles are stored in capitals; in a sentence each word starts with one
const titleOf = (t: string) => {
  const s = t.trim() || "(untitled)";
  return s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s(“"])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()) : s;
};

// The first free number for the church's own songs
export function nextNumber(songs: NumberedSong[], scope: NumberScope): number {
  const used = new Set(songs.filter((s) => inScope(s, scope)).map((s) => songNo(s.number)));
  let n = HYMN_BOOK_MAX + 1;
  while (used.has(n)) n++;
  return n;
}

// Why a new song can't be saved with this number, or null when it can.
// open: the saved song in the editor, if there is one. savesOver: saving changes that song instead of making a new one.
export function numberProblem(o: { number: string; songs: NumberedSong[]; scope: NumberScope; open?: NumberedSong | null; savesOver?: boolean }): string | null {
  const n = songNo(o.number);
  if (n === null) return null;
  const { open, scope } = o;
  // Only new songs are checked. A copy with the same number is the same song.
  if (open && (o.savesOver || songNo(open.number) === n)) return null;
  if (n <= HYMN_BOOK_MAX) {
    const hymn = o.songs.find((s) => inHymnBook(s, scope) && songNo(s.number) === n);
    return hymn ? `${n} is “${titleOf(hymn.title)}” in the hymn book.` : HYMN_BOOK_NOTE;
  }
  const taken = o.songs.find((s) => inScope(s, scope) && songNo(s.number) === n);
  return taken ? `${n} is already “${taken.title.trim() || "(untitled)"}” in your ${scope.church ? "church’s " : ""}songs.` : null;
}
