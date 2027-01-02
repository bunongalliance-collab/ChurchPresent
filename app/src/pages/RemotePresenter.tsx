import { useEffect, useMemo, useRef, useState } from "react";
import { withAdded } from "../lib/addSong";
import { songsByIds } from "../lib/serviceSongs";
import type { ServiceSong } from "../lib/offlineCache";
import { supabase } from "../lib/supabase";
import { useChurch } from "../lib/church";
import { loadProgramData } from "../lib/programList";
import { buildProgramDeck } from "../lib/serviceDeck";
import { loadBirthdayPeople } from "../lib/birthdays";
import { cleanCode } from "../lib/recorder/follow";
import { sameOrder } from "../lib/remote";
import { listenSlideInput } from "../lib/slideInput";
import { useRemoteLink } from "../lib/useRemoteLink";
import Presenter from "./Presenter";
import { normalizeDraft } from "./Program";
import type { ProjDeck } from "./Projector";

// The full presenter view on another computer (#projector:remote:<CODE>). It drives the screen window that the operator
// started on their computer, over the pairing channel, and that screen is not touched. The slides shown here are the
// church's saved program for the service on screen, so the previews match. Nothing is stored in this browser.

const CODE_LEN = 8;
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
    const program = normalizeDraft(draft);
    // Empty for an editor, who can't read birthdays: the notice about a different order then shows
    const people = program.birthdays ? (await loadBirthdayPeople(church)).data : [];
    const { deck } = await buildProgramDeck(program, people);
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
  const [planned, setDeck] = useState<ProjDeck | null>(null);   // the program's slides, before any song was added
  const [problem, setProblem] = useState("");
  const [loading, setLoading] = useState(false);
  // Joined once the program is loaded: the screen's state comes in, commands go out
  const { state: shot, connected, online, link, send, failed, stale, add } = useRemoteLink(planned && code.length === CODE_LEN ? code : "", "presenter");

  // Songs added during the service: the same songs at the same places. Their words come from the database, again after a
  // few seconds when that fails.
  const [songs, setSongs] = useState<ServiceSong[]>([]);
  const [again, setAgain] = useState(0);
  const wanted = [...new Set((shot?.items ?? []).flatMap((it) => (it.added ? [it.added.song] : [])))];
  const missing = wanted.filter((id) => !songs.some((s) => s.id === id)).join(",");
  useEffect(() => {
    if (!missing) return;
    let gone = false;
    void songsByIds(missing.split(",")).catch(() => []).then((got) => { if (!gone && got.length) setSongs((was) => [...was, ...got]); });
    const t = window.setTimeout(() => setAgain((n) => n + 1), 5000);
    return () => { gone = true; window.clearTimeout(t); };
  }, [missing, again]);
  const order = JSON.stringify(shot?.items.map((it) => it.added ?? 0) ?? []);
  const withSongs = useMemo(() => (planned && shot ? withAdded(planned, shot.items, songs) : planned),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [planned, order, songs]);
  const deck = withSongs ?? planned;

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

  // The same keys, clicker buttons and scroll wheel as the presenter on the operator's computer
  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => (deck ? listenSlideInput((cmd) => sendRef.current(cmd)) : undefined), [deck]);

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
  // Until the added song's slides are here, a jump would land on another slide than the one pressed
  const behind = !withSongs;
  const mismatch = !!shot && !sameOrder(shot.items, items);
  const index = Math.min(Math.max(shot?.index ?? 0, 0), deck.slides.length - 1);
  const notice = !online ? "No internet on this computer. The buttons are off until it is back."
    : link === "failed" ? "Could not join the connection to the operator's screen. Check the internet, then reload this page."
    : missing ? "Loading the song that was added. The slides here may differ from the screen until then."
    : stale ? "The order has just changed. Look at it, then press again."
    : failed ? "The screen did not answer. Check that its window is open, then press again."
    : mismatch ? "The order on this computer differs from the screen. Check the program before presenting." : "";
  return (
    <Presenter
      add={add}
      deck={deck}
      state={{ index, blackout: shot?.blackout ?? false, waiting: shot?.waiting ?? false, logo: shot?.logo ?? false, clear: shot?.clear ?? false }}
      connected={connected}
      send={(cmd, arg) => { if (!(behind && cmd === "goto")) send(cmd, { index: arg }); }}
      locked={shot?.locked ?? false}
      onLock={(on) => send("lock", { on })}
      remote={{ code, notice }}
    />
  );
}
