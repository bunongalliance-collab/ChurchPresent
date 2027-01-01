import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import NoSleep from "nosleep.js";
import "../index.css";
import Remote from "../pages/Remote";
import LocalPresenter from "./LocalPresenter";

// The page that the church computer's helper gives to phones and other computers on the church's own network, with no
// internet (relay/remote.mjs). One file with everything in it, built by vite.local.config.ts; the screen window hands it
// to the helper. #remote:<code> is the phone remote, #projector:remote:<code> the presenter on another computer, and
// without a code it asks for one. The page comes over plain http, so the browser gives it no offline copy, no
// clipboard and no "keep awake": a small silent video keeps the screen on instead, from the first tap.

const noSleep = new NoSleep();
let awake = false;
document.addEventListener("click", () => {
  if (awake) return;
  awake = true;
  void Promise.resolve(noSleep.enable()).catch(() => { awake = false; });
});
// The browser stops the video in the background: the next tap starts it again
document.addEventListener("visibilitychange", () => { if (document.hidden) { noSleep.disable(); awake = false; } });

const host = window.location.host;

function Local() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  const presenter = /^#projector:remote:([A-Z2-9]{8})$/.exec(hash);
  return <div className="ct-app">{presenter ? <LocalPresenter key={hash} code={presenter[1]} address={host} /> : <Remote key={hash} lan={host} />}</div>;
}

createRoot(document.getElementById("root")!).render(<StrictMode><Local /></StrictMode>);
