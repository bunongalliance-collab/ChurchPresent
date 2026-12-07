// Phones: when the on-screen keyboard is open in the text box, lift the format bar (and its sheet) so it sits
// right above the keyboard, like an accessory bar. Sets --kb-offset on <html> from visualViewport and the
// class kb-open while it is lifted. Desktop and closed keyboards keep the offset at 0.

const KEYBOARD_MIN = 80; // px: smaller changes (browser toolbars, address bar) are ignored

const isEditor = () => document.activeElement?.getAttribute("contenteditable") === "true";

export function trackKeyboard(): () => void {
  const root = document.documentElement;
  const vv = window.visualViewport;

  const apply = () => {
    let offset = 0;
    if (vv && isEditor()) {
      offset = Math.round(window.innerHeight - vv.height - vv.offsetTop);
    }
    const open = offset > KEYBOARD_MIN;
    root.style.setProperty("--kb-offset", open ? `${offset}px` : "0px");
    root.classList.toggle("kb-open", open);
    // Keep the line being typed above the bar
    if (open && isEditor()) (document.activeElement as HTMLElement).scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  apply();
  vv?.addEventListener("resize", apply);
  vv?.addEventListener("scroll", apply);
  document.addEventListener("focusin", apply);
  document.addEventListener("focusout", apply);
  return () => {
    vv?.removeEventListener("resize", apply);
    vv?.removeEventListener("scroll", apply);
    document.removeEventListener("focusin", apply);
    document.removeEventListener("focusout", apply);
    root.style.removeProperty("--kb-offset");
    root.classList.remove("kb-open");
  };
}
