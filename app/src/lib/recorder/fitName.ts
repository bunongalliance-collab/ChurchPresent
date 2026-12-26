// Fits a church name into the space a video screen has for it. A name that fits on one line at its normal size is left
// as it is. A longer one goes on two (or more) even lines, and only then gets smaller. No word is cut or left out.
export interface FittedName { lines: string[]; px: number }

// The split into n lines whose widest line is narrowest
function split(words: string[], n: number, width: (s: string) => number): { lines: string[]; widest: number } {
  const whole = words.join(" ");
  if (n === 1 || words.length === 1) return { lines: [whole], widest: width(whole) };
  let best = { lines: [whole], widest: width(whole) };
  for (let i = 1; i < words.length; i++) {
    const first = words.slice(0, i).join(" ");
    const w = width(first);
    if (w >= best.widest) break;   // a longer first line cannot do better
    const rest = split(words.slice(i), n - 1, width);
    const widest = Math.max(w, rest.widest);
    if (widest < best.widest) best = { lines: [first, ...rest.lines], widest };
  }
  return best;
}

const cache = new Map<string, FittedName>();   // the screens are drawn many times a second

// font(px) gives the CSS font for a size; spacingEm is the letter spacing. The context is left with the fitted font.
export function fitName(ctx: CanvasRenderingContext2D, name: string, maxWidth: number, px: number, font: (px: number) => string, maxLines = 2, spacingEm = 0): FittedName {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { lines: [], px };
  ctx.font = font(px);
  const plain = words.join(" ");
  const base = ctx.measureText(plain).width;   // part of the key: it changes when the web font arrives
  const key = [plain, maxWidth, font(px), maxLines, spacingEm, base].join("|");
  let fitted = cache.get(key);
  if (!fitted) {
    // Letter spacing is added here, so it counts the same in every browser
    const width = (s: string) => ctx.measureText(s).width + s.length * spacingEm * px;
    fitted = { lines: [plain], px };
    if (width(plain) > maxWidth) {
      let best = split(words, 2, width);
      for (let n = 3; n <= maxLines && best.widest > maxWidth; n++) best = split(words, n, width);   // as few lines as it takes
      fitted = { lines: best.lines, px: px * Math.min(1, maxWidth / best.widest) };
    }
    if (cache.size > 200) cache.clear();
    cache.set(key, fitted);
  }
  ctx.font = font(fitted.px);
  return fitted;
}
