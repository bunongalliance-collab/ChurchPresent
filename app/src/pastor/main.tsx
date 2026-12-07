import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../index.css";
import Pastor from "../pages/Pastor";
import Toasts from "../components/Toasts";
import { startInstallTracking } from "../reader/install";
import { startVisitLogging } from "../lib/visits";

// The Pastor page as its own installable app at /pastor/, separate from the team app.
// The navbar keeps sign-in and the account menu but hides the links to the other pages (ps-app in index.css).
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <div className="ct-app ps-app">
      <Pastor />
      <Toasts />
    </div>
  </StrictMode>,
);

startVisitLogging();

// Counts this device once when this app is installed (shown on the Notes page)
startInstallTracking("pastor");
