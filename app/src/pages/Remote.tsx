import { useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { freshness, phoneId, remoteChannel, tapDue, type PendingTap, type RemoteState } from "../lib/remote";

// The phone remote (#remote:<code>): opened by scanning the QR code in the presenter's Phone remote panel.
// It sends the same commands as the presenter's buttons to the screen window, over the internet.
// Status is shown with colour: a button flashes while a tap is sent (amber), confirmed (green) or lost (red).

const codeFromHash = () => (window.location.hash.split(":")[1] || "").toUpperCase().replace(/[^A-Z2-9]/g, "");

type Signal = "sending" | "ok" | "fail";
interface Tap extends PendingTap { payload: { id: number; cmd: string; index?: number; phone: string } }

export default function Remote() {
  const code = codeFromHash();
  const [state, setState] = useState<RemoteState | null>(null);
  const [seenAt, setSeenAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [showList, setShowList] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [signals, setSignals] = useState<Record<string, Signal>>({});
  const chRef = useRef<RealtimeChannel | null>(null);
  const pending = useRef<Map<number, Tap>>(new Map());
  const lastId = useRef(0);

  const setSignal = (key: string, s: Signal | null) =>
    setSignals((prev) => {
      const next = { ...prev };
      if (s) next[key] = s; else delete next[key];
      return next;
    });
  const signalClass = (key: string) => (signals[key] ? ` rm-tap-${signals[key]}` : "");

  useEffect(() => {
    const sb = supabase;
    if (!sb || code.length !== 8) return;
    const ch = sb.channel(remoteChannel(code), { config: { broadcast: { self: false } } });
    ch.on("broadcast", { event: "state" }, ({ payload }) => { setState(payload as RemoteState); setSeenAt(Date.now()); });
    // The screen answers every tap, so the phone knows it arrived. A "locked" answer means the screen ignored it.
    ch.on("broadcast", { event: "ack" }, ({ payload }) => {
      const p = payload as { id?: number; locked?: boolean };
      if (p.locked) setState((s) => (s ? { ...s, locked: true } : s));
      const tap = pending.current.get(p.id ?? -1);
      if (!tap) return;
      pending.current.delete(tap.id);
      if (p.locked) { setSignal(tap.key, null); return; }
      setSignal(tap.key, "ok");
      window.setTimeout(() => setSignal(tap.key, null), 500);
    });
    const hello = () => void ch.send({ type: "broadcast", event: "hello", payload: { phone: phoneId() } });
    ch.subscribe((status) => { if (status === "SUBSCRIBED") hello(); });
    chRef.current = ch;
    // Ask every 3 seconds, so the screen window knows a phone is here and the phone knows the screen is there
    const t = window.setInterval(hello, 3000);
    return () => { window.clearInterval(t); chRef.current = null; void sb.removeChannel(ch); };
  }, [code]);

  // Once a second: the freshness of the screen's state, and the taps still waiting for an answer
  useEffect(() => {
    const t = window.setInterval(() => {
      const at = Date.now();
      setNow(at);
      for (const tap of pending.current.values()) {
        const due = tapDue(tap, at);
        if (due === "resend") {
          tap.resent = true;
          void chRef.current?.send({ type: "broadcast", event: "cmd", payload: tap.payload });
        } else if (due === "fail") {
          pending.current.delete(tap.id);
          const key = tap.key;
          setSignal(key, "fail");
          window.setTimeout(() => setSignal(key, null), 4000);
        }
      }
    }, 250);
    return () => window.clearInterval(t);
  }, []);

  // Internet on or off, as the phone sees it
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  // Keep the phone awake while it is the remote (where the browser allows it)
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    const get = () => { nav.wakeLock?.request("screen").then((l) => { lock = l; }).catch(() => {}); };
    get();
    const onVis = () => { if (document.visibilityState === "visible") get(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { document.removeEventListener("visibilitychange", onVis); void lock?.release(); };
  }, []);

  const fresh = state ? freshness(now, seenAt) : "gone";
  const connected = !!state && fresh !== "gone";
  const locked = !!state?.locked;
  const canSend = connected && online && !locked;

  const send = (cmd: string, index?: number) => {
    if (!canSend) return;
    // Taps are numbered from the phone's clock, always newer than the one before, so the screen can drop late copies
    const id = Math.max(Date.now(), lastId.current + 1);
    lastId.current = id;
    const key = cmd === "goto" ? `goto:${index}` : cmd;
    const payload = { id, cmd, index, phone: phoneId() };
    pending.current.set(id, { id, key, sentAt: id, resent: false, payload });
    setSignal(key, "sending");
    void chRef.current?.send({ type: "broadcast", event: "cmd", payload });
    if (navigator.vibrate) navigator.vibrate(15);
  };

  if (!supabase) return <div className="rm"><p className="rm-msg">The phone remote needs the app's database settings.</p></div>;
  if (code.length !== 8) return <div className="rm"><p className="rm-msg">This link is missing its pairing code. Scan the QR code in the presenter's Phone remote panel again.</p></div>;

  const at = state ? Math.max(0, state.items.findIndex((it) => state.index >= it.first && state.index < it.first + it.count)) : 0;
  const item = state?.items[at];
  const mode = state ? (state.blackout ? "Black screen" : state.logo ? "Logo screen" : state.waiting ? "Welcome screen" : state.clear ? "Text cleared" : "") : "";
  const toggle = (on: boolean | undefined, cmd: string, label: string, key: string) => (
    <button type="button" className={`rm-mode${on ? " on" : ""}${signalClass(cmd)}`} aria-pressed={!!on} onClick={() => send(cmd)} disabled={!canSend} aria-keyshortcuts={key}>{label}</button>
  );

  return (
    <div className="rm">
      {!online && <div className="rm-bar danger" role="status" aria-label="No internet"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2.4" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/></svg></div>}
      {online && locked && <div className="rm-bar danger" role="status" aria-label="Remote is locked"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2.4" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg></div>}

      <header className="rm-head">
        <strong>Phone remote</strong>
        <span className={`rm-conn${connected ? " on" : ""}`}>
          <span className={`rm-dot ${state ? fresh : "gone"}`} aria-hidden="true" />
          {connected ? "Connected to the screen" : state ? "Screen not responding" : "Looking for the screen…"}
        </span>
      </header>

      {!connected && (
        <p className="rm-help">Keep the screen window open on the computer, with internet on both. If this takes long, scan the QR code again: the code may have been changed.</p>
      )}

      {state && (
        <section className="rm-now" aria-live="polite">
          <p className="rm-cap">{item?.title ?? "Slides"} · slide {state.index + 1} of {state.total}{mode ? ` · ${mode}` : ""}{state.cues?.[state.index]?.read ? " · Read on the lower third" : ""}</p>
          <p className={`rm-text${fresh === "gone" ? " rm-stale" : ""}`}>{state.now || "(no words on this slide)"}</p>
          {state.next && <p className="rm-next"><span>Next</span>{state.next}</p>}
        </section>
      )}

      {state && state.sections.length > 0 && (
        <section className="rm-sections" aria-label="Sections of this song">
          {state.sections.map((sec) => {
            const cur = state.sections.filter((x) => x.first <= state.index).at(-1)?.label === sec.label;
            return (
              <button key={sec.label} type="button" className={`rm-sec${cur ? " current" : ""}${signalClass(`goto:${sec.first}`)}`} aria-current={cur ? "true" : undefined} onClick={() => send("goto", sec.first)} disabled={!canSend}>{sec.label}</button>
            );
          })}
        </section>
      )}

      {state && state.items.length > 1 && (
        <section className="rm-items">
          <button type="button" className="rm-list-toggle" aria-expanded={showList} onClick={() => setShowList((v) => !v)}>
            {showList ? "Hide the order of worship" : "Jump to an item"}
          </button>
          {showList && (
            <ol>
              {state.items.map((it, i) => (
                <li key={i}>
                  <button type="button" className={`rm-item${i === at ? " current" : ""}${signalClass(`goto:${it.first}`)}`} aria-current={i === at ? "true" : undefined} onClick={() => send("goto", it.first)} disabled={!canSend}>
                    <span>{it.title}</span><small>{it.count} slide{it.count === 1 ? "" : "s"}</small>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
      {/* Controls sit at the bottom, where a thumb reaches them; Next is the largest */}
      <div className={`rm-controls${canSend ? "" : " off"}`}>
        <div className="rm-modes">
          {toggle(state?.blackout, "blackout", "Black screen", "B")}
          {toggle(state?.logo, "logo", "Logo", "L")}
          {toggle(state?.waiting, "waiting", "Welcome", "W")}
          {toggle(state?.clear, "clear", "Clear text", "C")}
        </div>
        <div className="rm-move">
          <button type="button" className={`rm-prev${signalClass("prev")}`} onClick={() => send("prev")} disabled={!canSend || (state?.index ?? 0) === 0} aria-label="Previous slide">‹ Previous</button>
          <button type="button" className={`rm-nextbtn${signalClass("next")}`} onClick={() => send("next")} disabled={!canSend || !state || state.index >= state.total - 1} aria-label="Next slide">Next ›</button>
        </div>
      </div>
    </div>
  );
}
