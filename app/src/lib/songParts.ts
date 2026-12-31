// Split verses (Lyric page): labels the verses and the chorus of a pasted song, and puts the English under the Bunong or
// Vietnamese. Fixed rules, no AI: a local model was tried on songs of the hymn book and found the verses of none.
// Only labels and line breaks are added. Every word stays as it was pasted.
import { cleanLines, HARD, isHard } from "./hardLines";
import { isIgnoredMarker, isReadMarker, labelOf, metaOf } from "./slides";

export type Split = { text: string; verses: number; choruses: number; pairs: number } | { error: string };
interface Block { label: string; lines: string[] }

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;
const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
const keyOf = (lines: string[]) => bare(lines.join(" "));

// Labels as other sites and books write them: "1.", "2)", "Verse 1 (x2)", "Câu 1", "Điệp khúc", "ĐK:"
function foreignLabel(line: string): string {
  const s = line.trim().normalize("NFC").replace(/\s*[([]?\s*(?:x\s*\d+|\d+\s*x)\s*[)\]]?\s*$/i, "").replace(/^\[(.*)\]$/, "$1").replace(/\s*[:.)]\s*$/, "").trim();
  if (/^(điệp khúc|đk|chorus|refrain)\s*\d*$/i.test(s)) return "Chorus";
  const n = s.match(/^(?:verse|câu|phiên khúc)?\s*(\d{1,2})$/i);
  return n ? `Verse ${n[1]}` : "";
}

// Bunong and Vietnamese have a marked letter in many words; English has almost none
export function isEnglish(lines: string[]): boolean {
  const words = lines.join(" ").normalize("NFC").match(/[\p{L}\p{M}'’]+/gu) ?? [];
  return words.length > 0 && words.filter((w) => /[^\u0000-\u007f’]/.test(w)).length / words.length < 0.08;
}

// A song pasted without gaps: the lines that come back (two or more in a row) are the chorus, the rest are verses
function byRepeats(lines: string[]): Block[] | null {
  const keys = lines.map(bare);
  let best = { len: 0, at: [] as number[] };
  for (let i = 0; i < keys.length; i++) for (let len = Math.min(8, Math.floor((keys.length - i) / 2)); len >= 2 && len > best.len; len--) {
    const at = [i];
    for (let j = i + len; j + len <= keys.length; j++) if (keys.slice(i, i + len).every((k, n) => k === keys[j + n])) { at.push(j); j += len - 1; }
    // Two in a row with nothing between them is one part sung twice, not a chorus after each verse
    if (at.length > 1 && at.some((a, n) => n > 0 && a > at[n - 1] + len)) best = { len, at };
  }
  if (!best.len) return null;
  const out: Block[] = [];
  let from = 0;
  for (const a of [...best.at, lines.length]) {
    if (a > from) out.push({ label: "", lines: lines.slice(from, a) });
    if (a < lines.length) out.push({ label: "Chorus", lines: lines.slice(a, a + best.len) });
    from = a + best.len;
  }
  return out;
}

function readBlocks(text: string): { head: string[]; blocks: Block[]; labelled: boolean } {
  const head: string[] = [], blocks: Block[] = [];
  let cur: Block | null = null, label = "", labelled = false;
  for (const raw of text.split("\n")) {
    const clean = cleanLines(raw).trim();
    if (!clean) { cur = null; continue; }
    if (metaOf(clean)) { head.push(clean); cur = null; continue; }
    const lab = labelOf(clean) || isIgnoredMarker(clean) || isReadMarker(clean) ? clean : foreignLabel(clean);
    if (lab) { label = lab; labelled = true; cur = null; continue; }
    if (!cur) { cur = { label, lines: [] }; blocks.push(cur); label = ""; }
    cur.lines.push(cur.lines.length && isHard(raw) ? HARD + clean : clean);
  }
  return { head, blocks, labelled };
}

const VERSE_START = /^(\d{1,2})\s*[.)]\s+(?=\p{L})/u;   // "1. Amazing grace": the number is a label on the line itself

// One short part without marks, such as "Haleluya, Amen", does not make a song English
function twoLanguages(blocks: Block[]): boolean {
  const n = blocks.filter((b) => isEnglish(b.lines)).length;
  return n > 0 && n * 2 >= blocks.length - n;
}
// The English goes under the other language, a few lines at a time, so both are on the same slide
const PAIR_CHARS = 110;   // about what fits near the full size
function pairUp(blocks: Block[]): Block[] | { error: string } | null {
  let list = blocks;
  // Line by line: Bunong, English, Bunong, English
  const alternates = (b: Block) => b.lines.length >= 2 && b.lines.length % 2 === 0 && b.lines.every((l, i) => isEnglish([l]) === (i % 2 === 1));
  if (list.every(alternates)) list = list.flatMap((b) => [0, 1].map((k) => ({ label: b.label, lines: b.lines.filter((_, i) => i % 2 === k) })));
  const english = list.filter((b) => isEnglish(b.lines)), own = list.filter((b) => !isEnglish(b.lines));
  if (!own.length || !twoLanguages(list)) return null;
  if (english.length !== own.length) return { error: `${count(own.length, "part")} in one language and ${english.length} in English. Each part needs its English, then press Split verses again.` };
  return own.flatMap((b, i) => {
    const e = english[i].lines, label = b.label || english[i].label;
    if (e.length !== b.lines.length) return [{ label, lines: [...b.lines, HARD + cleanLines(e[0]), ...e.slice(1)] }];
    const out: Block[] = [];
    let from = 0, size = 0;
    b.lines.forEach((l, k) => {
      const len = l.length + e[k].length;
      if (k > from && size + len > PAIR_CHARS) { out.push({ label, lines: [...b.lines.slice(from, k), HARD + cleanLines(e[from]), ...e.slice(from + 1, k)] }); from = k; size = 0; }
      size += len;
    });
    out.push({ label, lines: [...b.lines.slice(from), HARD + cleanLines(e[from]), ...e.slice(from + 1)] });
    return out;
  });
}

export function splitSong(text: string): Split {
  const read = readBlocks(text);
  const { head } = read;
  let { blocks, labelled } = read;
  if (!blocks.length) return { error: "Paste the song first." };
  // Two or more parts that begin with 1., 2. and so on
  if (!labelled && blocks.filter((b) => VERSE_START.test(b.lines[0])).length > 1) {
    blocks = blocks.map((b) => { const m = b.lines[0].match(VERSE_START); return m ? { label: `Verse ${m[1]}`, lines: [b.lines[0].slice(m[0].length), ...b.lines.slice(1)] } : b; });
    labelled = true;
  }
  if (!labelled && blocks.length === 1) {
    const found = byRepeats(blocks[0].lines);
    if (found) blocks = found;
  }
  // One line alone above the verses is the title
  if (!labelled && blocks.length > 2 && blocks[0].lines.length === 1 && blocks.slice(1).every((b) => b.lines.length > 1)) head.push(`Title: ${cleanLines(blocks.shift()!.lines[0])}`);
  // The part that comes back is the chorus. With labels already there, any other part without one is a slide break inside
  // the part above it: it is left alone. Each language counts its own verses.
  if (blocks.length > 1) {
    const seen = new Map<string, number>();
    for (const b of blocks) seen.set(keyOf(b.lines), (seen.get(keyOf(b.lines)) ?? 0) + 1);
    const verse = { own: 0, english: 0 }, two = twoLanguages(blocks) && blocks.some((b) => !isEnglish(b.lines));
    for (const b of blocks) {
      if (b.label) continue;
      if (seen.get(keyOf(b.lines))! > 1) b.label = "Chorus";
      else if (!labelled) b.label = `Verse ${++verse[two && isEnglish(b.lines) ? "english" : "own"]}`;
    }
  }
  const pairs = pairUp(blocks);
  if (pairs && "error" in pairs) return pairs;
  if (!pairs && blocks.length === 1 && !labelled) return { error: "Can't tell where the verses begin. Put an empty line between them, then press Split verses again." };
  const parts = pairs ?? blocks;
  const names = pairs ? blocks.filter((b) => !isEnglish(b.lines)) : blocks;
  const out = parts.map((b) => [b.label, ...b.lines].filter(Boolean).join("\n")).join("\n\n");
  return {
    text: [...head, out].join("\n"),
    verses: names.filter((b) => /^V/.test(labelOf(b.label))).length,
    choruses: names.filter((b) => labelOf(b.label) === "Chorus").length,
    pairs: pairs ? names.length : 0,
  };
}

export const splitNote = (s: Exclude<Split, { error: string }>) =>
  `${[s.verses && count(s.verses, "verse"), s.choruses && (s.choruses === 1 ? "1 chorus" : `the chorus ${s.choruses} times`)].filter(Boolean).join(" and ") || "The song"} found${s.pairs ? ", with the English under each part" : ""}.`;
