// Passage focus for the Presenter view (Pastor mode): the run of slides that belong to one passage.
// Passage slides carry the reference in `ref`, on every slide of the passage (lib/servicePresentation.ts).
export interface PassageRun { ref: string; start: number; end: number; count: number; pos: number }

export function passageRunAt(slides: { ref?: string }[], index: number): PassageRun | null {
  const ref = slides[index]?.ref;
  if (!ref) return null;
  let start = index;
  while (start > 0 && slides[start - 1].ref === ref) start--;
  let end = index;
  while (end < slides.length - 1 && slides[end + 1].ref === ref) end++;
  return { ref, start, end, count: end - start + 1, pos: index - start };
}

// Pastor mode is on unless the presenter turned it off on this computer
export const PASTOR_MODE_KEY = "presenterPastorMode";
export function readPastorMode(): boolean {
  try { return localStorage.getItem(PASTOR_MODE_KEY) !== "off"; } catch { return true; }
}
export function writePastorMode(on: boolean) {
  try { localStorage.setItem(PASTOR_MODE_KEY, on ? "on" : "off"); } catch { /* storage blocked */ }
}
