// Following the presentation, for the Recorder, the Live page and the lower-third overlay page. Three ways:
// - "local": the screen window is on this computer, in this browser. It reports each slide change on the
//   "church-projector" channel, and the Program Order comes from the deck saved by Start service (or Present).
// - "code": the screen window is on another computer (or in OBS, which is a separate browser). It joins the phone
//   remote's internet channel for the presenter's pairing code. Each update carries the Program Order list too.
// - "church": the church's running service (Start service on the Program page), with no code. It joins the church's
//   live channel, which the screen window sends to while the service runs (lib/liveService.ts).
// All only listen: nothing here sends slide commands, so following can never change the presentation.
import { useEffect, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "../supabase";
import { remoteChannel, stateKey, type RemoteState } from "../remote";
import { joinLiveChannel, type ServiceRef } from "../liveService";
import { loadDeck, PROJECTOR_KEY, type DeckItem, type ProjDeck } from "../../pages/Projector";
import { slideCue, type SlideCue } from "./lowerThird";

export type FollowMode = "local" | "code" | "church";
export interface ScreenState { index: number; blackout: boolean; waiting: boolean; logo: boolean }
export interface Follow {
  connected: boolean;
  screen: ScreenState;
  outline: DeckItem[] | undefined;
  cues: SlideCue[] | undefined; // each slide's passage reference and section label
  problem: string; // why following cannot start (shown to the person), or ""
  presenter: ServiceRef | null; // the service the presenter's screen reports (church mode; null when not reported)
}

const LOCAL_CHANNEL = "church-projector";
const START: ScreenState = { index: 0, blackout: false, waiting: false, logo: false };
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z2-9]/g, "").slice(0, 8);
const cuesOf = (deck: ProjDeck | null): SlideCue[] | undefined => deck?.slides.map(slideCue);

// Why following cannot start, or "" when it can. Shown to the person as it is.
export function followProblem(mode: FollowMode, hasDatabase: boolean, cleanedCode: string, churchId: string, hasBroadcast: boolean): string {
  if (mode === "code") {
    if (!hasDatabase) return "Following another computer needs database settings this copy lacks.";
    if (cleanedCode.length !== 8) return "Enter the presenter's 8-letter pairing code (Presenter view → Phone remote).";
    return "";
  }
  if (mode === "church") {
    if (!hasDatabase) return "Following your church's service needs database settings this copy lacks.";
    if (!churchId) return "Sign in to follow your church's service.";
    return "";
  }
  return hasBroadcast ? "" : "This browser cannot follow the screen window. Use Chrome or Edge.";
}

export function useFollowPresenter(mode: FollowMode, code: string, churchId = ""): Follow {
  const [screen, setScreen] = useState<ScreenState>(START);
  const [outline, setOutline] = useState<DeckItem[] | undefined>(() => (mode === "local" ? loadDeck()?.outline : undefined));
  const [cues, setCues] = useState<SlideCue[] | undefined>(() => (mode === "local" ? cuesOf(loadDeck()) : undefined));
  const [connected, setConnected] = useState(false);
  const [presenter, setPresenter] = useState<ServiceRef | null>(null);
  const c = cleanCode(code);
  const problem = followProblem(mode, !!supabase, c, churchId, typeof BroadcastChannel !== "undefined");
  // What this mode listens to ("" when nothing): the presenter's pairing code, or the church's live service
  const pairing = mode === "code" && c.length === 8 ? c : "";
  const service = mode === "church" ? churchId : "";

  // Same computer: the screen window's slide changes, and the deck saved by Present
  useEffect(() => {
    if (mode !== "local" || typeof BroadcastChannel === "undefined") return;
    setOutline(loadDeck()?.outline);
    setCues(cuesOf(loadDeck()));
    const ch = new BroadcastChannel(LOCAL_CHANNEL);
    let seen = 0;
    // Every open screen window may answer; follow the one that can be seen, then the one that changed last
    const windows = new Map<string, { state: ScreenState; visible: boolean; changedAt: number; at: number }>();
    ch.onmessage = (e: MessageEvent) => {
      const m = e.data;
      if (m?.type !== "state") return;
      const t = Date.now();
      seen = t;
      windows.set(typeof m.sid === "string" ? m.sid : "older-version", {
        state: { index: m.index ?? 0, blackout: !!m.blackout, waiting: !!m.waiting, logo: !!m.logo },
        visible: m.visible !== false, changedAt: typeof m.changedAt === "number" ? m.changedAt : 0, at: t,
      });
      let best: { state: ScreenState; visible: boolean; changedAt: number } | null = null;
      for (const [id, w] of windows) {
        if (t - w.at > 6000) { windows.delete(id); continue; }
        if (!best || (w.visible && !best.visible) || (w.visible === best.visible && w.changedAt > best.changedAt)) best = w;
      }
      setConnected(true);
      if (best) setScreen(best.state);
    };
    const hello = () => ch.postMessage({ type: "hello" });
    hello();
    const t = window.setInterval(() => { hello(); setConnected(Date.now() - seen < 4000); }, 2000);
    // Pressing Present again saves a new deck
    const reread = () => { setOutline(loadDeck()?.outline); setCues(cuesOf(loadDeck())); };
    const onStorage = (e: StorageEvent) => { if (e.key === PROJECTOR_KEY) reread(); };
    window.addEventListener("storage", onStorage);
    window.addEventListener("projector-deck", reread);   // saved by this window (the Sunday agent)
    return () => { window.clearInterval(t); ch.close(); window.removeEventListener("storage", onStorage); window.removeEventListener("projector-deck", reread); setConnected(false); };
  }, [mode]);

  // Another computer or the church's service: the channel of the pairing code, or of the church's live service
  useEffect(() => {
    const sb = supabase;
    if (!sb || (!pairing && !service)) return;
    let seen = 0;
    let key = "", deck = "";   // where the screen was in the last full state, and its slides
    let ch: RealtimeChannel | null = null;
    // role: the screen window answers, but does not count this as a phone in the presenter's panel.
    // have: the full state is here already, so a beat is answer enough.
    const hello = (have: boolean) => void ch?.send({ type: "broadcast", event: "hello", payload: { role: "follower", have } });
    const wire = (on: RealtimeChannel) => {
      on.on("broadcast", { event: "state" }, ({ payload }) => {
        const s = payload as RemoteState;
        seen = Date.now();
        key = stateKey(s); deck = s.deck ?? "";
        setConnected(true);
        setScreen({ index: s.index ?? 0, blackout: !!s.blackout, waiting: !!s.waiting, logo: !!s.logo });
        setOutline(s.items);
        setCues(s.cues);
        // Older screen windows send no title or date: then nothing is reported
        const p = payload as Partial<ServiceRef>;
        setPresenter(p.serviceDate || p.title ? { title: p.title ?? "", serviceDate: p.serviceDate ?? "" } : null);
      });
      on.on("broadcast", { event: "beat" }, ({ payload }) => {
        const now = payload as { key?: string; deck?: string };
        // A message was missed, or the slides were changed (a song was added): ask for the full state
        if ((now.key && now.key !== key) || (typeof now.deck === "string" && now.deck !== deck)) { hello(false); return; }
        seen = Date.now();
        if (key) setConnected(true);
      });
    };
    const joined = (on: RealtimeChannel) => { ch = on; hello(false); };
    let leave: () => void;
    if (service) leave = joinLiveChannel(service, wire, joined);
    else {
      const on = sb.channel(remoteChannel(pairing), { config: { broadcast: { self: false } } });
      wire(on);
      on.subscribe((status) => { if (status === "SUBSCRIBED") joined(on); });
      leave = () => void sb.removeChannel(on);
    }
    const t = window.setInterval(() => { hello(!!key); setConnected(Date.now() - seen < 9000); }, 3000);
    return () => { window.clearInterval(t); leave(); setConnected(false); };
  }, [pairing, service]);

  return { connected, screen, outline, cues, problem, presenter };
}

// Only a black screen hides the video's lower third. The presenter's logo and welcome screens are for the projector,
// so they do not change the video; the operator has its own Logo and Welcome buttons for the video.
export const hideCaption = (s: ScreenState) => s.blackout;
