import { useEffect, useRef, useState } from "react";
import { AddedNote, AddSongPicker } from "../components/AddSong";
import { cleanCode } from "../lib/recorder/follow";
import { supabase } from "../lib/supabase";
import { useRemoteLink } from "../lib/useRemoteLink";

// The phone remote (#remote:<code>): opened by scanning the QR code in the presenter's Phone remote panel.
// It sends the same commands as the presenter's buttons to the screen window, over the internet, and on the page that the
// church computer gives (src/local/) also over the church's own Wi-Fi (lib/useRemoteLink.ts). A button flashes while a tap is sent (amber), confirmed (green) or lost (red); the strip at the top says in words
// what is wrong: no internet, locked, or no answer.

const codeFromHash = () => cleanCode(window.location.hash.split(":")[1] || "");

// lan: the church computer's address, on the page it gives
export default function Remote({ lan }: { lan?: string }) {
  const code = codeFromHash();
  const [showList, setShowList] = useState(false);
  const [adding, setAdding] = useState(false);
  const addBtn = useRef<HTMLButtonElement>(null);
  const { state, connected, online, send, signalOf, failed, late, stale, via, refused, add } = useRemoteLink(code.length === 8 ? code : "", undefined, lan);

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

  if (lan && (code.length !== 8 || (refused && !connected))) return <JoinForm refused={code.length === 8 ? refused : ""} />;
  if (!supabase && !lan) return <div className="rm"><p className="rm-msg">The phone remote needs the app's database settings.</p></div>;
  if (code.length !== 8) return <div className="rm"><p className="rm-msg">This link is missing its pairing code. Scan the QR code in the presenter's Phone remote panel again.</p></div>;

  const locked = connected && !!state?.locked;
  const canSend = connected && !locked;
  const tap = (cmd: string, index?: number) => {
    if (!canSend) return;
    send(cmd, index === undefined ? {} : { index });
    if (navigator.vibrate) navigator.vibrate(15);
  };
  const signalClass = (key: string) => { const s = signalOf(key); return s ? ` rm-tap-${s}` : ""; };

  const at = state ? Math.max(0, state.items.findIndex((it) => state.index >= it.first && state.index < it.first + it.count)) : 0;
  const item = state?.items[at];
  const cue = state?.cues?.[state.index];
  const mode = state ? (state.blackout ? "Black screen" : state.logo ? "Logo screen" : state.waiting ? "Welcome screen" : state.clear ? "Text cleared" : "") : "";
  const blocked = !online && !lan ? "No internet on this phone" : locked ? "Locked by the presenter" : "";
  const trouble = blocked || (stale ? "The list has just changed. Look at it, then tap again." : late ? "That tap came too late and was not used. Check the slide, then tap again." : failed ? "The screen did not answer. Try again." : "");
  const status = connected ? (via === "lan" ? "Connected on this Wi-Fi" : "Connected by internet") : !online && !lan ? "Not connected" : state ? "Reconnecting…" : "Looking for the screen…";
  const toggle = (on: boolean | undefined, cmd: string, label: string, key: string) => (
    <button type="button" className={`rm-mode${on ? " on" : ""}${signalClass(cmd)}`} aria-pressed={!!on} onClick={() => tap(cmd)} disabled={!canSend} aria-keyshortcuts={key}>{label}</button>
  );

  if (state && add && adding) {
    const close = () => { setAdding(false); requestAnimationFrame(() => addBtn.current?.focus()); };
    return (
      <main className="rm rm-adding">
        <div className="rm-bar" role="status">{blocked || (connected ? "" : status)}</div>
        <AddSongPicker link={add} items={state.items} index={state.index} ready={canSend} onClose={close} />
      </main>
    );
  }
  return (
    <main className={`rm${showList ? " rm-listing" : ""}`}>
      {/* Always on the page, so a screen reader announces the words when they appear */}
      <div className="rm-bar" role="status">{trouble}</div>

      <header className="rm-head">
        <h1>Phone remote</h1>
        <span className={`rm-conn${connected ? " on" : ""}`} aria-live="polite">
          <span className="rm-dot" aria-hidden="true" />
          {status}
        </span>
      </header>

      {!connected && lan && (
        <p className="rm-help">Stay on the church Wi-Fi, even if the phone says it has no internet. The remote comes back by itself. If this takes long, scan the code on the computer again.</p>
      )}
      {!connected && !lan && online && (
        <p className="rm-help">Keep the screen window open on the computer, with internet on both. If this takes long, scan the QR code again: the code may have been changed.</p>
      )}

      {state && (
        <section className="rm-now" aria-live="polite">
          <p className="rm-cap">{item?.title ?? "Slides"} · slide {state.index + 1} of {state.total}{mode ? ` · ${mode}` : ""}{cue?.read ? " · Read on the lower third" : ""}</p>
          <p className={`rm-text${connected ? "" : " rm-stale"}`}>{state.now || "(no words on this slide)"}</p>
          {state.next && <p className="rm-next"><span>Next</span>{state.next}</p>}
        </section>
      )}

      {state && state.sections.length > 0 && (
        <section className="rm-sections" aria-label="Sections of this song">
          {state.sections.map((sec) => {
            // The label of the slide on screen, so a chorus that comes back is marked as the chorus
            const cur = cue?.label?.trim() === sec.label;
            return (
              <button key={sec.label} type="button" className={`rm-sec${cur ? " current" : ""}${signalClass(`goto:${sec.first}`)}`} aria-current={cur ? "true" : undefined} onClick={() => tap("goto", sec.first)} disabled={!canSend}>{sec.label}</button>
            );
          })}
        </section>
      )}

      {state && add && <AddedNote link={add} items={state.items} ready={canSend} onShow={(first) => tap("goto", first)} />}

      {state && (state.items.length > 1 || add) && (
        <section className="rm-items">
          <div className={add ? "rm-tools" : undefined}>
            <button type="button" className="rm-list-toggle" aria-expanded={showList} aria-label={showList ? "Hide the order of worship" : undefined} onClick={() => setShowList((v) => !v)}>
              {showList ? add ? "Hide the list" : "Hide the order of worship" : "Jump to an item"}
            </button>
            {add && <button type="button" ref={addBtn} className="rm-list-toggle" onClick={() => setAdding(true)} disabled={!canSend}>Add a song</button>}
          </div>
          {showList && (
            <ol>
              {state.items.map((it, i) => (
                <li key={i}>
                  <button type="button" className={`rm-item${i === at ? " current" : ""}${signalClass(`goto:${it.first}`)}`} aria-current={i === at ? "true" : undefined} onClick={() => tap("goto", it.first)} disabled={!canSend}>
                    <span>{it.title}{it.added && <> <em className="ads-tag">Added</em></>}</span><small>{it.count} slide{it.count === 1 ? "" : "s"}</small>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
      {/* Controls sit at the bottom, where a thumb reaches them; Next is the largest */}
      <div className="rm-controls">
        <div className="rm-modes">
          {toggle(state?.blackout, "blackout", "Black screen", "B")}
          {toggle(state?.logo, "logo", "Logo", "L")}
          {toggle(state?.waiting, "waiting", "Welcome", "W")}
          {toggle(state?.clear, "clear", "Clear text", "C")}
        </div>
        <div className="rm-move">
          <button type="button" className={`rm-prev${signalClass("prev")}`} onClick={() => tap("prev")} disabled={!canSend || (state?.index ?? 0) === 0} aria-label="Previous slide">‹ Previous</button>
          <button type="button" className={`rm-nextbtn${signalClass("next")}`} onClick={() => tap("next")} disabled={!canSend || !state || state.index >= state.total - 1} aria-label="Next slide">Next ›</button>
        </div>
      </div>
    </main>
  );
}

// The church computer's page without a code that works: someone typed the address, or the code was changed
export function JoinForm({ refused }: { refused: "" | "code" | "wait" }) {
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState(refused === "wait" ? "Too many wrong codes came from here. Wait one minute, then try again."
    : refused ? "This code is not in use any more. Type the code that is on the church computer now, or scan it again." : "");
  const open = (page: string) => {
    if (cleanCode(typed).length !== 8) { setProblem("Type all 8 letters and numbers of the code."); document.getElementById("rm-code")?.focus(); return; }
    const to = `#${page}:${cleanCode(typed)}`;
    if (to === window.location.hash) window.location.reload(); else window.location.hash = to;
  };
  return (
    <main className="rm rm-joining">
      <header className="rm-head">
        <h1>Church slides</h1>
        <span className="rm-conn on"><span className="rm-dot" aria-hidden="true" />Found the church computer</span>
      </header>
      <form className="rm-join" onSubmit={(e) => { e.preventDefault(); open("remote"); }}>
        <label htmlFor="rm-code">Pairing code</label>
        <input id="rm-code" value={typed} onChange={(e) => { setTyped(e.target.value); setProblem(""); }} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} aria-invalid={!!problem} aria-describedby="rm-code-bad rm-code-help" />
        {problem && <p id="rm-code-bad" className="rm-join-bad" role="alert">{problem}</p>}
        <p id="rm-code-help">It has 8 letters and numbers. It is on the church computer, in the Presenter view, under Phone remote.</p>
        <button type="submit" className="rm-go">Open the remote</button>
        <button type="button" onClick={() => open("projector:remote")}>Open the Presenter view</button>
      </form>
    </main>
  );
}
