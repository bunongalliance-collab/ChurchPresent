import { useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type { ProjDeck } from "../pages/Projector";
import { supabase } from "./supabase";
import { isOldNews, phoneId, remoteChannel, screenAlive, screenTime, stateKey, TAP_RESEND_LAN_MS, TAP_RESEND_MS, tapDue, type PendingTap, type RemoteState } from "./remote";
import { openLan, type LanLink } from "./remoteLan";
import type { AddLink, Found } from "./addSong";

// The link to the operator's screen window, for the phone remote and for the presenter on another computer. It uses two
// ways at once: the pairing channel over the internet, and, on the page that the church computer gives, that computer's
// own network (lan). Either one is enough. It keeps the screen's last state, knows whether the screen is still there, and
// sends commands: one at a time, each waits for the screen's answer, is sent again without one, and fails after 3 seconds.

export type Signal = "sending" | "ok" | "fail";
const OK_MS = 500;      // how long a button stays green
const FAIL_MS = 5000;   // how long a failure stays in words
type Way = "net" | "lan";
// Why a tap was not used, other than no answer: it came too late, or it was made on a list that has changed since
type Why = "late" | "stale" | "";
interface Tap extends PendingTap { payload: Record<string, unknown> }

// code: the pairing code, or "" to stay unconnected. role "presenter": not counted as a phone, and not stopped by the lock.
// lan: the church computer's address, on the page it gives. With it, a presenter also gets the slides from the screen.
export function useRemoteLink(code: string, role?: "presenter", lan?: string) {
  const [state, setState] = useState<RemoteState | null>(null);
  const [via, setVia] = useState<Way | null>(null);   // the way the screen is heard by now; null: not heard
  const [link, setLink] = useState<"joining" | "open" | "failed">("joining");
  const [refused, setRefused] = useState<"" | "code" | "wait">("");   // the church computer does not accept this code
  const [online, setOnline] = useState(() => navigator.onLine);
  const [deck, setDeck] = useState<ProjDeck | null>(null);
  // The colour of each button that was pressed, by its command. The tap's number tells whose colour it is, so an
  // earlier tap's timer never clears a newer tap.
  const [signals, setSignals] = useState<Record<string, { id: number; signal: Signal; why?: Why }>>({});
  const chRef = useRef<RealtimeChannel | null>(null);
  const lanRef = useRef<LanLink | null>(null);
  const queue = useRef<Tap[]>([]);   // the first one is on its way, the others wait for it
  const lastId = useRef(0);
  const seenAt = useRef<Record<Way, number>>({ net: 0, lan: 0 });
  const heard = useRef<{ screen: number; here: number } | null>(null);
  const slidesHere = useRef("");   // the name of the slides this page shows, which a jump to a slide is meant for
  const [me] = useState(phoneId);   // one name for as long as this page is open, also where storage is blocked
  const [found, setFound] = useState<Found | null>(null);   // the screen's answer to a song search

  const signal = (key: string, id: number, s: Signal, why: Why = "") => {
    setSignals((prev) => ({ ...prev, [key]: { id, signal: s, why } }));
    if (s !== "sending") window.setTimeout(() => clearSignal(key, id), s === "ok" ? OK_MS : FAIL_MS);
  };
  const clearSignal = (key: string, id: number) =>
    setSignals((prev) => {
      if (prev[key]?.id !== id) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  const wayNow = (at: number): Way | null => (screenAlive(at, seenAt.current.lan) ? "lan" : screenAlive(at, seenAt.current.net) ? "net" : null);

  // By every way that is open. The screen uses a tap's number once, so the same message by two ways is safe.
  const sendAll = useRef((event: string, payload: object) => {
    lanRef.current?.send(event, payload);
    // A channel that is not joined would send each message as a web request of its own
    if (chRef.current?.state === "joined") void chRef.current.send({ type: "broadcast", event, payload });
  }).current;

  // Sends the first tap in line, again when there is no answer, and gives up on it after 3 seconds. The taps behind a
  // failed one are dropped too: the person should look at the slide before going on.
  const pump = useRef(() => {
    const at = Date.now(), tap = queue.current[0];
    if (!tap) return;
    const due = tapDue(tap, at, wayNow(at) === "lan" ? TAP_RESEND_LAN_MS : TAP_RESEND_MS);
    if (due === "fail") giveUp("");
    else if (due === "send") { tap.sentAt = at; sendAll("cmd", tap.payload); }
  }).current;
  const giveUp = (why: Why) => {
    const dropped = queue.current;
    queue.current = [];
    setSignals((prev) => {   // only the newest press of each button has a colour
      const next = { ...prev };
      for (const t of dropped) if (next[t.key]?.id === t.id) delete next[t.key];
      return next;
    });
    const last = dropped.at(-1);
    if (last) signal(last.key, last.id, "fail", why);
  };

  useEffect(() => {
    const sb = supabase;
    if (!code || (!sb && !lan)) return;
    let key = "", name = "", have = "", asked = 0;   // where the screen was in the last full state; its slides; ours
    setLink("joining"); setRefused("");
    const who = { phone: me, role };
    const hello = (full: boolean) => sendAll("hello", { ...who, have: !full });
    const wantDeck = () => {
      if (role !== "presenter" || !lan || !name || name === have || Date.now() - asked < 1500) return;
      asked = Date.now();
      lanRef.current?.send("deck", {});
    };
    const onEvent = (way: Way) => (event: string, raw: unknown) => {
      const p = (raw ?? {}) as Record<string, unknown>;
      if (event === "state" || event === "beat") {
        seenAt.current[way] = Date.now();
        setVia(wayNow(Date.now()));
        if (isOldNews(heard.current?.screen ?? 0, p.clock)) return;
        if (typeof p.clock === "number") heard.current = { screen: p.clock, here: Date.now() };
      }
      if (event === "state") {
        const s = raw as RemoteState;
        key = stateKey(s); name = s.deck ?? "";
        if (!(lan && role === "presenter")) slidesHere.current = name;
        setState(s); wantDeck();
      } else if (event === "beat") {
        // A message was missed, or the slides were changed: ask for the full state
        if ((p.key && p.key !== key) || (typeof p.deck === "string" && p.deck !== name)) hello(true);
        wantDeck();
      } else if (event === "deck") {
        have = slidesHere.current = String(p.name ?? "");
        setDeck(p.deck as ProjDeck);
      } else if (event === "found") {
        if (p.to === who.phone) setFound(raw as Found);   // a pairing channel carries every phone's answers
      } else if (event === "ack") {
        // The screen answers every tap: used, used before, too late, or locked
        const tap = queue.current[0];
        if (!tap || tap.id !== p.id) return;
        if (p.late || p.stale) { giveUp(p.stale ? "stale" : "late"); if (p.stale) hello(true); return; }
        if (p.no) { giveUp(""); return; }
        queue.current.shift();
        if (p.locked && tap.key !== "lock") { queue.current = []; setSignals({}); return; }
        if (!queue.current.some((t) => t.key === tap.key)) signal(tap.key, tap.id, "ok");
        pump();
      }
    };

    let ch: RealtimeChannel | null = null;
    if (sb) {
      const on = onEvent("net");
      ch = sb.channel(remoteChannel(code), { config: { broadcast: { self: false } } });
      for (const event of ["state", "beat", "ack", "found"]) ch.on("broadcast", { event }, ({ payload }) => on(event, payload));
      ch.subscribe((status) => {
        if (status === "SUBSCRIBED") { setLink("open"); hello(true); }
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setLink("failed");
      });
      chRef.current = ch;
    }
    let hosts = lan ? [lan] : [];
    let later = 0;
    const openLocal = () => {
      lanRef.current = openLan({
        urls: () => hosts.map((h) => `ws://${h}/device`),
        greet: () => ({ t: "join", code }),
        onEvent: onEvent("lan"),
        onTell: (m) => {
          // The computer's other addresses: tried when this one stops answering (the router may give it a new one)
          if (Array.isArray(m.hosts)) hosts = [...new Set([...hosts, ...m.hosts.map(String)])];
          if (m.t === "joined") { setRefused(""); lanRef.current?.send("hello", { ...who, have: false }); }
          if (m.t === "refused") {   // asking again and again would count as guessing
            lanRef.current?.close();
            setRefused(m.why === "wait" ? "wait" : "code");
            if (m.why === "wait") later = window.setTimeout(openLocal, 61_000);
          }
        },
      });
    };
    if (lan) openLocal();

    // Every 3 seconds, so the screen can count its phones
    const t = window.setInterval(() => hello(!key), 3000);
    // Back from the lock screen or another app, or the Wi-Fi is back: ask at once instead of waiting for the next beat
    const wake = () => { if (document.visibilityState === "visible") { lanRef.current?.again(); hello(true); } };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    return () => {
      window.clearInterval(t); window.clearTimeout(later);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      lanRef.current?.close(); lanRef.current = null;
      chRef.current = null;
      queue.current = [];
      if (sb && ch) void sb.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, role, lan, me]);

  // Ten times a second: is the screen still there, and is the tap that was sent still waiting (re-renders only on a change)
  useEffect(() => {
    const t = window.setInterval(() => { setVia(wayNow(Date.now())); pump(); }, 100);
    return () => window.clearInterval(t);
  }, [pump]);

  useEffect(() => {
    const up = () => setOnline(true), down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); };
  }, []);

  // The browser's own word on the internet counts only for the internet way
  const connected = !!state && (via === "lan" || (via === "net" && online && link === "open"));
  // One command to the screen. Each gets the next number: the time, or one more than the last if the clock did not move on
  const send = (cmd: string, extra: Record<string, unknown> = {}) => {
    if (!connected) return;
    const pressedAt = Date.now();
    const id = Math.max(pressedAt, lastId.current + 1);
    lastId.current = id;
    const key = cmd === "goto" ? `goto:${extra.index}` : cmd;
    const at = heard.current ? screenTime(heard.current, pressedAt) : undefined;
    queue.current.push({ id, key, pressedAt, sentAt: 0, payload: { id, cmd, phone: me, role, at, ...(cmd === "goto" ? { deck: slidesHere.current } : {}), ...extra } });
    signal(key, id, "sending");
    pump();
  };

  const bad = Object.values(signals).filter((s) => s.signal === "fail");
  // Adding a song: only while the screen shows a program's slides (an older screen window never says so)
  const add: AddLink | null = state?.add ? {
    unseen: state.add.unseen, found,
    find: (q) => sendAll("find", { q, phone: me, role }),
    add: (song) => send("add", { song }),
    undo: (key) => send("undo", { key }),
  } : null;
  return {
    state, connected, online, link, send, via, refused, deck, add,
    signalOf: (key: string): Signal | undefined => signals[key]?.signal,
    failed: bad.length > 0,
    late: bad.some((s) => s.why === "late"),
    stale: bad.some((s) => s.why === "stale"),
  };
}
