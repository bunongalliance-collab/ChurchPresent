// The keys, clicker buttons and scroll wheel that move the slides. Shared by the screen window, the presenter and the
// presenter on another computer, so the shortcut keys listed in the presenter work on all of them.
export const KEY_COMMANDS: Record<string, string> = {
  ArrowRight: "next", ArrowDown: "next", PageDown: "next", " ": "next", Enter: "next",
  ArrowLeft: "prev", ArrowUp: "prev", PageUp: "prev", Backspace: "prev",
  Home: "first", End: "last", b: "blackout", B: "blackout", ".": "blackout", w: "waiting", W: "waiting", l: "logo", L: "logo", c: "clear", C: "clear",
};

// Calls `send` with each command. Returns the function that stops listening.
export function listenSlideInput(send: (cmd: string) => void): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;   // Ctrl+C copies; it does not clear the text on the screen
    const cmd = KEY_COMMANDS[e.key];
    if (!cmd) return;
    e.preventDefault();
    send(cmd);
  };
  // Scroll wheel: down for the next slide, up for the previous one. One step per gesture, so a
  // trackpad's long swipe does not run through many slides. Lists in the presenter still scroll.
  let wheelAt = 0;
  const onWheel = (e: WheelEvent) => {
    if (Math.abs(e.deltaY) < 4 || (e.target as HTMLElement | null)?.closest(".prv-side, .prv-thumbs-wrap")) return;
    const t = Date.now();
    if (t - wheelAt < 600) return;
    wheelAt = t;
    send(e.deltaY > 0 ? "next" : "prev");
  };
  document.addEventListener("keydown", onKey);
  window.addEventListener("wheel", onWheel, { passive: true });
  return () => { document.removeEventListener("keydown", onKey); window.removeEventListener("wheel", onWheel); };
}
