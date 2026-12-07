// Bulleted and numbered lists in the formatted text box.
// A list line starts with a token in the stored text (zero width, like the other markers):
//   {li}  a bulleted item        {ol}  a numbered item
// Numbers are not stored. They are counted from the lines: a run of numbered lines is one list,
// so adding, removing or splitting an item renumbers the rest of that list automatically.
// Everything here works on stored text and marker offsets; no DOM.

export type ListKind = "ul" | "ol";
export const LIST_TOKEN: Record<ListKind, string> = { ul: "{li}", ol: "{ol}" };
const TOKEN_LEN = 4;

export function listKindOf(line: string): ListKind | null {
  if (line.startsWith(LIST_TOKEN.ul)) return "ul";
  if (line.startsWith(LIST_TOKEN.ol)) return "ol";
  return null;
}

const bodyOf = (line: string) => (listKindOf(line) ? line.slice(TOKEN_LEN) : line);

// A line with no visible text (only markers or nothing)
const isBlank = (body: string) => body.replace(/\*\*|~~|__|\{[^}]*\}/g, "").trim() === "";

function lineStartAt(text: string, pos: number): number {
  if (pos <= 0) return 0;
  return text.lastIndexOf("\n", pos - 1) + 1;
}
function lineEndAt(text: string, pos: number): number {
  const i = text.indexOf("\n", pos);
  return i < 0 ? text.length : i;
}

// The lines a selection touches. A selection that ends exactly at a line start does not include that line.
function linesIn(text: string, start: number, end: number): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  const last = end > start && text[end - 1] === "\n" ? end - 1 : end;
  let s = lineStartAt(text, start);
  for (;;) {
    const e = lineEndAt(text, s);
    out.push({ start: s, end: e });
    if (e >= last || e >= text.length) break;
    s = e + 1;
  }
  return out;
}

// The list kind of the lines at a selection, or null when there is no list or the kinds are mixed
export function activeListAt(text: string, start: number, end: number): ListKind | null {
  const kinds = linesIn(text, start, end).map((l) => listKindOf(text.slice(l.start, l.end)));
  return kinds[0] && kinds.every((k) => k === kinds[0]) ? kinds[0] : null;
}

// Turns the lines at a selection into a list of this kind, or back into paragraphs when they already are that list.
// A list of the other kind is converted directly (never nested).
export function toggleList(text: string, start: number, end: number, kind: ListKind): { text: string; start: number; end: number } {
  const lines = linesIn(text, start, end).map((l) => {
    const line = text.slice(l.start, l.end);
    return { ...l, oldTok: line.length - bodyOf(line).length, body: bodyOf(line) };
  });
  const allKind = lines.every((l) => listKindOf(text.slice(l.start, l.end)) === kind);
  const next = lines.map((l) => ({ ...l, newTok: allKind ? 0 : TOKEN_LEN, out: (allKind ? "" : LIST_TOKEN[kind]) + l.body }));
  const first = next[0], lastLine = next[next.length - 1];
  const result = text.slice(0, first.start) + next.map((l) => l.out).join("\n") + text.slice(lastLine.end);

  // Positions move with the tokens. A position inside a line's old token goes to just after it.
  const mapPos = (p: number) => {
    let delta = 0;
    for (const l of next) {
      if (p < l.start) break;
      if (p <= l.end) {
        const q = Math.max(p, l.start + l.oldTok);
        return q + delta + (l.newTok - l.oldTok);
      }
      delta += l.newTok - l.oldTok;
    }
    return p + delta;
  };
  return { text: result, start: mapPos(start), end: mapPos(end) };
}

// Enter inside a list line. Returns null when the caret is not in a list (the browser handles the key).
// Enter on an empty item turns it back into a paragraph. Otherwise it starts a new item of the same kind,
// and text after the caret moves onto the new item.
export function enterInList(text: string, start: number, end: number): { text: string; start: number; end: number } | null {
  let t = text, s = start;
  if (end > start) t = text.slice(0, start) + text.slice(end); // a selection is replaced by the line break
  const ln = lineStartAt(t, s), le = lineEndAt(t, s);
  const line = t.slice(ln, le);
  const kind = listKindOf(line);
  if (!kind) return null;
  const body = line.slice(TOKEN_LEN);
  if (isBlank(body)) {
    return { text: t.slice(0, ln) + body + t.slice(le), start: ln, end: ln };
  }
  const at = Math.max(s, ln + TOKEN_LEN);
  const caret = at + 1 + TOKEN_LEN;
  return { text: t.slice(0, at) + "\n" + LIST_TOKEN[kind] + t.slice(at), start: caret, end: caret };
}

// Backspace at the start of a list item removes the list and leaves a paragraph. Null in every other case.
export function backspaceInList(text: string, start: number, end: number): { text: string; start: number; end: number } | null {
  if (end !== start) return null;
  const ln = lineStartAt(text, start), le = lineEndAt(text, start);
  const line = text.slice(ln, le);
  if (!listKindOf(line)) return null;
  if (start > ln + TOKEN_LEN) return null;
  return { text: text.slice(0, ln) + line.slice(TOKEN_LEN) + text.slice(le), start: ln, end: ln };
}

// Typing "- " or "* " (bullet) or "1. " (numbered) at the start of a paragraph line starts a list.
// Called after each typed change, with the caret at `pos`. Null when nothing was typed to start a list.
export function markdownShortcut(text: string, pos: number): { text: string; start: number; end: number } | null {
  const ln = lineStartAt(text, pos);
  const line = text.slice(ln, lineEndAt(text, pos));
  if (listKindOf(line)) return null;
  const before = text.slice(ln, pos);
  // contenteditable can turn the typed space into a no-break space, so both count
  const m = /^(?:[-*]|(\d{1,3})\.)[ \u00a0]$/.exec(before);
  if (!m) return null;
  const kind: ListKind = m[1] ? "ol" : "ul";
  const caret = ln + TOKEN_LEN;
  return { text: text.slice(0, ln) + LIST_TOKEN[kind] + text.slice(pos), start: caret, end: caret };
}

// The number of each line: 1, 2, 3... for numbered lines (restarting after any other line), 0 for the rest
export function listNumbers(lines: string[]): number[] {
  let n = 0;
  return lines.map((l) => {
    if (listKindOf(l) === "ol") { n += 1; return n; }
    n = 0;
    return 0;
  });
}

// Plain text for the slides: bullets become "• " and numbers become "1. " in front of each item
export function expandLists(text: string): string {
  const lines = text.split("\n");
  const nums = listNumbers(lines);
  return lines.map((line, i) => {
    const kind = listKindOf(line);
    if (!kind) return line;
    return (kind === "ul" ? "• " : `${nums[i]}. `) + line.slice(TOKEN_LEN);
  }).join("\n");
}
