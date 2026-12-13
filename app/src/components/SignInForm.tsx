import { useId, useState } from "react";
import { NOT_CONNECTED, supabase } from "../lib/supabase";
import { signUpNameData } from "../lib/displayName";
import { FB_LOGIN_ENABLED, signInWithFacebook } from "../lib/facebook";
import { FbMark } from "./FacebookPost";

// Email + password sign-in (and Create account). Used in the navbar (pop-up and phone menu) and on the Team page.
export default function SignInForm({ onDone, className = "" }: { onDone?: () => void; className?: string }) {
  const id = useId();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  // false = sign in (no name asked); true = create account (name asked, saved as the display name)
  const [creating, setCreating] = useState(false);

  async function auth(kind: "in" | "up") {
    if (!supabase || busy) return;
    if (kind === "up" && !name.trim()) { setMsg("Enter your name. It is shown in the app."); return; }
    if (!email.trim() || pass.length < 6) { setMsg("Enter an email and a password of 6+ characters."); return; }
    setBusy(true);
    const creds = { email: email.trim(), password: pass };
    const { data, error } = kind === "up"
      ? await supabase.auth.signUp({ ...creds, options: { data: signUpNameData(name) } })
      : await supabase.auth.signInWithPassword(creds);
    setBusy(false);
    if (error) { setMsg(error.message); return; }
    if (kind === "up" && !data.session) { setMsg("Account created. Check your email to confirm, then sign in."); return; }
    setPass(""); setName(""); setMsg(""); setCreating(false); onDone?.();
  }

  if (!supabase) return <p className={`tn-msg ${className}`} role="alert">{NOT_CONNECTED}</p>;

  return (
    <form className={`tn-signin ${className}`} onSubmit={(e) => { e.preventDefault(); void auth(creating ? "up" : "in"); }}>
      {creating && (
        <>
          <label className="tn-sr" htmlFor={`${id}-name`}>Your name</label>
          <input id={`${id}-name`} type="text" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </>
      )}
      <label className="tn-sr" htmlFor={`${id}-email`}>Email</label>
      <input id={`${id}-email`} type="email" inputMode="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoCapitalize="none" />
      <label className="tn-sr" htmlFor={`${id}-pass`}>Password</label>
      <input id={`${id}-pass`} type="password" placeholder="Password (6+ characters)" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete={creating ? "new-password" : "current-password"} />
      <div className="tn-signin-acts">
        <button type="submit" className="pri" disabled={busy}>
          {busy ? (creating ? "Creating…" : "Signing in…") : (creating ? "Create account" : "Sign in")}
        </button>
        {creating
          ? <button type="button" disabled={busy} onClick={() => { setCreating(false); setMsg(""); }}>Back to sign in</button>
          : <button type="button" disabled={busy} onClick={() => { setCreating(true); setMsg(""); }}>Create account</button>}
      </div>
      {!creating && FB_LOGIN_ENABLED && (
        <button type="button" className="tn-fb fbp-fb" disabled={busy} onClick={() => { void signInWithFacebook().then((e) => { if (e) setMsg(e); }); }}>
          <FbMark />Continue with Facebook
        </button>
      )}
      {msg && <p className="tn-msg" role="alert">{msg}</p>}
    </form>
  );
}
