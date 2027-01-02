import { useEffect, useMemo, useRef, useState } from "react";
import { openAudience, renderStage, LOGO_KEY, type DeckItem, type ProjDeck } from "./Projector";
import { getRemoteCode, newRemoteCode, qrSvg, remoteUrl, slideText } from "../lib/remote";
import { AddedNote, AddSongPicker } from "../components/AddSong";
import type { AddLink } from "../lib/addSong";
import { mayLook, turnOnLan, type LanInfo } from "../lib/remoteLan";
import { supabase } from "../lib/supabase";
import { passageRunAt, readPastorMode, writePastorMode } from "../lib/passageFocus";

// The presenter window: what the person running the slides sees on their own screen.
// The audience window (the projector, a TV or any second screen) follows the commands sent from here.
export interface PresenterState { index: number; blackout: boolean; waiting: boolean; logo: boolean; clear: boolean }

const TIMER_KEY = "presenterTimerStart";

// The order of worship for the side list. Decks without one (a single song, a scripture study) are one item.
function itemsOf(deck: ProjDeck): DeckItem[] {
  if (deck.outline?.length) return deck.outline;
  return [{ title: "Slides", first: 0, count: deck.slides.length }];
}



const two = (n: number) => String(n).padStart(2, "0");
function elapsed(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

export default function Presenter({ deck, state, connected, send, phoneAt = 0, locked = false, phones = 0, onLock = () => {}, lan, remote, add }: {
  deck: ProjDeck; state: PresenterState; connected: boolean; send: (cmd: string, arg?: number) => void; phoneAt?: number;
  locked?: boolean; phones?: number; onLock?: (on: boolean) => void;
  // This computer's helper for the church's own network, as the screen window sees it; null without one
  lan?: LanInfo | null;
  // Adding a song to the service; null when the screen shows something else than a program's slides
  add?: AddLink | null;
  // On another computer: the pairing code of the screen it drives, and a warning to show. The buttons that act on this
  // computer (open the screen, make a new code, choose a logo) are left out, because the screen is not here.
  // address: the church computer's, when this page came from it instead of the internet
  remote?: { code: string; notice: string; address?: string };
}) {
  const { index, blackout, waiting, logo, clear } = state;
  const total = deck.slides.length;
  const items = useMemo(() => itemsOf(deck), [deck]);
  const at = Math.max(0, items.findIndex((it) => index >= it.first && index < it.first + it.count));
  const item = items[at];
  const nextItem = items[at + 1];

  // Clock and service timer. The timer keeps running through a refresh of this window.
  const [now, setNow] = useState(() => Date.now());
  const [start, setStart] = useState(() => {
    const v = parseInt(sessionStorage.getItem(TIMER_KEY) || "", 10);
    return Number.isNaN(v) ? Date.now() : v;
  });
  useEffect(() => { try { sessionStorage.setItem(TIMER_KEY, String(start)); } catch { /* storage blocked */ } }, [start]);
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t); }, []);

  // The logo shown on the Logo screen: an image chosen on this computer, kept in this browser
  const [hasLogo, setHasLogo] = useState(() => { try { return !!localStorage.getItem(LOGO_KEY); } catch { return false; } });
  function chooseLogo(file: File | undefined) {
    if (!file) return;
    const r = new FileReader();
    r.onload = () => {
      try { localStorage.setItem(LOGO_KEY, String(r.result)); setHasLogo(true); } catch { alert("That image is too large to keep. Try a smaller one (under 2 MB)."); }
    };
    r.readAsDataURL(file);
  }

  // Phone remote: scan the QR code (or open the link) on a phone to control the screen from anywhere in the room
  const [showPhone, setShowPhone] = useState(false);
  const [ownCode, setCode] = useState(getRemoteCode);
  const code = remote?.code ?? ownCode;
  // With the helper the phone uses the church's Wi-Fi, unless the person picks the internet
  const [useNet, setUseNet] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const addresses = remote ? (remote.address ? [remote.address] : []) : lan?.hosts ?? [];
  const local = addresses.length > 0 && !useNet;
  const link = local ? `http://${addresses[0]}/#remote:${code}` : remoteUrl(code);
  const qr = useMemo(() => qrSvg(link), [link]);
  const phoneOn = now - phoneAt < 10000;
  // Chrome asks once before the app may talk to the helper, so the first time it takes a press
  const [looking, setLooking] = useState<"" | "busy" | "none">("");
  const connectHelper = async () => { setLooking("busy"); setLooking(await turnOnLan() ? "" : "none"); };
  useEffect(() => {
    if (showPhone && !remote && !lan) void mayLook().then((ok) => { if (ok) void turnOnLan(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showPhone]);

  const screen = blackout ? "Black screen" : logo ? "Logo screen" : waiting ? "Welcome screen" : clear ? "Text cleared" : "";

  // Pastor mode: during a passage the screen's reference, its parts and the next part take the centre;
  // the order of worship folds into one line. Turned off on this computer, it keeps the full layout.
  const [pastorMode, setPastorMode] = useState(readPastorMode);
  const [listOpen, setListOpen] = useState(false);
  const passage = pastorMode ? passageRunAt(deck.slides, index) : null;
  const [adding, setAdding] = useState(false);
  const picking = adding && !!add;
  const addBtn = useRef<HTMLButtonElement>(null);
  const closePicker = () => { setAdding(false); addBtn.current?.focus(); };
  const note = add && !picking && <AddedNote link={add} items={items} ready={connected} onShow={(first) => send("goto", first)} />;
  function togglePastorMode() {
    writePastorMode(!pastorMode);
    setPastorMode(!pastorMode);
    setListOpen(false);
  }

  return (
    <div className={`prv${passage && !listOpen && !picking ? " prv-solo" : ""}`}>
      <header className="prv-head">
        <strong className="prv-brand">Presenter</strong>
        <span className={`prv-conn${connected ? " on" : ""}`}>
          <span className="prv-dot" aria-hidden="true" />{connected ? "Screen connected" : "Screen not connected"}
        </span>
        {!connected && !remote && (
          <span className="prv-open">
            <button type="button" className="secondary small" onClick={() => openAudience(true)}>Show on second screen</button>
            <button type="button" className="secondary small" onClick={() => openAudience(false)}>Open screen window</button>
          </span>
        )}
        <button type="button" className={`secondary small prv-phone-btn${phoneOn ? " on" : ""}`} aria-expanded={showPhone} onClick={() => setShowPhone((v) => !v)}>
          {phoneOn ? "Phone connected" : "Phone remote"}
        </button>
        {!remote && <button type="button" className="secondary small" title="Open the presenter view on another computer (enter the code from this screen)" onClick={() => window.open(`${window.location.origin}${import.meta.env.BASE_URL}#projector:remote:`, "_blank", "noopener")}>Presenter view</button>}
        <button type="button" className={`secondary small prv-pastor-btn${pastorMode ? " on" : ""}`} aria-pressed={pastorMode} onClick={togglePastorMode} title="During a passage, show its reference and parts large, and fold the order of worship">
          Pastor mode
        </button>
        {add && <button type="button" ref={addBtn} className={`secondary small prv-add-btn${picking ? " on" : ""}`} aria-expanded={picking} onClick={() => setAdding(!picking)} disabled={!connected}>Add a song</button>}
        <span className="prv-grow" />
        <span className="prv-time">
          <span className="prv-tl">Service time</span>
          <span className="prv-tv">{elapsed(now - start)}</span>
          <button type="button" className="secondary small" onClick={() => setStart(Date.now())}>Reset</button>
        </span>
        <span className="prv-time">
          <span className="prv-tl">Clock</span>
          <span className="prv-tv">{new Date(now).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
        </span>
        {/* Always there on another computer, so a screen reader announces the words when they appear */}
        {remote && <p className="prv-notice" role="status">{remote.notice}</p>}
      </header>

      {showPhone && (
        <section className="prv-phone" aria-label="Phone remote">
          <div className="prv-qr" dangerouslySetInnerHTML={{ __html: qr }} role="img" aria-label="QR code for the phone remote" />
          <div className="prv-phone-text">
            <h2>Control the slides from a phone</h2>
            <ol>
              {local ? <>
                <li>Connect the phone to the same Wi-Fi as this computer. No internet is needed.</li>
                <li>Point the phone's camera at the code and open the page.</li>
              </> : <>
                <li>Open the phone's camera and point it at the code, or open this link on the phone.</li>
                <li>The phone shows Next, Previous and the screen buttons. Both need internet.</li>
              </>}
            </ol>
            {local
              ? <p className="prv-phone-link">Or type <strong>{addresses[0]}</strong> in a phone or computer browser</p>
              : <p className="prv-phone-link"><a href={link} target="_blank" rel="noopener">{link}</a></p>}
            <p className="prv-phone-code">Pairing code <strong>{code.replace(/(.{4})/, "$1 ")}</strong></p>
            {!supabase && !local && <p className="prv-warn">The phone remote needs the database settings, which this copy of the app does not have.</p>}
            {/* Only the operator's computer counts the phones */}
            {!remote && <p className={`prv-phone-status${phoneOn ? " on" : ""}`}>{phoneOn ? "A phone is connected." : connected ? "Waiting for a phone…" : "Open the screen window first: the phone talks to it."}</p>}
            {!remote && <p className="prv-phone-count">{phones === 0 ? "No phones heard in the last minute." : `${phones} phone${phones === 1 ? "" : "s"} heard in the last minute.`}</p>}
            {!remote && connected && !lan && (
              <p className="prv-phone-count" role="status">{looking === "none"
                ? <>This computer's ChurchLive helper did not answer. Run <strong>Install-Remote.bat</strong> in the ChurchLive folder, then press Connect again.</>
                : "To use the remote without internet, connect this computer's ChurchLive helper. If Chrome asks, press Allow."}</p>
            )}
            {!remote && lan && addresses.length === 0 && <p className="prv-phone-count">This computer is not on a Wi-Fi or network, so phones can only use the internet.</p>}
            <div className="prv-phone-actions">
              <button type="button" className={`secondary small prv-lock${locked ? " on" : ""}`} aria-pressed={locked} onClick={() => onLock(!locked)} disabled={!connected}>{locked ? "Unlock phone remote" : "Lock phone remote"}</button>
              {navigator.clipboard && <button type="button" className="secondary small" onClick={() => void navigator.clipboard.writeText(link)}>Copy link</button>}
              {!remote && <button type="button" className="secondary small" onClick={() => {
                if (phones > 0 && !window.confirm(`${phones} phone${phones === 1 ? "" : "s"} paired with this code will stop working. Make a new code?`)) return;
                setCode(newRemoteCode());
              }} title="Phones paired with the old code stop working">New code</button>}
              {!remote && connected && !lan && <button type="button" className="secondary small" disabled={looking === "busy"} onClick={() => void connectHelper()}>{looking === "busy" ? "Connecting…" : "Connect"}</button>}
              {!remote && addresses.length > 0 && <button type="button" className="secondary small" onClick={() => setUseNet((v) => !v)}>{useNet ? "Use this Wi-Fi" : "Use the internet instead"}</button>}
              {local && <button type="button" className="secondary small" aria-expanded={showHelp} aria-controls="prv-phone-help" onClick={() => setShowHelp((v) => !v)}>Phone can't connect?</button>}
              <button type="button" className="secondary small" onClick={() => setShowPhone(false)}>Close</button>
            </div>
            {local && showHelp && (
              <ul className="prv-phone-help" id="prv-phone-help">
                <li>The phone must use the same Wi-Fi as this computer, not the guest Wi-Fi.</li>
                <li>If the phone says the Wi-Fi has no internet, choose to stay connected.</li>
                {addresses.length > 1 && <li>This computer has another address too. Type <strong>{addresses.slice(1).join(" or ")}</strong> on the phone.</li>}
                {!remote && <li>Still nothing? Run <strong>Install-Remote.bat</strong> in the ChurchLive folder once, so Windows lets phones in.</li>}
                <li>Some Wi-Fi keeps devices apart. Use another router, or a phone's hotspot for both.</li>
              </ul>
            )}
          </div>
        </section>
      )}

      {picking && <div className="prv-side prv-adding"><AddSongPicker link={add} items={items} index={index} ready={connected} onClose={closePicker} /></div>}
      {!picking && (!passage || listOpen) && <nav className="prv-side" aria-label="Order of worship">
        {note}
        <p className="prv-cap">Order of worship</p>
        {passage && <button type="button" className="secondary small prv-order-toggle" aria-expanded={true} onClick={() => setListOpen(false)}>Hide order of worship ▴</button>}
        <ol className="prv-items">
          {items.map((it, i) => (
            <li key={i}>
              <button type="button" className={`prv-item${i === at ? " current" : i < at ? " done" : ""}`} aria-current={i === at ? "true" : undefined} onClick={() => send("goto", it.first)} disabled={!connected}>
                <span className="prv-item-t">{it.title}{it.added && <> <em className="ads-tag">Added</em></>}</span>
                <span className="prv-item-n">{i === at ? `${index - it.first + 1} of ${it.count}` : `${it.count} slide${it.count === 1 ? "" : "s"}`}</span>
              </button>
            </li>
          ))}
        </ol>
      </nav>}

      <main className="prv-main">
        {passage && !listOpen && note}
        {passage && !listOpen && !picking && (
          <button type="button" className="secondary small prv-order-toggle" aria-expanded={false} onClick={() => setListOpen(true)}>
            Order of worship · {item?.title} ▸
          </button>
        )}
        {passage && (
          <section className="prv-focus" aria-label="Passage">
            <div className="prv-focus-head">
              <span className="prv-focus-ref">{passage.ref}</span>
              <span className="prv-focus-n">Part {passage.pos + 1} of {passage.count}</span>
            </div>
            <ol className="prv-parts">
              {Array.from({ length: passage.count }, (_, k) => passage.start + k).map((i, k) => (
                <li key={i}>
                  <button type="button" className={`prv-part${i === index ? " current" : ""}`} aria-current={i === index ? "true" : undefined} aria-label={`Part ${k + 1}`} onClick={() => send("goto", i)} disabled={!connected}>{k + 1}</button>
                </li>
              ))}
            </ol>
          </section>
        )}
        <div className="prv-stages">
          <section className="prv-now" aria-label="On screen now">
            <p className="prv-cap"><span className="prv-live">● On screen</span> Slide {index + 1} of {total}{screen ? ` · ${screen}` : ""}</p>
            <div className={`prv-frame live${screen ? " hidden-out" : ""}`}>{renderStage(deck.slides[index], deck, " in-pres")}</div>
          </section>
          <section className="prv-next" aria-label="Next slide">
            <p className="prv-cap">Next{index + 1 < total ? ` · slide ${index + 2}` : ""}</p>
            <div className="prv-frame">{index + 1 < total ? renderStage(deck.slides[index + 1], deck, " in-pres") : <div className="pres-end">End of presentation</div>}</div>
            {nextItem && <p className="prv-after"><span className="prv-cap">After this item</span>{nextItem.title}</p>}
          </section>
        </div>

        {!passage && <section className="prv-thumbs-wrap" aria-label={`Slides in ${item?.title ?? "this item"}`}>
          <p className="prv-cap">{item?.title}</p>
          <ol className="prv-thumbs">
            {item && Array.from({ length: item.count }, (_, k) => item.first + k).map((i) => (
              <li key={i}>
                <button type="button" className={`prv-thumb${i === index ? " current" : ""}`} aria-current={i === index ? "true" : undefined} aria-label={`Slide ${i + 1}`} onClick={() => send("goto", i)} disabled={!connected}>
                  {renderStage(deck.slides[i], deck, " in-pres")}
                  <span className="prv-thumb-n">{i + 1}</span>
                </button>
                <span className="prv-thumb-t">{slideText(deck, i).slice(0, 50)}</span>
              </li>
            ))}
          </ol>
        </section>}
      </main>

      <footer className="prv-foot">
        {!connected && (
          <p className="prv-offline" role="status">
            <span>{remote ? "The operator's screen is not answering. The buttons work once its window is open on their computer." : "The screen is not open. Next, Back and the other buttons work once it is."}</span>
            {!remote && <button type="button" className="primary small" onClick={() => openAudience(false)}>Open screen</button>}
          </p>
        )}
        <button type="button" className="secondary prv-big" onClick={() => send("prev")} disabled={!connected || index === 0}>← Previous</button>
        <button type="button" className="primary prv-big prv-nextbtn" onClick={() => send("next")} disabled={!connected || index >= total - 1}>Next →</button>
        <span className="prv-grow" />
        <button type="button" className={`secondary prv-mode${blackout ? " on" : ""}`} aria-pressed={blackout} onClick={() => send("blackout")} disabled={!connected}>Black screen (B)</button>
        <button type="button" className={`secondary prv-mode${logo ? " on" : ""}`} aria-pressed={logo} onClick={() => send("logo")} disabled={!connected} title={hasLogo || remote ? undefined : "Choose a logo image below; until then the church name shows"}>Logo screen (L)</button>
        <button type="button" className={`secondary prv-mode${waiting ? " on" : ""}`} aria-pressed={waiting} onClick={() => send("waiting")} disabled={!connected}>Welcome screen (W)</button>
        <button type="button" className={`secondary prv-mode${clear ? " on" : ""}`} aria-pressed={clear} onClick={() => send("clear")} disabled={!connected}>Clear text (C)</button>
        {!remote && <label className="prv-logo-pick">
          {hasLogo ? "Change logo" : "Choose logo"}
          <input type="file" accept="image/*" onChange={(e) => chooseLogo(e.target.files?.[0])} />
        </label>}
      </footer>
      <section className="prv-keys" aria-label="Shortcut keys">
        <span className="prv-keys-h">Shortcut keys</span>
        <span className="prv-key"><kbd>→</kbd><kbd>Space</kbd><kbd>Enter</kbd><kbd>Page Down</kbd> Next</span>
        <span className="prv-key"><kbd>←</kbd><kbd>Page Up</kbd> Previous</span>
        <span className="prv-key"><kbd>Home</kbd> First slide</span>
        <span className="prv-key"><kbd>End</kbd> Last slide</span>
        <span className="prv-key"><kbd>B</kbd><kbd>.</kbd> Black screen</span>
        <span className="prv-key"><kbd>L</kbd> Logo</span>
        <span className="prv-key"><kbd>W</kbd> Welcome</span>
        <span className="prv-key"><kbd>C</kbd> Clear text</span>
        <span className="prv-key"><kbd>Scroll</kbd> Next / previous</span>
        <span className="prv-key prv-key-note">A clicker works too. On the screen window: <kbd>F</kbd> full screen, <kbd>Esc</kbd> exit.</span>
      </section>
    </div>
  );
}
