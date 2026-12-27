import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useRemoteLink } from "../lib/useRemoteLink";

// The phone remote (#remote:<code>): opened by scanning the QR code in the presenter's Phone remote panel.
// It sends the same commands as the presenter's buttons to the screen window, over the internet (lib/useRemoteLink.ts).
// A button flashes while a tap is sent (amber), confirmed (green) or lost (red); the strip at the top says in words
// what is wrong: no internet, locked, or no answer.

const codeFromHash = () => (window.location.hash.split(":")[1] || "").toUpperCase().replace(/[^A-Z2-9]/g, "");

export default function Remote() {
  const code = codeFromHash();
  const [showList, setShowList] = useState(false);
  const { state, connected, online, send, signalOf, failed } = useRemoteLink(code.length === 8 ? code : "");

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

  if (!supabase) return <div className="rm"><p className="rm-msg">The phone remote needs the app's database settings.</p></div>;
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
  const trouble = !online ? "No internet on this phone" : locked ? "Locked by the presenter" : failed ? "The screen did not answer. Try again." : "";
  const status = !online ? "Not connected" : connected ? "Connected to the screen" : state ? "Screen not responding" : "Looking for the screen…";
  const toggle = (on: boolean | undefined, cmd: string, label: string, key: string) => (
    <button type="button" className={`rm-mode${on ? " on" : ""}${signalClass(cmd)}`} aria-pressed={!!on} onClick={() => tap(cmd)} disabled={!canSend} aria-keyshortcuts={key}>{label}</button>
  );

  return (
    <main className={`rm${showList ? " rm-listing" : ""}`}>
      {/* Always on the page, so a screen reader announces the words when they appear */}
      <div className="rm-bar" role="status">{trouble}</div>

      <header className="rm-head">
        <h1>Phone remote</h1>
        <span className={`rm-conn${connected ? " on" : ""}`}>
          <span className="rm-dot" aria-hidden="true" />
          {status}
        </span>
      </header>

      {!connected && online && (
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

      {state && state.items.length > 1 && (
        <section className="rm-items">
          <button type="button" className="rm-list-toggle" aria-expanded={showList} onClick={() => setShowList((v) => !v)}>
            {showList ? "Hide the order of worship" : "Jump to an item"}
          </button>
          {showList && (
            <ol>
              {state.items.map((it, i) => (
                <li key={i}>
                  <button type="button" className={`rm-item${i === at ? " current" : ""}${signalClass(`goto:${it.first}`)}`} aria-current={i === at ? "true" : undefined} onClick={() => tap("goto", it.first)} disabled={!canSend}>
                    <span>{it.title}</span><small>{it.count} slide{it.count === 1 ? "" : "s"}</small>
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
