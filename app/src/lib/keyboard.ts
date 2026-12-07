// Phones: when the on-screen keyboard is open in the text box, lift the format bar (and its sheet) so it sits
// right above the keyboard, like an accessory bar. Sets --kb-offset on <html> from visualViewport and the
// class kb-open while it is lifted. Desktop and closed keyboards keep the offset at 0.

const KEYBOARD_MIN = 80; // px: smaller changes (browser toolbars, address bar) are ignored

const isEditor = () => document.activeElement?.getAttribute("contenteditable") === "true";

export function trackKeyboard(): () => void {
  const root = document.documentElement;
  const vv = window.visualViewport;

  let wasOpen = false;
  // Only scroll the line being typed into view when the keyboard opens or the box is focused,
  // not on every viewport change (that scrolling made the sheet jitter)
  const apply = (scroll = false) => {
    let offset = 0;
    if (vv && isEditor()) {
      offset = Math.round(window.innerHeight - vv.height - vv.offsetTop);
    }
    const open = offset > KEYBOARD_MIN;
    root.style.setProperty("--kb-offset", open ? `${offset}px` : "0px");
    root.classList.toggle("kb-open", open);
    if (open && isEditor() && (scroll || !wasOpen)) (document.activeElement as HTMLElement).scrollIntoView({ block: "nearest", behavior: "smooth" });
    wasOpen = open;
  };

  apply();
  const onResize = () => apply();
  const onFocus = () => apply(true);
  vv?.addEventListener("resize", onResize);
  vv?.addEventListener("scroll", onResize);
  document.addEventListener("focusin", onFocus);
  document.addEventListener("focusout", onResize);
  return () => {
    vv?.removeEventListener("resize", onResize);
    vv?.removeEventListener("scroll", onResize);
    document.removeEventListener("focusin", onFocus);
    document.removeEventListener("focusout", onResize);
    root.style.removeProperty("--kb-offset");
    root.classList.remove("kb-open");
  };
}
