// Sermon planner (Pastor page, Plan tab): one row per church per Sunday in sermon_plans (supabase/sermon-plans.sql).
import { supabase } from "./supabase";
import type { Line, Lines } from "./orderLines";

export interface SermonPlan { service_date: string; title: string; passage: string; series: string; notes: string }

// The sermon title lives under the Order of Worship's Message item (the first sub-item), where Service Slides and the
// Pastor page read it. Returns the lines with the title added, or null when there is nothing to add: no title, no
// Message item, or it already has a sub-item (someone typed a sermon line, which is never overwritten).
export function withSermonTitle(lines: Lines, title: string): Lines | null {
  const t = title.trim();
  if (!t) return null;
  for (const s of Object.keys(lines).map(Number)) {
    const list = lines[s] ?? [];
    for (let i = 0; i < list.length; i++) {
      if (list[i].level !== 0 || !/message|sermon|preach/i.test(list[i].text)) continue;
      let j = i + 1;
      while (j < list.length && list[j].level > 0) {
        if (list[j].level === 1 && list[j].text.trim()) return null;
        j++;
      }
      const added: Line = { id: Math.random().toString(36).slice(2, 9), level: 1, text: t };
      return { ...lines, [s]: [...list.slice(0, i + 1), added, ...list.slice(i + 1)] };
    }
  }
  return null;
}

// The Program for one Sunday, if the church has one already (saved in the new line format): its Message item gets the
// plan's title, as withSermonTitle does. Programs not yet opened in the new format are filled when the Program page opens.
export async function addTitleToProgram(churchId: string, date: string, title: string): Promise<void> {
  if (!supabase || !churchId || !title.trim()) return;
  const { data: row } = await supabase.from("programs").select("id, data").eq("church_id", churchId).eq("service_date", date).maybeSingle();
  const saved = row?.data as { lines?: Lines } | null | undefined;
  if (!row || !saved?.lines) return;
  const next = withSermonTitle(saved.lines, title);
  if (!next) return;
  await supabase.from("programs").update({ data: { ...saved, lines: next } }).eq("id", row.id);
}

// ISO dates (yyyy-mm-dd) of the next `count` Sundays, starting today if it is a Sunday
export function upcomingSundays(count: number, from = new Date()): string[] {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate(), 12);
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
    d.setDate(d.getDate() + 7);
  }
  return out;
}

// Plans for the given Sundays. `error` is set when the table is missing (run sermon-plans.sql first).
export async function loadSermonPlans(churchId: string, dates: string[]): Promise<{ rows: SermonPlan[]; error: string }> {
  if (!supabase || !churchId || !dates.length) return { rows: [], error: "" };
  const { data, error } = await supabase.from("sermon_plans")
    .select("service_date, title, passage, series, notes")
    .eq("church_id", churchId).in("service_date", dates);
  if (error) return { rows: [], error: error.message };
  return { rows: (data ?? []) as SermonPlan[], error: "" };
}

// Saves one Sunday's plan (insert or update on church and date). Returns an error message, or "" when saved.
export async function saveSermonPlan(churchId: string, plan: SermonPlan, ownerId: string): Promise<string> {
  if (!supabase) return "Not connected.";
  const { error } = await supabase.from("sermon_plans").upsert(
    { church_id: churchId, owner_id: ownerId, ...plan, updated_at: new Date().toISOString() },
    { onConflict: "church_id,service_date" },
  );
  return error ? error.message : "";
}
