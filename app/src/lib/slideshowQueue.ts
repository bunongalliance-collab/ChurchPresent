// "Added this session": everything put in the presentation with Add to Presentation on the Lyric, Readings and
// Scripture pages, in order. Kept for the browser tab's session, so "Your slideshow" shows what was added on any
// page, not only the page that is open. (Songs and studies wait in the Builder's Recent lists; readings wait in
// the pending list below, which the Builder adds when it opens.)

export type AddedKind = "song" | "reading" | "scripture";
export interface AddedEntry { id: string; label: string; kind: AddedKind }

const KEY = "slideshowAdded";
// Readings waiting for the Builder (it adds every one of them when it opens)
export const PENDING_READINGS_KEY = "pendingBuilderItems";

export function readAdded(): AddedEntry[] {
  try { return JSON.parse(sessionStorage.getItem(KEY) || "[]") as AddedEntry[]; } catch { return []; }
}

export function recordAdded(entry: AddedEntry) {
  try {
    const list = readAdded().filter((x) => x.id !== entry.id);
    sessionStorage.setItem(KEY, JSON.stringify([...list, entry].slice(-50)));
  } catch { /* storage blocked */ }
}

// Everything waiting for the Builder, in the order it was added. A song or a study is held by its id (the Builder
// looks it up in its own lists once they load); a reading carries its whole item.
export type QueuedEntry = { kind: "song" | "scripture"; id: string } | { kind: "reading"; item: unknown };

export function readQueuedEntries(): QueuedEntry[] {
  try { return JSON.parse(sessionStorage.getItem(PENDING_READINGS_KEY) || "[]") as QueuedEntry[]; } catch { return []; }
}

export function writeQueuedEntries(list: QueuedEntry[]) {
  try {
    if (list.length) sessionStorage.setItem(PENDING_READINGS_KEY, JSON.stringify(list));
    else sessionStorage.removeItem(PENDING_READINGS_KEY);
  } catch { /* storage blocked */ }
}

export function queueBuilderEntry(entry: QueuedEntry) {
  writeQueuedEntries([...readQueuedEntries(), entry]);
}

export function queueReading(item: unknown) {
  queueBuilderEntry({ kind: "reading", item });
}

// Taken by the Builder: they are in its presentation now, so "Your slideshow" no longer needs them from this list
export function forgetAdded(ids: string[]) {
  try {
    const drop = new Set(ids);
    sessionStorage.setItem(KEY, JSON.stringify(readAdded().filter((x) => !drop.has(x.id))));
  } catch { /* storage blocked */ }
}
