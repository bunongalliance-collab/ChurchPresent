import { useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { phoneId, remoteChannel, screenAlive, stateKey, tapDue, type PendingTap, type RemoteState } from "./remote";

// The link to the operator's screen window over the pairing channel, for the phone remote and for the presenter on
// another computer. It keeps the screen's last state, knows whether the screen is still there, and sends commands:
// each one waits for the screen's answer, is sent once more after a second, and fails after three.

export type Signal = "sending" | "ok" | "fail";
const OK_MS = 500;      // how long a button stays green
const FAIL_MS = 5000;   // how long "the screen did not answer" stays
interface Tap extends PendingTap { payload: Record<string, unknown> }

// code: the pairing code, or "" to stay unconnected. role "presenter": not counted as a phone, and not stopped by the lock.
export function useRemoteLink(code: string, role?: "presenter") {
  const [state, setState] = useState<RemoteState | null>(null);
  const [alive, setAlive] = useState(false);
  const [link, setLink] = useState<"joining" | "open" | "failed">("joining");
  const [online, setOnline] = useState(() => navigator.onLine);
  // The colour of each button that was pressed, by its command. The tap's number tells whose colour it is, so an
  // earlier tap's timer never clears a newer tap.
  const [signals, setSignals] = useState<Record<string, { id: number; signal: Signal }>>({});
  const chRef = useRef<RealtimeChannel | null>(null);
  const pending = useRef(new Map<number, Tap>());
  const lastId = useRef(0);
  const seenAt = useRef(0);

  const signal = (key: string, id: number, s: Signal) => setSignals((prev) => ({ ...prev, [key]: { id, signal: s } }));
  const clearSignal = (key: string, id: number) =>
    setSignals((prev) => {
      if (prev[key]?.id !== id) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });

  useEffect(() => {
    const sb = supabase;
    if (!sb || !code) return;
    const taps = pending.current;
    let key = "";   // where the screen was in the last full state
    setLink("joining");
    const ch = sb.channel(remoteChannel(code), { config: { broadcast: { self: false } } });
    // have: the full state is here already, so a beat is answer enough (the full state is large and goes to every phone)
    const hello = (have: boolean) => void ch.send({ type: "broadcast", event: "hello", payload: { phone: phoneId(), role, have } });
    const seen = () => { seenAt.current = Date.now(); setAlive(true); };
    ch.on("broadcast", { event: "state" }, ({ payload }) => { const s = payload as RemoteState; key = stateKey(s); setState(s); seen(); });
    ch.on("broadcast", { event: "beat" }, ({ payload }) => {
      const now = (payload as { key?: string }).key;
      seen();
      if (now && now !== key) hello(false);   // a message was missed: ask for the full state
    });
    // The screen answers every tap, so this side knows it arrived. A "locked" answer means the screen ignored it.
    ch.on("broadcast", { event: "ack" }, ({ payload }) => {
      const p = payload as { id?: number; locked?: boolean };
      const tap = taps.get(p.id ?? -1);
      if (!tap) return;
      taps.delete(tap.id);
      if (p.locked && tap.key !== "lock") { clearSignal(tap.key, tap.id); return; }
      signal(tap.key, tap.id, "ok");
      window.setTimeout(() => clearSignal(tap.key, tap.id), OK_MS);
    });
    ch.subscribe((status) => {
      if (status === "SUBSCRIBED") { setLink("open"); hello(false); }
      else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setLink("failed");
    });
    chRef.current = ch;
    // Every 3 seconds, so the screen can count its phones
    const t = window.setInterval(() => hello(!!key), 3000);
    // Back from the lock screen or another app: ask at once instead of waiting for the next beat
    const onVis = () => { if (document.visibilityState === "visible") hello(false); };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
      chRef.current = null;
      taps.clear();
      void sb.removeChannel(ch);
    };
  }, [code, role]);

  // Four times a second: is the screen still there, and which taps are still waiting (re-renders only on a change)
  useEffect(() => {
    const t = window.setInterval(() => {
      const at = Date.now();
      setAlive(screenAlive(at, seenAt.current));
      for (const tap of pending.current.values()) {
        const due = tapDue(tap, at);
        if (due === "resend") {
          tap.resent = true;
          void chRef.current?.send({ type: "broadcast", event: "cmd", payload: tap.payload });
        } else if (due === "fail") {
          pending.current.delete(tap.id);
          signal(tap.key, tap.id, "fail");
          window.setTimeout(() => clearSignal(tap.key, tap.id), FAIL_MS);
        }
      }
    }, 250);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    const up = () => setOnline(true), down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); };
  }, []);

  const connected = online && link === "open" && !!state && alive;
  // One command to the screen. Each gets the next number: the time, or one more than the last if the clock did not move on
  const send = (cmd: string, extra: Record<string, unknown> = {}) => {
    if (!connected) return;
    const id = Math.max(Date.now(), lastId.current + 1);
    lastId.current = id;
    const key = cmd === "goto" ? `goto:${extra.index}` : cmd;
    const payload = { id, cmd, phone: phoneId(), role, ...extra };
    pending.current.set(id, { id, key, sentAt: Date.now(), resent: false, payload });
    signal(key, id, "sending");
    void chRef.current?.send({ type: "broadcast", event: "cmd", payload });
  };

  return {
    state, connected, online, link, send,
    signalOf: (key: string): Signal | undefined => signals[key]?.signal,
    failed: Object.values(signals).some((s) => s.signal === "fail"),
  };
}
