// A Return typed in a lyric, reading or passage is a real new line on the slide. Line breaks that were pasted, fetched
// or saved before this existed are not: those lines flow together. The stored text tells them apart with an invisible
// mark at the start of a typed line. The mark counts as white space, so code that trims or splits a line (older
// installed copies of the app too) ignores it, and a line with only the mark is still a blank line.
// The text box never holds marks: it shows cleanLines(text), and keepLines puts them back after an edit.
export const HARD = "\uFEFF";
const HARD_RE = /\uFEFF/g;
// Formatting and list markers take no part in finding what changed
const FORMAT_RE = /\*\*|~~|__|\{#[0-9a-fA-F]{6}\}|\{\/\}|\{h#[0-9a-fA-F]{6}\}|\{\/h\}|\{\/?[vn]\}|\{li\}|\{ol\}/g;

export const cleanLines = (text: string) => text.replace(HARD_RE, "");
export const isHard = (line: string) => line.startsWith(HARD);
const isList = (line: string) => line.startsWith("{li}") || line.startsWith("{ol}");

// Puts the marks of `before` (stored text) back on `after` (the box after one edit), and marks a typed Return.
export function keepLines(before: string, after: string): string {
  const next = cleanLines(after);
  const old = cleanLines(before).replace(FORMAT_RE, "");
  const now = next.replace(FORMAT_RE, "");
  const hardOld = before.split("\n").map(isHard); // by line; line k starts after line break k
  // The part that changed: old[p, oldEnd) became now[p, nowEnd)
  const max = Math.min(old.length, now.length);
  let p = 0;
  while (p < max && old[p] === now[p]) p++;
  let s = 0;
  while (s < max - p && old[old.length - 1 - s] === now[now.length - 1 - s]) s++;
  const cut = old.slice(p, old.length - s);
  const put = now.slice(p, now.length - s);
  const breaks = (t: string) => t.split("\n").length - 1;
  const above = breaks(old.slice(0, p));
  const shift = breaks(put) - breaks(cut);
  // Return: one line break and nothing else (the browser may change the space beside it)
  const typed = breaks(put) === 1 && !put.trim();
  const lines = next.split("\n");
  // Taking out only the empty line between two lines leaves them on one slide, each on its own line
  const closedGap = !put.trim() && !breaks(put) && !cut.trim() && breaks(cut) > 0;
  const seam = !closedGap ? -1 : now[p - 1] === "\n" ? above : now[p] === "\n" ? above + 1 : -1;
  return lines.map((line, k) => {
    if (!k || isList(line)) return line; // list items keep flowing as they always have
    const hard = k <= above ? hardOld[k] : k <= above + breaks(put) ? typed : hardOld[k - shift];
    const joined = k === seam && !!line.trim() && !!lines[k - 1].trim();
    return hard || joined ? HARD + line : line;
  }).join("\n");
}

// The lines the Keep lines button works on: those that follow another line of the same verse. The first line of a verse
// already starts a slide, list items keep flowing, and a line under a label (isLabel) has nothing to join.
const joins = (lines: string[], k: number, isLabel: (line: string) => boolean) =>
  k > 0 && !!lines[k].trim() && !!lines[k - 1].trim() && !isList(lines[k]) && !isLabel(cleanLines(lines[k])) && !isLabel(cleanLines(lines[k - 1]));

// "none": no line to keep. "on": every one starts its own line on the slide. "off": at least one still flows.
export function keptState(text: string, isLabel: (line: string) => boolean = () => false): "none" | "on" | "off" {
  const lines = text.split("\n");
  const at = lines.map((_, k) => k).filter((k) => joins(lines, k, isLabel));
  return !at.length ? "none" : at.every((k) => isHard(lines[k])) ? "on" : "off";
}
export const keepAll = (text: string, isLabel: (line: string) => boolean = () => false) =>
  text.split("\n").map((line, k, lines) => (joins(lines, k, isLabel) && !isHard(line) ? HARD + line : line)).join("\n");

// Edits to one text box. Undo and redo go back to the marks the text had at that point.
export class LineKeeper {
  private seen = new Map<string, string>();
  private pressed: { before: string; kept: string } | null = null;
  // The Keep lines button. Off again puts back the marks from before the press; once the text has changed, all lines flow.
  toggle(text: string, isLabel?: (line: string) => boolean): string {
    let out: string;
    if (keptState(text, isLabel) === "on") out = this.pressed?.kept === text ? this.pressed.before : cleanLines(text);
    else { out = keepAll(text, isLabel); this.pressed = { before: text, kept: out }; }
    this.seen.set(cleanLines(out), out);   // undoing a later edit comes back to this choice
    return out;
  }
  edit(before: string, after: string, undo = false): string {
    const out = (undo && this.seen.get(cleanLines(after))) || keepLines(before, after);
    for (const t of [before, out]) {
      const key = cleanLines(t);
      this.seen.delete(key);
      this.seen.set(key, t);
    }
    while (this.seen.size > 300) this.seen.delete(this.seen.keys().next().value as string);
    return out;
  }
}

// The words of a group of lines, for layoutPassage: the first word of a typed line carries the mark
export const flowWords = (lines: string[]): string[] =>
  lines.flatMap((line, i) => {
    const words = line.split(/\s+/).filter(Boolean);
    if (i && isHard(line) && words.length) words[0] = HARD + words[0];
    return words;
  });
