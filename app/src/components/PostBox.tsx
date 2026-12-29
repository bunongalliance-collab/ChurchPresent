// Post to Facebook: the title and the text of a recording, drafted by the AI on this computer, to read and change
// before they are public. Nothing is posted until Post.
import { useEffect, useRef } from "react";
import { LIST_HEAD } from "../lib/recorder/postFacts";
import type { PostDraft } from "../lib/recorder/postDraft";

const TITLE_LIMIT = 200, TEXT_LIMIT = 3000;   // the same limits as the helper (relay/post-rules.mjs)

export default function PostBox({ draft, page, busy, onPost, onNotNow, onClose }: { draft: PostDraft; page: string; busy: boolean; onPost(): void; onNotNow(): void; onClose(): void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    return () => { if (back?.isConnected) back.focus(); };
  }, []);
  // Tab stays inside the box, and the page's own shortcuts (H, Escape) don't hear what is typed here
  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape") { onClose(); return; }
    if (e.key !== "Tab") return;
    const all = [...(box.current?.querySelectorAll<HTMLElement>("input, textarea, button:not(:disabled)") ?? [])];
    const first = all[0], last = all[all.length - 1], at = document.activeElement;
    if (e.shiftKey ? at === first || at === box.current : at === last) { e.preventDefault(); (e.shiftKey ? last : first)?.focus(); }
  };
  const writing = draft.state === "writing", failed = draft.state === "failed";
  return (
    <div className="rc-help-wrap rc-ask-post" onKeyDown={onKey}>
      <div className="rc-help-scrim" onClick={onClose} />
      <div ref={box} className="rc-help" role="dialog" aria-modal="true" aria-labelledby="rc-post-h" tabIndex={-1}>
        <h2 id="rc-post-h">Post to Facebook</h2>
        <label htmlFor="rc-post-title">Title on Facebook</label>
        <input id="rc-post-title" type="text" maxLength={TITLE_LIMIT} value={draft.title} onChange={(e) => draft.setTitle(e.target.value)} />
        <label htmlFor="rc-post-text">Text with the video</label>
        <textarea id="rc-post-text" maxLength={TEXT_LIMIT} value={draft.text} onChange={(e) => draft.setText(e.target.value)} />
        <div className="rc-draft-note">
          <p className={`st-hint${failed ? " st-warn" : ""}`} role="status">
            {writing ? "The AI on this computer is writing the invitation. You can type your own, or post now."
              : failed ? `No invitation: ${draft.error}`
              : draft.state === "kept" ? "Your words were kept. Write another puts the AI's draft in their place."
              : `Draft by the AI on this computer.${draft.text.includes(LIST_HEAD) ? " The list comes from the service order and the lower third." : ""} Check it before you post.`}
          </p>
          <span className="rc-draft-do">
            {draft.canUndo && <button type="button" className="st-btn" onClick={draft.undo}>Undo</button>}
            {writing ? <button type="button" className="st-btn" onClick={draft.stop}>Stop</button>
              : <button type="button" className="st-btn" onClick={draft.again}>{failed ? "Try again" : "Write another"}</button>}
          </span>
        </div>
        <p className="st-hint">Post makes it public on {page}.</p>
        <span className="rc-post-ask">
          <button type="button" className="st-btn st-accent" disabled={busy} onClick={onPost}>Post</button>
          <button type="button" className="st-btn" onClick={onNotNow}>Not now</button>
        </span>
      </div>
    </div>
  );
}
