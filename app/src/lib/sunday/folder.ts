// The folder recordings go into, chosen once. A folder can only be kept in IndexedDB; Chrome keeps the permission when
// "Allow on every visit" is chosen (always for the installed app).
type Perm = "granted" | "denied" | "prompt";
export interface Folder {
  name: string;
  queryPermission?(o: { mode: "readwrite" }): Promise<Perm>;
  requestPermission?(o: { mode: "readwrite" }): Promise<Perm>;
  getFileHandle(name: string, o?: { create: boolean }): Promise<FileSystemFileHandle>;
}
const DB = "sunday-agent", STORE = "kept", ID = "folder";
const db = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE);
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function run<T>(mode: IDBTransactionMode, make: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  try { return await new Promise<T>((ok, no) => { const r = make(d.transaction(STORE, mode).objectStore(STORE)); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); } finally { d.close(); }
}
export const canPickFolder = () => typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === "function";
export async function keptFolder(): Promise<Folder | null> {
  try { return ((await run("readonly", (s) => s.get(ID))) as Folder | undefined) ?? null; } catch { return null; }
}
// From a click. null when the person cancels
export async function pickFolder(): Promise<Folder | null> {
  const pick = (window as unknown as { showDirectoryPicker: (o: object) => Promise<Folder> }).showDirectoryPicker;
  try {
    const f = await pick.call(window, { id: "recordings", mode: "readwrite", startIn: "videos" });
    await run("readwrite", (s) => s.put(f, ID));
    return f;
  } catch { return null; }
}
export async function mayWrite(f: Folder | null): Promise<boolean> {
  if (!f) return false;
  try { return !f.queryPermission || (await f.queryPermission({ mode: "readwrite" })) === "granted"; } catch { return false; }
}
// From the press on Record: Chrome may ask about the folder here
export async function askWrite(f: Folder | null): Promise<boolean> {
  if (!f) return false;
  if (await mayWrite(f)) return true;
  try { return (await f.requestPermission?.({ mode: "readwrite" })) === "granted"; } catch { return false; }
}
// A new file, never one that is already there: "Name (2).mp4"
export async function newFile(f: Folder, name: string): Promise<FileSystemFileHandle> {
  const dot = name.lastIndexOf("."), base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
  for (let n = 1; n < 1000; n++) {
    const tryName = n === 1 ? name : `${base} (${n})${ext}`;
    try { await f.getFileHandle(tryName); } catch (e) {
      if ((e as DOMException)?.name === "NotFoundError") return f.getFileHandle(tryName, { create: true });
      if ((e as DOMException)?.name !== "TypeMismatchError") throw e;   // a folder of that name: try the next one
    }
  }
  throw new Error("No free name in the folder");
}
