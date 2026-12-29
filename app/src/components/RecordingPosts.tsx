// The Live page's parts for posting recordings to Facebook: the rows with progress and status, and the Settings box.
import { useRef, useState } from "react";
import { hasBar, percent, postStatus, videoSeconds, type Post, type PostsApi, type Writer } from "../lib/recorder/posts";
import { titleFromFile } from "../lib/recorder/title";

export function PostBar({ value, label }: { value: number; label: string }) {
  return <span className="rc-post-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}><i style={{ width: `${value}%` }} /></span>;
}

function Row({ post, api }: { post: Post; api: PostsApi }) {
  const [ask, setAsk] = useState(false);   // stopping loses the progress, so it asks once
  const failed = post.state === "failed", ended = failed || post.state === "posted";
  return (
    <div className={`rc-msg rc-post${failed ? " rc-error" : ""}`} role="group" aria-label={`Facebook: ${post.title}`}>
      <span className="rc-post-text">
        <b>{post.title}</b>
        <span role={failed ? "alert" : undefined}>{postStatus(post, api.left[post.id] ?? null)}{post.state === "posted" && post.url && <> · <a href={post.url} target="_blank" rel="noopener noreferrer">See it on Facebook</a></>}</span>
        {hasBar(post) && <PostBar value={percent(post)} label={`${post.title}: ${post.state}`} />}
        {!ended && <span className="rc-post-hint">You can close this page. Keep the computer and the helper program on.</span>}
      </span>
      <span className="st-row">
        {post.canRetry && <button type="button" className="st-btn" onClick={() => void api.act("retry", post.id)}>Try again</button>}
        {post.canCancel && (ask
          ? <><button type="button" className="st-btn st-live" onClick={() => void api.act("cancel", post.id)}>Stop posting</button><button type="button" className="st-btn" onClick={() => setAsk(false)}>Keep going</button></>
          : <button type="button" className="st-btn" onClick={() => setAsk(true)}>Cancel</button>)}
        {ended && <button type="button" className="st-x" aria-label="Close message" onClick={() => void api.act("dismiss", post.id)}>×</button>}
      </span>
    </div>
  );
}

// handing: also show the hand-over of the file (the Saved message shows its own)
export function PostRows({ api, handing }: { api: PostsApi; handing: boolean }) {
  const part = Math.round((api.sending ?? 0) * 100);
  return <>
    {handing && api.sending !== null && (
      <div className="rc-msg rc-post" role="status"><span className="rc-post-text">
        <span>Handing the video over: {part}%. Keep this page open for a moment.</span>
        <PostBar value={part} label="Handing the video over" />
      </span></div>
    )}
    {handing && api.sendError && <div className="rc-msg rc-error" role="alert"><span>{api.sendError}</span><button type="button" className="st-x" aria-label="Close message" onClick={api.clearSendError}>×</button></div>}
    {api.view?.posts.map((p) => <Row key={p.id} post={p} api={api} />)}
  </>;
}

// Any recording saved on this computer, on any day: pick the file, check the title, post
function PostSaved({ api, page, recording }: { api: PostsApi; page: string; recording: boolean }) {
  const pick = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [reading, setReading] = useState(false);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const handing = api.sending !== null;
  const post = async () => {
    if (!file) return;
    setNote(null); setReading(true);
    const seconds = await videoSeconds(file);
    setReading(false);
    if (seconds === null) { setNote({ text: "This file could not be read as a video. Pick another one.", bad: true }); return; }
    const no = await api.send(file, { name: file.name, title: title.trim(), seconds });
    if (no) { setNote({ text: no, bad: true }); return; }
    setFile(null); setNote({ text: "On its way. The Live page shows the progress.", bad: false });
  };
  return <>
    <input ref={pick} type="file" accept="video/*" hidden aria-label="Saved recording" onChange={(e) => {
      const f = e.target.files?.[0]; e.target.value = "";
      if (f) { setFile(f); setTitle(titleFromFile(f.name)); setNote(null); }
    }} />
    {file && <>
      <p className="st-hint">{file.name}</p>
      <label htmlFor="rc-savedtitle">Title on Facebook</label>
      <input id="rc-savedtitle" type="text" maxLength={200} value={title} disabled={handing || reading} onChange={(e) => setTitle(e.target.value)} />
      <button type="button" className="st-btn st-accent" disabled={handing || reading || recording} onClick={() => void post()}>{handing ? `Handing over: ${Math.round((api.sending ?? 0) * 100)}%` : reading ? "Checking the video…" : "Post to Facebook"}</button>
      <p className="st-hint">This makes it public on {page}.</p>
    </>}
    <button type="button" className="st-btn" disabled={handing || reading || recording} onClick={() => pick.current?.click()}>{file ? "Pick another recording" : "Post a saved recording"}</button>
    {recording && <p className="st-hint">You can post a saved recording after this one stops.</p>}
    {note && <p className={`st-hint${note.bad ? " st-warn" : ""}`} role={note.bad ? "alert" : "status"}>{note.text}</p>}
  </>;
}

// Which AI in Ollama drafts the words after Stop, or none
function WriterPick({ api, writer, busy, run }: { api: PostsApi; writer: Writer; busy: boolean; run(work: () => Promise<string>): Promise<string> }) {
  return <>
    <label htmlFor="rc-writer">AI that writes the draft</label>
    <select id="rc-writer" value={writer.state === "off" ? "off" : writer.model} disabled={busy} onChange={(e) => { const m = e.target.value === "off" ? "" : e.target.value; void run(() => api.pickWriter(m)); }}>
      {writer.state !== "off" && !writer.model && <option value="" disabled hidden>None found</option>}
      {writer.models.map((m) => <option key={m} value={m}>{m}</option>)}
      <option value="off">Off</option>
    </select>
    {writer.state === "closed" ? <p className="st-hint st-warn">Ollama is not running on this computer. Open it to get drafts.</p>
      : writer.state === "empty" ? <p className="st-hint st-warn">Ollama has no AI model yet. Download one there, such as qwen3.5:4b.</p>
      : <p className="st-hint">Runs in Ollama on this computer. It writes after Stop, never while recording or live. Nothing is posted until you press Post.</p>}
  </>;
}

export function PostSettings({ api, isAdmin, recording }: { api: PostsApi; isAdmin: boolean; recording: boolean }) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const page = api.view?.page;
  const run = async (work: () => Promise<string>) => {
    setBusy(true); setError("");
    const no = await work();
    setBusy(false); setError(no);
    return no;
  };
  return (
    <section className="st-card" aria-label="Post recordings">
      <h2 className="st-label">Post recordings</h2>
      {!isAdmin ? <p className="st-hint">Only this church's admins can post recordings to Facebook.</p> : <>
        {page ? <>
          <p>Connected to <b>{page.name}</b></p>
          <p className="st-hint">{api.view?.writer && api.view.writer.state !== "off" ? "After Stop, Post to Facebook opens a draft you can edit." : "After Stop, one tap posts the recording there."}</p>
          {page.expires !== null && <p className="st-hint st-warn">This key stops working on {new Date(page.expires).toLocaleDateString()}. Paste a new one before then.</p>}
          <PostSaved api={api} page={page.name} recording={recording} />
          {api.view?.writer && <WriterPick api={api} writer={api.view.writer} busy={busy} run={run} />}
        </> : <p className="st-hint">After Stop, one tap posts the recording to your Facebook Page.</p>}
        <label htmlFor="rc-pagekey">{page ? "New Page access key" : "Page access key"}</label>
        <input id="rc-pagekey" type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste the access key" />
        <button type="button" className="st-btn st-accent" disabled={busy || !key.trim() || !api.view} onClick={() => void run(() => api.connect(key)).then((no) => { if (!no) setKey(""); })}>{busy ? "Checking…" : page ? "Save new key" : "Connect Page"}</button>
        {page && <button type="button" className="st-btn" disabled={busy} onClick={() => void run(api.disconnect)}>Disconnect Page</button>}
        {(error || api.problem) && <p className="st-hint st-warn" role="alert">{error || api.problem}</p>}
        <p className="st-hint">The key is kept only on this computer. It is never shown again.</p>
      </>}
    </section>
  );
}
