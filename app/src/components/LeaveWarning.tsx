import { useEffect, useRef, useState } from "react";
import { cancelLeave, confirmLeave, getPendingLeave, requestLeave, subscribeLeave } from "../lib/recorder/liveGuard";

// Shown while the Live page is streaming and the person tries to open another page.
// Approved sample: the "Live: leave warning (sample)" artifact.
export default function LeaveWarning() {
  const [href, setHref] = useState<string | null>(getPendingLeave());
  const stayRef = useRef<HTMLButtonElement>(null);

  useEffect(() => subscribeLeave(() => setHref(getPendingLeave())), []);

  // Page links (tabs, menus, the home link) pass through here first while a stream is running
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

  // Keep the stream's page where it is until the person answers; Escape stays
  useEffect(() => {
    if (!href) return;
    stayRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") cancelLeave(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [href]);

  if (!href) return null;

  return (
    <div className="leave-scrim">
      <div className="leave-warn" role="alertdialog" aria-modal="true" aria-labelledby="leave-warn-title" aria-describedby="leave-warn-body">
        <div className="leave-warn-head">
          <span className="leave-warn-icon" aria-hidden="true">!</span>
          <h2 id="leave-warn-title">You are live on Facebook</h2>
        </div>
        <p id="leave-warn-body">Leaving this page will stop the live stream. Viewers will be disconnected and the stream cannot be restarted from here.</p>
        <div className="leave-warn-actions">
          <button ref={stayRef} type="button" className="leave-warn-btn" onClick={() => cancelLeave()}>Stay on this page</button>
          <button type="button" className="leave-warn-btn leave-warn-danger" onClick={() => {
            const to = confirmLeave();
            if (to) window.location.hash = to;
          }}>Stop live and leave</button>
        </div>
      </div>
    </div>
  );
}
