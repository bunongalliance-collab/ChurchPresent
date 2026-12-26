// The intro slate for the Recorder: four emerald designs (the approved sample), two types.
// Full: church name, verse, reference and date, pastor name. Simple: church name and date only.
// Stage 2a: the pure parts (first passage, fitting text, timing, layout numbers). The drawing comes next.

export type SlateStyle = "broadcast" | "letterbox" | "split" | "glass";
export type SlateType = "full" | "simple";

// short: the name on the Slate button under the camera picture
export const SLATE_STYLES: { id: SlateStyle; label: string; short: string }[] = [
  { id: "broadcast", label: "Editorial Broadcast", short: "Broadcast" },
  { id: "letterbox", label: "Cinema Letterbox", short: "Letterbox" },
  { id: "split", label: "Kinetic Split", short: "Split" },
  { id: "glass", label: "Glass Lower-Glow", short: "Glass" },
];

// ---- The first passage of the Scripture list ----
// The Scripture page keeps the open study in sessionStorage under "scriptureDraft": { slides: [...] } (same tab).
// Only the first passage slide counts, and only its own text (no later passages). Rows are joined with spaces.
export interface StudySlideLike { kind: string; title?: string; text?: string }
export interface SlatePassage { reference: string; text: string }

export function firstPassage(slides: StudySlideLike[] | undefined | null): SlatePassage | null {
  const first = (slides ?? []).find((s) => s.kind === "passage");
  if (!first) return null;
  const text = (first.text ?? "").split(/\n+/).map((r) => r.trim()).filter(Boolean).join(" ");
  const reference = (first.title ?? "").trim();
  if (!text && !reference) return null;
  return { reference, text };
}

// Reads the saved draft. Missing or broken storage gives null, never an error.
export function readFirstPassage(storage: Pick<Storage, "getItem"> = sessionStorage): SlatePassage | null {
  try {
    const draft = JSON.parse(storage.getItem("scriptureDraft") || "null") as { slides?: StudySlideLike[] } | null;
    return firstPassage(draft?.slides);
  } catch {
    return null;
  }
}

// ---- Fitting text ----
// Words are kept whole. If the text does not fit in maxLines, the last line ends with "…" at the last
// word that fits. Nothing is shrunk: the caller passes a size that already reads well.
// measure(s) returns the width of a line of text in the same units as maxWidth.
export function fitWords(text: string, maxWidth: number, maxLines: number, measure: (s: string) => number): { lines: string[]; cut: boolean } {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { lines: [], cut: false };
  const lines: string[] = [];
  let i = 0;
  while (i < words.length) {
    if (lines.length === maxLines) return { lines: withEllipsis(lines, measure, maxWidth), cut: true };
    let line = words[i];
    let j = i + 1;
    while (j < words.length && measure(`${line} ${words[j]}`) <= maxWidth) { line = `${line} ${words[j]}`; j++; }
    lines.push(line);
    i = j;
  }
  return { lines, cut: false };
}

// Adds "…" to the last line, dropping words from its end until it fits.
function withEllipsis(lines: string[], measure: (s: string) => number, maxWidth: number): string[] {
  const out = lines.slice();
  let last = out[out.length - 1].split(" ");
  while (last.length > 1 && measure(`${last.join(" ")}…`) > maxWidth) last = last.slice(0, -1);
  out[out.length - 1] = `${last.join(" ")}…`;
  return out;
}

// ---- Timing ----
// elapsed: seconds since the slate started. introSec: how long it shows. fadeSec: fade in and out.
export interface SlateFrame { alpha: number; progress: number; playing: boolean }
export function slateFrame(elapsed: number, introSec: number, fadeSec: number): SlateFrame {
  const total = Math.max(0.5, introSec || 10);
  const fade = Math.max(0.1, Math.min(total, fadeSec || 1));
  if (elapsed < 0 || elapsed >= total) return { alpha: 0, progress: 1, playing: false };
  const rem = total - elapsed;
  const alpha = Math.min(1, elapsed / fade, rem / fade);
  return { alpha: Math.max(0, alpha), progress: elapsed / total, playing: true };
}

// ---- Layout (1920 x 1080 base; scale with the frame width) ----
// Every position in the sample is a share of the width; this turns them into pixels for any frame size.
export const frameScale = (w: number) => w / 1920;

// Date for the slate and the file name: the recording's date, in English, e.g. "27 December 2026"
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function slateDate(d: Date): string {
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

// ---- Settings (kept in this browser; the account keeps them through accountData KEYS) ----
export const INTRO_KEY = "recorderIntro";
// program: the id of the saved program the slate's verse and pastor come from ("" = none)
export interface IntroSettings { on: boolean; type: SlateType; style: SlateStyle; program: string; introSec: number; fadeSec: number; duck: boolean }
// duck: lower the microphone while the intro plays in the recording (off by default: the mic is unchanged)
export const DEFAULT_INTRO: IntroSettings = { on: false, type: "full", style: "broadcast", program: "", introSec: 10, fadeSec: 1, duck: false };

export function readIntro(storage: Pick<Storage, "getItem"> = localStorage): IntroSettings {
  try {
    const v = JSON.parse(storage.getItem(INTRO_KEY) || "{}") as Partial<IntroSettings>;
    const styleOk = SLATE_STYLES.some((s) => s.id === v.style);
    return {
      on: v.on === true,
      type: v.type === "simple" ? "simple" : "full",
      style: styleOk ? (v.style as SlateStyle) : DEFAULT_INTRO.style,
      program: typeof v.program === "string" ? v.program.slice(0, 64) : "",
      introSec: clampNum(v.introSec, 1, 60, 10),
      fadeSec: clampNum(v.fadeSec, 0.2, 5, 1),
      duck: v.duck === true,
    };
  } catch {
    return DEFAULT_INTRO;
  }
}

export function writeIntro(s: IntroSettings, storage: Pick<Storage, "setItem"> = localStorage) {
  try { storage.setItem(INTRO_KEY, JSON.stringify(s)); } catch { /* storage blocked */ }
}

// One tap on the Slate button: off, then each style in order, then off again
export function nextSlate(s: IntroSettings): IntroSettings {
  if (!s.on) return { ...s, on: true, style: SLATE_STYLES[0].id };
  const next = SLATE_STYLES[SLATE_STYLES.findIndex((o) => o.id === s.style) + 1];
  return next ? { ...s, style: next.id } : { ...s, on: false };
}

const clampNum = (v: unknown, lo: number, hi: number, dflt: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt;

// ---- File name: the passage reference, the pastor and the recording date ----
// Characters that cannot be in a file name are replaced ("John 3:16" -> "John 3-16").
export function introFileBase(passage: SlatePassage | null, pastor: string, d: Date): string | null {
  if (!passage || !passage.reference) return null;
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const clean = (s: string) => s.replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ").trim();
  return [clean(passage.reference), clean(pastor), iso].filter(Boolean).join(" - ");
}
