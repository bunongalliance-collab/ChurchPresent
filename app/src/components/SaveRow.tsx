// A recording after Stop: one row while the browser finishes its file, then Saved with Post to Facebook, or what went
// wrong. The next recording can run meanwhile. Each row keeps its own words for the post.
import { useEffect, useRef, useState } from "react";
import { usePostDraft, type DraftSource } from "../lib/recorder/postDraft";
import type { PostsApi } from "../lib/recorder/posts";
import PostBox from "./PostBox";

export interface SaveJob {
  id: number; name: string; size: string; since: number; church: string;
  direct: boolean;                       // written straight to the chosen file, not downloaded
  state: "saving" | "saved" | "failed";
  // Only when the recording can be posted from here. release: the temporary copy, if any, may go
  offer?: { title: string; seconds: number; file: () => Promise<Blob>; release: () => void; draft: DraftSource };
}

const time = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

// newest: the AI on this computer writes one draft at a time, so only the newest recording gets one by itself
export default function SaveRow({ job, posts, church, recording, newest, note, onClose }: {
  job: SaveJob; posts: PostsApi; church: string; recording: boolean; newest: boolean; note: string; onClose(): void;
}) {
  const draft = usePostDraft(posts);
  const [box, setBox] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(job.since);
  const saving = job.state === "saving", failed = job.state === "failed";
  useEffect(() => {
    if (!saving) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [saving]);

  // A recording is for the Page of the church it was made in. Nothing is handed over or drafted while another one runs.
  const offer = job.church === church && !recording ? job.offer : undefined;
  const drafts = !!posts.view?.writer && posts.view.writer.state !== "off";
  const { begin, stop, state } = draft;
  const begun = useRef(false);
  const write = () => { if (job.offer) { begun.current = true; begin(job.offer.draft); } };
  useEffect(() => { if (offer && drafts && newest && !begun.current) write(); });
  useEffect(() => { if (recording && state === "writing") stop(); }, [recording, state, stop]);

  const hasWords = state !== "idle";   // kept and sent, also when the helper went away for a moment
  const open = () => {
    if (!hasWords && !drafts) { void post(); return; }
    if (!hasWords) write();
    setBox(true);
  };
  async function post() {
    if (!offer || posts.sending !== null) return;
    setError(""); setBox(false);
    const words = hasWords ? { title: draft.title.trim() || offer.title, text: draft.text } : { title: offer.title };
    if (state === "writing") stop();
    let file: Blob;
    try { file = await offer.file(); } catch { setError("The saved recording could not be opened. Was it moved or renamed?"); return; }
    const no = await posts.send(file, { name: job.name, seconds: offer.seconds, ...words });
    if (no) { setError(no); posts.clearSendError(); return; }
    onClose();   // the row with the progress takes over
  }

  const page = posts.view?.page?.name ?? "your Page";
  return (
    <div className={`rc-msg rc-post${failed ? " rc-error" : ""}`} role="group" aria-label={`Recording: ${job.name}`}>
      <span className="rc-post-text">
        <b>{job.name}</b>
        {!failed && <span><span role="status">{saving ? "Saving" : job.direct ? "Saved" : "Saved in your Downloads folder"}<span className="sr-only">: {job.name}</span></span> · {job.size}{saving && ` · ${time(now - job.since)}`}</span>}
        {saving && <>
          <span className="rc-post-bar rc-job-bar" aria-hidden="true"><i /></span>
          <span className="rc-post-hint">{recording ? "Keep this page open." : "You can record again now. Keep this page open."}</span>
        </>}
        {job.state === "saved" && <>
          {error ? <span role="alert">{error}</span>
            : offer ? <span className="rc-post-hint">{hasWords || drafts ? `You can read and change the post before it is public on ${page}.` : `One tap makes it public on ${page}.`}</span>
            : job.offer && recording ? <span className="rc-post-hint">You can post it to Facebook after this recording.</span>
            : note && !recording && <span className="rc-post-hint">{note}</span>}
        </>}
        {failed && <span role="alert">This video could not be saved and may be lost. Check that the drive has free space, then record again.</span>}
      </span>
      {!saving && <span className="st-row">
        {offer && <button type="button" className="st-btn st-accent" disabled={posts.sending !== null} onClick={() => { if (error) void post(); else open(); }}>{error ? "Try again" : "Post to Facebook"}</button>}
        <button type="button" className="st-x" aria-label={`Close message about ${job.name}`} disabled={posts.sending !== null} onClick={onClose}>×</button>
      </span>}
      {box && offer && <PostBox draft={draft} page={page} busy={posts.sending !== null} onPost={() => void post()} onNotNow={() => setBox(false)} onClose={() => setBox(false)} />}
    </div>
  );
}
