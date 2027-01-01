// The remote on the church's own network, with no internet: a connection to the helper on the church computer
// (relay/remote.mjs). The screen window connects from the same computer; phones and other computers open the page that
// the helper gives them (src/local/) and connect from there. Turned on once per computer, in the Phone remote panel.

export const LAN_KEY = "remoteLan";   // "8788" on the computer whose helper answers; this computer's, not an account's
const PORT = "8788";

// The port of this computer's helper, or "" when the local remote was never turned on here
export function lanPort(): string {
  try { return /^\d{2,5}$/.exec(localStorage.getItem(LAN_KEY) ?? "")?.[0] ?? ""; } catch { return ""; }
}

// Turns it on when the helper answers. Chrome may ask the person first, so this runs only from a press, or when Chrome
// has already said yes (mayLook).
export async function turnOnLan(): Promise<boolean> {
  const port = lanPort() || PORT;
  const ok = await new Promise<boolean>((done) => {
    let ws: WebSocket;
    try { ws = new WebSocket(`ws://127.0.0.1:${port}/hello`); } catch { done(false); return; }
    const t = window.setTimeout(() => { ws.close(); done(false); }, 60_000);   // time to answer Chrome's question
    const end = (v: boolean) => { window.clearTimeout(t); ws.close(); done(v); };
    ws.onopen = () => end(true);
    ws.onerror = () => end(false);
  });
  if (ok) try { localStorage.setItem(LAN_KEY, port); } catch { /* storage blocked */ }
  return ok;
}

// May the app look for the helper without Chrome asking the person?
export async function mayLook(): Promise<boolean> {
  for (const name of ["loopback-network", "local-network-access"]) {
    try { return (await navigator.permissions.query({ name } as unknown as PermissionDescriptor)).state === "granted"; } catch { /* not known here: try the older name */ }
  }
  return false;
}

// What the screen window knows about the helper, for the Phone remote panel. hosts: addresses for phones, best first
export interface LanInfo { hosts: string[] }

type Json = Record<string, unknown>;
export interface LanLink { send: (event: string, payload: object, to?: number) => void; tell: (m: Json) => void; close: () => void; again: () => void }

const QUIET_MS = 5000;   // the helper says something every 2 seconds
const RETRY_MS = [200, 500, 1000, 2000];

// Keeps a connection open: tries the addresses in turn, and starts again when the helper falls silent
export function openLan(o: {
  urls: () => string[];
  greet: () => Json;                                   // the first message on each connection
  onEvent: (event: string, payload: unknown, from?: number) => void;
  onTell?: (m: Json) => void;                          // the helper's own messages
  onOpen?: (open: boolean) => void;
}): LanLink {
  let ws: WebSocket | null = null;
  let closed = false, tries = 0, heard = 0, timer = 0;
  const connect = () => {
    if (closed) return;
    window.clearTimeout(timer);
    drop();
    const urls = o.urls();
    let mine: WebSocket;
    try { mine = new WebSocket(urls[tries % urls.length]); } catch { retry(); return; }
    ws = mine;
    heard = Date.now();
    mine.onopen = () => { if (ws !== mine) return; heard = Date.now(); mine.send(JSON.stringify(o.greet())); o.onOpen?.(true); };
    mine.onmessage = (e) => {
      if (ws !== mine) return;
      heard = Date.now();
      let m: { t?: string; e?: string; p?: unknown; from?: number } & Json;
      try { m = JSON.parse(String(e.data)); } catch { return; }
      if (typeof m.e === "string") { tries = 0; o.onEvent(m.e, m.p, m.from); } else if (m.t !== "ping") { tries = 0; o.onTell?.(m); }
    };
    mine.onclose = () => { if (ws === mine) { ws = null; o.onOpen?.(false); retry(); } };
  };
  const drop = () => { const old = ws; ws = null; if (old) { old.onclose = null; old.close(); o.onOpen?.(false); } };
  const retry = () => { if (closed) return; window.clearTimeout(timer); timer = window.setTimeout(connect, RETRY_MS[Math.min(tries++, RETRY_MS.length - 1)]); };
  const watch = window.setInterval(() => { if (ws && Date.now() - heard > QUIET_MS) { tries++; connect(); } }, 1000);
  const put = (m: object) => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); };
  connect();
  return {
    send: (e, p, to) => put({ e, p, to }),
    tell: put,
    // Back from the lock screen or the Wi-Fi came back: don't wait for the silence to be noticed
    again: () => { if (!ws || Date.now() - heard > 2500) connect(); },
    close: () => { closed = true; window.clearTimeout(timer); window.clearInterval(watch); drop(); },
  };
}

// The screen window's side. Hands the helper the remote's page when it has another one, so phones always get the page
// of this version of the app.
export function openScreenLan(o: { code: () => string; onEvent: (event: string, payload: unknown, from?: number) => void; onInfo: (i: LanInfo | null) => void; onJoin: () => void }): LanLink {
  const link = openLan({
    urls: () => [`ws://127.0.0.1:${lanPort() || PORT}/screen`],
    greet: () => ({ t: "screen", code: o.code() }),
    onEvent: o.onEvent,
    onOpen: (open) => { if (!open) o.onInfo(null); },
    onTell: (m) => {
      if (m.t === "replaced") { link.close(); o.onInfo(null); return; }   // a newer screen window is in use
      if (m.t !== "info") return;
      o.onInfo({ hosts: Array.isArray(m.hosts) ? m.hosts.filter((h): h is string => typeof h === "string") : [] });
      o.onJoin();
      void handPage(link, String(m.page ?? ""));
    },
  });
  return link;
}

async function handPage(link: LanLink, has: string) {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}local/index.html`);
    const html = await res.text();
    if (!res.ok || !html.includes('name="local-remote"')) return;   // not built in this copy of the app
    const sum = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(html));
    const name = [...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, "0")).join("");
    if (name !== has) link.tell({ t: "page", html });
  } catch { /* offline without a saved copy: the helper keeps the page it has */ }
}
