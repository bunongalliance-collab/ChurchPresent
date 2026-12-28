// The Live page's parts for posting recordings to Facebook: the rows with progress and status, and the Settings box.
import { useState } from "react";
import { hasBar, percent, postStatus, type Post, type PostsApi } from "../lib/recorder/posts";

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

export function PostRows({ api }: { api: PostsApi }) {
  return <>{api.view?.posts.map((p) => <Row key={p.id} post={p} api={api} />)}</>;
}

export function PostSettings({ api, isAdmin }: { api: PostsApi; isAdmin: boolean }) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const page = api.view?.page;
  const run = async (work: () => Promise<string>) => {
    setBusy(true); setError("");
    const no = await work();
    setBusy(false); setError(no);
    if (!no) setKey("");
  };
  return (
    <section className="st-card" aria-label="Post recordings">
      <h2 className="st-label">Post recordings</h2>
      {!isAdmin ? <p className="st-hint">Only this church's admins can post recordings to Facebook.</p> : <>
        {page ? <>
          <p>Connected to <b>{page.name}</b></p>
          <p className="st-hint">After Stop, one tap posts the recording there.</p>
          {page.expires !== null && <p className="st-hint st-warn">This key stops working on {new Date(page.expires).toLocaleDateString()}. Paste a new one before then.</p>}
        </> : <p className="st-hint">After Stop, one tap posts the recording to your Facebook Page.</p>}
        <label htmlFor="rc-pagekey">{page ? "New Page access key" : "Page access key"}</label>
        <input id="rc-pagekey" type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste the access key" />
        <button type="button" className="st-btn st-accent" disabled={busy || !key.trim() || !api.view} onClick={() => void run(() => api.connect(key))}>{busy ? "Checking…" : page ? "Save new key" : "Connect Page"}</button>
        {page && <button type="button" className="st-btn" disabled={busy} onClick={() => void run(api.disconnect)}>Disconnect Page</button>}
        {(error || api.problem) && <p className="st-hint st-warn" role="alert">{error || api.problem}</p>}
        <p className="st-hint">The key is kept only on this computer. It is never shown again.</p>
      </>}
    </section>
  );
}
