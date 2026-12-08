// Phones: when the on-screen keyboard is open in the text box, lift the format bar (and its sheet) so it sits
// right above the keyboard, like an accessory bar. Sets --kb-offset on <html> from visualViewport and the
// class kb-open while it is lifted. Desktop and closed keyboards keep the offset at 0.

const KEYBOARD_MIN = 80; // px: smaller changes (browser toolbars, address bar) are ignored

// Any field that opens the keyboard: the rich-text box, the lyric textarea, or a text input
// (search, titles). Read-only, checkbox, button and similar inputs do not open the keyboard.
const TEXT_INPUTS = new Set(["", "text", "search", "email", "url", "tel", "number", "password"]);
const isEditor = () => {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  if (el.getAttribute("contenteditable") === "true") return true;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) return TEXT_INPUTS.has(el.type) && !el.readOnly && !el.disabled;
  return false;
};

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
    // Scroll only when the line being typed is actually under the keyboard (or off the top), and do it at once:
    // no smooth glide, so the page settles instead of drifting
    if (open && isEditor() && (scroll || !wasOpen)) {
      const el = document.activeElement as HTMLElement;
      const r = el.getBoundingClientRect();
      const visibleBottom = window.innerHeight - offset;
      if (r.bottom > visibleBottom - 16 || r.top < 0) el.scrollIntoView({ block: "nearest", behavior: "auto" });
    }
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
