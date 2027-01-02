import { useEffect, useRef, useState } from "react";
import { itemName, placeFor, waitingSong, type AddLink } from "../lib/addSong";
import type { DeckItem } from "../pages/Projector";

// Adding a song to the running service: the picker and the line that says what was added. The same on the phone remote
// and in the Presenter. The screen window finds the songs and puts them in; this only asks and shows the answer.
const ASK_MS = 150, AGAIN_MS = 1000, SLOW_MS = 4000;

export function AddSongPicker({ link, items, index, ready, onClose }: { link: AddLink; items: DeckItem[]; index: number; ready: boolean; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [slow, setSlow] = useState(false);
  const [picked, setPicked] = useState<{ id: string; failed: boolean } | null>(null);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => { box.current?.focus(); }, []);

  const q = typed.trim();
  const answered = link.found?.q === q && link.found.songs !== "loading";
  const now = useRef({ link, answered });
  now.current = { link, answered };
  // Asks a moment after the last letter, and again until the screen has answered (a message can get lost)
  useEffect(() => {
    setSlow(false);
    const ask = () => { if (!now.current.answered) now.current.link.find(q); };
    const first = window.setTimeout(ask, ASK_MS), again = window.setInterval(ask, AGAIN_MS);
    const late = window.setTimeout(() => setSlow(true), SLOW_MS);
    return () => { window.clearTimeout(first); window.clearInterval(again); window.clearTimeout(late); };
  }, [q]);

  // The song is in once the screen's own list has it, also when that news comes late
  const added = !!picked && items.some((it) => it.added?.song === picked.id && link.unseen.includes(it.added.key));
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => { if (added) close.current(); }, [added]);
  const adding = !!picked && !picked.failed;
  useEffect(() => {
    if (!adding) return;
    const t = window.setTimeout(() => setPicked((p) => p && { ...p, failed: true }), SLOW_MS);
    return () => window.clearTimeout(t);
  }, [adding]);

  const hits = q ? link.found?.hits ?? [] : [];
  const words = adding ? "Adding the song…"
    : picked?.failed ? "The song was not added. Try again."
    : slow && !answered && link.found?.songs !== "loading" ? "The screen did not answer. Still trying…"
    : link.found?.songs === "none" ? "The songs are not saved on the church computer yet. Connect it to the internet, then try again."
    : q && link.found?.songs === "loading" ? "Loading the songs…"
    : q && answered && !hits.length ? `No song found for “${q}”. Check the number, or type part of the title.`
    : `It goes after ${itemName(items[placeFor(items, index)])}. The screen does not change yet.`;
  return (
    <section className="ads" aria-label="Add a song" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}>
      <div className="ads-head">
        <h2>Add a song</h2>
        <button type="button" className="secondary small ads-close" onClick={onClose}>Close</button>
      </div>
      <label htmlFor="ads-q">Song number or title</label>
      <input id="ads-q" ref={box} value={typed} onChange={(e) => { setTyped(e.target.value); setPicked(null); }} maxLength={100} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" aria-describedby="ads-help" />
      <p className={`ads-help${picked?.failed ? " bad" : ""}`} id="ads-help" role="status">{words}</p>
      <ul className="ads-list">
        {hits.map((s) => (
          <li key={s.id}>
            <button type="button" className="ads-hit" disabled={!ready || adding || !s.first} onClick={() => { link.add(s.id); setPicked({ id: s.id, failed: false }); }}>
              <span className="ads-n">{s.number}</span>
              <span className="ads-t"><b>{s.title}</b><span>{s.first || "No words saved"}</span></span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// The last song added, until it has been on the screen
export function AddedNote({ link, items, ready, onShow }: { link: AddLink; items: DeckItem[]; ready: boolean; onShow: (first: number) => void }) {
  const song = waitingSong(items, link.unseen);
  if (!song) return null;
  return (
    <div className="ads-note" role="status">
      <p><b>{song.label}</b><span>Added after {song.after}</span></p>
      <div>
        <button type="button" className="secondary small" disabled={!ready} onClick={() => onShow(song.first)}>Show now</button>
        <button type="button" className="secondary small" disabled={!ready} onClick={() => link.undo(song.key)}>Undo</button>
      </div>
    </div>
  );
}
