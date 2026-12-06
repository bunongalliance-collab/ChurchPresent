import { useId, useState } from "react";
import { useLang } from "../lib/i18n";
import { NOT_CONNECTED, supabase } from "../lib/supabase";
import { FB_PAGE_POSTING, chooseFbPage, connectFacebook, disconnectFacebook, openFacebookShareBox, postToFbPage, signInWithFacebook, useFacebook } from "../lib/facebook";

// Post a verse straight to the person's Facebook Page. Used by the Bible reader (a panel) and the Scripture page (a
// dialog). btn / pri: the host page's button classes. message: the words to post (editable here). link: added to the
// post (unless postLink is false) and used by Facebook's share box for people who manage no Page.
export default function FacebookPost({ uid, message: start, link, postLink = true, btn, pri, onPosted, onCancel }: {
  uid: string | null; message: string; link: string; postLink?: boolean; btn: string; pri: string;
  onPosted: (page: string, url: string) => void; onCancel: () => void;
}) {
  const { t } = useLang();
  const id = useId();
  const fb = useFacebook(uid);
  const [message, setMessage] = useState(start);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (!supabase) return <p className="fbp-msg" role="alert">{NOT_CONNECTED}</p>;

  const go = async (fn: () => Promise<string | null>) => { setMsg(null); const e = await fn(); if (e) setMsg(t(e)); };
  const shareBox = async () => {
    const copied = await openFacebookShareBox(message, link);
    setMsg(copied ? t("The verse is copied. Paste it into your Facebook post.") : t("Facebook opened. Type or paste the verse into your post."));
  };
  const fallback = <button type="button" className={btn} onClick={() => void shareBox()}>{t("Use Facebook’s share box instead")}</button>;
  const foot = msg && <p className="fbp-msg" role="status">{msg}</p>;

  // Page posting is off (lib/facebook.ts): the verse is copied and Facebook's share box opens
  if (!FB_PAGE_POSTING) return (
    <div className="fbp">
      <label className="fbp-k" htmlFor={`${id}-text`}>{t("Post")}</label>
      <textarea id={`${id}-text`} value={message} rows={6} maxLength={5000} onChange={(e) => setMessage(e.target.value)} />
      <p className="fbp-hint">{t("The verse is copied and Facebook opens. Paste it into your post.")}</p>
      <div className="fbp-acts">
        <button type="button" className={btn} onClick={onCancel}>{t("Cancel")}</button>
        <button type="button" className={`${pri} fbp-fb`} disabled={!message.trim()} onClick={() => void shareBox()}><FbMark />{t("Share to Facebook")}</button>
      </div>
      {foot}
    </div>
  );

  if (!uid) return (
    <div className="fbp">
      <p>{t("Sign in with Facebook to post this verse to your church’s Facebook Page, straight from here.")}</p>
      <div className="fbp-acts">
        <button type="button" className={`${pri} fbp-fb`} onClick={() => void go(signInWithFacebook)}><FbMark />{t("Continue with Facebook")}</button>
        {fallback}
      </div>
      {foot}
    </div>
  );

  const { state, loading, error, missing } = fb;
  if (!state && (loading || !error)) return <p className="fbp-msg" role="status">{t("Loading your Facebook Pages…")}</p>;

  const reconnect = (
    <button type="button" className={`${pri} fbp-fb`} onClick={() => void go(connectFacebook)}><FbMark />{t("Connect Facebook")}</button>
  );

  if (error && error.code !== "reconnect" && !state) return (
    <div className="fbp">
      <p className="fbp-msg" role="alert">{t(error.error)}</p>
      <div className="fbp-acts"><button type="button" className={btn} onClick={() => void fb.refresh()}>{t("Try again")}</button>{fallback}</div>
      {foot}
    </div>
  );

  if (!state?.connected || error?.code === "reconnect") return (
    <div className="fbp">
      <p>{error?.code === "reconnect" ? t("Facebook needs you to sign in again.") : t("Connect Facebook to post to a Page you manage. You only do this once.")}</p>
      <div className="fbp-acts">{reconnect}{fallback}</div>
      {foot}
    </div>
  );

  if (!state.pages.length) return (
    <div className="fbp">
      <p>{missing.length
        ? t("Facebook didn’t give permission to see your Pages. Connect again and allow the Page permissions.")
        : t("Your Facebook account doesn’t manage a Page. Only a Page’s admins and editors can post to it from here.")}</p>
      <div className="fbp-acts">{reconnect}{fallback}</div>
      {foot}
    </div>
  );

  const page = state.pages.find((p) => p.id === state.selected) ?? null;
  const pick = async (pageId: string) => { setBusy(true); const r = await chooseFbPage(pageId); setBusy(false); if (!r.ok) setMsg(t(r.error)); };
  const submit = async () => {
    if (!page || busy) return;
    setBusy(true); setMsg(null);
    const r = await postToFbPage(message, postLink ? link : undefined);
    setBusy(false);
    if (r.ok) onPosted(r.data.page, r.data.url);
    else if (r.code === "reconnect") void fb.refresh();
    else setMsg(t(r.error));
  };
  const forget = async () => { setBusy(true); const r = await disconnectFacebook(); setBusy(false); if (!r.ok) setMsg(t(r.error)); };

  return (
    <form className="fbp" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <label className="fbp-k" htmlFor={`${id}-page`}>{t("Facebook Page")}</label>
      <select id={`${id}-page`} value={page?.id ?? ""} disabled={busy} onChange={(e) => void pick(e.target.value)}>
        {!page && <option value="">{t("Choose a Page")}</option>}
        {state.pages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <label className="fbp-k" htmlFor={`${id}-text`}>{t("Post")}</label>
      <textarea id={`${id}-text`} value={message} rows={6} maxLength={5000} onChange={(e) => setMessage(e.target.value)} />
      <p className="fbp-hint">{t("Posts right away as the Page. Everyone who can see the Page sees it.")}</p>
      <div className="fbp-acts">
        <button type="button" className={btn} onClick={onCancel}>{t("Cancel")}</button>
        <button type="submit" className={`${pri} fbp-fb`} disabled={busy || !page || !message.trim()}>
          <FbMark />{busy ? t("Posting…") : page ? t("Post to {page}", { page: page.name }) : t("Post")}
        </button>
      </div>
      <p className="fbp-hint">
        <button type="button" className="fbp-link" onClick={() => void go(connectFacebook)}>{t("Find Pages again")}</button>
        {" · "}
        <button type="button" className="fbp-link" onClick={() => void forget()}>{t("Disconnect Facebook")}</button>
      </p>
      {foot}
    </form>
  );
}

// The Facebook "f", in the button's text colour
export function FbMark() {
  return (
    <svg className="fbp-mark" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7.1V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v2.9h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z" />
    </svg>
  );
}
