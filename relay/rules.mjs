// Pure rules for the relay: no files and no network, so they can be tested on their own.
import { randomUUID } from "node:crypto";

export const MAX_KEYS = 20;
// Video waiting to go to ffmpeg. Above this the stream stops. Dropping pieces would corrupt the video.
export const BACKLOG_LIMIT = 64 * 1024 * 1024;
const PLACEHOLDER = "PLACEHOLDER";

export const keyUsable = (key) => !!key && key !== PLACEHOLDER;
export const backlogFull = (bytes) => bytes > BACKLOG_LIMIT;

// Keeps only usable keys, and makes sure the key in use is one of them
export function normalize(saved) {
  const keys = (Array.isArray(saved.keys) ? saved.keys : []).filter((k) => keyUsable(k.key));
  let selected = saved.selected ?? null;
  if (!keys.some((k) => k.id === selected)) selected = keys[0]?.id ?? null;
  return { keys, selected, page: String(saved.page ?? "").trim() };
}

// Applies one save to the current settings. Returns { ok: true, value } or { ok: false, error }.
export function applyPatch(current, data) {
  const wanted = ["key", "select", "remove", "page"].filter((f) => data[f] !== undefined);
  if (!wanted.length) return { ok: false, error: "Nothing to save." };

  let { keys, selected, page } = current;
  if (typeof data.key === "string" && data.key.trim()) {
    const k = data.key.trim();
    if (!/^\S{8,500}$/.test(k)) return { ok: false, error: "That does not look like a stream key. Copy the whole key again." };
    if (keys.length >= MAX_KEYS) return { ok: false, error: `You can save up to ${MAX_KEYS} keys. Remove one first.` };
    const name = (typeof data.name === "string" && data.name.trim().slice(0, 60)) || `Stream key ${keys.length + 1}`;
    const id = randomUUID().slice(0, 8);
    keys = [...keys, { id, name, key: k }];
    selected = selected ?? id;
  }
  if (typeof data.select === "string") {
    if (!keys.some((k) => k.id === data.select)) return { ok: false, error: "That key is not saved." };
    selected = data.select;
  }
  if (typeof data.remove === "string") {
    keys = keys.filter((k) => k.id !== data.remove);
    if (selected === data.remove) selected = keys[0]?.id ?? null;
  }
  if (typeof data.page === "string") page = data.page.trim().slice(0, 100);

  return { ok: true, value: { keys, selected, page } };
}
