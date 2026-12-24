// The verse and pastor of a saved program, for the Live slate.
// A program keeps its order as lines (stage → item → sub-lines). The Today's Verse item has its passage as its first
// sub-line (linked to a saved study by studyId) and its "Who" names as the sub-lines after that (level 2).
import type { Lines } from "../orderLines";
import { subKind } from "../orderLines";

export interface ProgramVerse {
  studyId: string | null;   // the saved study the passage comes from, when linked
  reference: string;        // e.g. "John 3:16"
  pastor: string;           // the Who names, joined with ", "
}

// The first scripture item in the order (stage order), with its reference and Who names. Null if the program has none.
export function programVerse(lines: Lines | undefined | null): ProgramVerse | null {
  if (!lines) return null;
  for (const key of Object.keys(lines).map(Number).sort((a, b) => a - b)) {
    const list = lines[key] ?? [];
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (item.level !== 0 || subKind(item.text) !== "scripture") continue;
      let studyId: string | null = null;
      let reference = "";
      const names: string[] = [];
      for (let j = i + 1; j < list.length && list[j].level > 0; j++) {
        const sub = list[j];
        if (sub.level === 2) { if (sub.text.trim()) names.push(sub.text.trim()); continue; }
        if (!reference && sub.text.trim()) { reference = sub.text.trim(); studyId = sub.studyId ?? null; }
      }
      return { studyId, reference, pastor: names.join(", ") };
    }
  }
  return null;
}

// The passage text of a saved study: its passage slides, with formatting markers removed (as on the Program page)
export function passageTextOf(data: unknown): string {
  const slides = (data as { slides?: { kind?: string; text?: string }[] } | null)?.slides ?? [];
  return slides
    .filter((x) => x.kind === "passage" && x.text)
    .map((x) => (x.text ?? "").replace(/\*\*|~~|__|\{#?[^}]*\}|\{\/\}|[\u0001-\u0003]/g, "").trim())
    .join(" ");
}
