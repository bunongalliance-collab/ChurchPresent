// Posting a finished recording to the church's Facebook Page. The helper on this computer (relay/posts.mjs) does the
// work; the page hands it the file once, then only shows how far it is. The Page key goes one way: it never comes back.
import { useCallback, useEffect, useRef, useState } from "react";
import { RELAY_HTTP } from "./relay";
import type { PostFacts } from "./postFacts";
import type { Drive } from "./drive";

export type PostState = "waiting" | "preparing" | "uploading" | "processing" | "posted" | "failed";
export interface Post {
  id: string; title: string; page: string; state: PostState;
  note: "" | "live" | "recording" | "offline" | "facebook" | "auth";
  done: number; total: number; url?: string; error?: string; canCancel: boolean; canRetry: boolean;
}
// The AI that drafts the words of a post (Ollama, through the helper). A helper from before it has no writer.
export interface Writer { state: "off" | "closed" | "empty" | "ready"; model: string; models: string[] }
export interface PostsView { page: { name: string; expires: number | null } | null; posts: Post[]; writer?: Writer; drive?: Drive }
export interface VideoInfo { name: string; title: string; seconds: number; text?: string }
export type Written = { ok: true; title: string; invitation: string } | { ok: false; error: string };
type Result = { ok: true; value: PostsView } | { ok: false; message: string; offline?: boolean };

const NOT_RUNNING = "The helper program is not running on this computer. Double-click Start-Relay.bat, then try again.";
const TOO_OLD = "The helper program on this computer is too old to post recordings. Download the Windows setup again (Settings, Live stream setup).";

const answer = (status: number, body: unknown): Result => {
  const b = (body ?? {}) as Partial<PostsView> & { error?: string };
  if (status === 404) return { ok: false, message: TOO_OLD };
  if (status !== 200) return { ok: false, message: b.error || "The helper program refused the request." };
  return { ok: true, value: { page: b.page ?? null, posts: Array.isArray(b.posts) ? b.posts : [], ...(b.writer ? { writer: b.writer } : {}), ...(b.drive ? { drive: b.drive } : {}) } };
};
const address = (path: string, church: string, more: Record<string, string> = {}) => `${RELAY_HTTP}${path}?${new URLSearchParams({ church, ...more })}`;

async function call(path: string, token: string, church: string, body?: unknown): Promise<Result> {
  try {
    const r = await fetch(address(path, church), {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return answer(r.status, await r.json().catch(() => null));
  } catch { return { ok: false, message: NOT_RUNNING, offline: true }; }
}

async function askDraft(token: string, church: string, facts: PostFacts, signal: AbortSignal): Promise<Written> {
  // The recording has stopped. Said again here and waited for, because the note sent at Stop may still be on its way
  await call("/posts/recording", token, church, { on: false });
  if (signal.aborted) return { ok: false, error: "Stopped." };
  try {
    const r = await fetch(address("/posts/write", church), { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(facts), signal });
    const b = (await r.json().catch(() => null)) as { title?: string; invitation?: string; error?: string } | null;
    if (r.ok && b?.title && b.invitation) return { ok: true, title: b.title, invitation: b.invitation };
    return { ok: false, error: b?.error || "The helper program gave no draft. Type your own, or try again." };
  } catch { return { ok: false, error: NOT_RUNNING }; }
}

// XMLHttpRequest, because fetch can't say how much of a file has been sent
function sendFile(token: string, church: string, file: Blob, info: VideoInfo, onPart: (part: number) => void): Promise<Result> {
  return new Promise((done) => {
    const x = new XMLHttpRequest();
    x.open("POST", address("/posts", church, { name: info.name, title: info.title, seconds: String(info.seconds), ...(info.text ? { text: info.text } : {}) }));
    x.setRequestHeader("Authorization", `Bearer ${token}`);
    x.setRequestHeader("Content-Type", "application/octet-stream");
    x.upload.onprogress = (e) => { if (e.lengthComputable) onPart(e.loaded / e.total); };
    x.onload = () => { let b = null; try { b = JSON.parse(x.responseText); } catch { /* no answer to read */ } done(answer(x.status, b)); };
    x.onerror = () => done({ ok: false, message: "The recording could not be handed over. Check that the helper program is running and the saved file was not moved." });
    x.send(file);
  });
}

// A saved video's length in seconds, or null when this browser can't read the file as a video
export function videoSeconds(file: Blob): Promise<number | null> {
  return new Promise((done) => {
    const v = document.createElement("video"), url = URL.createObjectURL(file);
    const end = (s: number | null) => { window.clearTimeout(t); v.onloadedmetadata = v.ondurationchange = v.onerror = null; v.removeAttribute("src"); v.load(); URL.revokeObjectURL(url); done(s); };
    const t = window.setTimeout(() => end(null), 20_000);
    const look = () => { if (Number.isFinite(v.duration) && v.duration > 0) end(Math.max(1, Math.round(v.duration))); };
    // A recording made in pieces has no length written in it: going to the far end makes the browser work it out
    v.onloadedmetadata = () => { if (v.duration === Infinity) { v.ondurationchange = look; v.currentTime = 1e7; } else look(); };
    v.onerror = () => end(null);
    v.preload = "metadata"; v.muted = true; v.src = url;
  });
}

// ---------- What the rows say ----------
export const percent = (p: Pick<Post, "done" | "total">) => (p.total > 0 ? Math.min(100, Math.floor((p.done / p.total) * 100)) : 0);
const amount = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.round(b / 1e6)} MB`);

export function timeLeft(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 1) return "less than a minute left";
  if (min < 60) return `about ${min} min left`;
  return `about ${Math.floor(min / 60)} h ${min % 60} min left`;
}

export function postStatus(p: Post, leftMs: number | null): string {
  switch (p.state) {
    case "preparing": return `Step 1 of 3: Getting the video ready, ${percent(p)}%`;
    case "uploading": return `Step 2 of 3: Uploading, ${percent(p)}% (${amount(p.done)} of ${amount(p.total)})${leftMs === null ? "" : `, ${timeLeft(leftMs)}`}`;
    case "processing": return "Step 3 of 3: Facebook is getting it ready to watch. This can take a while.";
    case "posted": return `Posted to ${p.page}`;
    case "failed": return p.error || "Not posted.";
    default:
      return p.note === "offline" ? "Waiting for the internet. It continues by itself."
        : p.note === "facebook" ? "Facebook is busy. It continues by itself."
        : p.note === "live" ? "Waiting until the live ends, so the live picture is not slowed."
        : p.note === "recording" ? "Waiting until the recording stops."
        : "Waiting its turn.";
  }
}
export const hasBar = (p: Post) => p.state === "preparing" || p.state === "uploading";
const working = (v: PostsView | null) => !!v?.posts.some((p) => p.state !== "posted" && p.state !== "failed");

// ---------- For the Live page ----------
export interface PostsApi {
  view: PostsView | null;
  problem: string;                       // why recordings can't be posted from here, or ""
  sending: number | null;                // part of the file handed over (0 to 1) while that runs
  sendError: string;                     // why the last hand-over failed, until it is closed
  clearSendError(): void;
  left: Record<string, number>;          // time left for each upload, in ms, once it is known
  send(file: Blob, info: VideoInfo): Promise<string>;   // "" when handed over
  act(what: "cancel" | "retry" | "dismiss", id: string): Promise<void>;
  connect(key: string): Promise<string>;
  disconnect(): Promise<string>;
  write(facts: PostFacts, signal: AbortSignal): Promise<Written>;
  pickWriter(model: string): Promise<string>;   // "" switches the drafts off
}

export function usePosts(enabled: boolean, token: string, church: string, recording: boolean): PostsApi {
  const [view, setView] = useState<PostsView | null>(null);
  const [problem, setProblem] = useState("");
  const [sending, setSending] = useState<number | null>(null);
  const [sendError, setSendError] = useState("");
  const [left, setLeft] = useState<Record<string, number>>({});
  const seen = useRef<Record<string, { at: number; done: number }>>({});
  const tokenRef = useRef(token); tokenRef.current = token;      // the sign-in renews itself; that must not restart anything
  const churchRef = useRef(church); churchRef.current = church;

  const apply = useCallback((r: Result, forChurch: string) => {
    if (forChurch !== churchRef.current) return;                 // the person changed church while the answer was coming
    if (!r.ok) { setProblem(r.message); if (r.offline) setView(null); return; }
    setProblem(""); setView(r.value);
    // Speed since this page first saw the upload move
    const now = Date.now(), next: Record<string, number> = {}, keep: typeof seen.current = {};
    for (const p of r.value.posts) {
      if (p.state !== "uploading") continue;
      const first = seen.current[p.id] ?? { at: now, done: p.done };
      keep[p.id] = first;
      const ms = now - first.at, bytes = p.done - first.done;
      if (ms > 10_000 && bytes > 0) next[p.id] = ((p.total - p.done) * ms) / bytes;
    }
    seen.current = keep; setLeft(next);
  }, []);

  const busy = working(view);
  useEffect(() => {
    if (!enabled) { setView(null); setProblem(""); return; }
    let on = true, t = 0;
    const look = async () => {
      const c = church;
      const r = await call("/posts", tokenRef.current, c);
      if (!on) return;
      apply(r, c);
      t = window.setTimeout(look, busy ? 2000 : 30_000);
    };
    void look();
    return () => { on = false; window.clearTimeout(t); };
  }, [enabled, church, busy, apply]);

  // The helper leaves the computer free while a recording runs
  const connected = !!view?.page;
  useEffect(() => {
    if (!enabled || !connected || !recording) return;
    const say = (on: boolean) => void call("/posts/recording", tokenRef.current, church, { on });
    say(true);
    const t = window.setInterval(() => say(true), 10_000);
    return () => { window.clearInterval(t); say(false); };
  }, [enabled, connected, recording, church]);

  // Closing the page during the hand-over would lose it (the recording itself is already saved)
  const handing = sending !== null;
  useEffect(() => {
    if (!handing) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [handing]);

  const run = async (path: string, body: unknown): Promise<string> => {
    const r = await call(path, tokenRef.current, church, body);
    if (r.ok || r.offline) apply(r, church);
    return r.ok ? "" : r.message;
  };
  const handOver = async (file: Blob, info: VideoInfo): Promise<string> => {
    const no = await run("/posts/check", { name: info.name, seconds: info.seconds, size: file.size });
    if (no) return no;
    const r = await sendFile(tokenRef.current, church, file, info, setSending);
    if (r.ok) apply(r, church);
    return r.ok ? "" : r.message;
  };
  return {
    view, problem, sending, sendError, left,
    clearSendError: () => setSendError(""),
    async send(file, info) {
      setSending(0); setSendError("");
      const no = await handOver(file, info);
      setSending(null); setSendError(no);
      return no;
    },
    async act(what, id) { await run(`/posts/${what}`, { id }); },
    connect: (key) => run("/posts/page", { key }),
    disconnect: () => run("/posts/page", { remove: true }),
    write: (facts, signal) => askDraft(tokenRef.current, church, facts, signal),
    pickWriter: (model) => run("/posts/writer", { model }),
  };
}
