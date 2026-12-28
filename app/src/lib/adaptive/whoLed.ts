import { groupEnd, type Lines } from "../orderLines";
import { tidyKey } from "./rules";

// Who leads which item in an order of worship: one entry per item and person, only for the names in `people`
// (Saved people, as they are written there)
export function whoLed(lines: Lines, people: string[]): { item: string; who: string }[] {
  const known = new Map(people.map((p) => [tidyKey(p), p]));
  const out = new Map<string, { item: string; who: string }>();
  for (const list of Object.values(lines)) list.forEach((line, i) => {
    const item = tidyKey(line.text);
    if (line.level !== 0 || !item) return;
    for (const p of list.slice(i + 1, groupEnd(list, i))) {
      const who = p.level > 1 ? known.get(tidyKey(p.text)) : undefined;
      if (who) out.set(`${item}|${who}`, { item, who });
    }
  });
  return [...out.values()];
}
