// Text helpers shared by the lower third styles (kept apart so each style file can use them without an import cycle)

// Words wrapped to the frame's width, at most four lines; a longer verse ends with an ellipsis on its last line
export function wrapLines(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && ctx.measureText(next).width > max) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  if (lines.length <= 4) return lines;
  return [...lines.slice(0, 3), fit(ctx, lines.slice(3).join(" "), max)];
}

// Shorten with an ellipsis when the text is wider than the frame allows
export function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

export const ease = (t: number) => 1 - Math.pow(1 - t, 3);
