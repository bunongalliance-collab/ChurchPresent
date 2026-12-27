import { useEffect, useState } from "react";
import Remote from "./pages/Remote";

// The phone remote on its own, without the rest of the team app, so a phone that scans the code downloads little.
// Another pairing code is read here; any other page address loads the full app.
const isRemoteHash = (hash: string) => hash.split(":")[0] === "#remote";

export default function RemoteApp() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const onChange = () => { if (isRemoteHash(window.location.hash)) setHash(window.location.hash); else window.location.reload(); };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return <div className="ct-app"><Remote key={hash} /></div>;
}
