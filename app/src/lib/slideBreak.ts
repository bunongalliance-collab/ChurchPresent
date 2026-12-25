// Break+: a manual slide break at the cursor. In Lyric and Readings a blank line starts a new slide,
// and the auto-split still runs on each part; existing blank lines (breaks) are left as they are.
export function breakAt(text: string, at: number): { text: string; caret: number } | { error: string } {
  const before = text.slice(0, at).replace(/\s+$/, "");
  const after = text.slice(at).replace(/^\s+/, "");
  if (!before.trim() || !after.trim()) return { error: "Put the cursor between two lines of the text, then press Break+." };
  const open = ["**", "~~", "__"].some((tok) => before.split(tok).length % 2 === 0);
  if (open) return { error: "Move the cursor out of the bold, italic or underlined text, then press Break+." };
  return { text: `${before}\n\n${after}`, caret: before.length + 2 };
}
