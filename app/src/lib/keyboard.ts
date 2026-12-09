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

const layoutHeight = () => document.documentElement.clientHeight || window.innerHeight;

export function trackKeyboard(): () => void {
  const root = document.documentElement;
  const vv = window.visualViewport;

  let wasOpen = false;
  // The column rows (.lv2-grid) keep their sideways position while the keyboard is up, unless the person swipes them
  let rowLefts: [HTMLElement, number][] = [];
  let swipedAt = 0;
  const onTouch = (e: TouchEvent) => { if ((e.target as Element | null)?.closest?.(".lv2-grid")) swipedAt = Date.now(); };
  // Only scroll the line being typed into view when the keyboard opens or the box is focused,
  // not on every viewport change (that scrolling made the sheet jitter)
  const apply = (scroll = false) => {
    let offset = 0;
    // Still lifted while focus is on the format bar or its sheet (a tap there moves focus off the text box)
    const inFormat = !!(document.activeElement as HTMLElement | null)?.closest?.(".fc-bar, .fc-sheet");
    if (vv && (isEditor() || inFormat)) {
      // Layout height (not innerHeight, which some phones shrink with the keyboard too) minus the visible part
      offset = Math.round(layoutHeight() - vv.height - vv.offsetTop);
    }
    const open = offset > KEYBOARD_MIN;
    root.style.setProperty("--kb-offset", open ? `${offset}px` : "0px");
    root.classList.toggle("kb-open", open);
    // The format bar centres itself in the part of the screen above the keyboard
    if (vv && open) root.style.setProperty("--kb-mid", `${Math.round(vv.offsetTop + vv.height / 2)}px`);
    else root.style.removeProperty("--kb-mid");
    // Remember the column rows' sideways position when the keyboard opens; put them back if they moved
    if (open && !wasOpen) rowLefts = Array.from(document.querySelectorAll<HTMLElement>(".lv2-grid")).map((r) => [r, r.scrollLeft]);
    if (!open) rowLefts = [];
    if (open && Date.now() - swipedAt > 800) for (const [r, x] of rowLefts) if (r.isConnected && r.scrollLeft !== x) r.scrollLeft = x;
    // Scroll only when the line being typed is actually under the keyboard (or off the top), and do it at once:
    // no smooth glide, so the page settles instead of drifting
    if (open && isEditor() && (scroll || !wasOpen)) {
      const el = document.activeElement as HTMLElement;
      const r = el.getBoundingClientRect();
      const visibleBottom = layoutHeight() - offset;
      if (r.bottom > visibleBottom - 16 || r.top < 0) {
        // Remember the sideways position of every scrolling row (the columns), so scrolling the text box
        // into view does not move the column row
        const sideways: [HTMLElement, number][] = [];
        for (let n = el.parentElement; n; n = n.parentElement) {
          if (n.scrollWidth > n.clientWidth) sideways.push([n, n.scrollLeft]);
        }
        el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "auto" });
        for (const [n, x] of sideways) if (n.scrollLeft !== x) n.scrollLeft = x;
      }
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
  document.addEventListener("touchstart", onTouch, { passive: true });
  return () => {
    document.removeEventListener("touchstart", onTouch);
    root.style.removeProperty("--kb-mid");
    vv?.removeEventListener("resize", onResize);
    vv?.removeEventListener("scroll", onResize);
    document.removeEventListener("focusin", onFocus);
    document.removeEventListener("focusout", onResize);
    root.style.removeProperty("--kb-offset");
    root.classList.remove("kb-open");
  };
}
