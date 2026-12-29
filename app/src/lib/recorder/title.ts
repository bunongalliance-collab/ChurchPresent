// The sermon title typed on the Recorder. It names the recording on this computer; it is not sent to Facebook
// (the stream key cannot set a post title).
export const TITLE_KEY = "recorderTitle";
export const TITLE_MAX = 120;

export function readTitle(): string {
  try { return localStorage.getItem(TITLE_KEY) ?? ""; } catch { return ""; }
}

export function writeTitle(value: string): void {
  try { localStorage.setItem(TITLE_KEY, value); } catch { /* storage blocked: the title just isn't remembered */ }
}

// Removes characters that cannot be in a file name and keeps it a sensible length
export function cleanTitle(title: string): string {
  return title.replace(/[\\/:*?"<>|\r\n\t]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

// "Service 2026-12-13 11-00-05.webm" becomes "Faith in the storm - Service 2026-12-13 11-00-05.webm" when a title is set
export function titledFileName(base: string, title: string): string {
  const t = cleanTitle(title);
  return t ? `${t} - ${base}` : base;
}

// A post's title from a saved recording's name: without the ending and the start time ("... 2026-12-13 11-00-05.mp4").
// A number the browser added to a second download, " (1)", goes with the time.
export function titleFromFile(name: string): string {
  return name.replace(/\.[^.]+$/, "").replace(/(\d{4}-\d{2}-\d{2}) \d{2}-\d{2}(-\d{2})?( \(\d+\))?$/, "$1");
}
