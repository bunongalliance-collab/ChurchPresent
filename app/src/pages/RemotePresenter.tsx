import { useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { useChurch } from "../lib/church";
import { loadProgramData } from "../lib/programList";
import { buildProgramDeck } from "../lib/serviceDeck";
import { cleanCode } from "../lib/recorder/follow";
import { phoneId, remoteChannel, sameOrder, screenAlive, tapDue, type PendingTap, type RemoteState } from "../lib/remote";
import Presenter from "./Presenter";
import { normalizeDraft } from "./Program";
import type { ProjDeck } from "./Projector";

// The full presenter view on another computer (#projector:remote:<CODE>). It drives the screen window that the operator
// started on their computer, over the pairing channel, and that screen is not touched. The slides shown here are the
// church's saved program for the service on screen, so the previews match. Nothing is stored in this browser.

const CODE_LEN = 8;
const FAIL_NOTE_MS = 6000;   // how long "the screen did not answer" stays on the page
const codeFromHash = () => cleanCode((window.location.hash.split(":")[2] || ""));

// Reads the running service and its program. Each failure gives its own message, so the presenter knows what to fix.
async function loadService(church: string): Promise<{ deck?: ProjDeck; problem?: string }> {
  if (!supabase) return { problem: "This computer cannot reach the church's database." };
  try {
    const live = await supabase.from("live_sessions").select("service_date, active").eq("church_id", church).maybeSingle();
    if (live.error) return { problem: "Could not read the running service. Check the connection, then try again." };
    if (!live.data || !live.data.active) return { problem: "No service is running. The operator starts it on the Program page." };
    const date = live.data.service_date as string | null;
    if (!date) return { problem: "The running service has no date, so its program cannot be found." };
    const prog = await supabase.from("programs").select("id").eq("church_id", church).eq("service_date", date).maybeSingle();
    if (prog.error) return { problem: "Could not read the program. Check the connection, then try again." };
    if (!prog.data) return { problem: "This service's program is not in the church's list." };
    const draft = await loadProgramData(prog.data.id as string);
    if (!draft) return { problem: "The program could not be loaded. Check the connection and sign-in." };
    const { deck } = await buildProgramDeck(normalizeDraft(draft));
    if (!deck) return { problem: "The program has nothing to show yet." };
    return { deck };
  } catch {
    return { problem: "Could not load the songs, readings or program. Check the connection, then try again." };
  }
}

export default function RemotePresenter() {
  const code = codeFromHash();
  // Wait for the sign-in and church state to load before deciding the church (the first read is empty)
  const churchState = useChurch();
  const church = churchState.current?.status === "active" ? churchState.current.id : null;
  const [typed, setTyped] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [deck, setDeck] = useState<ProjDeck | null>(null);
  const [problem, setProblem] = useState("");
  const [loading, setLoading] = useState(false);
  const [shot, setShot] = useState<RemoteState | null>(null);   // the screen's last state
  const [beatAt, setBeatAt] = useState(0);                       // the last time the screen said it was alive
  const [link, setLink] = useState<"joining" | "open" | "failed">("joining");
  const [online, setOnline] = useState(() => navigator.onLine);
  const [now, setNow] = useState(() => Date.now());
  const [failedAt, setFailedAt] = useState(0);                   // when a command got no answer
  const [who] = useState(phoneId);                               // this presenter's id, for the screen's counts
  const chRef = useRef<RealtimeChannel | null>(null);
  // Commands waiting for the screen's answer (an "ack"), and the last number used (numbers only go up)
  const pending = useRef(new Map<number, PendingTap & { payload: Record<string, unknown> }>());
  const lastId = useRef(0);

  // Load the program on the screen (again on "Try again")
  useEffect(() => {
    if (code.length !== CODE_LEN || !churchState.ready) return;
    if (!church) { setProblem("Sign in to the church first, then open this page again."); return; }
    let gone = false;
    setLoading(true); setProblem("");
    void loadService(church).then((r) => {
      if (gone) return;
      setLoading(false);
      if (r.deck) setDeck(r.deck); else setProblem(r.problem ?? "");
    });
    return () => { gone = true; };
  }, [code, attempt, church, churchState.ready]);

  useEffect(() => {
    const up = () => setOnline(true), down = () => setOnline(false);
    window.addEventListener("online", up); window.addEventListener("offline", down);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); };
  }, []);

  // The pairing channel: the screen's state, beats and answers come in; commands go out
  useEffect(() => {
    const sb = supabase;
    if (!deck || !sb || code.length !== CODE_LEN) return;
    setLink("joining");
    const rc = sb.channel(remoteChannel(code), { config: { broadcast: { self: false } } });
    rc.on("broadcast", { event: "state" }, ({ payload }) => { setShot(payload as RemoteState); setBeatAt(Date.now()); });
    rc.on("broadcast", { event: "beat" }, () => setBeatAt(Date.now()));
    rc.on("broadcast", { event: "ack" }, ({ payload }) => { pending.current.delete((payload as { id?: number }).id ?? -1); });
    rc.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        setLink("open");
        // Asking for the state now: the screen answers hello with its current state
        void rc.send({ type: "broadcast", event: "hello", payload: { role: "presenter", phone: who } });
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setLink("failed");
    });
    chRef.current = rc;
    return () => { chRef.current = null; pending.current.clear(); void sb.removeChannel(rc); };
  }, [deck, code, who]);

  // Once a second: the clock for "screen alive"
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  // Four times a second: resend a command the screen has not answered, or give up on it (no re-render unless it fails)
  useEffect(() => {
    const t = window.setInterval(() => {
      const at = Date.now();
      for (const [id, p] of pending.current) {
        const due = tapDue(p, at);
        if (due === "resend") { p.resent = true; void chRef.current?.send({ type: "broadcast", event: "cmd", payload: p.payload }); }
        else if (due === "fail") { pending.current.delete(id); setFailedAt(at); }
      }
    }, 250);
    return () => window.clearInterval(t);
  }, []);

  const connected = online && link === "open" && !!shot && screenAlive(now, beatAt);
  // One command to the screen. It is kept until the screen answers, and resent once if it does not.
  const sendCmd = (cmd: string, extra: Record<string, unknown> = {}) => {
    if (!connected || !chRef.current) return;
    // Each press gets the next number: the time, or one more than the last number if the clock did not move on
    lastId.current = Math.max(Date.now(), lastId.current + 1);
    const payload = { id: lastId.current, cmd, phone: who, ...extra };
    pending.current.set(lastId.current, { id: lastId.current, key: cmd, sentAt: Date.now(), resent: false, payload });
    void chRef.current.send({ type: "broadcast", event: "cmd", payload });
  };
  const send = (cmd: string, arg?: number) => sendCmd(cmd, { index: arg });
  const sendLock = (on: boolean) => sendCmd("lock", { on });

  if (code.length !== CODE_LEN) {
    const ready = cleanCode(typed).length === CODE_LEN;
    return (
      <div className="projector-message">
        <form onSubmit={(e) => { e.preventDefault(); if (ready) window.location.hash = `#projector:remote:${cleanCode(typed)}`; }}>
          <label htmlFor="rp-code">Enter the code from the operator's Presenter view, under Phone remote</label>
          <input id="rp-code" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
          {typed && !ready && <p role="status">The code has 8 letters and numbers.</p>}
          <button type="submit" disabled={!ready}>Open presenter</button>
        </form>
      </div>
    );
  }
  if (!churchState.ready) return <div className="projector-message" role="status">Loading the program…</div>;
  if (loading) return <div className="projector-message" role="status">Loading the program…</div>;
  if (problem) {
    return (
      <div className="projector-message" role="alert">
        <p>{problem}</p>
        <button type="button" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
      </div>
    );
  }
  if (!deck) return <div className="projector-message" role="status">Loading the program…</div>;

  const items = deck.outline?.length ? deck.outline : [{ title: "Slides", first: 0, count: deck.slides.length }];
  const mismatch = !!shot && !sameOrder(shot.items, items);
  const index = Math.min(Math.max(shot?.index ?? 0, 0), deck.slides.length - 1);
  return (
    <>
      {!online && <p className="prv-phone-status" role="alert">No internet on this computer. The buttons are off until it is back.</p>}
      {link === "failed" && <p className="prv-phone-status" role="alert">Could not join the connection to the operator's screen. Check the internet, then reload this page.</p>}
      {online && failedAt && now - failedAt < FAIL_NOTE_MS && <p className="prv-phone-status" role="alert">The screen did not answer. Check that its window is open, then press again.</p>}
      {mismatch && <p className="prv-phone-status" role="status">The order on this computer differs from the screen. Check the program before presenting.</p>}
      <Presenter
        deck={deck}
        state={{ index, blackout: shot?.blackout ?? false, waiting: shot?.waiting ?? false, logo: shot?.logo ?? false, clear: shot?.clear ?? false }}
        connected={connected}
        send={send}
        locked={shot?.locked ?? false}
        phones={0}
        onLock={sendLock}
      />
    </>
  );
}
