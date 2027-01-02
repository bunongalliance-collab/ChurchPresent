import { useEffect, useRef, useState } from "react";
import { cancelLeave, confirmLeave, getPendingLeave, requestLeave, runningNow, subscribeLeave, type Running } from "../lib/recorder/liveGuard";

// Shown while the Live page is streaming or recording and the person tries to open another page.
// Approved sample: the "Live: leave warning (sample)" artifact.
const WORDS: Record<Running, { title: string; body: string; leave: string }> = {
  live: { title: "You are live on Facebook", leave: "Stop live and leave",
    body: "Leaving this page will stop the live stream. Viewers will be disconnected and the stream cannot be restarted from here." },
  recording: { title: "You are recording", leave: "Stop recording and leave",
    body: "Leaving this page will stop the recording. The video up to now is saved. Keep the app open until it says the video is saved." },
  both: { title: "You are live and recording", leave: "Stop both and leave",
    body: "Leaving this page will stop the live stream and the recording. Viewers will be disconnected. The video up to now is saved. Keep the app open until it says the video is saved." },
};
export default function LeaveWarning() {
  const [href, setHref] = useState<string | null>(getPendingLeave());
  const stayRef = useRef<HTMLButtonElement>(null);
  const leaveRef = useRef<HTMLButtonElement>(null);

  useEffect(() => subscribeLeave(() => setHref(getPendingLeave())), []);

  // Page links (tabs, menus, the home link) pass through here first while a stream or a recording is running
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href^='#']") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank") return;
      const next = a.getAttribute("href") ?? "";
      if (next === window.location.hash) return;
      if (requestLeave(next)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  // Keep the page where it is until the person answers; Escape stays
  useEffect(() => {
    if (!href) return;
    const from = document.activeElement as HTMLElement | null;
    stayRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { cancelLeave(); return; }
      if (e.key !== "Tab") return;
      e.preventDefault();   // Tab goes between the two answers, never to the page behind
      (document.activeElement === stayRef.current ? leaveRef : stayRef).current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); from?.focus?.(); };
  }, [href]);

  if (!href) return null;
  const words = WORDS[runningNow()];

  return (
    <div className="leave-scrim">
      <div className="leave-warn" role="alertdialog" aria-modal="true" aria-labelledby="leave-warn-title" aria-describedby="leave-warn-body">
        <div className="leave-warn-head">
          <span className="leave-warn-icon" aria-hidden="true">!</span>
          <h2 id="leave-warn-title">{words.title}</h2>
        </div>
        <p id="leave-warn-body">{words.body}</p>
        <div className="leave-warn-actions">
          <button ref={stayRef} type="button" className="leave-warn-btn" onClick={() => cancelLeave()}>Stay on this page</button>
          <button ref={leaveRef} type="button" className="leave-warn-btn leave-warn-danger" onClick={() => {
            const to = confirmLeave();
            if (to) window.location.hash = to;
          }}>{words.leave}</button>
        </div>
      </div>
    </div>
  );
}
