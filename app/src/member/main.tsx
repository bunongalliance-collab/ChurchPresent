import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/alegreya/700.css";
import "@fontsource/alegreya-sans/400.css";
import "@fontsource/alegreya-sans/500.css";
import "@fontsource/alegreya-sans/700.css";
import "../reader/reader.css";
import "./member.css";
import MemberInfo from "./MemberInfo";

// The member form (/member/#CODE), opened from a church's QR code. Its own small page, without the team app's styles or
// offline copy, because a whole congregation may open it at once on the church's Wi-Fi. No sign-in.
const code = () => window.location.hash.slice(1).toUpperCase();
window.addEventListener("hashchange", () => window.location.reload());   // another church's code in the same tab

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MemberInfo code={code()} />
  </StrictMode>,
);
