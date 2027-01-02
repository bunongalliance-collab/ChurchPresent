// Start service beside the program picker on the Live page: the picked program's slides on the screen window, and the
// Presenter view. The same service as Start service on the Program page (lib/startService.ts). Computers only.
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase, withTimeout } from "../lib/supabase";
import { endLiveRow, LIVE_KEY, readLocalService, runsOn, serviceDateLabel, writeLocalService } from "../lib/liveService";
import { markStarted, saveDeck, tellDeckChanged } from "../lib/startService";
import { hasSecondScreen } from "../lib/projectorScreen";
import { buildService, popupAt } from "../lib/sunday/useSundayAgent";
import { today } from "../lib/sunday/prefs";

const BUILD_MS = 20_000;    // a stalled connection must not leave two blank windows waiting
const SILENT_MS = 6000;     // the screen window answers every 2 s
const isNew = (w: Window) => w.location.href === "about:blank";

// Opens both windows, or neither. A window that is already open is kept as it is: an empty address does not change it.
// With one monitor the screen window goes behind the Presenter. Neither may cover the whole Live page, or Chrome can
// stop the camera's picture.
function openBoth(stage: DOMRect | null): { screen: Window; presenter: Window } | null {
  const at = popupAt(stage), one = hasSecondScreen() === false;
  const openScreen = () => window.open("", "churchAudience", `popup${one ? at : ",width=960,height=540"}`);
  const first = one ? openScreen() : null;
  const presenter = window.open("", "churchPresenter", `popup${at}`);
  const screen = first ?? openScreen();
  if (screen && presenter) return { screen, presenter };
  for (const w of [screen, presenter]) if (w && isNew(w)) w.close();
  return null;
}
const go = (w: Window, hash: string) => { w.location.href = `${import.meta.env.BASE_URL}${hash}`; };

async function load(id: string, church: string) {
  const { data, error } = await supabase!.from("programs").select("service_date, data").eq("id", id).eq("church_id", church).maybeSingle();
  if (error || !data) return null;
  const date = (data.service_date as string) ?? "";
  return { date, ...(await buildService({ ...(data.data as object), date }, church)) };
}

export default function StartService({ program, church, userId, onAir, elsewhere, stage, onStarted, children }: {
  program: string | null;   // null: the list is not loaded, "": none picked
  church: string; userId: string; onAir: boolean; elsewhere: boolean;
  stage: () => DOMRect | null; onStarted: () => void; children: React.ReactNode;
}) {
  const mine = useCallback(() => { const v = readLocalService(); return v && v.churchId === church && runsOn(v, today()) ? v : null; }, [church]);
  const [running, setRunning] = useState(mine);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean; takeOver?: boolean } | null>(null);
  const [lost, setLost] = useState(false);
  const index = useRef(0);
  const telling = useRef<Promise<unknown> | null>(null);   // the church's row being written: End must come after it

  // Started or ended on the Program page (another tab: storage), or by Get ready on this page (the timer)
  useEffect(() => {
    const read = () => setRunning(mine());
    const onStorage = (e: StorageEvent) => { if (e.key === LIVE_KEY) read(); };
    read();
    window.addEventListener("storage", onStorage);
    const t = window.setInterval(read, 5000);
    return () => { window.removeEventListener("storage", onStorage); window.clearInterval(t); };
  }, [mine]);
  useEffect(() => { setNote(null); }, [program, church]);

  // Is the screen window still open, and on which slide?
  const on = !!running;
  useEffect(() => {
    if (!on || typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel("church-projector");
    let seen = Date.now();
    ch.onmessage = (e: MessageEvent) => {
      const m = e.data as { type?: string; index?: number } | null;
      if (m?.type !== "state") return;
      seen = Date.now(); index.current = m.index ?? 0; setLost(false);
    };
    const t = window.setInterval(() => { ch.postMessage({ type: "hello" }); setLost(Date.now() - seen > SILENT_MS); }, 2000);
    return () => { window.clearInterval(t); ch.close(); setLost(false); };
  }, [on]);

  async function start(takeOver = false) {
    if (busy) return;
    if (program === null) { setNote({ text: "The programs are not loaded. Check the internet, then reload this page.", bad: true }); return; }
    if (!program) { setNote({ text: "Pick a program first.", bad: true }); return; }
    if (elsewhere && !takeOver) { setNote({ text: "A service is already running on another computer.", bad: true, takeOver: true }); return; }
    try { sessionStorage.removeItem("projectorIndex"); } catch { /* storage blocked */ }   // a new window copies it
    // Straight from the click: browsers block windows opened after a wait
    const wins = openBoth(stage());
    if (!wins) { setNote({ text: "Allow pop-up windows for this site, then press Start service again.", bad: true }); return; }
    setBusy(true); setNote(null);
    const made = await withTimeout(load(program, church).catch(() => null), BUILD_MS, null);
    if (!made?.deck) {
      for (const w of [wins.screen, wins.presenter]) if (!w.closed && isNew(w)) w.close();
      setBusy(false);
      setNote({ bad: true, text: made ? "This program has nothing to show yet. Add items to its order of worship on the Program page." : "The program could not be loaded. Check the internet, then press Start service again." });
      return;
    }
    saveDeck(made.deck);
    index.current = 0;
    const started = markStarted(church, userId, made.title, made.date);   // noted on this computer at once; the church's row can wait
    telling.current = started;
    for (const [w, hash] of [[wins.screen, "#projector:fill"], [wins.presenter, "#projector:presenter"]] as const) if (!w.closed && !w.location.hash.startsWith("#projector")) go(w, hash);
    tellDeckChanged();
    setRunning(mine());
    setBusy(false);
    onStarted();
    const { error } = await started;
    const more = [...made.warnings, ...(error ? [`Other computers could not be told (${error}). Only church admins can do that.`] : [])];
    setNote(more.length ? { text: more.join(" "), bad: true } : null);
  }

  function reopen() {
    try { sessionStorage.setItem("projectorIndex", String(index.current)); } catch { /* storage blocked */ }
    const wins = openBoth(stage());
    if (!wins) { setNote({ text: "Allow pop-up windows for this site, then press Open windows again.", bad: true }); return; }
    setNote(null);
    if (isNew(wins.screen)) go(wins.screen, "#projector:fill"); else wins.screen.location.reload();
    if (isNew(wins.presenter)) go(wins.presenter, "#projector:presenter");
  }

  async function end() {
    const own = mine();
    writeLocalService(null);
    setRunning(null);
    setNote({ text: "Service ended." });
    await telling.current;
    const error = own ? await endLiveRow(church, own.startedAt) : "";
    if (error) setNote({ text: `Service ended here. Other computers could not be told (${error}).`, bad: true });
  }

  return (
    <>
      <div className="rc-start">
        {children}
        <button type="button" className={`st-btn${running ? "" : " st-accent"}`} disabled={busy || (on && onAir)}
          title={!running ? "Opens the Presenter view and the screen window with this program" : onAir ? "Stop recording or the live video first" : undefined}
          onClick={() => void (running ? end() : start())}>{busy ? "Starting…" : running ? "End service" : "Start service"}</button>
      </div>
      {running && <p className="st-hint" role="status">Service running: <strong>{running.title}</strong>{serviceDateLabel(running.serviceDate) && ` · ${serviceDateLabel(running.serviceDate)}`}</p>}
      {running && lost && (
        <div className="rc-start-ask">
          <p className="st-hint st-warn" role="alert">The screen window is closed.</p>
          <button type="button" className="st-btn" onClick={reopen}>Open windows</button>
        </div>
      )}
      {note && (
        <div className="rc-start-ask">
          <p className={`st-hint${note.bad ? " st-warn" : ""}`} role={note.bad ? "alert" : "status"}>{note.text}</p>
          {note.takeOver && <button type="button" className="st-btn" onClick={() => void start(true)}>Start here instead</button>}
        </div>
      )}
    </>
  );
}
