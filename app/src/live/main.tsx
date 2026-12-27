import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../index.css";
import Recorder from "../pages/Recorder";
import Toasts from "../components/Toasts";
import LeaveWarning from "../components/LeaveWarning";
import { startAuthSync } from "../lib/authSync";
import { startFacebookReturn } from "../lib/facebook";
import { startInstallTracking } from "../reader/install";
import { startVisitLogging } from "../lib/visits";

// NauBrah Live: the Live page as its own installable app at /live/, separate from the team app.
// Same sign-in as the other apps on this site: restore the saved session and sign out here when it is cleared elsewhere
startAuthSync();
// Back from Facebook sign-in: hand the Facebook token to the server
startFacebookReturn();
// Links to the team app's pages (Team, prayer requests, programs) open in the full app; Live stays open here
document.addEventListener("click", (e) => {
  const a = (e.target as Element | null)?.closest?.("a[href^='#']");
  if (!a) return;
  e.preventDefault();
  window.open("/" + a.getAttribute("href"), "_blank", "noopener");
}, true);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <div className="ct-app">
      <Recorder page="live" />
      <Toasts />
      <LeaveWarning />
    </div>
  </StrictMode>,
);

startVisitLogging();

// Counts this device once when this app is installed (shown on the Notes page)
startInstallTracking("live");
