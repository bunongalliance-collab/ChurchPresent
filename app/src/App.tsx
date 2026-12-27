import { isAuthReturn } from "./lib/facebook";
import { lazy, Suspense, useEffect, useState } from "react";
import LyricsV2 from "./pages/LyricsV2";
import ReadingsV2 from "./pages/ReadingsV2";
import Program from "./pages/Program";
import ServicePresentation from "./pages/ServicePresentation";
import Thumbnail from "./pages/Thumbnail";
import Recorder from "./pages/Recorder";
import LowerThirdOverlay from "./pages/LowerThirdOverlay";
import Projector from "./pages/Projector";
import RemotePresenter from "./pages/RemotePresenter";
import Builder from "./pages/Builder";
import Scripture from "./pages/Scripture";
import Presentations from "./pages/Presentations";
import Notes from "./pages/Notes";
import Prayer from "./pages/Prayer";
import Pastor from "./pages/Pastor";
import Members from "./pages/Members";
import Team from "./pages/Team";
import Home from "./pages/Home";
import Demos from "./pages/Demos";
import Toasts from "./components/Toasts";
import LeaveWarning from "./components/LeaveWarning";

// The phone remote has its own small download (see main.tsx); it is only loaded here when opened from inside the app
const Remote = lazy(() => import("./pages/Remote"));

// Pages in one app, chosen by the address hash:
// "#projector" = projector view, "#builder" = presentation builder, "#scripture" = scripture slides,
// no hash = the home page, anything unknown = the Lyric page.
export default function App() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  // Some pages take extra data after a colon (#builder:<id>), so route on the part before it
  const page = hash.split(":")[0];
  // Back from Facebook sign-in: wait a moment while the sign-in is read and the page's own #route is put back
  const body = isAuthReturn(hash) ? null : hash.startsWith("#projector:remote:") ? <RemotePresenter /> : renderPage(page);
  return <div className="ct-app">{body}<Toasts /><LeaveWarning /></div>;
}

function renderPage(page: string) {
  // The main address is the home page; NauBrah starts at Lyric (#lyrics-v2)
  // The "How it helps" page is the home page; the earlier one stays at #home-old
  if (page === "" || page === "#" || page === "#home" || page === "#home-new") return <Home variant="helps" />;
  if (page === "#home-old") return <Home />;
  if (page === "#demos") return <Demos />;
  if (page === "#lyrics") return <LyricsV2 />;
  if (page === "#projector") return <Projector />;
  if (page === "#remote") return <Suspense fallback={null}><Remote /></Suspense>;
  if (page === "#builder") return <Builder />;
  if (page === "#scripture") return <Scripture />;
  if (page === "#presentations") return <Presentations />;
  if (page === "#notes") return <Notes />;
  if (page === "#prayer") return <Prayer />;
  if (page === "#pastor") return <Pastor />;
  if (page === "#members") return <Members />;
  if (page === "#team") return <Team />;
  if (page === "#lyrics-v2") return <LyricsV2 />;
  if (page === "#readings-v2") return <ReadingsV2 />;
  if (page === "#program") return <Program />;
  if (page === "#service") return <ServicePresentation />;
  if (page === "#thumbnail") return <Thumbnail />;
  if (page === "#recorder") return <Recorder />;
  if (page === "#live") return <Recorder page="live" />;
  if (page === "#lowerthird") return <LowerThirdOverlay />;
  return <LyricsV2 />;
}
