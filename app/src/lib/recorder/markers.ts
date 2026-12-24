// Markers for a recording: a time (seconds from the start of the recording) and what was on screen then.
// Markers come from two places: the operator's "Add marker" button (manual), and each change of the
// lower third's name and title while recording (caption). The list is saved as a JSON file on Stop.

export type MarkerKind = "manual" | "caption";
export interface Marker { sec: number; kind: MarkerKind; title: string; subtitle: string }

export interface CaptionText { title: string; subtitle: string }

// A caption marker when the lower third's text changed (or appeared/disappeared). Null when nothing changed.
export function captionMarker(prev: CaptionText | null, next: CaptionText | null, sec: number): Marker | null {
  const same = (prev?.title ?? "") === (next?.title ?? "") && (prev?.subtitle ?? "") === (next?.subtitle ?? "");
  if (same) return null;
  return { sec: round(sec), kind: "caption", title: next?.title ?? "", subtitle: next?.subtitle ?? "" };
}

export function manualMarker(sec: number, current: CaptionText | null): Marker {
  return { sec: round(sec), kind: "manual", title: current?.title ?? "", subtitle: current?.subtitle ?? "" };
}

// The JSON file: the recording's name, when it started, and the markers in time order.
export function markersJson(file: string, startedAt: Date, markers: Marker[]): string {
  const ordered = markers.slice().sort((a, b) => a.sec - b.sec);
  return JSON.stringify({ file, startedAt: startedAt.toISOString(), markers: ordered }, null, 2);
}

const round = (n: number) => Math.max(0, Math.round(n * 10) / 10);

// Saving a text file or a picture as a download (the same way the Recorder saves a recording without the save dialog)
export function saveFile(name: string, href: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function saveText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  saveFile(name, url);
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
